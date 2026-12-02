"""把前端录制模式导出的请求（window.__ggipDemoExport()）规范化后并入快照清单。

规范化规则与前端 frontend/src/demo/key.ts 的 DEMO_VOLATILE_KEYS / DEMO_PARAM_ALIASES 保持一致：
- 去掉易变参数（时间戳、日期区间、视野、坐标）；
- 有替身参数的 path（如 /aircraft/live）一律换成替身参数。
用法：python scripts/demo/merge_recorded.py recorded.json [--manifest scripts/demo/manifest.json]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

VOLATILE_KEYS = {"at", "t", "time", "date", "start", "end", "bbox", "lat", "lon", "offset"}
PARAM_ALIASES = {"/aircraft/live": [["bbox", "-180,-90,180,90"], ["limit", "3000"]]}
# 时间参数必填的接口：存成字面 @snapshot（snapshot.py 请求时换成真实时间），与前端 DEMO_SNAPSHOT_PARAMS 一致
SNAPSHOT_PARAMS = {
    "/space/solar-system/positions": ["at"],
    "/space/solar-system/orbits": ["at"],
    "/space/solar-system/spacecraft-positions": ["at"],
    "/economy/fx/history": ["start", "end"],
}


def normalize(path: str, params: list[list[str]]) -> tuple[str, list[list[str]]]:
    p = "/" + path.strip("/")
    if p in PARAM_ALIASES:
        return p, [list(x) for x in PARAM_ALIASES[p]]
    keep = SNAPSHOT_PARAMS.get(p, [])
    kept = [[k, "@snapshot" if k in keep else v] for k, v in params
            if (k not in VOLATILE_KEYS or k in keep) and v != ""]
    return p, sorted(kept)


def merge(manifest: dict, recorded: list[dict]) -> tuple[dict, int]:
    entries = manifest.setdefault("entries", [])
    seen = {(e["path"], json.dumps(sorted(e.get("params", [])))) for e in entries}
    import snapshot as snap  # 同目录；拒收清单只维护一份

    added = 0
    for r in recorded:
        path, params = normalize(r["path"], r.get("params", []))
        if snap.is_denied(path, snap.canonicalize(params)):
            continue
        sig = (path, json.dumps(params))
        if sig in seen:
            continue
        seen.add(sig)
        entries.append({"path": path, "params": params, "note": "前端录制模式采集"})
        added += 1
    return manifest, added


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("recorded")
    ap.add_argument("--manifest", default=str(Path(__file__).with_name("manifest.json")))
    a = ap.parse_args(argv)
    manifest = json.loads(Path(a.manifest).read_text(encoding="utf-8"))
    recorded = json.loads(Path(a.recorded).read_text(encoding="utf-8"))
    manifest, added = merge(manifest, recorded)
    Path(a.manifest).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"added {added}, total {len(manifest['entries'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
