"""下载 NASA Eyes on the Solar System 公开静态资产里的航天器 glTF 模型（含 .bin 与贴图）。

来源：https://eyes.nasa.gov/assets/static/models/<sc_xxx>/<name>.gltf （NASA/JPL-Caltech，VTAD 团队制作）。
本项目为个人非商用项目；页面与数据源页注明 "Courtesy NASA/JPL-Caltech"。

用法：backend/.venv/Scripts/python.exe backend/scripts/fetch_eyes_models.py
输出：frontend/public/solar/models/eyes/<sc_xxx>/...（中间产物，保留原相对路径）；随后用 gltf-transform optimize
      压成 Draco glb 到 frontend/public/solar/models/<name>.glb，再删除 eyes/ 目录（贴图需先缩到 1024 px）。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import quote

import httpx

BASE = "https://eyes.nasa.gov/assets/static/models/"
OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "solar" / "models" / "eyes"
HEADERS = {"User-Agent": "GGIP/1.0 personal-project model fetch"}

MODELS = {
    "sc_new_horizons": "new_horizons.gltf",
    "sc_psyche": "psyche.gltf",
    "sc_lucy": "lucy.gltf",
    "sc_juice": "juice.gltf",
    "sc_europa_clipper": "europa_clipper.gltf",
    "sc_juno": "Juno.gltf",
    "sc_roman_space_telescope": "roman.gltf",
}


def fetch(client: httpx.Client, folder: str, rel: str) -> bytes:
    url = BASE + folder + "/" + quote(rel)
    r = client.get(url)
    r.raise_for_status()
    target = OUT / folder / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(r.content)
    return r.content


def main() -> None:
    only = set(sys.argv[1:])
    with httpx.Client(timeout=120, follow_redirects=True, headers=HEADERS) as client:
        for folder, name in MODELS.items():
            if only and folder not in only:
                continue
            gltf = json.loads(fetch(client, folder, name))
            uris = [b["uri"] for b in gltf.get("buffers", []) if "uri" in b and not b["uri"].startswith("data:")]
            uris += [i["uri"] for i in gltf.get("images", []) if "uri" in i and not i["uri"].startswith("data:")]
            total = 0
            for uri in uris:
                total += len(fetch(client, folder, uri))
            print(folder, name, "files", len(uris) + 1, "bytes", total, "ext", gltf.get("extensionsRequired"))


if __name__ == "__main__":
    main()
