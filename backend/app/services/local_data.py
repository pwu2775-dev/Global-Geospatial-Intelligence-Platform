"""本地数据集管理：注册表、磁盘位置、meta 读写。

契约见 docs/global-climate-and-typhoon-history-design.md。骨架由主控编写；
下载/构建/进度/更新检查由子代理 A 补全，`local_path` 与 `ensure_dataset` 签名不得改动
(气候服务依赖它们)。
"""

from __future__ import annotations

import json
import asyncio
import csv
from datetime import datetime, timezone
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from app.services.solar_assets import TEXTURES, TEXTURE_BASE_URL, EYES_BASE, EYES_MAPS, eyes_filename, eyes_id
from app.paths import DATA_DIR

LOCAL_DATA_DIR = DATA_DIR / "local"


@dataclass(frozen=True)
class DatasetSpec:
    id: str
    name: str
    group: str            # "typhoon" | "climate" | "base" | "online"
    description: str
    source_name: str
    source_url: str
    license_note: str
    filename: str         # LOCAL_DATA_DIR 下的本地文件名（kind="online" 时不落地，留空）
    approx_download_mb: float
    # "file"   = 可下载到本地的数据集，服务端会优先读盘（见 local_file_or_none），
    #            因此下载它能省掉面板每次重启/缓存过期后重新打上游的开销；
    # "online" = 需要密钥的在线底图资源，只登记来源与密钥依赖，不提供下载
    #            （瓦片是按需取的，不存在"整份下载"这回事）。
    kind: str = "file"
    key_source: str | None = None   # kind="online" 时对应的信源密钥 id，见 key_store.KEY_SOURCES
    mirrors: tuple[str, ...] = ()   # 备用镜像，按序尝试（沿用项目多镜像容错约定，首选的仍是 source_url）


def is_downloadable(item: DatasetSpec) -> bool:
    """该条目是否能下载到本地。online 资源只能看，不能下。"""
    return item.kind == "file"


_IBTRACS = (
    "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/"
    "v04r01/access/csv/ibtracs.since1980.list.v04r01.csv"
)

DATASETS: dict[str, DatasetSpec] = {
    s.id: s
    for s in [
        DatasetSpec(
            "ibtracs", "历史台风库(IBTrACS 1980 至今)", "typhoon",
            "全球热带气旋最佳路径，下载后构建为本地 sqlite 索引，支持检索与地图显示",
            "NOAA NCEI IBTrACS v04r01", _IBTRACS, "公开数据，引用 NOAA NCEI IBTrACS", "ibtracs.sqlite", 144,
        ),
        DatasetSpec(
            "co2", "大气 CO2 全球月均", "climate", "全球海洋表面月均 CO2 浓度(ppm)",
            "NOAA GML", "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_gl.txt", "NOAA 公开数据", "co2.txt", 0.05,
        ),
        DatasetSpec(
            "ch4", "大气 CH4 全球月均", "climate", "全球月均甲烷浓度(ppb)",
            "NOAA GML", "https://gml.noaa.gov/webdata/ccgg/trends/ch4/ch4_mm_gl.txt", "NOAA 公开数据", "ch4.txt", 0.05,
        ),
        DatasetSpec(
            "n2o", "大气 N2O 全球月均", "climate", "全球月均氧化亚氮浓度(ppb)",
            "NOAA GML", "https://gml.noaa.gov/webdata/ccgg/trends/n2o/n2o_mm_gl.txt", "NOAA 公开数据", "n2o.txt", 0.03,
        ),
        DatasetSpec(
            "gistemp", "全球温度距平(GISTEMP)", "climate", "相对 1951-1980 的全球陆海温度距平(℃)",
            "NASA GISS GISTEMP v4", "https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv",
            "NASA 公开数据", "gistemp.csv", 0.02,
        ),
        DatasetSpec(
            "era5_t2", "全球日均 2 米气温(ERA5)", "climate", "1940 年至今全球日均气温，逐年逐日",
            "Climate Reanalyzer / ERA5 (C3S)", "https://climatereanalyzer.org/clim/t2_daily/json/era5_world_t2_day.json",
            "Copernicus C3S ERA5；Climate Reanalyzer 整理", "era5_t2.json", 0.3,
        ),
        DatasetSpec(
            "oisst", "全球日均海表温度(OISST)", "climate", "1981 年至今全球海表温度，逐年逐日",
            "Climate Reanalyzer / NOAA OISST v2.1",
            "https://climatereanalyzer.org/clim/sst_daily/json/oisst2.1_world2_sst_day.json",
            "NOAA OISST；Climate Reanalyzer 整理", "oisst.json", 0.15,
        ),
        DatasetSpec(
            "seaice", "北极海冰范围(日值)", "climate", "1978 年至今北极海冰范围(百万 km2)",
            "NSIDC Sea Ice Index v4.0",
            "https://noaadata.apps.nsidc.org/NOAA/G02135/north/daily/data/N_seaice_extent_daily_v4.0.csv",
            "NSIDC 公开数据", "seaice.csv", 2,
        ),
        DatasetSpec(
            "ocean_heat", "海洋热含量距平", "climate", "全球海洋热含量距平(二手聚合，非官方直连)",
            "global-warming.org 聚合", "https://global-warming.org/api/ocean-warming-api",
            "二手聚合，界面须标注", "ocean_heat.json", 0.01,
        ),
        DatasetSpec(
            "owid_co2", "各国 CO2 排放(OWID)", "climate", "各国历年 CO2 排放与人均排放",
            "Our World in Data", "https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv",
            "CC BY 4.0，引用 Our World in Data", "owid_co2.csv", 0.4,
        ),
        # ── 基础数据 ──────────────────────────────────────────────────────────
        # 这些是各面板/图层会反复向同一上游索取的静态或半静态数据。上游体积在
        # 0.3–3 MB 之间，此前只在 osint.py / humanitarian.py 里做进程内缓存——
        # 后端一重启、TTL 一到期就要重新下载，面板首屏因此变慢。落到本地后
        # 消费方优先读盘（见 local_file_or_none），这几处的等待即消失。
        DatasetSpec(
            "ne-admin0", "国界（Natural Earth 50m）", "base",
            "图层「行政区划参考」的国家边界；不含争议区划分的官方认定，仅作参考底图",
            "Natural Earth（nvkelso/natural-earth-vector）",
            "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_0_countries.geojson",
            "公有领域（Natural Earth 声明为 Public Domain）", "ne_50m_admin_0_countries.geojson", 2.9,
            mirrors=(
                "https://fastly.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_0_countries.geojson",
                "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson",
            ),
        ),
        DatasetSpec(
            "ne-admin1", "一级行政区界线（Natural Earth 50m）", "base",
            "图层「行政区划参考」的省/州级界线",
            "Natural Earth（nvkelso/natural-earth-vector）",
            "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_1_states_provinces.geojson",
            "公有领域（Natural Earth 声明为 Public Domain）", "ne_50m_admin_1_states_provinces.geojson", 2.2,
            mirrors=(
                "https://fastly.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_1_states_provinces.geojson",
                "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson",
            ),
        ),
        DatasetSpec(
            "vatsim-boundaries", "全球空域边界（VATSIM vatspy）", "base",
            "FIR/UIR 等飞行情报区边界；社区维护数据，非各国官方公布的空域划设",
            "VATSIM vatspy-data-project",
            "https://cdn.jsdelivr.net/gh/vatsimnetwork/vatspy-data-project@master/Boundaries.geojson",
            "社区数据集，依 vatspy-data-project 仓库声明", "vatspy-boundaries.geojson", 2.1,
            mirrors=(
                "https://fastly.jsdelivr.net/gh/vatsimnetwork/vatspy-data-project@master/Boundaries.geojson",
                "https://raw.githubusercontent.com/vatsimnetwork/vatspy-data-project/master/Boundaries.geojson",
            ),
        ),
        DatasetSpec(
            "countries-meta", "国家元数据与国名词典（mledoze）", "base",
            "国名/官方名/别名/ISO 代码/质心；供 WHO 标题地名解析与网络情报面板的国家归一",
            "mledoze/countries",
            "https://cdn.jsdelivr.net/gh/mledoze/countries@master/countries.json",
            "Open Database License (ODbL)", "countries.json", 1.3,
            mirrors=("https://fastly.jsdelivr.net/gh/mledoze/countries@master/countries.json",),
        ),
        DatasetSpec(
            "timezone-boundaries", "全球时区区划（简化边界）", "base",
            "图层「时区区划」的多边形；为简化边界，城市级细节与飞地不精确",
            "dejurin/simplified-timezone-boundaries",
            "https://cdn.jsdelivr.net/gh/dejurin/simplified-timezone-boundaries@main/output.geojson",
            "依仓库声明（简化自 timezone-boundary-builder）", "timezone-boundaries.geojson", 0.32,
            mirrors=(
                "https://fastly.jsdelivr.net/gh/dejurin/simplified-timezone-boundaries@main/output.geojson",
                "https://raw.githubusercontent.com/dejurin/simplified-timezone-boundaries/main/output.geojson",
            ),
        ),
        DatasetSpec(
            "osm-export", "OpenStreetMap 区域提取（卢森堡）", "base",
            "Geofabrik 的卢森堡 .osm.pbf 完整提取，供离线渲染/本地分析。"
            "只是全球区域之一，需要更大范围请从 Geofabrik 区域索引自取；"
            "本项目另有「区域数据导出」可按选区导出而不必整份下载",
            "Geofabrik（OpenStreetMap 官方镜像之一）",
            "https://download.geofabrik.de/europe/luxembourg-latest.osm.pbf",
            "Open Database License (ODbL)，须署名 OpenStreetMap 贡献者", "luxembourg-latest.osm.pbf", 45.4,
        ),
        DatasetSpec(
            "unlocode", "全球贸易地点代码表（UN/LOCODE）", "base",
            "联合国欧洲经济委员会发布的港口/机场/公路铁路场站/内陆物流/边境口岸统一代码表，"
            "约 11.6 万条，含坐标、8 位功能码与 IATA 码；供港口与机场的代码关联、检索与定位。"
            "三个 CSV 分片是同一张表按行拆分，zip 内另有 32 MB 的 TTL 与 41 MB 的 XML（本项目不读）",
            "UNECE（联合国欧洲经济委员会）",
            "https://unlocode.unece.org/downloads/unlocode-latest.zip",
            "UNECE 公开发布的代码表；引用与再发布须注明 UNECE 来源", "unlocode-latest.zip", 13.2,
        ),
        DatasetSpec(
            "awc-stations", "全球气象站参考表（NOAA/NWS AWC）", "base",
            "AWC 的全球气象站清单，实测 9,947 站，含站名、国家/州、经纬度与海拔。"
            "METAR 快照本身**没有站名**，这份半静态参考表补上站名，"
            "让「机场实测飞行类别」图层的弹窗能显示站名而不是只有代码",
            "NOAA/NWS Aviation Weather Center",
            "https://aviationweather.gov/data/cache/stations.cache.xml.gz",
            "美国联邦政府作品，公有领域", "awc-stations.xml.gz", 0.36,
        ),
        # EUROCONTROL 的年度 CSV：一次 5–8 MB、130 万行级别，面板每次打开都重新下载
        # 太浪费，落到本地后消费方优先读盘。逐年一份，未下载的年份仍会实时走上游。
        DatasetSpec(
            "eurocontrol-airport-traffic-2026", "欧洲机场每日运行量 2026（EUROCONTROL）", "base",
            "欧洲 377 座机场的**每日**航班量（起飞/到达/合计），覆盖 2026-01-01 至 2026-08-31。"
            "IFR 口径仅 95 座机场提供（其余只有总量），界面须如实分开标注",
            "EUROCONTROL（欧洲航空安全组织）AIU",
            "https://www.eurocontrol.int/performance/data/download/csv/airport_traffic_2026.csv",
            "EUROCONTROL 公开 CSV；使用与再发布须遵其条款并署名", "eurocontrol-airport-traffic-2026.csv", 5.6,
        ),
        DatasetSpec(
            "eurocontrol-airport-traffic-2025", "欧洲机场每日运行量 2025（EUROCONTROL）", "base",
            "同上，2025 全年（130,297 行）",
            "EUROCONTROL（欧洲航空安全组织）AIU",
            "https://www.eurocontrol.int/performance/data/download/csv/airport_traffic_2025.csv",
            "EUROCONTROL 公开 CSV；使用与再发布须遵其条款并署名", "eurocontrol-airport-traffic-2025.csv", 8.3,
        ),
        DatasetSpec(
            "owid-energy", "全球能源数据集（Our World in Data）", "base",
            "各国逐年能源与电力结构，约 2.3 万行 × 130 列：煤/油/气/核/水/风/光/生物质各自的"
            "消费量、发电量、占比与人均，另有电力需求、一次能源消费、单位 GDP 能耗与电力碳强度。"
            "免密钥，用于「能源」面板的全球能源结构与跨国对比（年度口径）",
            "Our World in Data（整理自 Energy Institute 统计评论、Ember 等）",
            # 首选 OWID 自己的对象存储；jsDelivr 对这个 9.2 MB 文件返回 0 字节（实测），故不用它
            "https://nyc3.digitaloceanspaces.com/owid-public/data/energy/owid-energy-data.csv",
            "CC BY 4.0，引用 Our World in Data", "owid-energy-data.csv", 9.2,
            mirrors=(
                "https://files.ourworldindata.org/data/energy/owid-energy-data.csv",
                "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv",
            ),
        ),
        DatasetSpec(
            "wri-power-plants", "全球电厂清单（WRI）", "base",
            "约 3.5 万座电厂的国别、名称、装机容量(MW)、经纬度、燃料类型、投运年份、业主与"
            "估算发电量(GWh)。用于「能源」面板的全球电厂检索与落图；**装机数据截至各电厂"
            "year_of_capacity_data 字段（实测约 2000–2019，非实时）**。免密钥。",
            "World Resources Institute Global Power Plant Database",
            # 该文件 >9 MB，jsDelivr 实测对这类大文件返回 0 字节，故不设镜像、只有 GitHub 单地址
            "https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv",
            "CC BY 4.0，引用 WRI Global Power Plant Database", "wri-power-plants.csv", 11.4,
        ),
        DatasetSpec(
            "ucdp-ged", "武装冲突事件库（UCDP GED）", "base",
            "乌普萨拉大学冲突数据计划（UCDP）的地理事件数据集 v24.1：约 35 万条暴力事件"
            "（1989–2023），每条含冲突类型、冲突方、国家/地区、经纬度、日期与死亡估计（low/high/best）。"
            "用于冲突态势的检索与落图；**死亡数为 UCDP 估计、可能修订；仅收录达死亡阈值的冲突（"
            "state-based/one-sided/non-state 均 ≥25 死亡/年），低于阈值不收录；坐标精度随 where_prec 递减**。"
            "免密钥。",
            "UPPDP（乌普萨拉冲突数据计划）",
            "https://ucdp.uu.se/downloads/ged/ged241-csv.zip",
            "UCDP 免费开放，引用 UCDP/UPPDP", "ged241-csv.zip", 29.9,
        ),
        DatasetSpec(
            "undp-hdi", "人类发展指数 HDI 序列（UNDP HDR）", "base",
            "联合国开发计划署《人类发展报告》综合指数完整时间序列（2025 年报告、1990–2023 年的 HDI，"
            "2010 年起的 IHDI，以及 GNI 人均、预期寿命、在校/受教育年限等分量）。"
            "用于宏观「民生与治理」视图的综合发展指数；**HDI 衡量健康、教育、生活水平三项，"
            "不是民权或自由度评分；数值 0–1，越大越高，不同年份同尺度可直接比较**。免密钥。",
            "UNDP Human Development Reports",
            "https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv",
            "UNDP HDR 公开数据，引用 UNDP Human Development Reports（署名要求见其数据条款）",
            "undp-hdi-composite-indices.csv", 2.0,
        ),
        DatasetSpec(
            "cifp-waypoints", "美国航路航点（FAA CIFP）", "base",
            "美国联邦航空管理局 CIFP 的航路航点（enroute waypoint，约 3.2 万个），下载后"
            "解析 ARINC 424 FAACIFP18 → 生成航点 GeoJSON，供「航空导航设施/航点」图层使用。"
            "**仅覆盖美国（含阿拉斯加/夏威夷）；FAA 5 字符编码；坐标 WGS-84；AIRAC 周期约 28 天更新，"
            "下载 URL 里的日期为当前已知最新周期，FAA 发布新周期后需更新 URL。** 免密钥。",
            "FAA Aeronautical Information Services（CIFP）",
            "https://aeronav.faa.gov/Upload_313-d/cifp/CIFP_261001.zip",
            "美国联邦政府作品，公有领域（Public Domain）",
            "cifp-waypoints.geojson", 9.1,
        ),
        # ── 生物多样性 ────────────────────────────────────────────────────────
        # 分类名录与受威胁物种清单：两者都是免密钥的整份归档（不是 HTML 页面），
        # 直接落到本地后，物种检索/等级查询不必每次重启后再打上游。
        DatasetSpec(
            "gbif-backbone-simple", "全球物种分类树（GBIF Backbone 简化版）", "biology",
            "GBIF 分类 Backbone（当前版本）的简化**制表符分隔文本**（gzip 压缩，扩展名易被误读为 CSV）："
            "一行一个分类单元，含 taxonID、parentID、状态、等级、学名/命名人、属种及高阶分类等字段，"
            "用于物种名匹配与分类树构建；**这是 GBIF 的整合分类观点，不是各国官方名录，"
            "同物异名按 GBIF 规则处理**；解压后体积较大。免密钥。",
            "GBIF Secretariat（Global Biodiversity Information Facility）",
            "https://hosted-datasets.gbif.org/datasets/backbone/current/simple.txt.gz",
            "CC BY 4.0（GBIF Backbone Taxonomy，DOI 10.15468/39omei）；引用 GBIF Secretariat",
            "gbif-backbone-simple.txt.gz", 466.0,
        ),
        DatasetSpec(
            "iucn-redlist-gbif", "IUCN 红色名录物种清单（GBIF 托管）", "biology",
            "IUCN 濒危物种红色名录的 GBIF 托管 Darwin Core Archive：taxon.txt（分类与评估信息）、"
            "distribution.txt（分布国与红色名录等级）、vernacularname.txt（多语言俗名）与 eml.xml（元数据）。"
            "用于濒危等级与分布检索；**这是 GBIF 的清单快照，不是 IUCN 官方空间分布（polygon/point）"
            "批量包，也不含完整评估文本**；免密钥。",
            "IUCN Red List / GBIF Hosted Datasets",
            "https://hosted-datasets.gbif.org/datasets/iucn/iucn-latest.zip",
            "CC BY 4.0（GBIF 数据集许可，DOI 10.15468/0qnb58）；IUCN 原始数据使用须遵其条款",
            "iucn-redlist-gbif.zip", 20.2,
        ),
        # ── 航天 ──────────────────────────────────────────────────────────────
        # 历史发射档案：面板内置一份出厂快照（app/data/space/），在这里下载/更新后
        # 服务层优先读这份本地副本，并按文件 mtime 热切换；删除后自动回退内置快照。
        # 上游提供 ETag/Last-Modified，「检查更新」走标准流程即可判断是否有新发射。
        DatasetSpec(
            "space-launch-archive", "全球历史发射档案（1957 至今）", "space",
            "1957 年斯普特尼克至今的全部轨道/载人亚轨道发射，一行一次，含发射场与工位、"
            "火箭、运营方、任务、轨道、结果、COSPAR 编号及维基/直播链接；供航天面板"
            "「历史档案」按发射场与年代检索。面板已内置出厂快照，本项下载后以本地副本为准"
            "（可检查上游更新并重新下载），删除后自动回退内置快照。低频更新即可。",
            "mcval.org / Zenodo — Launches and the satellites they carried",
            "https://mcval.org/launches/data/launches.csv",
            "CC BY 4.0，引用 McVal / Zenodo；整合 Launch Library 2、CelesTrak SATCAT、"
            "Jonathan McDowell GCAT（CC-BY）与 Wikidata",
            "launch_archive.csv", 1.8,
        ),
        # JPL DE440 行星星历：天文观测工作台「行星天象」的本地计算数据源。
        # NASA/JPL 官方数值星历（公有领域），119MB，skyfield 离线读取——零网络、
        # 免密钥、不受代理波动影响。DE440 是静态归档（发布后不再修订，"检查更新"
        # 通常返回"无更新"属正常）；下载完成后 /space/astro/planets 立即生效，
        # 无需重启；删除时后端会先释放星历句柄再删文件。
        DatasetSpec(
            "ephemeris-de440", "JPL DE440 行星星历（1849–2150）", "space",
            "NASA/JPL 喷气推进实验室的官方行星星历 DE440：太阳系九大天体 + 地月的"
            "高精度位置，供天文观测工作台「行星天象」离线计算视位置/高度方位/相位/"
            "视星等。skyfield 读取，零网络免密钥。**119MB 大文件，NASA 服务器在国外，"
            "首次下载请耐心等待**；文件为静态归档基本不会更新；下载后立即生效，"
            "删除后行星分区回到「星历缺失」提示",
            "NASA/JPL NAIF（Navigation and Ancillary Information Facility）",
            "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440.bsp",
            "美国联邦政府作品，公有领域（Public Domain）；引用 Jet Propulsion Laboratory DE440",
            "de440.bsp", 114.2,
        ),
        # 太阳系工作区 P3/P4 的本地资产：全部由后端从内置事实表/真实缓存生成，
        # 不从 NASA Eyes 站点抓取或再分发其资产。下载 = 重新生成并检查，删除 = 回到内置快照。
        DatasetSpec(
            "solar-catalog", "太阳系目标目录快照", "space",
            "行星、卫星、矮行星、小行星、彗星与任务目录（内置事实表 + NASA/JPL 公开物理参数）。"
            "下载即从内置定义重新生成本地 JSON；缺失时接口自动回退内置快照，断网可用。",
            "GGIP 内置事实表 / NASA Planetary Fact Sheet · JPL SSD",
            "local-generated://solar-catalog", "事实数据：NASA 公有领域；说明文字为本项目编写",
            "solar_catalog.json", 0.1,
        ),
        DatasetSpec(
            "solar-trajectories", "太阳系轨迹本地缓存", "space",
            "DE440 现算的行星轨迹与 JPL Horizons 实际取回的航天器轨迹窗口，按月写盘缓存；"
            "播放期间只在本地插值，不再逐帧打上游。下载 = 检查并整理缓存，删除 = 清空缓存后按需重建。",
            "JPL DE440（本地） / JPL Horizons（按需取回）",
            "local-generated://solar-trajectories", "美国联邦政府作品，公有领域；结果标注为星历或预测",
            "solar_trajectories.json", 0.1,
        ),
        *[
            DatasetSpec(
                eyes_id(body, size), f"NASA Eyes 同源贴图 · {name}", "space",
                "NASA Eyes 六面天体贴图，经本地投影转换供 Cesium 使用；保留原图与来源校验记录。重新进入工作区后生效。",
                "Courtesy NASA/JPL-Caltech", f"{EYES_BASE}maps/{body}/color_{size}_0.{ext}",
                "NASA Images and Media Usage Guidelines；保留 NASA/JPL-Caltech 署名，不暗示背书。",
                f"solar/textures/{eyes_filename(body, size)}", 120 if size == 4096 else 2,
            ) for body, name, size, ext in EYES_MAPS
        ],
        DatasetSpec("solar-eyes-saturn-ring", "NASA Eyes 同源贴图 · 土星环", "space",
                    "NASA Eyes 土星环顶面透明纹理，原始 2048×1 径向条带。",
                    "Courtesy NASA/JPL-Caltech", EYES_BASE + "sprites/saturn_rings_top.png",
                    "NASA Images and Media Usage Guidelines", "solar/textures/nasa_saturn_ring.png", 0.01),
        *[
            DatasetSpec(
                f"solar-texture-{key}", f"太阳系贴图 · {name}", "space",
                "2K 天体可视化贴图；下载后重新进入太阳系生效。作者调色且未测绘区域包含补绘，非实时测绘影像。",
                "Solar System Scope / INOVE", TEXTURE_BASE_URL + remote,
                "CC BY 4.0 · https://www.solarsystemscope.com/textures/ · 保留作者署名",
                f"solar/textures/{filename}", 2,
            ) for key, name, filename, remote in TEXTURES
        ],
        DatasetSpec(
            "solar-assets", "太阳系贴图 / 模型资产清单", "space",
            "记录可选的行星贴图与航天器 glTF 是否就位；缺失项由前端程序化生成，不影响功能。"
            "行星贴图可通过本地数据中的太阳系贴图条目下载；航天器模型可自行放置到"
            " backend/data/local/solar/ 下，下载此条即重新扫描生成清单。",
            "Solar System Scope CC BY 4.0 / NASA 3D Resources（公有领域）",
            "local-generated://solar-assets", "各自遵守原授权；本项目不打包、不分发第三方素材",
            "solar_assets.json", 0.1,
        ),
        # ── 在线底图资源（需密钥，不可下载）──────────────────────────────────
        # 瓦片是按需逐块取用的，不存在"整份下载"这回事；此前把它们登记成可下载
        # 文件，导致 {z}/{x}/{y} 与 <KEY> 占位符被当作普通 URL 请求，必然 404。
        DatasetSpec(
            "maptiler-satellite", "卫星影像 HD（MapTiler）", "online",
            "在线底图「卫星影像 HD」：全球高分辨率影像镶嵌，采集日期随区域不定、"
            "不保证反映近期事件。瓦片由浏览器直连 MapTiler 按需取用，不下载到本地；"
            "需在根 .env 配置 VITE_MAPTILER_API_KEY",
            "MapTiler", "https://www.maptiler.com/cloud/",
            "MapTiler 服务条款（非开源底图，使用前请确认配额与授权）", "", 0,
            kind="online", key_source="maptiler",
        ),
        DatasetSpec(
            "maptiler-terrain", "地形晕渲 HD（MapTiler）", "online",
            "在线底图「地形晕渲 HD」：带地形晕渲的参考底图。瓦片按需取用，不下载到本地；"
            "需在根 .env 配置 VITE_MAPTILER_API_KEY",
            "MapTiler", "https://www.maptiler.com/cloud/",
            "MapTiler 服务条款（非开源底图，使用前请确认配额与授权）", "", 0,
            kind="online", key_source="maptiler",
        ),
    ]
}


def spec(dataset_id: str) -> DatasetSpec:
    try:
        return DATASETS[dataset_id]
    except KeyError as exc:
        raise KeyError(f"未知数据集: {dataset_id}") from exc


def local_path(dataset_id: str) -> Path:
    """数据集在磁盘上的主文件路径(不保证存在)。online 资源不落地，取路径即为误用。"""
    item = spec(dataset_id)
    if not is_downloadable(item):
        raise ValueError(f"'{dataset_id}' 是在线底图资源，不下载到本地，没有本地文件路径")
    return LOCAL_DATA_DIR / item.filename


def local_file_or_none(dataset_id: str) -> Path | None:
    """已下载到本地的数据集文件；没下载过则返回 None。

    与 `ensure_dataset` 的关键区别：这里**绝不触发下载**。消费方（图层/面板）用它
    优先读盘——用户主动下载过就快，没下载过就照旧走上游，不会因为接线而把某个
    面板变成"打开即等待一次大文件下载"。
    """
    try:
        path = local_path(dataset_id)
    except ValueError:
        return None
    return path if path.exists() else None


async def read_local_json(dataset_id: str) -> Any | None:
    """把已下载到本地的数据集按 JSON 读出来；没下载过或读取/解析失败则返回 None。

    供图层/面板做"有本地副本就优先读盘"的接线用。返回 None 表示"当它不存在"，
    调用方应回退到上游——本地文件损坏不该让面板直接空白。
    """
    path = local_file_or_none(dataset_id)
    if path is None:
        return None
    try:
        text = await asyncio.to_thread(path.read_text, "utf-8")
    except OSError:
        return None
    try:
        return json.loads(text)
    except ValueError:
        return None


# 本地 JSON 的原始字节缓存：键为数据集 id，值为 ((mtime_ns, size), 字节 | None)。
# 不缓存解析后的对象——国界这类 GeoJSON 解析成 Python 对象要几十 MB 内存；接口原样返回文件字节即可。
# None 表示文件存在但不是合法 JSON（损坏），在文件变化之前不再重复校验。
_raw_cache: dict[str, tuple[tuple[int, int], bytes | None]] = {}


def _load_valid_json_bytes(path: Path) -> bytes | None:
    try:
        body = path.read_bytes()
        json.loads(body)
    except (OSError, ValueError):
        return None
    return body


async def read_local_json_bytes(dataset_id: str) -> tuple[bytes, str] | None:
    """已下载的 JSON 数据集的原始字节 + ETag；没下载过 / 文件损坏返回 None（调用方回退上游）。

    相比 read_local_json（每次读盘+解析成对象，再由 FastAPI 逐层 jsonable_encoder 重新编码，
    国界 3 MB 实测约 400 ms 且全程占着事件循环），这里只在文件变化时读盘并校验一次，
    之后请求零解析、零编码，配合 ETag 还能让浏览器 304。
    """
    path = local_file_or_none(dataset_id)
    if path is None:
        return None
    try:
        st = path.stat()
    except OSError:
        return None
    key = (st.st_mtime_ns, st.st_size)
    hit = _raw_cache.get(dataset_id)
    if hit is not None and hit[0] == key:
        body = hit[1]
    else:
        body = await asyncio.to_thread(_load_valid_json_bytes, path)
        _raw_cache[dataset_id] = (key, body)
    if body is None:
        return None
    return body, f'"{key[0]:x}-{key[1]:x}"'


def ensure_within_data_dir(path: Path) -> Path:
    """resolve 后断言 path 仍落在 LOCAL_DATA_DIR 内，否则抛 KeyError。

    数据集 id 会拼进文件路径；id 校验白名单（region_data.region_data_type 等）之外，
    这里是第二道防线——将来新增 id 形态时若校验有漏（反斜杠、多级 ..），
    在碰磁盘之前就会被拦住。
    """
    root = LOCAL_DATA_DIR.resolve()
    resolved = path.resolve()
    if root not in resolved.parents:
        raise KeyError(f"数据集路径越出本地数据目录: {path.name}")
    return resolved


def meta_path(dataset_id: str) -> Path:
    path = LOCAL_DATA_DIR / f"{dataset_id}.meta.json"
    # id 直接拼进文件名，resolve 后断言仍在数据目录内兜底（防穿越，见审查报告 1.1）
    return ensure_within_data_dir(path)


def read_meta(dataset_id: str) -> dict | None:
    p = meta_path(dataset_id)
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def write_meta(dataset_id: str, meta: dict) -> None:
    LOCAL_DATA_DIR.mkdir(parents=True, exist_ok=True)
    meta_path(dataset_id).write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


async def ensure_dataset(dataset_id: str) -> Path:
    """确保本地存在该数据集(缺失则下载，带 3 次重试)，返回主文件路径。
    由子代理 A 实现；下载失败且无本地文件时抛 RuntimeError。"""
    target = local_path(dataset_id)
    if target.exists():
        return target
    await asyncio.shield(_active_download(dataset_id) or _schedule_download(dataset_id))
    if not target.exists():
        raise RuntimeError(f"数据集下载失败: {dataset_id}")
    return target


_progress: dict[str, dict] = {}
_tasks: dict[str, asyncio.Task[Path]] = {}


class DatasetDownloadInProgress(RuntimeError):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def err_text(exc: BaseException | None) -> str:
    """异常的可读文本。httpx 的连接类异常 str() 可能为空字符串，直接拼进错误信息
    会让前端只看到"下载失败："而毫无线索，故此处退回类名。"""
    if exc is None:
        return "未知错误"
    return str(exc).strip() or type(exc).__name__


_COUNTABLE_TEXT_SUFFIXES = (".csv", ".txt", ".tsv", ".dat")


def _count_records(path: Path) -> int | None:
    """记录数。**不认识的后缀一律返回 None**，绝不猜。

    此前按"不是 .json 就当 CSV 逐行数"处理，结果 .pbf/.sqlite 这类二进制文件会得出
    毫无意义的行数（二进制里的换行字节数），并被当作真实"记录数"显示给用户。
    """
    suffix = path.suffix.lower()
    if suffix in (".json", ".geojson"):
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if isinstance(value, dict) and isinstance(value.get("features"), list):
            return len(value["features"])   # GeoJSON：要素数才是用户理解的"记录数"
        if isinstance(value, (list, dict)):
            return len(value)
        return 1
    if suffix in _COUNTABLE_TEXT_SUFFIXES:
        try:
            with path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
                return sum(1 for _ in csv.reader(handle))
        except OSError:
            return None
    return None


def _release_file_locks(dataset_id: str) -> None:
    """替换/删除本地文件前释放进程内持有的文件句柄。

    skyfield 的星历内核持有 de440.bsp 的 mmap 句柄，Windows 上不先卸载
    就覆盖或删除不了（WinError 5）。卸载是幂等的，且卸载后首次请求会
    按需重新加载，对业务无感。
    """
    if dataset_id == "ephemeris-de440":
        from app.services import ephemeris
        ephemeris.unload()


_SOLAR_GENERATED = frozenset({"solar-catalog", "solar-trajectories", "solar-assets"})


def _generate_solar_dataset(dataset_id: str, target: Path) -> None:
    """由内置事实表/真实缓存生成本地资产文件，不发任何网络请求。"""
    import json as _json
    from app.services import solar_catalog as sc

    target.parent.mkdir(parents=True, exist_ok=True)
    if dataset_id == "solar-catalog":
        payload = sc.write_catalog()
    elif dataset_id == "solar-assets":
        payload = sc.asset_manifest()
    else:  # solar-trajectories：保留已有真实缓存，只做完整性整理
        payload = sc._read_traj_cache()
    if not target.exists() or dataset_id != "solar-trajectories":
        target.write_text(_json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


async def _fetch(dataset_id: str, raw_target: Path, progress: dict) -> dict:
    """流式下载到 .part 再原子改名；返回响应头里的 etag/last-modified。

    按 source_url → mirrors 顺序尝试（沿用项目既定的多镜像容错约定），
    全部失败才抛异常（由调用方重试）。
    """
    if dataset_id.startswith("solar-eyes-") and dataset_id != "solar-eyes-saturn-ring":
        from app.services.solar_assets import download_eyes_texture
        return await download_eyes_texture(dataset_id, raw_target, progress)
    item = spec(dataset_id)
    part = raw_target.with_suffix(raw_target.suffix + ".part")
    progress.update({"state": "downloading", "phase": "download", "bytes_done": 0, "bytes_total": None,
                     "fraction": None, "message": None, "error": None})
    last_exc: Exception | None = None
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        for url in (item.source_url, *item.mirrors):
            try:
                async with client.stream("GET", url, headers={"User-Agent": "GGIP/1.0"}) as response:
                    response.raise_for_status()
                    total = response.headers.get("content-length")
                    # 换镜像即重置计数，否则前一个镜像的字节数会叠加进来，进度条会跳。
                    progress["bytes_done"] = 0
                    progress["bytes_total"] = int(total) if total and total.isdigit() else None
                    progress["fraction"] = None
                    # 大文件（de440.bsp 119MB 等）逐 chunk 的磁盘写挪线程批量进行：
                    # 同步写在 async 下载循环里会阻塞事件循环（审查报告 3.2）
                    buf: list[bytes] = []
                    buffered = 0

                    def _flush_buf() -> None:
                        nonlocal buffered
                        if buf:
                            handle.write(b"".join(buf))
                            buf.clear()
                            buffered = 0

                    with part.open("wb") as handle:
                        async for chunk in response.aiter_bytes():
                            buf.append(chunk)
                            buffered += len(chunk)
                            progress["bytes_done"] += len(chunk)
                            if progress["bytes_total"]:
                                progress["fraction"] = progress["bytes_done"] / progress["bytes_total"]
                            if buffered >= 8 * 1024 * 1024:
                                await asyncio.to_thread(_flush_buf)
                        await asyncio.to_thread(_flush_buf)
                    headers = {"etag": response.headers.get("etag"),
                               "last_modified": response.headers.get("last-modified")}
                # 替换前必须释放进程内可能持有的文件句柄：大文件下载耗时几分钟，
                # 期间业务请求（如 /space/astro/planets）可能已把星历内核 mmap
                # 重新加载进来，Windows 上被占用的文件无法覆盖（WinError 5）。
                # unload 与 replace 之间没有 await，事件循环内不会被请求插进来。
                _release_file_locks(dataset_id)
                try:
                    part.replace(raw_target)
                except PermissionError as exc:
                    raise OSError(f"目标文件仍被其他进程占用，无法替换 {raw_target.name}") from exc
                return headers
            except (httpx.HTTPError, OSError) as exc:
                part.unlink(missing_ok=True)
                last_exc = exc
                continue
    raise last_exc or RuntimeError(f"所有镜像均不可用: {dataset_id}")


async def _download(dataset_id: str) -> Path:
    """下载(最多 3 次重试，只重试下载本身) → 可选构建 → 写 meta。构建失败不会触发重新下载。"""
    item = spec(dataset_id)
    target = local_path(dataset_id)
    target.parent.mkdir(parents=True, exist_ok=True)
    if dataset_id == "ibtracs":
        raw_target = target.with_suffix(".csv")
    elif dataset_id == "cifp-waypoints":
        # 下载的是 zip，构建产物是 geojson（target）；raw_target 留作临时 zip
        raw_target = target.with_suffix(".zip")
    else:
        raw_target = target
    progress = _progress.setdefault(dataset_id, {})
    progress["id"] = dataset_id

    # 太阳系本地资产：无上游可下载，由后端生成/扫描。沿用「区域数据集下载 = 重新生成」
    # 的既有约定，但完全本地、无网络，失败也不会留下半截文件。
    if dataset_id in _SOLAR_GENERATED:
        progress.update({"state": "building", "phase": "build", "message": "正在生成太阳系本地资产"})
        try:
            await asyncio.to_thread(_generate_solar_dataset, dataset_id, target)
        except Exception as exc:  # noqa: BLE001
            progress.update({"state": "error", "error": f"生成失败: {exc}", "message": None})
            raise RuntimeError(f"生成失败: {dataset_id}") from exc
        meta = {"id": dataset_id, "fetched_at": _now(), "source_url": item.source_url,
                "size_bytes": target.stat().st_size, "etag": None, "last_modified": None,
                "rows": _count_records(target), "built_at": _now()}
        write_meta(dataset_id, meta)
        progress.update({"state": "ready", "phase": None, "fraction": 1.0, "message": None, "error": None})
        return target

    headers: dict | None = None
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            headers = await _fetch(dataset_id, raw_target, progress)
            break
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            await asyncio.sleep(0.8 * (attempt + 1))
    if headers is None:
        progress.update({"state": "error", "phase": None, "error": f"下载失败: {err_text(last_error)}"})
        raise RuntimeError(f"下载失败: {dataset_id}") from last_error

    meta = {"id": dataset_id, "fetched_at": _now(), "source_url": item.source_url,
            "size_bytes": raw_target.stat().st_size, "etag": headers["etag"],
            "last_modified": headers["last_modified"],
            # 5–11MB CSV 的逐行计数是 CPU 活，挪线程（审查报告 3.2）
            "rows": await asyncio.to_thread(_count_records, raw_target)}
    if dataset_id == "ibtracs":
        progress.update({"state": "building", "phase": "build", "message": "正在构建台风索引"})
        try:
            from app.services import ibtracs
            counts = await asyncio.to_thread(ibtracs.build_database, raw_target, target)
        except Exception as exc:  # noqa: BLE001
            progress.update({"state": "error", "error": f"构建失败: {exc}", "message": "构建失败，保留原始 CSV"})
            raise RuntimeError(f"构建失败: {dataset_id}") from exc
        raw_target.unlink(missing_ok=True)
        # 更新检查比较的是上游文件(CSV)的 etag/大小，所以 size 用下载时记录的，不要覆盖成 sqlite 的大小
        meta.update({**counts, "rows": counts["storms"], "built_at": _now(),
                     "source_size_bytes": meta["size_bytes"], "size_bytes": target.stat().st_size})
    if dataset_id == "cifp-waypoints":
        progress.update({"state": "building", "phase": "build", "message": "正在解析 FAA CIFP 航点"})
        try:
            from app.services import cifp_waypoints
            # ~9MB zip 的一次性读入挪线程（审查报告 3.2）
            zip_bytes = await asyncio.to_thread(raw_target.read_bytes)
            waypoints = await asyncio.to_thread(cifp_waypoints.extract_waypoints_from_zip, zip_bytes)
            count = await asyncio.to_thread(cifp_waypoints.write_geojson, waypoints, target)
        except Exception as exc:  # noqa: BLE001
            progress.update({"state": "error", "error": f"构建失败: {exc}", "message": "构建失败，保留原始 zip"})
            raise RuntimeError(f"构建失败: {dataset_id}") from exc
        raw_target.unlink(missing_ok=True)
        meta.update({"rows": count, "built_at": _now(),
                     "source_size_bytes": meta["size_bytes"], "size_bytes": target.stat().st_size})
    write_meta(dataset_id, meta)
    progress.update({"state": "ready", "phase": None, "fraction": 1.0, "message": None, "error": None})
    return target


def require_downloadable(dataset_id: str) -> DatasetSpec:
    """取得该条目并要求它确实可下载；online 资源抛 ValueError（由 API 转成 400）。

    这是"在线底图不该出现在下载流程里"的兜底：即便前端漏了按钮判断，
    后端也不会去请求 {z}/{x}/{y} 这种瓦片模板，更不会把失败伪装成一次下载。
    """
    item = spec(dataset_id)
    if not is_downloadable(item):
        need = item.key_source or "密钥"
        raise ValueError(
            f"「{item.name}」是在线底图资源（需 {need}），由浏览器按需逐块取瓦片，不存在整份下载；"
            "请在「密钥」面板确认密钥已配置后直接在地图上使用"
        )
    return item


def _active_download(dataset_id: str) -> asyncio.Task[Path] | None:
    task = _tasks.get(dataset_id)
    return task if task is not None and not task.done() else None


def _schedule_download(dataset_id: str) -> asyncio.Task[Path]:
    _progress[dataset_id] = {"id": dataset_id, "state": "downloading", "phase": "download", "bytes_done": 0,
                             "bytes_total": None, "fraction": None, "message": None, "error": None}
    task = asyncio.create_task(_download(dataset_id))
    _tasks[dataset_id] = task

    def finish(done: asyncio.Task[Path]) -> None:
        if _tasks.get(dataset_id) is done:
            del _tasks[dataset_id]
        if not done.cancelled():
            done.exception()  # Background callers observe failures through the progress endpoint.

    task.add_done_callback(finish)
    return task


def start_download(dataset_id: str) -> dict:
    require_downloadable(dataset_id)
    if _active_download(dataset_id) is not None:
        return get_dataset_status(dataset_id)
    _schedule_download(dataset_id)
    return {"id": dataset_id, "state": "downloading"}


def get_dataset_status(dataset_id: str) -> dict:
    item = spec(dataset_id)
    current = _progress.get(dataset_id)
    if current:
        return dict(current)
    # online 资源没有本地文件，state 恒为 absent——前端按 kind 区分卡片，不读它的 state
    ready = is_downloadable(item) and local_path(dataset_id).exists()
    return {"id": dataset_id, "state": "ready" if ready else "absent", "phase": None, "bytes_done": 0,
            "bytes_total": None, "fraction": None, "message": None, "error": None}


def _dataset(dataset_id: str) -> dict:
    item, meta, status = spec(dataset_id), read_meta(dataset_id) or {}, get_dataset_status(dataset_id)
    if is_downloadable(item):
        path = local_path(dataset_id)
        exists = path.exists()
        size_bytes = path.stat().st_size if exists else None
    else:
        # 在线底图资源不落地：没有本地文件，也就没有"是否已下载/大小/记录数"可言
        exists, size_bytes = False, None
    records = meta.get("storms") if dataset_id == "ibtracs" else meta.get("rows")
    return {"id": item.id, "name": item.name, "group": item.group, "description": item.description,
            "source_name": item.source_name, "source_url": item.source_url, "license_note": item.license_note,
            "kind": item.kind, "key_source": item.key_source,
            "exists": exists, "size_bytes": size_bytes,
            "fetched_at": meta.get("fetched_at"), "records": records,
            "update_available": meta.get("update_available"), "last_checked_at": meta.get("last_checked_at"),
            "state": status["state"], "approx_download_mb": item.approx_download_mb}


def list_datasets() -> list[dict]:
    return [_dataset(dataset_id) for dataset_id in DATASETS]


def _etag_identity(value: str | None) -> str | None:
    """ETag 归一化后比较：同一份资源在 GET 里可能是弱 ETag（W/"abc"），
    HEAD 里却是强 ETag（"abc"），直接字符串比较会把"没更新"误报成"有更新"。
    mcval.org 的发射档案 CSV 就是这种（Vercel 缓存），故统一去掉 W/ 与引号。"""
    if not value:
        return None
    v = value.strip()
    if v.startswith("W/"):
        v = v[2:].strip()
    return v.strip('"')


async def check_update(dataset_id: str) -> dict:
    item = require_downloadable(dataset_id)
    meta = read_meta(dataset_id) or {}
    if dataset_id in _SOLAR_GENERATED:
        meta.update({"id": dataset_id, "update_available": None,
                     "reason": "本地生成，无上游版本；点击「重新生成」即可刷新", "last_checked_at": _now()})
        write_meta(dataset_id, meta)
        return {"id": dataset_id, "update_available": None,
                "reason": meta["reason"], "checked_at": meta["last_checked_at"]}
    result: bool | None = None
    reason = "本地尚无可比较的版本信息"
    try:
        # 只比对首选地址：镜像之间 ETag 不一定一致，混着比会把"换了个镜像"误报成"上游有更新"
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            response = await client.head(item.source_url, headers={"If-None-Match": meta.get("etag", "")})
        if response.status_code == 304:
            result, reason = False, "ETag 未变化"
        elif response.status_code >= 400:
            reason = f"上游返回 {response.status_code}，无法判断"
        else:
            etag, modified, length = response.headers.get("etag"), response.headers.get("last-modified"), response.headers.get("content-length")
            if meta.get("etag") and etag:
                result = _etag_identity(etag) != _etag_identity(meta["etag"])
                reason = "ETag 比较（已归一化强弱标记）"
            elif meta.get("last_modified") and modified:
                result, reason = modified != meta["last_modified"], "Last-Modified 比较"
            elif (meta.get("source_size_bytes") or meta.get("size_bytes")) is not None and length and length.isdigit():
                result, reason = int(length) != (meta.get("source_size_bytes") or meta["size_bytes"]), "Content-Length 比较"
            else:
                # 分清两种情况，别把"我们还没下载"说成"上游没提供"：
                # 实测 AWC 的 stations.cache.xml.gz 与 EUROCONTROL 的年度 CSV 都带 ETag，
                # 只是本地没有可比对的版本。判据用"是否存在任何可比对的版本信息"，
                # 而不是 meta 是否为空——check_update 自己会写 meta，第二次调用时它已非空。
                comparable = any(meta.get(k) for k in
                                 ("etag", "last_modified", "source_size_bytes", "size_bytes"))
                reason = ("尚未下载到本地，没有可比对的版本" if not comparable
                          else "上游未提供可比较的版本信息")
    except httpx.HTTPError as exc:
        reason = f"上游不可达: {err_text(exc)}"
    meta.update({"id": dataset_id, "update_available": result, "last_checked_at": _now()})
    write_meta(dataset_id, meta)
    return {"id": dataset_id, "update_available": result, "reason": reason, "checked_at": meta["last_checked_at"]}


def delete_dataset(dataset_id: str) -> dict:
    require_downloadable(dataset_id)
    if _active_download(dataset_id) is not None:
        raise DatasetDownloadInProgress("数据集正在下载或构建，请在任务结束后删除")
    before = _dataset(dataset_id)
    _release_file_locks(dataset_id)
    local_path(dataset_id).unlink(missing_ok=True)
    meta_path(dataset_id).unlink(missing_ok=True)
    local_path(dataset_id).with_suffix(".csv").unlink(missing_ok=True)
    _progress.pop(dataset_id, None)
    _raw_cache.pop(dataset_id, None)
    before.update({"exists": False, "size_bytes": None, "fetched_at": None, "records": None, "state": "absent"})
    return before
