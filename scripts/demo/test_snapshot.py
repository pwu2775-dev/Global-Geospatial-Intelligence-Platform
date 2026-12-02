"""snapshot.py 测试：文件名规则逐条对拍 key-vectors.json、清单去重、拒收清单、端到端写出。"""

from __future__ import annotations

import hashlib
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

import snapshot as snap

HERE = Path(__file__).resolve().parent
VECTORS = json.loads((HERE / "key-vectors.json").read_text(encoding="utf-8"))["vectors"]


# ── 文件名规则：与前端共享的测试向量 ──────────────────────────────────────────

@pytest.mark.parametrize("v", VECTORS, ids=[v["file"] for v in VECTORS])
def test_key_vectors(v):
    path, cq, rel = snap.snapshot_key(v["input_path"], v["params"])
    assert path == v["path"]
    assert cq == v["canonical_query"]
    assert rel == v["file"]
    # 无参数 → _.json；有参数 → sha1 前 16 位
    expected = "_.json" if not cq else hashlib.sha1(cq.encode()).hexdigest()[:16] + ".json"
    assert rel.endswith("/" + expected)


def test_vectors_cover_order_independence_and_distinct_keys():
    # 向量 2 与 3 是同一组参数的不同顺序，必须落到同一文件
    files = [snap.snapshot_key(v["input_path"], v["params"])[2] for v in VECTORS]
    assert files[1] == files[2]
    assert len(set(files)) == len(files) - 1


def test_normalize_path_strips_api_prefix_and_slashes():
    assert snap.normalize_path("/api/v1/news/headlines") == "/news/headlines"
    assert snap.normalize_path("/api/v1//a/b/") == "/a/b"
    assert snap.normalize_path("/a") == "/a"
    # 前缀只在整个路径开头匹配，/api/v1x 不能被误剥
    assert snap.normalize_path("/api/v1x/a") == "/api/v1x/a"


def test_canonicalize_drops_empty_and_sorts_by_key_then_value():
    assert snap.canonicalize([["b", ""], ["a", "2"], ["a", "1"]]) == "a=1&a=2"
    # safe 字符集合与 encodeURIComponent 一致：!*'() 不编码，逗号 / 空格 / 冒号编码
    assert snap.canonicalize([["k", "a,b c:d!~*'()"]]) == "k=a%2Cb%20c%3Ad!~*'()"


# ── 拒收清单 ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("path", [
    "/humanitarian/acled", "/osint/frontlines", "/osint/conflicts", "/osint/taiwan-adiz/activity",
    "/osint/mil-aircraft", "/osint/military-bases", "/osint/nuclear-military",
    "/weather/lightning/strikes", "/weather/lightning/stats", "/agent/chat/sessions",
    "/agent/connections", "/keys/status", "/mcp/tokens", "/mcp/calls", "/desktop/settings",
    "/macro/live",  # 聚合了 OpenSky 航班计数
])
def test_denylist_rejects(path):
    assert snap.is_denied(path) is not None


def test_denylist_rejects_macro_live_with_bbox_but_keeps_feed_and_alerts():
    assert snap.is_denied("/macro/live", "bbox=1,2,3,4") is not None
    assert snap.is_denied("/macro/live/feed", "hours=12") is None
    assert snap.is_denied("/macro/live/alerts", "min_level=high") is None


def test_denylist_matches_query_values():
    # 参数里出现 opensky 也要拒（比如 future 的 /aircraft/live?source=opensky）
    assert snap.is_denied("/aircraft/live", "source=opensky") is not None


def test_denylist_allows_permitted_paths():
    for p in ["/news/headlines", "/aircraft/live", "/osint/earthquakes", "/osint/cyclones",
              "/macro/live/feed", "/map/layers", "/space/launches", "/ships/live", "/osint/launch-sites"]:
        assert snap.is_denied(p) is None, p


# ── 清单加载与去重 ───────────────────────────────────────────────────────────

def test_manifest_dedups_identical_keys(tmp_path):
    m = tmp_path / "m.json"
    m.write_text(json.dumps({"entries": [
        {"path": "/api/v1/news/headlines/", "params": [["limit", "30"], ["hours", "24"]]},
        {"path": "/news/headlines", "params": [["hours", "24"], ["limit", "30"]]},
        {"path": "/news/sources", "params": []},
    ]}), encoding="utf-8")
    entries = snap.load_manifest(m)
    assert len(entries) == 2
    assert entries[0]["path"].endswith("/")


@pytest.mark.parametrize("bad", [
    {"nope": 1}, {"entries": [{"params": []}]}, {"entries": [{"path": "/a", "params": [["k"]]}]},
    {"entries": [{"path": "/a", "params": [["k", 1]]}]}, {"entries": [{"path": "/a", "params": "k=v"}]},
])
def test_manifest_rejects_malformed(tmp_path, bad):
    m = tmp_path / "m.json"
    m.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(ValueError):
        snap.load_manifest(m)


def test_shipped_manifest_is_well_formed_and_not_denied():
    entries = snap.load_manifest(HERE / "manifest.json")
    assert entries
    for e in entries:
        assert e.get("note"), e["path"]
        path, cq, _ = snap.snapshot_key(e["path"], e["params"])
        assert snap.is_denied(path, cq) is None, f"清单条目命中拒收：{path}"


# ── 端到端：只发 GET、失败不写文件、_meta.json 结构 ──────────────────────────

class _Handler(BaseHTTPRequestHandler):
    bodies: dict[str, bytes] = {}
    statuses: dict[str, int] = {}
    ctypes: dict[str, str] = {}
    seen: list[tuple[str, str]] = []

    def log_message(self, *a):  # 静音
        pass

    def _serve(self):
        key = self.path.lstrip("/")
        _Handler.seen.append((self.command, self.path))
        if self.command != "GET":
            self.send_error(405)
            return
        status = _Handler.statuses.get(key, 200 if key in _Handler.bodies else 404)
        body = _Handler.bodies.get(key, b'{"ok": true}')
        self.send_response(status)
        if status == 200:
            self.send_header("Content-Type", _Handler.ctypes.get(key, "application/json"))
        else:
            self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = do_PUT = do_DELETE = _serve


@pytest.fixture
def server():
    _Handler.seen = []
    _Handler.bodies = {}
    _Handler.statuses = {}
    _Handler.ctypes = {}
    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    yield f"http://127.0.0.1:{srv.server_port}/api/v1"
    srv.shutdown()


def _write_manifest(tmp_path, entries):
    m = tmp_path / "m.json"
    m.write_text(json.dumps({"entries": entries}), encoding="utf-8")
    return m


def test_e2e_writes_only_get_200_json(tmp_path, server):
    _Handler.bodies["api/v1/news/headlines?limit=30"] = b'{"items": [1, 2]}'
    _Handler.statuses["api/v1/map/layers"] = 503
    _Handler.ctypes["api/v1/osint/cyclones"] = "text/html"
    _Handler.bodies["api/v1/osint/cyclones"] = b"<html>oops</html>"
    _Handler.bodies["api/v1/osint/disasters"] = b"{broken json"
    _Handler.bodies["api/v1/big"] = b"x" * (snap.MAX_BODY + 1)
    m = _write_manifest(tmp_path, [
        {"path": "/news/headlines/", "params": [["limit", "30"]], "note": "ok"},
        {"path": "/map/layers", "params": [], "note": "503"},
        {"path": "/osint/cyclones", "params": [], "note": "text/html"},
        {"path": "/osint/disasters", "params": [], "note": "broken json"},
        {"path": "/big", "params": [], "note": "too large"},
        {"path": "/weather/lightning/strikes", "params": [], "note": "denied"},
        {"path": "/news/headlines", "params": [["hours", "24"], ["limit", "30"]], "note": "missing -> 404"},
    ])
    out = tmp_path / "out"
    rc = snap.main(["--base", server, "--manifest", str(m), "--out", str(out)])
    assert rc == 0

    written = sorted(p.relative_to(out).as_posix() for p in out.rglob("*.json"))
    assert written == ["_meta.json", "news/headlines/515d11ca3dfee7f3.json"]  # --out 即 demo-data 目录本身
    assert (out / "news/headlines/515d11ca3dfee7f3.json").read_bytes() == b'{"items": [1, 2]}'

    assert all(method == "GET" for method, _ in _Handler.seen)
    assert not any("lightning" in p for _, p in _Handler.seen), "拒收条目不应发出请求"

    meta = json.loads((out / "_meta.json").read_text(encoding="utf-8"))
    assert meta["ok"] == 1
    assert {f["path"] for f in meta["failed"]} == {
        "/map/layers", "/osint/cyclones", "/osint/disasters", "/big", "/news/headlines"}
    reasons = {f["path"]: f["reason"] for f in meta["failed"]}
    assert reasons["/map/layers"] == "HTTP 503"
    assert reasons["/osint/cyclones"].startswith("non-JSON")
    assert reasons["/osint/disasters"] == "invalid JSON body"
    assert reasons["/big"].startswith("response >")
    assert reasons["/news/headlines"] == "HTTP 404"
    assert meta["failed"][-1]["canonical_query"] == "hours=24&limit=30"
    assert [x["path"] for x in meta["excluded"]] == ["/weather/lightning/strikes"]
    assert meta["generated_at"].endswith("Z")
    assert set(meta) == {"generated_at", "ok", "failed", "excluded"}


def test_exit_code_nonzero_only_when_all_fail(tmp_path, server):
    _Handler.statuses.update({"api/v1/a": 500, "api/v1/b": 500})
    _Handler.bodies.update({"api/v1/a": b"{}", "api/v1/b": b"{}"})
    m = _write_manifest(tmp_path, [{"path": "/a", "params": []}, {"path": "/b", "params": []}])
    assert snap.main(["--base", server, "--manifest", str(m), "--out", str(tmp_path / "o1")]) == 1
    _Handler.statuses["api/v1/b"] = 200
    assert snap.main(["--base", server, "--manifest", str(m), "--out", str(tmp_path / "o2")]) == 0


def test_exit_code_2_on_bad_manifest(tmp_path, server):
    m = tmp_path / "m.json"
    m.write_text("{not json", encoding="utf-8")
    assert snap.main(["--base", server, "--manifest", str(m), "--out", str(tmp_path / "o")]) == 2


def test_merge_recorded_normalizes_volatile_and_alias():
    import merge_recorded as mr

    m = {"entries": [{"path": "/news/sources", "params": []}]}
    rec = [
        {"path": "/news/sources", "params": []},
        {"path": "/space/solar-system/positions", "params": [["at", "2026-12-01T14:24:18.885Z"]]},
        {"path": "/aircraft/live", "params": [["limit", "3000"], ["bbox", "1,2,3,4"]]},
        {"path": "/aircraft/live", "params": [["limit", "3000"]]},
    ]
    out, added = mr.merge(m, rec)
    assert added == 2
    assert {"path": "/space/solar-system/positions", "params": [["at", "@snapshot"]], "note": "前端录制模式采集"} in out["entries"]
    air = [e for e in out["entries"] if e["path"] == "/aircraft/live"]
    assert air == [{"path": "/aircraft/live", "params": [["bbox", "-180,-90,180,90"], ["limit", "3000"]], "note": "前端录制模式采集"}]


def test_volatile_keys_match_frontend():
    """前端 key.ts 与 merge_recorded.py 的易变参数名单必须一致。"""
    import re

    import merge_recorded as mr

    ts = (Path(__file__).resolve().parents[2] / "frontend/src/demo/key.ts").read_text(encoding="utf-8")
    m = re.search(r"DEMO_VOLATILE_KEYS[^=]*=\s*new Set\(\[([^\]]*)\]", ts)
    assert m, "key.ts 里找不到 DEMO_VOLATILE_KEYS"
    assert set(re.findall(r'"([^"]+)"', m.group(1))) == mr.VOLATILE_KEYS
    assert '"/aircraft/live": [["bbox", "-180,-90,180,90"], ["limit", "3000"]]' in ts


def test_snapshot_placeholder_paths_match_frontend_and_resolve():
    import re
    from datetime import datetime, timezone

    import merge_recorded as mr

    ts = (Path(__file__).resolve().parents[2] / "frontend/src/demo/key.ts").read_text(encoding="utf-8")
    block = re.search(r"DEMO_SNAPSHOT_PARAMS[^{]*\{([^}]*)\}", ts).group(1)
    front = {p: re.findall(r'"([^"]+)"', ks) for p, ks in re.findall(r'"([^"]+)":\s*\[([^\]]*)\]', block)}
    assert front == mr.SNAPSHOT_PARAMS
    now = datetime(2026, 12, 1, 14, 24, 18, tzinfo=timezone.utc)
    got = snap.resolve_placeholders([["at", "@snapshot"], ["start", "@snapshot"], ["end", "@snapshot"], ["q", "x"]], now)
    assert got == [["at", "2026-12-01T14:24:18.000Z"], ["start", "2026-09-02"], ["end", "2026-12-01"], ["q", "x"]]
    # 文件名按字面 @snapshot 计算，与前端未命中时换成的值一致
    path, cq, rel = snap.snapshot_key("/space/solar-system/positions", [["at", "@snapshot"]])
    assert cq == "at=%40snapshot"
