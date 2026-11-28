"""密钥管理：多密钥登记/轮询/健康记录/带轮询重试的通用请求包装。"""

from __future__ import annotations

import httpx
import pytest

from app.config import settings
from app.services.key_store import KeyStore, request_with_rotation


@pytest.fixture()
def store(tmp_path, monkeypatch):
    """每个测试用独立临时文件，不污染真实的 user_api_keys.json，也不受
    之前测试遗留状态影响（key_store 是进程内单例，测试必须自己造一个）。"""
    s = KeyStore(path=tmp_path / "user_api_keys.json")
    monkeypatch.setattr("app.services.key_store.key_store", s)
    return s


def test_no_keys_no_env_reports_none(store, monkeypatch):
    monkeypatch.setattr(settings, "firms_map_key", "", raising=False)
    values, origin = store.get_active("firms")
    assert values is None
    assert origin == "none"
    assert store.is_configured("firms") is False


def test_falls_back_to_env_when_no_user_keys(store, monkeypatch):
    monkeypatch.setattr(settings, "firms_map_key", "env-key-123", raising=False)
    values, origin = store.get_active("firms")
    assert origin == "env"
    assert values == {"map_key": "env-key-123"}
    assert store.is_configured("firms") is True


def test_user_keys_take_priority_over_env(store, monkeypatch):
    monkeypatch.setattr(settings, "firms_map_key", "env-key", raising=False)
    store.set_keys("firms", [{"map_key": "user-key-1"}])
    values, origin = store.get_active("firms")
    assert origin == "user"
    assert values == {"map_key": "user-key-1"}


def test_set_keys_drops_blank_rows(store):
    store.set_keys("firms", [{"map_key": "a"}, {"map_key": ""}, {"map_key": "  "}, {"map_key": "b"}])
    assert store.user_keys("firms") == [{"map_key": "a"}, {"map_key": "b"}]


def test_advance_wraps_around_and_reports_no_rotation_with_single_key(store):
    store.set_keys("firms", [{"map_key": "only-one"}])
    assert store.advance("firms") is False
    assert store.active_index("firms") == 0

    store.set_keys("firms", [{"map_key": "a"}, {"map_key": "b"}, {"map_key": "c"}])
    assert store.active_index("firms") == 0
    assert store.advance("firms") is True
    assert store.active_index("firms") == 1
    assert store.advance("firms") is True
    assert store.active_index("firms") == 2
    assert store.advance("firms") is True  # 绕回第一个
    assert store.active_index("firms") == 0


def test_report_failure_records_health_and_rotates(store):
    store.set_keys("firms", [{"map_key": "a"}, {"map_key": "b"}])
    rotated = store.report_failure("firms", "HTTP 429")
    assert rotated is True
    assert store.active_index("firms") == 1
    health = store.health("firms", 0)
    assert health is not None
    assert health["ok"] is False
    assert health["detail"] == "HTTP 429"


def test_report_failure_returns_false_when_using_env_credentials(store, monkeypatch):
    """走 .env 静态配置时没有池可换——不应假装轮换成功。"""
    monkeypatch.setattr(settings, "firms_map_key", "env-key", raising=False)
    assert store.report_failure("firms", "HTTP 401") is False


def test_clear_keys_reverts_to_env(store, monkeypatch):
    monkeypatch.setattr(settings, "firms_map_key", "env-key", raising=False)
    store.set_keys("firms", [{"map_key": "user-key"}])
    assert store.get_active("firms")[1] == "user"
    store.clear_keys("firms")
    values, origin = store.get_active("firms")
    assert origin == "env"
    assert values == {"map_key": "env-key"}


def test_mask_short_and_long_values():
    assert KeyStore.mask("") == ""
    assert KeyStore.mask("abcdef") == "a••••f"          # 6 位：只留首尾各 1 位
    assert KeyStore.mask("abcdefghij") == "a••••••••j"  # 10 位：仍只留首尾各 1 位
    assert KeyStore.mask("abcdefghijkl") == "abc••••••jkl"  # 12 位：留首尾各 3 位


def test_mask_length_tiers_do_not_leak_short_secrets():
    """各长度档位（审查报告 2.10）：≤4 全遮，5–10 只留首尾 1 位，绝不近明文。"""
    assert KeyStore.mask("a") == "•"
    assert KeyStore.mask("abcd") == "••••"
    assert KeyStore.mask("abcde") == "a•••e"            # 5 位
    assert KeyStore.mask("abcdefg") == "a•••••g"        # 7 位：旧实现只遮 1 位
    assert KeyStore.mask("abcdefgh") == "a••••••h"      # 8 位
    out = KeyStore.mask("abcdefg")
    assert "b" not in out and "c" not in out and "d" not in out  # 中段全遮


def test_status_reflects_active_key_and_health(store):
    store.set_keys("firms", [{"map_key": "aaaaaaaa"}, {"map_key": "bbbbbbbb"}])
    store.record_health("firms", 0, True, "正常")
    status = store.status("firms")
    assert status["configured"] is True
    assert status["can_rotate"] is True
    assert len(status["keys"]) == 2
    assert status["keys"][0]["active"] is True
    assert status["keys"][0]["health"]["ok"] is True
    assert status["keys"][1]["active"] is False


def test_persists_across_instances(tmp_path):
    path = tmp_path / "keys.json"
    a = KeyStore(path=path)
    a.set_keys("nvd", [{"api_key": "persisted-key"}])
    b = KeyStore(path=path)  # 模拟进程重启后重新加载
    assert b.user_keys("nvd") == [{"api_key": "persisted-key"}]


async def test_request_with_rotation_switches_key_on_quota_error(store):
    store.set_keys("nvd", [{"api_key": "bad-key"}, {"api_key": "good-key"}])
    seen_keys: list[str] = []

    async def call(api_key: str) -> httpx.Response:
        seen_keys.append(api_key)
        if api_key == "bad-key":
            return httpx.Response(429, request=httpx.Request("GET", "https://example.test"))
        return httpx.Response(200, request=httpx.Request("GET", "https://example.test"))

    resp = await request_with_rotation("nvd", call)
    assert resp is not None
    assert resp.status_code == 200
    assert seen_keys == ["bad-key", "good-key"]
    assert store.active_index("nvd") == 1


async def test_request_with_rotation_gives_up_after_exhausting_pool(store):
    store.set_keys("nvd", [{"api_key": "a"}, {"api_key": "b"}])

    async def call(api_key: str) -> httpx.Response:
        return httpx.Response(403, request=httpx.Request("GET", "https://example.test"))

    resp = await request_with_rotation("nvd", call)
    assert resp is not None
    assert resp.status_code == 403  # 两个密钥都失败，返回最后一次响应而不是无限重试


async def test_concurrent_401_rotates_once_not_twice(store):
    """并发 401：两个请求用同一激活密钥失败，只轮换一次、不连续跳两个号（审查 2.11）。"""
    store.set_keys("nvd", [{"api_key": "a"}, {"api_key": "b"}, {"api_key": "c"}])
    idx0 = store.active_index("nvd")           # 0
    first = store.report_failure("nvd", "HTTP 401", failed_index=idx0)
    assert first is True
    assert store.active_index("nvd") == 1
    # 另一个并发请求仍拿着旧号 idx0 的失败结果：不重复轮换
    second = store.report_failure("nvd", "HTTP 401", failed_index=idx0)
    assert second is True                      # 表示"有可用密钥"，但激活序号不动
    assert store.active_index("nvd") == 1


async def test_concurrent_401_from_new_active_index_still_rotates(store):
    """新激活密钥也 401 时（failed_index=当前序号），照常轮换。"""
    store.set_keys("nvd", [{"api_key": "a"}, {"api_key": "b"}, {"api_key": "c"}])
    idx = store.active_index("nvd")
    store.report_failure("nvd", "HTTP 401", failed_index=idx)
    idx1 = store.active_index("nvd")
    store.report_failure("nvd", "HTTP 401", failed_index=idx1)
    assert store.active_index("nvd") == 2


def test_persists_across_instances_still_synchronous_in_sync_context(tmp_path):
    path = tmp_path / "keys_sync.json"
    a = KeyStore(path=path)
    a.set_keys("nvd", [{"api_key": "persisted-key"}])
    # 同步上下文（无事件循环）保证返回即落盘
    b = KeyStore(path=path)
    assert b.user_keys("nvd") == [{"api_key": "persisted-key"}]
