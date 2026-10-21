"""MCP 能力目录：让独立 MCP 进程只依赖后端公开的稳定声明。"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone

from fastapi import APIRouter

router = APIRouter(prefix="/mcp", tags=["mcp"])


@dataclass(frozen=True)
class Domain:
    """稳定标识与展示名称分离，避免调用方依赖文案。"""

    id: str
    name_zh: str
    description: str


@dataclass(frozen=True)
class Parameter:
    """参数位置结构化登记，避免调用方从说明文字反推传参方式。"""

    name: str
    type: str
    required: bool
    default: str | int | float | bool | None
    enum: tuple[str, ...] | None
    description: str
    location: str = "query"


@dataclass(frozen=True)
class Layer:
    """唯一目录的只读图层声明，供测试及时发现端点漂移。"""

    id: str
    domain: str
    name_zh: str
    tool: str
    endpoint: str
    method: str
    geometry: str
    params: tuple[Parameter, ...]
    source: str | None
    license: str | None
    refresh_s: int | None
    requires_key: str | None
    max_span_deg: float | None
    typical_count: int | None
    notes: tuple[str, ...]


def _param(name: str, type_: str, required: bool, default: str | int | float | bool | None,
           description: str, enum: tuple[str, ...] | None = None,
           location: str = "query") -> Parameter:
    """用命名字段构造参数，降低长期维护时字段错位的风险。"""

    return Parameter(name=name, type=type_, required=required, default=default,
                     enum=enum, description=description, location=location)


def _layer(*, id: str, domain: str, name_zh: str, tool: str, endpoint: str,
           geometry: str, params: tuple[Parameter, ...] = (), source: str | None = None,
           license: str | None = None, refresh_s: int | None = None,
           requires_key: str | None = None, max_span_deg: float | None = None,
           typical_count: int | None = None, notes: tuple[str, ...] = (),
           method: str = "GET") -> Layer:
    """只接受关键字，防止唯一目录因位置参数错位而静默污染调用方。"""

    return Layer(id=id, domain=domain, name_zh=name_zh, tool=tool, endpoint=endpoint,
                 method=method, geometry=geometry, params=params, source=source,
                 license=license, refresh_s=refresh_s, requires_key=requires_key,
                 max_span_deg=max_span_deg, typical_count=typical_count, notes=notes)


BBOX = _param("bbox", "bbox", True, None, "查询范围，w,s,e,n 十进制度")
LAT = _param("lat", "number", True, None, "纬度")
LON = _param("lon", "number", True, None, "经度")

DOMAINS: tuple[Domain, ...] = (
    Domain(id="infrastructure", name_zh="基础设施", description="海缆、能源、设施、机场和港口等要素"),
    Domain(id="geography", name_zh="地理边界", description="边界、时区、空域与 OSM 三维要素"),
    Domain(id="conflicts", name_zh="冲突态势", description="冲突区、战线与冲突事件"),
    Domain(id="hazards", name_zh="灾害与风险", description="自然灾害、环境、网络与赛博风险"),
    Domain(id="weather", name_zh="气象海洋", description="逐点天气、预报、海洋与空气质量"),
    Domain(id="movement", name_zh="移动目标", description="航空、船舶与交通运行数据"),
    Domain(id="terrain", name_zh="地形地质", description="高程、视域与点位地质信息"),
    Domain(id="routing", name_zh="路径与 OSM", description="路线规划和受限 OSM 查询"),
    Domain(id="places", name_zh="地点检索", description="正向与逆向地理编码"),
    Domain(id="timeseries", name_zh="历史与回放", description="航空器与船舶的近期轨迹和时间快照"),
    Domain(id="simulation", name_zh="推演与模拟", description="灾害、风暴与人员疏散的计算推演及参数目录"),
)

# 字段均来自现有端点；代码没有明确给出的许可、刷新周期和数量保留 None。
LAYERS: tuple[Layer, ...] = (
    _layer(id="osint.cables", domain="infrastructure", name_zh="海底通信电缆", tool="ggip_get_features", endpoint="/osint/cables", geometry="line", source="TeleGeography", refresh_s=86400),
    _layer(id="osint.cable_landings", domain="infrastructure", name_zh="海缆登陆站", tool="ggip_get_features", endpoint="/osint/cable-landings", geometry="point", source="TeleGeography", refresh_s=86400),
    _layer(id="osint.volcanoes", domain="hazards", name_zh="全新世火山", tool="ggip_get_features", endpoint="/osint/volcanoes", geometry="point", source="Smithsonian Global Volcanism Program", refresh_s=86400),
    _layer(id="osint.datacenters", domain="infrastructure", name_zh="超大规模云数据中心区域", tool="ggip_get_features", endpoint="/osint/datacenters", geometry="point", source="人工整理的 AWS/Azure/GCP/Oracle/Alibaba 区域", notes=("为人工整理的主要区域，非完整设施清单",)),
    _layer(id="osint.nuclear", domain="infrastructure", name_zh="核电站", tool="ggip_get_features", endpoint="/osint/nuclear", geometry="point", source="公开资料整理", notes=("仅含主要核电站",)),
    _layer(id="osint.nuclear_military", domain="infrastructure", name_zh="军用与核武相关设施", tool="ggip_get_features", endpoint="/osint/nuclear-military", geometry="point", source="公开资料整理", notes=("仅含主要设施",)),
    _layer(id="osint.launch_sites", domain="infrastructure", name_zh="航天发射场", tool="ggip_get_features", endpoint="/osint/launch-sites", geometry="point", source="公开资料整理"),
    _layer(id="osint.military_bases", domain="infrastructure", name_zh="军事基地", tool="ggip_get_features", endpoint="/osint/military-bases", geometry="point", source="公开资料整理", notes=("仅含主要基地",)),
    _layer(id="osint.power_wind", domain="infrastructure", name_zh="风力发电场", tool="ggip_get_features", endpoint="/osint/power-wind", geometry="point", source="公开资料"),
    _layer(id="osint.power_solar", domain="infrastructure", name_zh="太阳能发电站", tool="ggip_get_features", endpoint="/osint/power-solar", geometry="point", source="公开资料"),
    _layer(id="osint.power_thermal", domain="infrastructure", name_zh="火力发电站", tool="ggip_get_features", endpoint="/osint/power-thermal", geometry="point", source="公开资料"),
    _layer(id="osint.polar_stations", domain="infrastructure", name_zh="极地科考站", tool="ggip_get_features", endpoint="/osint/polar-stations", geometry="point", source="公开资料"),
    _layer(id="osint.radio_telescopes", domain="infrastructure", name_zh="射电望远镜与天线阵", tool="ggip_get_features", endpoint="/osint/radio-telescopes", geometry="point", source="公开资料"),
    _layer(id="osint.observatories", domain="infrastructure", name_zh="天文台与光学望远镜", tool="ggip_get_features", endpoint="/osint/observatories", geometry="point", source="公开资料"),
    _layer(id="osint.oil_fields", domain="infrastructure", name_zh="油田", tool="ggip_get_features", endpoint="/osint/oil-fields", geometry="point", source="公开资料", notes=("仅含主要油田",)),
    _layer(id="osint.offshore_platforms", domain="infrastructure", name_zh="海上油气平台与钻井", tool="ggip_get_features", endpoint="/osint/offshore-platforms", geometry="point", source="公开资料"),
    _layer(id="osint.special_facilities", domain="infrastructure", name_zh="特殊战略设施", tool="ggip_get_features", endpoint="/osint/special-facilities", geometry="point", source="公开资料"),
    _layer(id="osint.population", domain="infrastructure", name_zh="主要城市人口", tool="ggip_get_features", endpoint="/osint/population", geometry="point", source="公开资料", notes=("仅含主要城市，用于人口密度热力图",)),
    _layer(id="places.airports", domain="infrastructure", name_zh="全球机场", tool="ggip_get_features", endpoint="/places/airports", geometry="point", params=(_param("tier", "enum", False, "full", "机场数据层级", ("major", "full")),), source="OurAirports", refresh_s=604800, typical_count=70000),
    _layer(id="places.ports", domain="infrastructure", name_zh="全球港口", tool="ggip_get_features", endpoint="/places/ports", geometry="point", source="NGA World Port Index Pub 150", license="public domain", refresh_s=2592000, typical_count=3800),
    _layer(id="places.pois", domain="infrastructure", name_zh="周边兴趣点", tool="ggip_get_features", endpoint="/places/pois", geometry="point", params=(LAT, LON, _param("radius", "number", False, 10000, "搜索半径（米）"), _param("category", "string", False, None, "类别过滤"), _param("limit", "integer", False, 100, "返回上限")), notes=("数据来自平台数据库",)),
    _layer(id="places.infrastructure", domain="infrastructure", name_zh="周边基础设施", tool="ggip_get_features", endpoint="/places/infrastructure", geometry="point", params=(LAT, LON, _param("radius", "number", False, 50000, "搜索半径（米）"), _param("facility_type", "string", False, None, "设施类型过滤"), _param("limit", "integer", False, 50, "返回上限")), notes=("数据来自平台数据库",)),
    _layer(id="places.infrastructure_all", domain="infrastructure", name_zh="全部已种子化基础设施", tool="ggip_get_features", endpoint="/places/infrastructure/all", geometry="point", params=(_param("facility_type", "string", False, None, "设施类型过滤"), _param("limit", "integer", False, 500, "返回上限")), source="平台已种子化设施", typical_count=1000),
    _layer(id="osint.chokepoints", domain="infrastructure", name_zh="海运战略要冲", tool="ggip_get_features", endpoint="/osint/chokepoints", geometry="point", source="公开资料", typical_count=10, notes=("要冲位置为静态参照，实时船舶数由前端 AIS 叠加",)),
    _layer(id="osint.boundaries", domain="geography", name_zh="行政区划边界", tool="ggip_get_features", endpoint="/osint/boundaries", geometry="polygon", params=(_param("level", "integer", False, 0, "0 为国界，1 为一级行政区"),), source="Natural Earth 50m", license="public domain", refresh_s=604800),
    _layer(id="osint.disputed_boundaries", domain="geography", name_zh="争议边界", tool="ggip_get_features", endpoint="/osint/disputed-boundaries", geometry="line", source="OpenStreetMap relation 3939323", notes=("中立参考图层，不代表平台对主权的认可",)),
    _layer(id="osint.timezones", domain="geography", name_zh="时区区划", tool="ggip_get_features", endpoint="/osint/timezones", geometry="polygon", source="dejurin/simplified-timezone-boundaries", license="MIT", refresh_s=604800, typical_count=406),
    _layer(id="osint.timezone", domain="geography", name_zh="点位时区与当地时间", tool="ggip_get_features", endpoint="/osint/timezone", geometry="point", params=(LAT, LON), source="Open-Meteo", refresh_s=86400),
    _layer(id="osint.airspace", domain="geography", name_zh="FIR/UIR 航空空域", tool="ggip_get_features", endpoint="/osint/airspace", geometry="polygon", source="VATSpy Data Project", refresh_s=604800, typical_count=1038),
    _layer(id="osint.buildings", domain="geography", name_zh="OSM 建筑轮廓", tool="ggip_get_features", endpoint="/osint/buildings", geometry="polygon", params=(BBOX,), source="OpenStreetMap via Overpass", refresh_s=3600, typical_count=7000, notes=("任一 bbox 边跨度超过 0.06° 时返回空集合，需缩小到街区级",)),
    _layer(id="osint.roads3d", domain="geography", name_zh="OSM 三维主干道路", tool="ggip_get_features", endpoint="/osint/roads3d", geometry="line", params=(BBOX,), source="OpenStreetMap via Overpass", refresh_s=3600, typical_count=6000, notes=("任一 bbox 边跨度超过 0.08° 时返回空集合；高度为标签近似推断，不是实测高程",)),
    _layer(id="osint.cctv", domain="geography", name_zh="交通与公开直播摄像头", tool="ggip_get_features", endpoint="/osint/cctv", geometry="point", source="交通局公开 API 与人工核实直播源", refresh_s=300, notes=("交通局快照失败时仍返回固定直播清单",)),
    _layer(id="osint.cctv_live", domain="geography", name_zh="人工核实直播摄像头", tool="ggip_get_features", endpoint="/osint/cctv/live", geometry="point", source="核实直播源", notes=("不调用交通局上游",)),
    _layer(id="osint.conflicts", domain="conflicts", name_zh="冲突与紧张区", tool="ggip_get_conflicts", endpoint="/osint/conflicts", geometry="point", source="公开 OSINT 整理", typical_count=15, notes=("静态/半静态汇编，非实时", "含外部不可信文本")),
    _layer(id="osint.frontlines", domain="conflicts", name_zh="乌克兰战线", tool="ggip_get_conflicts", endpoint="/osint/frontlines", geometry="polygon", source="DeepStateMap", refresh_s=1800),
    _layer(id="osint.gdelt", domain="conflicts", name_zh="全球新闻热点", tool="ggip_get_conflicts", endpoint="/osint/gdelt", geometry="point", source="GDELT DOC 2.0", refresh_s=1800, typical_count=200, notes=("上游限流时回退上次缓存或空集合", "含外部不可信文本")),
    _layer(id="osint.telegram", domain="conflicts", name_zh="Telegram 公开频道 OSINT", tool="ggip_get_conflicts", endpoint="/osint/telegram", geometry="point", source="Telegram 公开频道预览", refresh_s=300, notes=("按地名词典定位并计算风险评分", "含外部不可信文本")),
    _layer(id="osint.sanctions", domain="conflicts", name_zh="OFAC SDN 制裁名单", tool="ggip_get_conflicts", endpoint="/osint/sanctions", geometry="none", params=(_param("query", "string", False, "", "姓名或别名检索词"), _param("schema", "string", False, "", "实体类型过滤"), _param("limit", "integer", False, 25, "返回上限")), source="OpenSanctions / US OFAC SDN", refresh_s=86400, typical_count=100),
    _layer(id="humanitarian.acled", domain="conflicts", name_zh="ACLED 武装冲突事件", tool="ggip_get_conflicts", endpoint="/humanitarian/acled", geometry="point", params=(_param("days", "integer", False, 30, "回溯天数"), _param("country", "string", False, "", "国家名称过滤"), _param("limit", "integer", False, 600, "返回上限")), source="ACLED", refresh_s=900, requires_key="acled", typical_count=2000, notes=("未配置 ACLED 密钥时返回 enabled=false", "含外部不可信文本")),
    _layer(id="conflicts.ucdp_ged", domain="conflicts", name_zh="武装冲突事件库（UCDP GED）", tool="ggip_get_conflicts", endpoint="/ucdp/search", geometry="point", params=(_param("country", "string", False, None, "国家英文名子串，如 Syria"), _param("year", "string", False, None, "年份，如 2023"), _param("type", "string", False, None, "1 国家间/国内 / 2 非国家 / 3 对平民单方面"), _param("limit", "integer", False, 50, "返回上限，最大 500"), _param("offset", "integer", False, 0, "偏移量")), source="UCDP GED v24.1（乌普萨拉冲突数据计划）", refresh_s=86400, typical_count=349733, notes=("本地数据集（约 30MB zip），需先在「本地数据」下载", "仅收录达死亡阈值的冲突（≥25 死亡/年），低于阈值不收录", "死亡数为 UCDP 估计可能修订；坐标随 where_prec 递减精度", "覆盖 1989–2023")),
    _layer(id="osint.earthquakes", domain="hazards", name_zh="地震", tool="ggip_get_hazards", endpoint="/osint/earthquakes", geometry="point", params=(_param("period", "enum", False, "day", "时间范围", ("hour", "day", "week", "month")), _param("min_mag", "number", False, 2.5, "最小震级")), source="USGS", refresh_s=300),
    _layer(id="osint.disasters", domain="hazards", name_zh="GDACS 灾害预警", tool="ggip_get_hazards", endpoint="/osint/disasters", geometry="none", source="GDACS", refresh_s=600),
    _layer(id="osint.eonet", domain="hazards", name_zh="NASA 开放自然事件", tool="ggip_get_hazards", endpoint="/osint/eonet", geometry="point", source="NASA EONET v3", refresh_s=900, typical_count=300),
    _layer(id="osint.firms", domain="hazards", name_zh="NASA FIRMS 活动火点", tool="ggip_get_hazards", endpoint="/osint/firms", geometry="point", params=(_param("west", "number", False, -180, "西经"), _param("south", "number", False, -60, "南纬"), _param("east", "number", False, 180, "东经"), _param("north", "number", False, 75, "北纬"), _param("day", "integer", False, 1, "回溯天数")), source="NASA FIRMS VIIRS_SNPP_NRT", refresh_s=300, requires_key="firms"),
    _layer(id="osint.cyclones", domain="hazards", name_zh="热带气旋路径与预报锥", tool="ggip_get_hazards", endpoint="/osint/cyclones", geometry="none", source="GDACS", refresh_s=900, typical_count=25),
    _layer(id="osint.cyclones_list", domain="hazards", name_zh="活跃热带气旋摘要", tool="ggip_get_hazards", endpoint="/osint/cyclones/list", geometry="none", source="GDACS", refresh_s=900, typical_count=30),
    _layer(id="osint.weather_alerts", domain="hazards", name_zh="美国活跃天气预警", tool="ggip_get_hazards", endpoint="/osint/weather-alerts", geometry="polygon", source="美国国家气象局 NWS", refresh_s=300, notes=("仅覆盖美国",)),
    _layer(id="osint.aurora", domain="hazards", name_zh="极光带预报", tool="ggip_get_hazards", endpoint="/osint/aurora", geometry="point", source="NOAA SWPC OVATION", refresh_s=300),
    _layer(id="osint.air_quality", domain="hazards", name_zh="主要城市空气质量", tool="ggip_get_hazards", endpoint="/osint/air-quality", geometry="point", source="Open-Meteo Air Quality", refresh_s=1800, notes=("只覆盖内置的主要城市",)),
    _layer(id="osint.internet_outages", domain="hazards", name_zh="互联网中断", tool="ggip_get_hazards", endpoint="/osint/internet-outages", geometry="point", source="IODA (Georgia Tech)", refresh_s=300, typical_count=200),
    _layer(id="osint.cyber_threats", domain="hazards", name_zh="活跃僵尸网络 C2", tool="ggip_get_hazards", endpoint="/osint/cyber-threats", geometry="point", source="abuse.ch Feodo Tracker + ip-api", refresh_s=3600, typical_count=100),
    _layer(id="osint.ooni_countries", domain="hazards", name_zh="OONI 国家级网络测量", tool="ggip_get_hazards", endpoint="/osint/ooni/countries", geometry="none", params=(_param("window", "enum", False, "7d", "统计时间窗", ("24h", "7d", "30d")), _param("category", "enum", False, "web", "测量类别", ("web", "im", "circumvention"))), source="OONI", notes=("异常不等于平台自行确认的封锁",)),
    _layer(id="osint.ooni_country", domain="hazards", name_zh="OONI 单国网络测量", tool="ggip_get_hazards", endpoint="/osint/ooni/country/{cc}", geometry="none", params=(_param("cc", "string", True, None, "ISO alpha-2 国家代码", location="path"), _param("window", "enum", False, "7d", "统计时间窗", ("24h", "7d", "30d")), _param("category", "enum", False, "web", "测量类别", ("web", "im", "circumvention"))), source="OONI"),
    _layer(id="humanitarian.reliefweb", domain="hazards", name_zh="ReliefWeb 人道主义危机", tool="ggip_get_hazards", endpoint="/humanitarian/reliefweb", geometry="point", params=(_param("status", "string", False, "alert,ongoing", "状态，逗号分隔"), _param("limit", "integer", False, 200, "返回上限")), source="ReliefWeb (UN OCHA)", refresh_s=1800, requires_key="reliefweb", typical_count=500, notes=("未配置 ReliefWeb appname 时返回 enabled=false", "含外部不可信文本")),
    _layer(id="humanitarian.who", domain="hazards", name_zh="WHO 疾病暴发通报", tool="ggip_get_hazards", endpoint="/humanitarian/who", geometry="point", params=(_param("limit", "integer", False, 60, "返回上限"),), source="WHO Disease Outbreak News", refresh_s=3600, typical_count=200, notes=("原始数据无地理字段，按标题中的国名解析坐标", "含外部不可信文本")),
    _layer(id="humanitarian.osm_disaster", domain="hazards", name_zh="OSM 社区灾害标注", tool="ggip_get_hazards", endpoint="/humanitarian/osm-disaster", geometry="none", params=(_param("south", "number", True, None, "南纬"), _param("west", "number", True, None, "西经"), _param("north", "number", True, None, "北纬"), _param("east", "number", True, None, "东经")), source="OSM 社区制图 (Overpass API)", refresh_s=600, max_span_deg=3.0, notes=("空结果表示区域没有社区灾害标注，不是数据源故障", "relation 会汇总为 MultiLineString，不重建闭合面",)),
    _layer(id="osint.radar", domain="hazards", name_zh="全球降水雷达最新帧", tool="ggip_get_hazards", endpoint="/osint/radar", geometry="none", source="RainViewer", refresh_s=120, notes=("仅返回瓦片 host、path 与时间戳，不返回要素集合",)),
    _layer(id="weather.current", domain="weather", name_zh="当前天气", tool="ggip_get_weather", endpoint="/weather/current", geometry="point", params=(LAT, LON), source="数据库或 Open-Meteo", notes=("数据库不可用时回退 Open-Meteo",)),
    _layer(id="weather.forecast", domain="weather", name_zh="天气预报", tool="ggip_get_weather", endpoint="/weather/forecast", geometry="point", params=(LAT, LON, _param("hours", "integer", False, 24, "预报小时数")), source="Open-Meteo"),
    _layer(id="weather.marine", domain="weather", name_zh="海洋环境", tool="ggip_get_weather", endpoint="/weather/marine", geometry="point", params=(LAT, LON), source="Open-Meteo Marine", refresh_s=600, notes=("陆地点返回空数据",)),
    _layer(id="weather.airquality", domain="weather", name_zh="逐点空气质量", tool="ggip_get_weather", endpoint="/weather/airquality", geometry="point", params=(LAT, LON), source="Open-Meteo Air Quality", refresh_s=600),
    _layer(id="weather.location_detail", domain="weather", name_zh="位置气象、水文与地形详情", tool="ggip_get_weather", endpoint="/weather/location-detail", geometry="point", params=(LAT, LON), source="Open-Meteo、GloFAS 与 Macrostrat", refresh_s=900),
    _layer(id="weather.marine_grid", domain="weather", name_zh="海流网格", tool="ggip_get_weather", endpoint="/weather/marine-grid", geometry="grid", params=(BBOX, _param("resolution", "number", False, 2.0, "网格分辨率")), source="Open-Meteo Marine", refresh_s=900, typical_count=144, notes=("端点固定生成 12×12 网格；当前实现未使用 resolution 参数；陆地点返回零向量",)),
    _layer(id="weather.tide_stations", domain="weather", name_zh="潮汐验潮站", tool="ggip_get_weather", endpoint="/weather/tide-stations", geometry="point", source="NOAA CO-OPS", refresh_s=86400, notes=("仅覆盖美国及其领地",)),
    _layer(id="weather.tide", domain="weather", name_zh="验潮站水位与潮汐预报", tool="ggip_get_weather", endpoint="/weather/tide", geometry="none", params=(_param("station", "string", True, None, "NOAA 验潮站编号"),), source="NOAA CO-OPS", notes=("返回最新水位和未来 48 小时高低潮预报",)),
    _layer(id="weather.light_pollution", domain="weather", name_zh="点位光污染", tool="ggip_get_weather", endpoint="/weather/light-pollution", geometry="point", params=(LAT, LON), source="NASA Black Marble 2016", refresh_s=2592000, notes=("夜光估算为调色口径，不是现场测量",)),
    _layer(id="weather.aviation_metar", domain="weather", name_zh="全球机场实测飞行类别", tool="ggip_get_weather", endpoint="/aviation/metar/global", geometry="point", source="NOAA/NWS Aviation Weather Center", refresh_s=600, typical_count=4900, notes=("全量返回，不接受 bbox 过滤——快照本身就是全球口径", "上游未给出飞行类别的站不入要素集合，不要把它读成当地天气良好")),
    _layer(id="weather.aviation_sigmet", domain="weather", name_zh="在效 SIGMET 危险区", tool="ggip_get_weather", endpoint="/aviation/sigmets", geometry="polygon", source="NOAA/NWS Aviation Weather Center", refresh_s=600, typical_count=150, notes=("仅返回有效期内的 SIGMET；已过期的不返回", "SIGMET 由各 FIR 气象当局签发，AWC 只是聚合方", "上游给出的环常未显式闭合，服务端会补上闭合点而不是丢弃")),
    _layer(id="movement.eurocontrol_airport_traffic", domain="movement", name_zh="欧洲机场每日运行量（EUROCONTROL）", tool="ggip_get_movement", endpoint="/eurocontrol/traffic", geometry="none", params=(_param("year", "integer", False, 2026, "年份，2016–2026"), _param("start", "string", False, None, "起始日期 YYYY-MM-DD（闭区间）"), _param("end", "string", False, None, "结束日期 YYYY-MM-DD（闭区间）"), _param("top", "integer", False, 20, "机场排行条数")), source="EUROCONTROL AIU", refresh_s=604800, typical_count=377, notes=("官方统计，非实时；按 EUROCONTROL 发布周期更新", "IFR 口径仅部分机场提供（2026 年 95/377 座），其余只有总量", "IFR 与总量不是同一计量口径、不构成子集关系，不得据此计算占比或差额")),
    _layer(id="places.locode", domain="places", name_zh="UN/LOCODE 地点代码", tool="ggip_geocode", endpoint="/locode/search", geometry="none", params=(_param("q", "string", False, None, "代码 / 名称 / IATA 关键词"), _param("function", "string", False, None, "功能：port/airport/rail/road/inland/border/post/pipeline/unknown"), _param("country", "string", False, None, "ISO 两位国家码"), _param("limit", "integer", False, 50, "返回上限")), source="UNECE UN/LOCODE", refresh_s=604800, notes=("三个筛选条件至少给一个；全空时返回空集合并说明原因", "约 8 成条目带坐标，机场类仅约三分之一带坐标，无坐标条目不能落图", "坐标取自 UN/LOCODE 原表，不是本平台推算")),
    _layer(id="movement.finland_ais", domain="movement", name_zh="芬兰 AIS 实测船位", tool="ggip_get_movement", endpoint="/ships/finland", geometry="point", source="Digitraffic/Fintraffic", refresh_s=60, typical_count=850, notes=("仅芬兰经济区实测船位，非全球", "约每分钟更新；航行状态码已转中文（未知回落到「其他」）")),
    _layer(id="weather.ndbc_buoys", domain="weather", name_zh="NOAA 浮标实测观测", tool="ggip_get_weather", endpoint="/ocean/buoys", geometry="point", params=(_param("types", "string", False, None, "逗号分隔站型：buoy/fixed/dart/oilrig/tao/usv/other"),), source="NOAA NDBC", refresh_s=600, typical_count=1354, notes=("海上现场实测，非模式/再分析数据", "观测约 10 分钟更新一次；缺失字段返回 null，不补 0")),
    _layer(id="weather.argo_floats", domain="weather", name_zh="Argo 海洋剖面浮标", tool="ggip_get_weather", endpoint="/argo/floats", geometry="point", params=(_param("lat", "number", False, None, "中心纬度"), _param("lon", "number", False, None, "中心经度"), _param("radius_km", "number", False, None, "半径(km)"), _param("ocean", "string", False, None, "海盆：Atlantic/Indian/Pacific/Arctic/Southern")), source="Argo Program（经 EMODnet Physics ERDDAP）", refresh_s=3600, typical_count=4400, notes=("浮标仅在上浮阶段约每 10 天回传一次剖面，数据有延迟", "坐标为剖面时刻位置的近似，不是实时船位", "海盆由坐标粗略归类，仅为近似")),
    _layer(id="weather.nwis_streamflow", domain="weather", name_zh="美国实时水文（USGS NWIS）", tool="ggip_get_weather", endpoint="/nwis/current", geometry="point", params=(_param("sites", "string", True, None, "站点号，逗号分隔，最多 10 个"), _param("parameter", "string", False, "00060", "00060 流量 cfs / 00065 水位 ft / 00010 水温 / 00045 降水 / 00400 pH")), source="USGS NWIS", refresh_s=300, typical_count=10, notes=("仅美国，不是全球", "00065 是当地标尺读数非绝对高程", "实时值多为临时数据，后续可能被修订；缺失（结冰等）返回 null 不补 0")),
    _layer(id="geography.gbif_occurrences", domain="geography", name_zh="物种观测记录（GBIF）", tool="ggip_get_features", endpoint="/gbif/search", geometry="point", params=(_param("q", "string", False, None, "学名/俗名关键词"), _param("taxon_key", "integer", False, None, "GBIF 分类单元 key"), _param("country", "string", False, None, "ISO2 国家码"), _param("lat", "number", False, None, "中心纬度"), _param("lon", "number", False, None, "中心经度"), _param("radius_km", "number", False, None, "半径(km)"), _param("limit", "integer", False, 50, "返回上限，最大 300")), source="GBIF", refresh_s=3600, typical_count=50, notes=("开放观测记录聚合库，覆盖有强地理/机构偏差，不代表物种完整分布", "count 可能为 -1（GBIF 未精确计数），不得当成 0", "缺失字段返回 null，不补 0")),
    _layer(id="geography.gbif_redlist", domain="geography", name_zh="IUCN 红色名录等级（经 GBIF 中转）", tool="ggip_get_features", endpoint="/gbif/taxon/{taxon_key}/redlist", geometry="none", params=(_param("taxon_key", "integer", True, None, "GBIF 分类单元 key", location="path"),), source="GBIF（中转 IUCN Red List；官方 API 有反爬，不直连）", refresh_s=86400, typical_count=1, notes=("多数类群未被 IUCN 评估：上游确认无评级记录时 category/code 为 null，缺失≠无危", "评级只对该分类当前接受的 usage 有效，学名可能与查询对象不同")),
    _layer(id="geography.gbif_media", domain="geography", name_zh="物种图片（GBIF 聚合）", tool="ggip_get_features", endpoint="/gbif/taxon/{taxon_key}/media", geometry="none", params=(_param("taxon_key", "integer", True, None, "GBIF 分类单元 key", location="path"), _param("limit", "integer", False, 8, "返回上限，最大 20")), source="GBIF（聚合各发布方 StillImage）", refresh_s=86400, typical_count=8, notes=("只返回可展示的图片（StillImage 且 identifier 为 http(s)）", "license/credit 随条目返回，发布方未标注许可时为 null，如实提示不补写")),
    _layer(id="geography.gbif_facets", domain="geography", name_zh="出现记录分面统计（GBIF）", tool="ggip_get_features", endpoint="/gbif/facets", geometry="none", params=(_param("taxon_key", "integer", True, None, "GBIF 分类单元 key"), _param("facet", "string", False, "country", "country/year/month/basisOfRecord 四选一"), _param("limit", "integer", False, 10, "分面桶数，最大 30")), source="GBIF", refresh_s=3600, typical_count=10, notes=("分面是该查询下出现记录数的聚合，反映采样强度而非物种个体数量", "sample_count（分母样本）可能为 -1（未精确计数）", "分面维度为白名单制，传其它值返回 422")),
    _layer(id="infrastructure.power_plants", domain="infrastructure", name_zh="全球电厂清单（WRI）", tool="ggip_get_features", endpoint="/power/plants", geometry="point", params=(_param("country", "string", False, None, "ISO 3166-1 alpha-3 三字码或国名"), _param("fuel", "string", False, None, "燃料：Coal/Gas/Oil/Hydro/Nuclear/Wind/Solar/Biomass/Waste/Geothermal/Cogeneration/Other"), _param("min_capacity", "number", False, None, "容量下限(MW)"), _param("q", "string", False, None, "电厂名关键字"), _param("limit", "integer", False, 50, "返回上限，最大 200"), _param("offset", "integer", False, 0, "偏移量")), source="WRI Global Power Plant Database · CC BY 4.0", refresh_s=604800, typical_count=34936, notes=("快照库，非实时：装机数据截至各电厂 year_of_capacity_data（实测约 2000–2019）", "容量/投运年份可能缺失，返回 null 不补 0", "全部条目带经纬度，可落图")),
    _layer(id="movement.eurostat_maritime", domain="movement", name_zh="欧洲海运货物统计（Eurostat）", tool="ggip_get_movement", endpoint="/eurostat/maritime-goods", geometry="none", params=(_param("country", "string", False, None, "国家或港口代码 rep_mar，如 DE / BE_0BE001"), _param("direct", "string", False, "TOTAL", "货流方向 IN/OUT/TOTAL")), source="Eurostat（欧盟统计局）", refresh_s=86400, typical_count=29, notes=("官方统计，非实时：海运季度数据滞后约 10 个月、年度约 16 个月", "单位千吨；不传 country 时会命中多条序列（求和含聚合层级，建议显式指定")),
    _layer(id="movement.eurostat_aviation", domain="movement", name_zh="欧洲航空客货统计（Eurostat）", tool="ggip_get_movement", endpoint="/eurostat/aviation", geometry="none", params=(_param("country", "string", True, None, "geo 国家代码，如 DE（必填，否则拉取 50MB 全量）"), _param("kind", "string", False, "passengers", "passengers 旅客 / freight 货运")), source="Eurostat（欧盟统计局）", refresh_s=86400, typical_count=33, notes=("官方统计，非实时；年平均口径（1993 至今）", "kind=passengers 单位旅客、freight 单位吨")),
    _layer(id="movement.unctad_lsci", domain="movement", name_zh="班轮连通性指数 LSCI（UNCTAD）", tool="ggip_get_movement", endpoint="/unctad/lsci", geometry="none", params=(_param("country", "string", False, None, "经济体 UN M49 数字码，如 008（阿尔巴尼亚）；不传返回全部经济体"),), source="UNCTADstat", refresh_s=86400, typical_count=80, notes=("季度连通性指数，基准 2023 Q1 = 100", "是接入全球班轮网络的强度指数，不是货量或实时船位", "国家用 UN M49 数字码而非 ISO 两字母码")),
    _layer(id="geography.gadm_admin", domain="geography", name_zh="全球行政区划边界（GADM）", tool="ggip_get_features", endpoint="/gadm/{iso3}", geometry="polygon", params=(_param("iso3", "string", True, None, "ISO3 国家码，如 CHN", location="path"), _param("level", "integer", False, 0, "层级：0 国界 / 1 省州 / 2 市县 / 3 更低")), source="GADM v4.1", refresh_s=86400, typical_count=46, notes=("边界系统第三方整理，不构成官方领土主张", "各国可用层级不同，小国可能无 level 2/3（上游 404，如实报错）")),
    _layer(id="geography.worldpop_catalog", domain="geography", name_zh="世界人口栅格目录（WorldPop）", tool="ggip_get_features", endpoint="/worldpop/catalog", geometry="none", params=(_param("iso3", "string", True, None, "ISO3 国家码，如 CHN"), _param("subtype", "string", False, "wpgp", "人口子类 alias：wpgp 人口数 / wpgp1km 全球马赛克 / cic 受限人口 等")), source="WorldPop（南安普顿大学）", refresh_s=86400, typical_count=21, notes=("仅提供数据集目录（DOI/许可/下载链接），不提供按经纬度取人口值", "数据是随机森林 dasymetric 模型估算，不是普查登记数")),
    _layer(id="geography.census_population", domain="geography", name_zh="美国人口普查（US Census）", tool="ggip_get_features", endpoint="/census/states", geometry="none", source="US Census Bureau · 2020 十年普查", refresh_s=86400, requires_key="census", typical_count=51, notes=("仅美国；2020 普查 P1_001N 总人口", "需免费 CENSUS_API_KEY，未配置时返回 enabled=false 并说明")),
    _layer(id="weather.openaq_locations", domain="weather", name_zh="OpenAQ 空气质量监测站点", tool="ggip_get_weather", endpoint="/openaq/locations", geometry="point", params=(_param("lat", "number", False, None, "中心纬度（与 lon 成对）"), _param("lon", "number", False, None, "中心经度（与 lat 成对）"), _param("radius", "number", False, None, "半径（米，最大 25000，默认 1000）"), _param("iso", "string", False, None, "ISO 3166-1 alpha-2 国家码（与坐标二选一）"), _param("parameters_id", "integer", False, None, "污染物 id 过滤，如 2=PM2.5"), _param("limit", "integer", False, 20, "返回上限，最大 100")), source="OpenAQ v3", refresh_s=300, requires_key="openaq", typical_count=20, notes=("全球实测站点聚合，覆盖随各站点上报而异；某区域查不到站点≠该处空气达标", "移动站点(isMobile)坐标只是采样瞬间位置，非固定站", "未配置 OPENAQ_API_KEY 时返回 enabled=false 并说明")),
    _layer(id="weather.openaq_location_latest", domain="weather", name_zh="OpenAQ 站点最新实测读数", tool="ggip_get_weather", endpoint="/openaq/locations/{location_id}/latest", geometry="point", params=(_param("location_id", "integer", True, None, "监测站点 id（来自 /openaq/locations）", location="path"), _param("limit", "integer", False, 20, "返回上限，最大 100")), source="OpenAQ v3", refresh_s=300, requires_key="openaq", typical_count=6, notes=("每行一个污染物，已补污染物名与单位", "value 单位随污染物不同（µg/m³、ppb、ppm 等），不同污染物数值不可跨污染物比大小或换算 AQI", "缺失值返回 null（前端显示 —）不写 0；-9999 无数据填充值按缺失处理", "未配置 OPENAQ_API_KEY 时返回 enabled=false 并说明")),
    _layer(id="places.opencage_forward", domain="places", name_zh="OpenCage 正向地理编码", tool="ggip_geocode", endpoint="/opencage/forward", geometry="point", params=(_param("q", "string", True, None, "地名或地址，如 Berlin 或 北京市朝阳区"), _param("limit", "integer", False, 10, "返回上限，最大 50"), _param("language", "string", False, None, "结果语言，如 zh / en"), _param("countrycode", "string", False, None, "ISO2 国家码限制，逗号分隔")), source="OpenCage Geocoding（数据来自 OSM 等贡献者）", refresh_s=86400, requires_key="opencage", typical_count=10, notes=("第三方地理编码，地址与边界来自 OSM 等贡献者，不构成官方领土主张", "confidence 是置信度(0~10)非精度米数", "无结果（total_results=0）与上游失败是两回事", "需免费 OPENCAGE_API_KEY（2500 次/天），未配置时返回 enabled=false", "需按 OpenCage attribution guide 署名 OSM 贡献者")),
    _layer(id="places.opencage_reverse", domain="places", name_zh="OpenCage 反向地理编码", tool="ggip_geocode", endpoint="/opencage/reverse", geometry="point", params=(_param("lat", "number", True, None, "纬度"), _param("lon", "number", True, None, "经度"), _param("limit", "integer", False, 5, "返回上限，最大 50"), _param("language", "string", False, None, "结果语言，如 zh / en")), source="OpenCage Geocoding（数据来自 OSM 等贡献者）", refresh_s=86400, requires_key="opencage", typical_count=5, notes=("第三方地理编码，地址与边界来自 OSM 等贡献者，不构成官方领土主张", "confidence 是置信度(0~10)非精度米数", "无结果（total_results=0）与上游失败是两回事", "需免费 OPENCAGE_API_KEY（2500 次/天），未配置时返回 enabled=false", "需按 OpenCage attribution guide 署名 OSM 贡献者")),
    _layer(id="places.geonames_search", domain="places", name_zh="GeoNames 地名搜索", tool="ggip_geocode", endpoint="/geonames/search", geometry="point", params=(_param("q", "string", True, None, "地名关键词"), _param("country", "string", False, None, "ISO 两位国家码"), _param("featureClass", "string", False, None, "要素类别 A/H/L/P/R/S/T/U/V"), _param("limit", "integer", False, 10, "返回上限，最大 20"), _param("startRow", "integer", False, 0, "分页偏移")), source="GeoNames", refresh_s=21600, requires_key="geonames", typical_count=10, notes=("地名 gazetteer，与 Nominatim/OpenCage 独立", "人口/坐标为 GeoNames 参考记录，不是普查或官方边界", "用户名限额每日 10,000、每小时 1,000 credits；CC BY 4.0 署名 GeoNames")),
    _layer(id="places.geonames_nearby", domain="places", name_zh="GeoNames 附近居民点", tool="ggip_geocode", endpoint="/geonames/nearby", geometry="point", params=(LAT, LON, _param("radius_km", "number", False, 10, "搜索半径，最大 50 km"), _param("limit", "integer", False, 10, "返回上限，最大 20")), source="GeoNames", refresh_s=21600, requires_key="geonames", typical_count=10, notes=("仅检索 GeoNames cities1000 聚居地分类", "此附近地点请求每次消耗 3 credits", "参考地名，不替代官方行政区划")),
    _layer(id="places.geonames_feature", domain="places", name_zh="GeoNames 地名详情", tool="ggip_geocode", endpoint="/geonames/features/{geoname_id}", geometry="point", params=(_param("geoname_id", "integer", True, None, "GeoNames 地名 ID", location="path"),), source="GeoNames", refresh_s=21600, requires_key="geonames", typical_count=1, notes=("人口/海拔/时区仅在上游有记录时显示", "详情每次消耗 1 credit", "CC BY 4.0 署名 GeoNames")),
    _layer(id="movement.unctad_plsci", domain="movement", name_zh="港口连通性指数 PLSCI（UNCTAD）", tool="ggip_get_movement", endpoint="/unctad/plsci", geometry="none", params=(_param("port", "string", False, None, "UNCTAD 港口码，如 AEAJM；不传返回全部港口"),), source="UNCTADstat", refresh_s=86400, typical_count=80, notes=("季度连通性指数，基准 2023 Q1 = 100", "港口代码为 UNCTAD 港码，非 LOCODE/IATA")),
    _layer(id="aircraft.live", domain="movement", name_zh="实时航空器", tool="ggip_get_movement", endpoint="/aircraft/live", geometry="point", params=(_param("bbox", "bbox", False, None, "可选范围，min_lon,min_lat,max_lon,max_lat"), _param("country", "string", False, None, "国家过滤"), _param("limit", "integer", False, 1000, "返回上限"), _param("offset", "integer", False, 0, "偏移量")), source="ADS-B 或 OpenSky 数据库", typical_count=10000, notes=("截断信息只在 X-Total-Matched/X-Truncated 响应头",)),
    _layer(id="ships.live", domain="movement", name_zh="实时船舶", tool="ggip_get_movement", endpoint="/ships/live", geometry="point", params=(_param("bbox", "bbox", False, "-180,-90,180,90", "范围，min_lon,min_lat,max_lon,max_lat"), _param("limit", "integer", False, 3000, "返回上限")), source="AISStream.io", requires_key="aisstream", typical_count=8000),
    _layer(id="osint.mil_aircraft", domain="movement", name_zh="实时公开军用航空器", tool="ggip_get_movement", endpoint="/osint/mil-aircraft", geometry="point", source="adsb.lol /v2/mil", refresh_s=20),
    _layer(id="transport.ports_activity", domain="movement", name_zh="港口船舶活动", tool="ggip_get_movement", endpoint="/transport/ports/activity", geometry="point", source="PortWatch/IMF", refresh_s=43200, typical_count=2065),
    _layer(id="transport.transit_vehicles", domain="movement", name_zh="荷兰公交车辆", tool="ggip_get_movement", endpoint="/transport/transit/vehicles", geometry="point", source="OVapi GTFS-RT", refresh_s=60, notes=("仅覆盖荷兰",)),
    _layer(id="transport.trains_finland", domain="movement", name_zh="芬兰实时列车", tool="ggip_get_movement", endpoint="/transport/trains/finland", geometry="point", source="Digitraffic (Fintraffic)", refresh_s=60, notes=("仅覆盖芬兰",)),
    _layer(id="transport.chokepoints_daily", domain="movement", name_zh="海上咽喉要道日度过船量", tool="ggip_get_movement", endpoint="/transport/chokepoints/daily", geometry="none", source="PortWatch/IMF", refresh_s=43200, typical_count=28, notes=("数据滞后约 7 天，且无坐标",)),
    _layer(id="transport.road_tms", domain="movement", name_zh="芬兰公路 TMS", tool="ggip_get_movement", endpoint="/transport/road/tms", geometry="point", source="Digitraffic", refresh_s=120),
    _layer(id="transport.ports_disruptions", domain="movement", name_zh="港口中断事件", tool="ggip_get_movement", endpoint="/transport/ports/disruptions", geometry="polygon", source="PortWatch/IMF", refresh_s=21600, typical_count=300),
    _layer(id="transport.bikeshare_networks", domain="movement", name_zh="共享单车运营商", tool="ggip_get_movement", endpoint="/transport/bikeshare/networks", geometry="point", source="CityBikes", refresh_s=21600),
    _layer(id="transport.bikeshare_stations", domain="movement", name_zh="共享单车实时站点", tool="ggip_get_movement", endpoint="/transport/bikeshare/stations", geometry="point", params=(_param("network", "string", True, None, "CityBikes 运营商 ID"),), source="CityBikes", refresh_s=120),
    _layer(id="osint.elevation", domain="terrain", name_zh="高程剖面", tool="ggip_terrain", endpoint="/osint/elevation", geometry="line", params=(_param("path", "string", True, None, "lon,lat;lon,lat[;...]"), _param("samples", "integer", False, 80, "采样点数")), source="Open-Meteo Elevation"),
    _layer(id="osint.elevation_grid", domain="terrain", name_zh="区域高程网格", tool="ggip_terrain", endpoint="/osint/elevation-grid", geometry="grid", params=(BBOX, _param("cols", "integer", False, 60, "列数"), _param("rows", "integer", False, 60, "行数")), source="Open-Meteo Elevation", max_span_deg=3.0, typical_count=8100, notes=("行列最大值均为 90；大网格可能受分钟级限流影响",)),
    _layer(id="osint.viewshed", domain="terrain", name_zh="地形视域", tool="ggip_terrain", endpoint="/osint/viewshed", geometry="point", params=(LAT, LON, _param("radius_km", "number", False, 10, "半径（千米）"), _param("rays", "integer", False, 72, "射线数"), _param("samples_per_ray", "integer", False, 24, "每条射线采样数"), _param("observer_height_m", "number", False, 1.7, "观察者高度（米）"), _param("target_height_m", "number", False, 0, "目标高度（米）")), source="Open-Meteo Elevation", typical_count=3000, notes=("只做裸地地形通视，未考虑建筑、植被或大气遮挡",)),
    _layer(id="osint.point_terrain", domain="terrain", name_zh="点位地形地质", tool="ggip_terrain", endpoint="/osint/point-terrain", geometry="point", params=(LAT, LON), source="Open-Meteo Elevation + Macrostrat", license="CC-BY（Macrostrat）", refresh_s=3600),
    _layer(id="osint.route", domain="routing", name_zh="路线规划", tool="ggip_route", endpoint="/osint/route", geometry="line", params=(_param("coords", "string", True, None, "lon,lat;lon,lat[;...]"), _param("profile", "string", False, "driving", "出行方式")), source="OSRM", notes=("profile 仅接受 driving、walking、cycling；其它值会回退 driving",)),
    _layer(id="osint.overpass", domain="routing", name_zh="受限 OSM 查询", tool="ggip_osm_query", endpoint="/osint/overpass", method="POST", geometry="none", params=(_param("query", "string", True, None, "受限 Overpass QL 查询", location="body"),), source="Overpass API", max_span_deg=3.0, notes=("只允许带标签和显式 bbox 的 node/way/relation 查询；最多 12 个 selector、4096 字符和 8MB 响应", "查询 OSM 行政区划 relation 时成员会被拍平成散落 LineString，不是闭合面",)),
    _layer(id="places.search", domain="places", name_zh="地点正向检索", tool="ggip_geocode", endpoint="/places/search", geometry="point", params=(_param("q", "string", True, None, "地点名或地址"), _param("limit", "integer", False, 10, "返回上限"), _param("language", "string", False, "en", "Accept-Language 链"), _param("viewbox", "bbox", False, None, "偏好或限制范围"), _param("bounded", "bool", False, False, "是否硬限制在 viewbox 内")), source="Nominatim", typical_count=50),
    _layer(id="places.reverse", domain="places", name_zh="逆向地理编码", tool="ggip_geocode", endpoint="/places/reverse", geometry="point", params=(LAT, LON, _param("language", "string", False, "en", "返回语言")), source="Nominatim"),
    _layer(id="timeseries.aircraft_track", domain="timeseries", name_zh="航空器近期轨迹", tool="ggip_get_track", endpoint="/aircraft/{icao24}/track", geometry="line", params=(_param("icao24", "string", True, None, "ICAO24 地址", location="path"),), source="内存轨迹记录器 / 平台数据库", notes=("优先返回内存录制轨迹；点数不足时回退最近 1 小时的平台数据库位置",)),
    _layer(id="timeseries.ship_track", domain="timeseries", name_zh="船舶近期轨迹", tool="ggip_get_track", endpoint="/ships/{mmsi}/track", geometry="line", params=(_param("mmsi", "integer", True, None, "船舶 MMSI", location="path"),), source="AISStream.io 推流内存缓存", requires_key="aisstream", notes=("只返回推流累计的近期轨迹；服务重启后历史窗口会清空",)),
    _layer(id="timeseries.aircraft_replay_snapshot", domain="timeseries", name_zh="航空器历史位置快照", tool="ggip_replay_snapshot", endpoint="/aircraft/replay/snapshot", geometry="point", params=(_param("at", "number", True, None, "Unix 秒级时间戳"), _param("tolerance", "number", False, 30.0, "每架飞机允许的最大数据陈旧秒数，1~300")), source="内存轨迹记录器", notes=("每架飞机取不晚于目标时刻的最近点；超过 tolerance 的飞机不会返回",)),
    _layer(id="timeseries.ship_replay_snapshot", domain="timeseries", name_zh="船舶历史位置快照", tool="ggip_replay_snapshot", endpoint="/ships/replay/snapshot", geometry="point", params=(_param("at", "number", True, None, "Unix 秒级时间戳"), _param("tolerance", "number", False, 60.0, "每艘船允许的最大数据陈旧秒数，1~300")), source="AISStream.io 推流内存缓存", requires_key="aisstream", notes=("每艘船取不晚于目标时刻的最近点；超过 tolerance 的船舶不会返回",)),
    _layer(id="timeseries.aircraft_replay_bounds", domain="timeseries", name_zh="航空器回放可用时间区间", tool="ggip_replay_snapshot", endpoint="/aircraft/replay/bounds", geometry="none", source="内存轨迹记录器", notes=("先查询此可用时间区间，再用该区间内的 at 获取快照；窗口约 45 分钟，重启或长期无航班时可能为空",)),
    _layer(id="timeseries.ship_replay_bounds", domain="timeseries", name_zh="船舶回放可用时间区间", tool="ggip_replay_snapshot", endpoint="/ships/replay/bounds", geometry="none", source="AISStream.io 推流内存缓存", requires_key="aisstream", notes=("先查询此可用时间区间，再用该区间内的 at 获取快照；窗口约 1 小时，服务重启后会清空",)),
    _layer(id="simulation.nuclear_weapons", domain="simulation", name_zh="核推演公开当量参考库", tool="ggip_list_scenarios", endpoint="/simulation/weapons", geometry="none", source="平台内置公开当量参考库", notes=("只提供公开当量与裂变份额参考，不含设计信息",)),
    _layer(id="simulation.nuclear", domain="simulation", name_zh="核打击效应推演", tool="ggip_simulate", endpoint="/simulation/nuclear", geometry="polygon", params=(_param("lat", "number", True, None, "爆心纬度，-90~90"), _param("lon", "number", True, None, "爆心经度，-180~180"), _param("yield_kt", "number", False, 0, "核当量（千吨 TNT），0~100000；未指定 weapon_id 时必须大于 0"), _param("weapon_id", "string", False, None, "公开当量参考库 id；给定后覆盖 yield_kt"), _param("burst", "enum", False, "air", "起爆方式", ("air", "surface")), _param("burst_height_m", "number", False, None, "自定义空爆高度（米），0~20000；仅 burst=air 生效，留空取最优高度"), _param("fission_fraction", "number", False, None, "裂变份额，范围 (0, 1]；指定 weapon_id 且留空时使用参考值"), _param("at", "string", False, None, "历史气象日期 YYYY-MM-DD；留空取实时")), source="纯计算 + Open-Meteo / Open-Meteo Elevation / OpenStreetMap Overpass", notes=("物理效应为纯计算；气象、高程、人口与设施为外部增强输入", "气象不可用时使用默认气象；高程或人口不可用时仅降级对应分析，并在 meta.sources 标记", "空爆高度被周边地形阻挡时会降级为等效地爆并标记原因",)),
    _layer(id="simulation.earthquake_catalog", domain="simulation", name_zh="历史地震参考库", tool="ggip_list_scenarios", endpoint="/simulation/earthquake/catalog", geometry="none", source="平台内置公开发表地震目录", notes=("供选择 earthquake_id；返回的是参考参数，不是实时地震事件流",)),
    _layer(id="simulation.earthquake", domain="simulation", name_zh="地震烈度推演", tool="ggip_simulate", endpoint="/simulation/earthquake/simulate", geometry="polygon", params=(_param("lat", "number", True, None, "震中纬度，-90~90"), _param("lon", "number", True, None, "震中经度，-180~180"), _param("magnitude", "number", False, None, "震级，范围 (0, 10]；给定 earthquake_id 时忽略"), _param("depth_km", "number", False, 10.0, "震源深度（千米），0~700；给定 earthquake_id 时由参考库覆盖"), _param("earthquake_id", "string", False, None, "历史地震参考库 id；必须提供 magnitude 或该参数")), source="纯计算 + Open-Meteo Elevation / OpenStreetMap Overpass", notes=("烈度圈与伤亡量级为纯计算；高程和周边聚落为外部增强输入", "高程或人口不可用时仅降级对应产出，并在 meta.sources 标记；场地说明会按 0 米高程给出通用提示",)),
    _layer(id="simulation.flood_scenarios", domain="simulation", name_zh="洪水情景预设", tool="ggip_list_scenarios", endpoint="/simulation/flood/scenarios", geometry="none", source="平台内置典型洪水情景", notes=("典型情景供选择 scenario_id，不是真实历史事件目录",)),
    _layer(id="simulation.flood", domain="simulation", name_zh="洪水淹没推演", tool="ggip_simulate", endpoint="/simulation/flood/simulate", geometry="grid", params=(_param("lat", "number", True, None, "中心纬度，-90~90"), _param("lon", "number", True, None, "中心经度，-180~180"), _param("rise_m", "number", False, None, "水位抬升量（米），必须大于 0；必须提供该参数或 scenario_id"), _param("scenario_id", "string", False, None, "洪水情景预设 id；给定后取其 rise_m"), _param("radius_km", "number", False, 8.0, "网格覆盖半径（千米），1~20")), source="纯计算 + Open-Meteo Elevation / OpenStreetMap Overpass", notes=("淹没范围为 bathtub 静态阈值计算；高程和周边人口/设施为外部输入", "批量高程是核心输入，获取失败会返回 502；人口和设施不可用时仅降级增强分析",)),
    _layer(id="simulation.tsunami_catalog", domain="simulation", name_zh="历史海啸参考库", tool="ggip_list_scenarios", endpoint="/simulation/tsunami/catalog", geometry="none", source="平台内置公开发表海啸目录", notes=("供选择 tsunami_id；返回的是参考参数，不是实时海啸预警",)),
    _layer(id="simulation.tsunami", domain="simulation", name_zh="海啸传播推演", tool="ggip_simulate", endpoint="/simulation/tsunami/simulate", geometry="polygon", params=(_param("lat", "number", True, None, "震源纬度，-90~90"), _param("lon", "number", True, None, "震源经度，-180~180"), _param("magnitude", "number", False, None, "地震矩震级 Mw，范围 (0, 10]；给定 tsunami_id 且参考条目含震级时覆盖，否则保留显式值"), _param("depth_km", "number", False, 20.0, "震源深度（千米），0~700；给定 tsunami_id 且有值时由其覆盖"), _param("is_undersea", "bool", False, True, "是否海底地震；内陆地震不产生显著海啸"), _param("tsunami_id", "string", False, None, "历史海啸参考库 id；必须提供 magnitude 或该参数")), source="纯计算 + 平台内置公开发表海啸目录", notes=("不访问外部数据源；到达时间按固定海洋深度的浅水波速估算", "内陆地震、震级过低或参考事件缺少适用震级时返回空要素和说明，不是外部数据降级",)),
    _layer(id="simulation.wildfire_scenarios", domain="simulation", name_zh="野火燃料与含水率情景", tool="ggip_list_scenarios", endpoint="/simulation/wildfire/scenarios", geometry="none", source="平台内置野火情景", notes=("供选择 scenario_id；不是历史火灾事件目录",)),
    _layer(id="simulation.wildfire", domain="simulation", name_zh="野火蔓延推演", tool="ggip_simulate", endpoint="/simulation/wildfire/simulate", geometry="polygon", params=(_param("lat", "number", True, None, "起火点纬度，-90~90"), _param("lon", "number", True, None, "起火点经度，-180~180"), _param("fuel_moisture_pct", "number", False, None, "可燃物含水率（%），0~100；必须提供该参数或 scenario_id"), _param("scenario_id", "string", False, None, "燃料/含水率情景预设 id；仅给该参数时取预设含水率"), _param("hours", "string", False, "1,3,6,12", "逗号分隔的正小时数，如 1,3,6,12；每一项必须大于 0"), _param("at", "string", False, None, "历史气象日期 YYYY-MM-DD；留空取实时")), source="纯计算 + Open-Meteo / OpenStreetMap Overpass", notes=("火场椭圆和扩散速率为纯计算；气象和周边人口/设施为外部增强输入", "气象不可用时使用默认气象；人口和设施不可用时仅降级影响分析，并在 meta.sources 标记",)),
    _layer(id="simulation.storm", domain="simulation", name_zh="风暴影响推演", tool="ggip_simulate", endpoint="/simulation/storm/simulate", geometry="polygon", params=(_param("lat", "number", True, None, "台风中心纬度，-90~90"), _param("lon", "number", True, None, "台风中心经度，-180~180"), _param("max_wind_kmh", "number", True, None, "中心最大持续风速（千米/小时），必须大于 0"), _param("radius_of_max_wind_km", "number", False, 40.0, "最大风速半径（千米），必须大于 0"), _param("storm_bearing_deg", "number", False, 0.0, "移动方向方位角，0=正北；代码未设范围校验"), _param("forward_speed_kmh", "number", False, 20.0, "移动速度（千米/小时），不得小于 0")), source="纯计算", notes=("不访问外部网络，所有输入由调用方提供；meta.degraded 恒为 false", "风圈为对称圆近似，移动导致的右前象限增强仅写入说明，不绘制不对称几何",)),
    _layer(id="simulation.evacuation_catalog", domain="simulation", name_zh="疏散目的地与默认参数目录", tool="ggip_list_scenarios", endpoint="/simulation/evacuation/catalog", geometry="none", source="平台内置疏散类别与默认值", notes=("返回目的地类别、默认半径和参数范围，不含实时目的地",)),
    _layer(id="simulation.evacuation", domain="simulation", name_zh="人员疏散推演", tool="ggip_simulate", endpoint="/simulation/evacuation/simulate", geometry="line", params=(_param("lat", "number", True, None, "疏散起点纬度，-90~90"), _param("lon", "number", True, None, "疏散起点经度，-180~180"), _param("radius_km", "number", False, 3.0, "待疏散区域半径（千米），0.1~15"), _param("search_radius_km", "number", False, 15.0, "疏散目的地搜索半径（千米），0.1~30"), _param("at", "string", False, None, "历史气象日期（UTC，YYYY-MM-DD）；留空取实时")), source="纯计算 + Open-Meteo / OpenStreetMap Overpass / OurAirports / OSRM", notes=("人口、目的地、机场、气象和真实路网均为外部增强输入", "气象不可用时使用默认气象", "人口不可用时只降级人口估算", "目的地或机场不可用时才会减少候选", "OSRM 不可用时按直线距离估算耗时并标记 routed=false",)),
)


@router.get("/catalog")
async def get_mcp_catalog() -> dict:
    """返回唯一目录真相，生成时间在请求时计算以反映本次读取。"""

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "domains": [asdict(domain) for domain in DOMAINS],
        "layers": [asdict(layer) for layer in LAYERS],
    }
