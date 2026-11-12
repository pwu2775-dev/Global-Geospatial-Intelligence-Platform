"""下载 IAU 行星命名表（USGS Gazetteer of Planetary Nomenclature）里月球 / 火星地名，筛出主要地貌，
输出前端叠加层用的紧凑 JSON。

数据来源：USGS Astrogeology《Gazetteer of Planetary Nomenclature》（IAU 命名），经 USGS ArcGIS 公开要素服务取得。
用法：backend/.venv/Scripts/python.exe backend/scripts/build_surface_names.py
输出：frontend/public/solar/surface/{moon,mars}_names.json
      每条 [名称, 类别码, 经度(-180..180), 纬度, 直径km, 中文名或""]
"""
from __future__ import annotations

import json
import sys
import unicodedata
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "solar" / "surface"
SERVICE = "https://services.arcgis.com/V6ZHFr6zdgNZuVG0/ArcGIS/rest/services/{}_nomenclature/FeatureServer/0/query"

# 类别码：m 海/平原/盆地  c 撞击坑  r 山脉山峰  v 峡谷谷地沟槽  t 高地台地  o 其他
KIND_OF = {
    **dict.fromkeys(["mare", "oceanus", "lacus", "sinus", "palus", "planitia", "basin"], "m"),
    **dict.fromkeys(["planum", "terra", "regio", "mensa", "albedo feature", "colles", "collis"], "t"),
    "crater": "c",
    **dict.fromkeys(["mons", "montes", "dorsum", "tholus", "patera", "promontorium", "scopulus"], "r"),
    **dict.fromkeys(["vallis", "chasma", "fossa", "rima", "catena", "rupes", "labyrinthus", "chaos", "cavus", "sulcus"], "v"),
}

# 熟知名称的中文译名（天文学通用译名）。其余只显示 IAU 拉丁 / 英文名。
ZH = {
    "moon": {
        "Mare Tranquillitatis": "静海", "Mare Serenitatis": "澄海", "Mare Imbrium": "雨海", "Mare Crisium": "危海", "Mare Fecunditatis": "丰富海",
        "Mare Nectaris": "酒海", "Mare Nubium": "云海", "Mare Humorum": "湿海", "Mare Frigoris": "冷海", "Mare Vaporum": "汽海", "Mare Cognitum": "知海",
        "Mare Insularum": "岛海", "Mare Orientale": "东海", "Mare Australe": "南海", "Mare Marginis": "边缘海", "Mare Smythii": "史密斯海",
        "Mare Ingenii": "智海", "Mare Moscoviense": "莫斯科海", "Mare Humboldtianum": "洪堡海", "Oceanus Procellarum": "风暴洋",
        "Sinus Iridum": "虹湾", "Sinus Medii": "中央湾", "Sinus Aestuum": "暑湾", "Sinus Roris": "露湾", "Lacus Somniorum": "梦湖", "Lacus Mortis": "死湖",
        "Palus Putredinis": "腐沼", "Palus Somni": "睡沼", "Tycho": "第谷", "Copernicus": "哥白尼", "Kepler": "开普勒", "Aristarchus": "阿利斯塔克",
        "Plato": "柏拉图", "Grimaldi": "格里马尔迪", "Clavius": "克拉维乌斯", "Archimedes": "阿基米德", "Eratosthenes": "埃拉托色尼", "Ptolemaeus": "托勒密",
        "Albategnius": "阿尔巴塔尼", "Alphonsus": "阿方索", "Arzachel": "阿尔扎赫尔", "Langrenus": "朗格伦", "Petavius": "佩塔维乌斯", "Gassendi": "伽桑狄",
        "Schickard": "席卡德", "Bailly": "巴伊", "Hertzsprung": "赫兹普龙", "Apollo": "阿波罗", "Von Kármán": "冯·卡门", "Mendeleev": "门捷列夫",
        "Tsiolkovskiy": "齐奥尔科夫斯基", "Korolev": "科罗廖夫", "Aitken": "艾特肯", "Hipparchus": "喜帕恰斯", "Theophilus": "泰奥菲勒斯", "Posidonius": "波赛多尼奥斯",
        "Montes Apenninus": "亚平宁山脉", "Montes Alpes": "阿尔卑斯山脉", "Montes Caucasus": "高加索山脉", "Montes Carpatus": "喀尔巴阡山脉", "Montes Pyrenaeus": "比利牛斯山脉",
        "Montes Taurus": "金牛山脉", "Montes Jura": "侏罗山脉", "Montes Haemus": "海莫斯山脉", "Montes Rook": "鲁克山脉", "Montes Cordillera": "科迪勒拉山脉",
        "Mons Rümker": "吕姆克山", "Mons Piton": "皮通山", "Mons Hadley": "哈德利山", "Mons Pico": "皮科山", "Vallis Schröteri": "施勒特尔谷", "Vallis Alpes": "阿尔卑斯谷",
        "Rupes Recta": "直壁", "Rupes Altai": "阿尔泰峭壁", "Rima Hadley": "哈德利月溪", "Rima Ariadaeus": "阿里阿迪乌斯月溪", "Oceanus": "洋",
        "South Pole-Aitken Basin": "南极-艾特肯盆地", "Orientale": "东海盆地", "Imbrium": "雨海盆地", "Schrödinger": "薛定谔", "Shackleton": "沙克尔顿", "Cabeus": "卡比厄斯",
        "Gagarin": "加加林", "Hertzsprung": "赫兹普龙", "Fra Mauro": "弗拉·毛罗", "Descartes": "笛卡尔", "Taurus-Littrow": "金牛-利特罗",
    },
    "mars": {
        "Olympus Mons": "奥林帕斯山", "Valles Marineris": "水手谷", "Arsia Mons": "阿尔西亚山", "Pavonis Mons": "孔雀山", "Ascraeus Mons": "阿斯克雷尔斯山",
        "Elysium Mons": "埃律西昂山", "Alba Mons": "阿尔巴山", "Hecates Tholus": "赫卡忒穹丘", "Albor Tholus": "阿尔博穹丘", "Hellas Planitia": "希腊平原",
        "Argyre Planitia": "阿尔吉尔平原", "Isidis Planitia": "伊西迪斯平原", "Utopia Planitia": "乌托邦平原", "Chryse Planitia": "克律塞平原",
        "Acidalia Planitia": "阿西达利亚平原", "Amazonis Planitia": "亚马孙平原", "Arcadia Planitia": "阿卡迪亚平原", "Elysium Planitia": "埃律西昂平原",
        "Syrtis Major Planum": "大瑟提斯高原", "Tharsis": "塔尔西斯", "Arabia Terra": "阿拉伯台地", "Terra Sirenum": "塞壬台地", "Terra Cimmeria": "辛梅里亚台地",
        "Terra Sabaea": "萨巴台地", "Noachis Terra": "诺亚台地", "Meridiani Planum": "子午线高原", "Vastitas Borealis": "北方大平原",
        "Planum Boreum": "北极高原", "Planum Australe": "南极高原", "Gale": "盖尔", "Jezero": "杰泽罗", "Gusev": "古谢夫", "Eberswalde": "埃伯斯瓦尔德",
        "Holden": "霍尔登", "Schiaparelli": "斯基亚帕雷利", "Huygens": "惠更斯", "Lyot": "李奥", "Hale": "黑尔", "Mawrth Vallis": "马沃斯谷",
        "Kasei Valles": "卡塞谷", "Ares Vallis": "战神谷", "Maja Valles": "玛雅谷", "Noctis Labyrinthus": "夜迷宫", "Candor Chasma": "坎多尔深谷",
        "Melas Chasma": "墨拉斯深谷", "Coprates Chasma": "科普拉特斯深谷", "Ius Chasma": "伊乌斯深谷", "Cerberus Fossae": "刻耳柏洛斯堑沟群",
        "Medusae Fossae": "美杜莎堑沟群", "Cydonia Mensae": "赛多尼亚台地", "Hellas": "希腊盆地", "Argyre": "阿尔吉尔盆地", "Isidis": "伊西迪斯盆地",
        "Utopia": "乌托邦盆地", "Tyrrhena Terra": "第勒尼安台地", "Hesperia Planum": "赫斯珀利亚高原", "Lunae Planum": "月亮高原", "Solis Planum": "太阳高原",
        "Sinai Planum": "西奈高原", "Tempe Terra": "坦佩台地", "Xanthe Terra": "克桑忒台地", "Margaritifer Terra": "珍珠台地", "Aeolis Mensae": "伊奥利斯台地",
        "Elysium": "埃律西昂", "Mangala Valles": "曼加拉谷", "Athabasca Valles": "阿萨巴斯卡谷", "Dao Vallis": "道谷", "Nili Fossae": "尼里堑沟群",
        "Phoenicis Lacus": "凤凰湖", "Lacus Solis": "太阳湖", "Tharsis Tholus": "塔尔西斯穹丘", "Ceraunius Tholus": "刻拉乌尼乌斯穹丘",
        "Uranius Mons": "乌拉尼乌斯山", "Apollinaris Mons": "阿波利纳里斯山", "Hadriacus Mons": "哈德里亚卡山", "Tyrrhenus Mons": "第勒努斯山",
        "Korolev": "科罗廖夫", "Galle": "加勒", "Henry": "亨利", "Endeavour": "奋进", "Victoria": "维多利亚", "Endurance": "持久", "Perseverance Valles": "毅力谷",
    },
}

# 各类别按直径保留的下限（km）与总量上限，控制前端数据量与画面拥挤程度。
MIN_DIAMETER = {
    "moon": {"m": 0, "c": 85, "r": 40, "v": 150, "t": 0, "o": 9e9},
    "mars": {"m": 0, "c": 110, "r": 25, "v": 120, "t": 150, "o": 9e9},
}


def norm_type(raw: str | None) -> str:
    """取逗号前第一个词并去掉变音符：'Lacus, lacūs' → 'lacus'。"""
    first = (raw or "").split(",")[0].strip().lower()
    return "".join(ch for ch in unicodedata.normalize("NFKD", first) if not unicodedata.combining(ch))


def wrap_lon(lon: float) -> float:
    return ((lon + 180) % 360) - 180


def fetch_all(client: httpx.Client, body: str) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        r = client.get(SERVICE.format(body.upper()), params={
            "where": "1=1", "outFields": "name,clean_name,diameter,center_lon,center_lat,type,origin,approval",
            "returnGeometry": "false", "resultOffset": offset, "resultRecordCount": 1000, "f": "json",
        })
        r.raise_for_status()
        data = r.json()
        feats = data.get("features", [])
        rows.extend(f["attributes"] for f in feats)
        if not data.get("exceededTransferLimit") and len(feats) < 1000:
            break
        offset += len(feats)
    return rows


def build(body: str, rows: list[dict]) -> list[list]:
    out: list[list] = []
    seen_types: dict[str, int] = {}
    for a in rows:
        t = norm_type(a.get("type"))
        seen_types[t] = seen_types.get(t, 0) + 1
        kind = KIND_OF.get(t, "o")
        diameter = float(a.get("diameter") or 0)
        if diameter < MIN_DIAMETER[body][kind]:
            continue
        if kind == "o":
            continue
        approval = (a.get("approval") or "").lower()
        if approval and "adopted" not in approval and "iau" not in approval and "approved" not in approval:
            continue
        name = (a.get("clean_name") or a.get("name") or "").strip()
        lon, lat = a.get("center_lon"), a.get("center_lat")
        if not name or lon is None or lat is None:
            continue
        out.append([name, kind, round(wrap_lon(float(lon)), 3), round(float(lat), 3), round(diameter, 1), ZH[body].get(name, "")])
    out.sort(key=lambda x: -x[4])
    print(body, "raw", len(rows), "kept", len(out), "types", dict(sorted(seen_types.items(), key=lambda kv: -kv[1])[:20]), file=sys.stderr)
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=90, follow_redirects=True, headers={"User-Agent": "GGIP/1.0 personal-project gazetteer fetch"}) as client:
        for body in ("moon", "mars"):
            names = build(body, fetch_all(client, body))
            (OUT / f"{body}_names.json").write_text(json.dumps(names, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(body, len(names))


if __name__ == "__main__":
    main()
