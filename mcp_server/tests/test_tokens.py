from __future__ import annotations

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import pytest

from tokens import DEFAULT_GROUPS, TokenStore, TokenStoreCorrupted


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_mint_returns_a_verifiable_token_and_persists_only_its_digest(tmp_path: Path) -> None:
    path = tmp_path / "data" / "mcp_tokens.json"
    store = TokenStore(path)

    plaintext, record = store.mint("态势分析 Agent")

    assert plaintext.startswith("ggip_mcp_")
    verified = store.verify(plaintext)
    assert verified is not None
    assert verified.id == record.id
    assert verified.last_used_at is not None
    saved = path.read_text(encoding="utf-8")
    assert plaintext not in saved
    assert hashlib.sha256(plaintext.encode("utf-8")).hexdigest() in saved
    assert record.groups == DEFAULT_GROUPS
    assert record.preview.startswith("ggip_mcp_")
    assert "••••" in record.preview


def test_revoked_token_cannot_be_verified_and_is_retained_for_audit(tmp_path: Path) -> None:
    path = tmp_path / "mcp_tokens.json"
    store = TokenStore(path)
    plaintext, record = store.mint("可吊销令牌")

    assert store.revoke(record.id) is True
    assert store.revoke("missing") is False
    assert store.verify(plaintext) is None
    assert store.list_tokens()[0].revoked is True


def test_mint_rejects_blank_names_and_unknown_groups(tmp_path: Path) -> None:
    store = TokenStore(tmp_path / "mcp_tokens.json")

    with pytest.raises(ValueError, match="name"):
        store.mint("   ")
    with pytest.raises(ValueError, match="not-a-group"):
        store.mint("不合法组", groups=("fetch", "not-a-group"))


def test_list_tokens_never_exposes_plaintext_or_full_digest(tmp_path: Path) -> None:
    store = TokenStore(tmp_path / "mcp_tokens.json")
    plaintext, _ = store.mint("列表令牌")
    digest = hashlib.sha256(plaintext.encode("utf-8")).hexdigest()

    listed = store.list_tokens()

    assert all(plaintext not in repr(item) for item in listed)
    assert all(digest not in repr(item) for item in listed)
    assert not hasattr(listed[0], "digest")


def test_atomic_persistence_remains_valid_json_and_survives_reloading(tmp_path: Path) -> None:
    path = tmp_path / "nested" / "mcp_tokens.json"
    first_store = TokenStore(path)
    first_plaintext, first_record = first_store.mint("首个令牌")
    second_plaintext, second_record = first_store.mint("第二个令牌", groups=("fetch",))

    assert json.loads(path.read_text(encoding="utf-8"))["tokens"]

    reloaded_store = TokenStore(path)
    first_verified = reloaded_store.verify(first_plaintext)
    second_verified = reloaded_store.verify(second_plaintext)
    assert first_verified is not None
    assert second_verified is not None
    assert first_verified.id == first_record.id
    assert second_verified.id == second_record.id
    assert reloaded_store.allows(second_record, "fetch") is True
    assert reloaded_store.allows(second_record, "recon") is False


def test_independent_token_stores_keep_all_minted_records(tmp_path: Path) -> None:
    path = tmp_path / "mcp_tokens.json"
    first_store = TokenStore(path)
    second_store = TokenStore(path)

    _, first = first_store.mint("First agent")
    _, second = second_store.mint("Second agent")

    assert [record.id for record in first_store.list_tokens()] == [first.id, second.id]
    assert [record.id for record in second_store.list_tokens()] == [first.id, second.id]


def test_concurrent_token_writes_keep_both_records(tmp_path: Path) -> None:
    path = tmp_path / "mcp_tokens.json"
    start = Barrier(2)

    def mint(name: str) -> str:
        store = TokenStore(path)
        start.wait(timeout=5)
        return store.mint(name)[1].id

    with ThreadPoolExecutor(max_workers=2) as pool:
        expected_ids = set(pool.map(mint, ("First agent", "Second agent")))

    assert {record.id for record in TokenStore(path).list_tokens()} == expected_ids


def test_authorized_call_updates_the_shared_audit_time(tmp_path: Path) -> None:
    path = tmp_path / "mcp_tokens.json"
    clock = FakeClock()
    admin_store = TokenStore(path, clock=clock)
    _, record = admin_store.mint("Agent", ("fetch",))
    session_store = TokenStore(path, clock=clock)
    clock.advance(1)

    assert session_store.authorize_call(record.id, "fetch") is True
    assert admin_store.list_tokens()[0].last_used_at == 1


def test_verify_debounces_audit_writes_and_flush_persists_the_latest_use(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = tmp_path / "mcp_tokens.json"
    clock = FakeClock()
    store = TokenStore(path, clock=clock)
    plaintext, _ = store.mint("去抖令牌")
    original_save = store._save
    save_count = 0

    def count_save() -> None:
        nonlocal save_count
        save_count += 1
        original_save()

    monkeypatch.setattr(store, "_save", count_save)
    store.verify(plaintext)
    clock.advance(30.0)
    store.verify(plaintext)

    assert save_count == 1
    persisted_before_flush = TokenStore(path, clock=clock).list_tokens()[0]
    assert persisted_before_flush.last_used_at == 0.0

    store.flush()

    assert save_count == 2
    persisted_after_flush = TokenStore(path, clock=clock).list_tokens()[0]
    assert persisted_after_flush.last_used_at == 30.0


def test_corrupted_store_raises_without_overwriting_the_original_file(tmp_path: Path) -> None:
    path = tmp_path / "mcp_tokens.json"
    corrupted_content = "{这不是合法 JSON"
    path.write_text(corrupted_content, encoding="utf-8")

    with pytest.raises(TokenStoreCorrupted) as exc_info:
        TokenStore(path)

    assert exc_info.value.path == path
    assert path.read_text(encoding="utf-8") == corrupted_content
