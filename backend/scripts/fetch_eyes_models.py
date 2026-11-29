"""下载 NASA Eyes on the Solar System 公开静态资产里的航天器 glTF 模型（含 .bin 与贴图）。

来源：https://eyes.nasa.gov/assets/static/models/<sc_xxx>/<name>.gltf （NASA/JPL-Caltech，VTAD 团队制作）。
模型由 JPL 制作，按 JPL 图像使用政策（https://jpl.nasa.gov/jpl-image-use-policy）可再分发：
页面与数据源页署名 "Courtesy NASA/JPL-Caltech"，不暗示 NASA/JPL 背书。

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
    "sc_iss": "ISS_stationary.gltf", "sc_hubble": "Hubble.gltf", "sc_chandra": "chandra.gltf", "sc_tess": "TESS.gltf",
    "sc_terra": "Terra.gltf", "sc_aqua": "Aqua.gltf", "sc_aura": "Aura.gltf", "sc_landsat_8": "LandSat8.gltf", "sc_landsat_9": "Landsat9.gltf",
    "sc_npp": "NPP.gltf", "sc_noaa_20": "noaa20.gltf", "sc_gpm": "GPM.gltf", "sc_nustar": "nustar.gltf", "sc_ixpe": "ixpe.gltf", "sc_sdo": "sdo.gltf",
    "sc_swot_v2": "swot.gltf", "sc_icesatii": "ICESat2.gltf", "sc_sentinel_6": "Sentinel6.gltf", "sc_nisar": "Nisar.gltf", "sc_spherex": "spherex.gltf",
    "sc_soho": "soho.gltf", "sc_dscovr": "dscovr.gltf", "sc_wind": "wind.gltf", "sc_ace": "ace.gltf", "sc_imap": "imap.gltf", "sc_euclid": "euclid.gltf",
    "sc_lunar_reconnaissance_orbiter": "LRO.gltf", "sc_mars_reconnaissance_orbiter": "MRO.gltf", "sc_maven": "Maven.gltf", "sc_mars_odyssey": "mars_odyssey.gltf",
    "sc_mars_express": "mars_express.gltf", "sc_trace_gas_orbiter": "TGO.gltf", "sc_danuri": "danuri.gltf", "sc_capstone": "capstone.gltf",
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
                try:
                    total += len(fetch(client, folder, uri))
                except httpx.HTTPStatusError as exc:  # 个别贴图在 Eyes 上 403，缺图的材质退化为纯色
                    print("  skip", uri, exc.response.status_code)
            print(folder, name, "files", len(uris) + 1, "bytes", total, "ext", gltf.get("extensionsRequired"))


if __name__ == "__main__":
    main()
