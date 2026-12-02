"""演示版快照：按清单对一个正在运行的后端发 GET，把 200 的 JSON 响应原样写成静态文件。

文件名规则见 key-vectors.json 的 _doc（前端 TypeScript 侧必须完全一致）。

用法：
  python scripts/demo/snapshot.py --base http://127.0.0.1:8000/api/v1 \
      --manifest scripts/demo/manifest.json --out build/demo-data
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

import httpx

API_PREFIX = "/api/v1"
CONCURRENCY = 4
TIMEOUT = httpx.Timeout(60.0)
MAX_BODY = 5 * 1024 * 1024
PARAM_SAFE = "-_.!~*'()"

# 演示版不收录（common.md「不收录」）。正则，对 "path" 或 "path?canonical_query" 做搜索匹配；
# 命中即跳过、不调用、写进 _meta.json 的 excluded。
DENYLIST: list[tuple[str, str]] = [
    # 冲突与军事
    (r"^/humanitarian/acled\b", "ACLED 条款不允许转载"),
    (r"^/osint/(frontlines|conflicts)\b", "乌克兰战线 / 冲突区：敏感性不收录"),
    (r"^/osint/taiwan-adiz\b", "台海周边军事活动不收录"),
    (r"mnd|adiz", "台海周边军事活动不收录"),
    (r"^/osint/(mil-aircraft|military-bases|nuclear-military)\b", "军事基地类不收录"),
    (r"^/simulation/(weapons|nuclear)\b", "军事类推演不收录"),
    (r"^/ucdp\b", "UCDP 武装冲突数据：敏感性不收录"),
    # OpenSky（在线产品运营性使用需书面许可）
    (r"^/aircraft/airport-flights\b", "OpenSky 机场航班需书面许可"),
    (r"^/macro/live(\?.*)?$", "宏观实时态势聚合了 OpenSky 航班计数"),
    (r"opensky", "OpenSky 不收录"),
    # Blitzortung 闪电（仅限非商业）
    (r"^/weather/lightning\b", "Blitzortung 闪电仅限非商业，本期不收录"),
    # 需要密钥或会暴露个人配置
    (r"^/agent\b", "AI 对话 / 简报 / 模型连接需要密钥"),
    (r"^/keys\b", "密钥面板不收录"),
    (r"^/mcp\b", "MCP 令牌与调用日志不收录"),
    (r"^/desktop\b", "桌面设置会暴露个人配置"),
    (r"^/local-receivers\b|^/hf/receivers\b", "本地 / 个人接收器配置不收录"),
]
_DENY_RES = [(re.compile(p, flags=re.IGNORECASE), reason) for p, reason in DENYLIST]


def normalize_path(input_path: str) -> str:
    p = input_path.strip()
    if p.startswith(API_PREFIX + "/") or p == API_PREFIX:
        p = p[len(API_PREFIX):]
    return "/" + p.strip("/")


def canonicalize(params: list[list[str]]) -> str:
    kept = [(str(k), str(v)) for k, v in params if str(v) != ""]
    kept.sort()
    return "&".join(f"{quote(k, safe=PARAM_SAFE)}={quote(v, safe=PARAM_SAFE)}" for k, v in kept)


def snapshot_key(input_path: str, params: list[list[str]]) -> tuple[str, str, str]:
    """返回 (path, canonical_query, 相对文件路径)。"""
    path = normalize_path(input_path)
    cq = canonicalize(params)
    name = hashlib.sha1(cq.encode("utf-8")).hexdigest()[:16] if cq else "_"
    return path, cq, f"demo-data{path}/{name}.json"


def is_denied(path: str, canonical_query: str = "") -> str | None:
    target = f"{path}?{canonical_query}" if canonical_query else path
    for rx, reason in _DENY_RES:
        if rx.search(target):
            return reason
    return None


def load_manifest(file: str | Path) -> list[dict]:
    data = json.loads(Path(file).read_text(encoding="utf-8"))
    entries = data.get("entries")
    if not isinstance(entries, list):
        raise ValueError('manifest.json 须为 {"entries": [...]}')
    out: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for i, e in enumerate(entries):
        if not isinstance(e, dict) or not isinstance(e.get("path"), str):
            raise ValueError(f"entries[{i}] 缺少 path")
        params = e.get("params") or []
        if not isinstance(params, list) or any(
            not isinstance(p, list) or len(p) != 2 or not all(isinstance(x, str) for x in p) for p in params
        ):
            raise ValueError(f"entries[{i}].params 须为 [[key, value], ...] 且都是字符串")
        path, cq, _ = snapshot_key(e["path"], params)
        if (path, cq) in seen:
            continue
        seen.add((path, cq))
        out.append(e)
    return out


SNAPSHOT_PLACEHOLDER = "@snapshot"


def resolve_placeholders(params: list[list[str]], now: "datetime | None" = None) -> list[list[str]]:
    """参数值 @snapshot → 生成快照时的真实时间：at/time/t 为 ISO8601 UTC，end/date 为当天，start 为 90 天前。"""
    from datetime import datetime, timedelta, timezone

    now = now or datetime.now(timezone.utc)
    out = []
    for k, v in params:
        if v == SNAPSHOT_PLACEHOLDER:
            if k in ("at", "time", "t"):
                v = now.strftime("%Y-%m-%dT%H:%M:%S.000Z")
            elif k == "start":
                v = (now - timedelta(days=90)).strftime("%Y-%m-%d")
            else:  # end / date
                v = now.strftime("%Y-%m-%d")
        out.append([k, v])
    return out


async def fetch_one(client: httpx.AsyncClient, sem: asyncio.Semaphore, base: str, entry: dict,
                    out_dir: Path) -> tuple[str, str, str | None, bool]:
    """返回 (path, canonical_query, 失败原因或 None, 是否被拒收)。"""
    path, cq, rel = snapshot_key(entry["path"], entry.get("params") or [])
    reason = is_denied(path, cq)
    if reason:
        return path, cq, reason, True
    # 文件名按字面 @snapshot 计算（前端未命中时也换成 @snapshot），请求后端时换成真实时间
    real_cq = canonicalize(resolve_placeholders(entry.get("params") or []))
    url = f"{base.rstrip('/')}{path}" + (f"?{real_cq}" if real_cq else "")
    async with sem:
        try:
            async with client.stream("GET", url) as r:
                if r.status_code != 200:
                    return path, cq, f"HTTP {r.status_code}", False
                ctype = r.headers.get("content-type", "")
                if "json" not in ctype:
                    return path, cq, f"non-JSON ({ctype or 'unknown'})", False
                chunks: list[bytes] = []
                size = 0
                async for chunk in r.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_BODY:
                        return path, cq, f"response > {MAX_BODY // 1024 // 1024} MB", False
                    chunks.append(chunk)
        except httpx.HTTPError as exc:
            return path, cq, f"{type(exc).__name__}", False
    body = b"".join(chunks)
    try:
        json.loads(body)
    except ValueError:
        return path, cq, "invalid JSON body", False
    # rel 形如 demo-data/news/...；--out 指向的就是 demo-data 目录本身，去掉前缀再拼，避免 demo-data/demo-data
    target = out_dir / rel.split("/", 1)[1]
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(body)
    return path, cq, None, False


async def run_snapshot(base: str, manifest: str | Path, out: str | Path) -> dict:
    entries = load_manifest(manifest)
    out_dir = Path(out)
    sem = asyncio.Semaphore(CONCURRENCY)
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=False) as client:
        results = await asyncio.gather(*[fetch_one(client, sem, base, e, out_dir) for e in entries])
    meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "ok": sum(1 for r in results if r[2] is None),
        "failed": [{"path": r[0], "canonical_query": r[1], "reason": r[2]} for r in results if r[2] and not r[3]],
        "excluded": [{"path": r[0], "canonical_query": r[1], "reason": r[2]} for r in results if r[2] and r[3]],
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "_meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return meta


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description="演示版快照生成")
    ap.add_argument("--base", required=True, help="后端 API 根，如 http://127.0.0.1:8000/api/v1")
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--out", required=True)
    return ap.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    try:
        meta = asyncio.run(run_snapshot(args.base, args.manifest, args.out))
    except (OSError, ValueError) as exc:
        print(f"snapshot: {exc}", file=sys.stderr)
        return 2
    print(f"ok={meta['ok']} failed={len(meta['failed'])} excluded={len(meta['excluded'])} -> {args.out}")
    for f in meta["failed"]:
        print(f"  FAILED  {f['path']}?{f['canonical_query']}  {f['reason']}")
    for x in meta["excluded"]:
        print(f"  EXCLUDED {x['path']}  {x['reason']}")
    return 1 if meta["ok"] == 0 and meta["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
