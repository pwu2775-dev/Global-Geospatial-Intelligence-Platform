"""刷新历史发射快照（命令行版；界面入口是「本地数据 → 航天 → 全球历史发射档案」）。

    cd backend
    python -m app.scripts.update_launch_archive

数据源：https://mcval.org/launches/data/launches.csv （CC BY 4.0，
LL2 + CelesTrak + GCAT + Wikidata 整合，约 1.8 MB）。历史数据不追求实时，
需要补近几个月的发射时点页面「下载/更新」或跑本脚本一次即可。

写入的是「本地数据」页面管理的同一份 backend/data/local/launch_archive.csv，
并同步写 .meta.json（含 ETag/Last-Modified，页面的「检查更新」据此比较），
后端按文件 mtime 热加载，无需重启；未下载时面板仍可用仓库内置出厂快照。

下载后校验表头与行数，任何异常都不覆盖现有快照。
"""

from __future__ import annotations

import csv
import io
import json
import os
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

URL = "https://mcval.org/launches/data/launches.csv"
LOCAL_DIR = Path(__file__).resolve().parents[2] / "data" / "local"
DEST = LOCAL_DIR / "launch_archive.csv"
META = LOCAL_DIR / "space-launch-archive.meta.json"
REQUIRED = {"launch_id", "date_utc", "site", "rocket", "outcome", "mission", "wikipedia"}


def main() -> int:
    req = urllib.request.Request(URL, headers={"User-Agent": "GGIP/1.0 (launch archive refresh)"})
    with urllib.request.urlopen(req, timeout=120) as resp:  # noqa: S310 - 固定 HTTPS 源
        raw = resp.read()
        headers = resp.headers
    text = raw.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not REQUIRED.issubset(set(reader.fieldnames)):
        raise ValueError(f"上游 CSV 表头异常: {reader.fieldnames}")
    rows = list(reader)
    if len(rows) < 7000:
        raise ValueError(f"上游 CSV 行数异常（{len(rows)}），拒绝覆盖本地快照")
    dates = sorted(r["date_utc"] for r in rows if r.get("date_utc"))
    LOCAL_DIR.mkdir(parents=True, exist_ok=True)
    tmp = DEST.with_suffix(".csv.tmp")
    tmp.write_text(text, encoding="utf-8", newline="")
    os.replace(tmp, DEST)
    META.write_text(json.dumps({
        "id": "space-launch-archive",
        "fetched_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source_url": URL,
        "size_bytes": DEST.stat().st_size,
        "etag": headers.get("Etag") or headers.get("ETag"),
        "last_modified": headers.get("Last-Modified"),
        "rows": len(rows) + 1,  # 与本地数据页 _count_records 口径一致（含表头）
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"已更新 {DEST}")
    print(f"  {len(rows)} 次发射，{len({r['site'] for r in rows})} 个发射场")
    print(f"  {dates[0]} → {dates[-1]}，文件大小 {DEST.stat().st_size / 1024 / 1024:.2f} MB")
    print("  后端按文件 mtime 热加载，无需重启（CC BY 4.0 署名见 app/services/launch_archive.py）")
    print("  新出现的任务/火箭请再跑一次 python -m app.scripts.build_launch_media 补齐图片索引")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
