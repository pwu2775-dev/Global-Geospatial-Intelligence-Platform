# 全球气候仪表盘 + 历史台风 + 本地数据 —— 共享契约

2026-09-21。用户要求：
1. 左侧「气象」标签换成**全球气候**：温室气体、全球气温、海冰、海洋、空气质量、卫星遥感等全局综合数据与图表。
2. 支持检索历史台风，并可选一个历史台风显示在地图上。
3. 新增「本地数据」侧栏标签：显示本地数据库(历史台风等)是否存在、大小、更新时间、能否下载/更新。

已确认取舍：历史台风取 IBTrACS **1980 年至今**；空气质量 = 约 40 个主要城市排名 + NASA GIBS 卫星图层开关；
**海平面上升暂无可靠数据源，页面明确标注「暂无」，不得用其它数据冒充**；三块一起做。

## 数据源(均已真实请求验证)
| id | URL | 备注 |
|---|---|---|
| co2 | https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_gl.txt | 全球月均，`#` 开头为注释，列: year month decimal average(=deseasonalized?) ... 以文件头注释为准 |
| ch4 | https://gml.noaa.gov/webdata/ccgg/trends/ch4/ch4_mm_gl.txt | 同上 |
| n2o | https://gml.noaa.gov/webdata/ccgg/trends/n2o/n2o_mm_gl.txt | 同上 |
| gistemp | https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv | 首行是标题，第 2 行表头 `Year,Jan..Dec,J-D,...`；值为 0.01°C，`***` 缺失；实际单位: 相对 1951-1980 的距平(℃)。**注意：原值是 ℃，如 `-.19`**|
| era5_t2 | https://climatereanalyzer.org/clim/t2_daily/json/era5_world_t2_day.json | JSON 数组，每项 `{name:"1940", data:[365/366 个日值]}`，另有均值/`+2sd` 等统计条目(name 非纯数字年份) |
| oisst | https://climatereanalyzer.org/clim/sst_daily/json/oisst2.1_world2_sst_day.json | 同上结构，前面年份含大量 null |
| seaice | https://noaadata.apps.nsidc.org/NOAA/G02135/north/daily/data/N_seaice_extent_daily_v4.0.csv | 北极海冰范围，单位 10^6 km²；**v3.0 已 404，用 v4.0**；前两行是表头 |
| ocean_heat | https://global-warming.org/api/ocean-warming-api | `{result:{"1851":{departure:0.01},...}}`，二手聚合，界面须标注来源 |
| owid_co2 | https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv | 359KB，首次下载曾耗 30 s；只取 `country,year,iso_code,co2,co2_per_capita,population` |
| ibtracs | https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.since1980.list.v04r01.csv | 约 144 MB；第 1 行列名，**第 2 行是单位行必须跳过**；ISO_TIME `YYYY-MM-DD HH:MM:SS`(UTC) |
| air quality | https://air-quality-api.open-meteo.com/v1/air-quality?latitude=a,b&longitude=x,y&current=pm2_5,us_aqi | 支持逗号分隔多坐标，返回数组 |

本机网络到部分上游**间歇性 TLS/连接失败**：所有下载必须带 3 次重试，失败时沿用旧缓存，绝不返回空图假装成功。

## 存储
根目录 `backend/data/local/`(已被 .gitignore 的 `data/` 忽略)：
- `<id>.json` 或 `.txt/.csv` 原始缓存 + `<id>.meta.json`：`{id, fetched_at(ISO UTC), source_url, size_bytes, etag, last_modified, rows}`
- `ibtracs.sqlite`：由 CSV 构建的精简库(见下)，`ibtracs.meta.json` 同上并含 `storms`、`points`、`built_at`
- 原始 ibtracs CSV 构建完成后**删除**(只保留 sqlite)，除非构建失败。
- 目录必须用 `Path(__file__)` 相对路径或统一常量 `LOCAL_DATA_DIR` 解析，不依赖 cwd。

## 后端 API(前缀 /api/v1，全部只读或显式动作)

### A. 本地数据 `/localdata`  (文件 backend/app/api/v1/localdata.py + backend/app/services/local_data.py)
- `GET /localdata/datasets` → `{datasets: Dataset[]}`
- `POST /localdata/datasets/{id}/download` → 启动后台下载/构建，立即返回 `{id, state:"downloading"}`；已在进行则返回当前状态，不重复启动。
- `GET /localdata/datasets/{id}/progress` → `Progress`
- `POST /localdata/datasets/{id}/check` → HEAD/条件请求检查上游是否有更新 → `{id, update_available: bool|null, reason, checked_at}`；`null` 表示上游不可达/无法判断，**不得默认 false**
- `DELETE /localdata/datasets/{id}` → 删除本地文件，返回 Dataset
```
Dataset = {
  id: string, name: string, group: "typhoon"|"climate", description: string,
  source_name: string, source_url: string, license_note: string,
  exists: boolean, size_bytes: number|null, fetched_at: string|null,   // ISO UTC
  records: number|null,                 // ibtracs=风暴数, 其余=数据行数
  update_available: boolean|null,       // 最近一次 check 的结果；未检查=null
  last_checked_at: string|null,
  state: "absent"|"ready"|"downloading"|"building"|"error",
  approx_download_mb: number            // 下载前给用户看的量级(ibtracs=144)
}
Progress = { id, state, phase: "download"|"build"|null, bytes_done: number, bytes_total: number|null,
             fraction: number|null, message: string|null, error: string|null }
```
数据集清单(固定)：`ibtracs`(group typhoon)、`co2`、`ch4`、`n2o`、`gistemp`、`era5_t2`、`oisst`、`seaice`、`ocean_heat`、`owid_co2`(group climate)。
下载线程/任务用 asyncio 后台 task + 内存进度表；同一 id 同时只允许一个任务；应用重启后进度表清空但磁盘文件仍算 exists。

### B. 历史台风 `/typhoons/history`  (backend/app/services/ibtracs.py + 路由放在 localdata.py 同级新文件 backend/app/api/v1/typhoon_history.py)
sqlite 表：
- `storms(sid TEXT PRIMARY KEY, name TEXT, season INT, basin TEXT, subbasin TEXT, start_time TEXT, end_time TEXT, max_wind_kt INT, min_pres_mb INT, max_sshs INT, n_points INT, landfall INT)`；`name` 为 `NOT_NAMED` 时存 `NULL`，`name_upper` 另列便于检索
- `points(sid TEXT, t TEXT, lat REAL, lon REAL, wind_kt INT, pres_mb INT, sshs INT, nature TEXT, dist2land_km INT)`，索引 (sid,t)
数据选取规则(必须写进测试)：
- 风速/气压优先 `USA_WIND/USA_PRES`，缺失再用 `WMO_WIND/WMO_PRES`，都缺失存 NULL(**不得存 0**)。`USA_SSHS`(-5..5)缺失则由风速按 Saffir-Simpson 推算。
- 坐标用 `LAT/LON`(所有机构融合的位置)。同一风暴时间重复行去重。
- 仅保留 `TRACK_TYPE == "main"` 的行(排除 spur)。
- 经度统一到 [-180,180]。跨日期变更线的路径**不做拆分**，由前端按相邻点经度差 >180 断线。

端点：
- `GET /typhoons/history/status` → `{available: bool, storms: int, points: int, from_year: int, to_year: int, built_at}`；库不存在 `available:false`，前端据此引导去「本地数据」下载。
- `GET /typhoons/history/search?q=&year_from=&year_to=&basin=&min_wind_kt=&min_sshs=&sort=&limit=50&offset=0`
  `q` 对名称做不区分大小写包含匹配，也匹配 SID；`basin` ∈ WP|EP|NA|NI|SI|SP|SA；`sort` ∈ intensity(默认，按 max_wind desc)|recent|name。库不存在返回 **409** `{detail:"历史台风数据库尚未下载", code:"local_data_missing", dataset:"ibtracs"}`。
  → `{total: int, items: StormSummary[]}`
- `GET /typhoons/history/{sid}` → `StormDetail`，不存在 404，库缺失 409。
- `GET /typhoons/history/seasons` → `{years: number[], basins: {code,name_zh,count}[]}` 供筛选器。
```
StormSummary = { sid, name: string|null, season, basin, subbasin: string|null, start_time, end_time,
                 max_wind_kt: number|null, min_pres_mb: number|null, max_sshs: number|null,
                 category: string, catname: string, color: string, landfall: boolean }
StormDetail = { ...StormSummary, points: {t, lat, lon, wind_kt, pres_mb, sshs, category, color, nature, dist2land_km}[],
                track: GeoJSON.FeatureCollection }
```
`category/catname/color` **复用** `app/api/v1/osint.py::_tc_category` 的等级与配色(该函数输入 km/h；此处 kt×1.852)。为避免循环导入，把该函数搬到 `app/services/tc_category.py` 并在 osint.py 里 `from ... import` 保持原名，**不得改变行为**(已有测试)。
`track` 结构与既有 `/osint/cyclones` 一致：`kind ∈ {"track","point","center"}`，properties 含 `name, color, stormcolor, windspeed(km/h), category, catname, time("MM-DD HH:MM"), forecast:0`；`track` 为按强度分段着色的 LineString 更佳(每段颜色=该段起点强度色)。

### C. 全球气候 `/climate`  (backend/app/services/climate.py + backend/app/api/v1/climate.py)
数据来自本地缓存文件(见上)，**缺失时请求上游一次并落盘**(带重试)；上游失败且无缓存 → 502 且该指标在概览里标 `available:false`。
- `GET /climate/overview` → `{generated_at, indicators: Indicator[], gaps: {id,name,reason}[]}`
- `GET /climate/series/{id}` → `Series`
```
Indicator = { id, name_zh, unit, group: "ghg"|"temperature"|"ocean"|"cryosphere"|"emissions",
              available: boolean, latest_value: number|null, latest_label: string|null,   // 如 "2026-07"
              change_label: string|null,  // 如 "较 10 年前 +25.6 ppm"，必须由真实数据算出
              spark: number[],            // ≤60 个点，最近的数据，用于迷你趋势线
              source_name, source_url, fetched_at, note: string|null }
Series = { id, name_zh, unit, source_name, source_url, fetched_at,
           kind: "monthly"|"annual"|"daily_by_year",
           points?: {t: string, v: number|null}[],                  // monthly/annual, t 为 "YYYY-MM" 或 "YYYY"
           years?: {year: number, values: (number|null)[]}[],      // daily_by_year(era5_t2/oisst/seaice): values 按 day-of-year 对齐，长度 366
           note: string|null }
```
指标 id：`co2 ch4 n2o gistemp era5_t2 oisst seaice ocean_heat owid_emissions`。`owid_emissions` 的 Series 为**全球排放年序列**(OWID 的 `World` 行)；另有
- `GET /climate/emissions/top?year=&limit=15` → `{year, items:{country, iso_code, co2_mt, co2_per_capita}[]}`，去掉聚合行(OWID 中 `iso_code` 为空的都是聚合/区域，必须排除)。
`gaps` 固定含 `{id:"sea_level", name:"全球平均海平面上升", reason:"尚未找到可直接读取的可靠公开数据文件，暂不提供"}`。
各指标的 `change_label` 计算口径必须在测试里固定：CO₂/CH₄/N₂O 取最新月与 10 年前同月之差；gistemp 取最新完整年距平；海冰取当前日值相对 1981-2010 同日均值(可用同一文件内 1981-2010 平均)。
- `GET /climate/air-quality` → `{generated_at, source, cities: {name, name_zh, country, lat, lon, pm2_5: number|null, us_aqi: number|null, level: string, color: string, time: string}[]}`
  城市清单固定 40 个(覆盖各大洲，含北京/上海/广州/香港/东京/首尔/新德里/孟买/加尔各答/雅加达/曼谷/拉合尔/达卡/开罗/拉各斯/约翰内斯堡/内罗毕/伊斯坦布尔/莫斯科/巴黎/伦敦/柏林/马德里/罗马/纽约/洛杉矶/芝加哥/墨西哥城/圣保罗/布宜诺斯艾利斯/利马/波哥大/悉尼/墨尔本/奥克兰/迪拜/德黑兰/利雅得/多伦多/新加坡)，一次 Open-Meteo 多坐标请求，缓存 30 分钟；`us_aqi` 分级(0-50 优…)用 US EPA 标准。上游失败 → 502。
- 卫星遥感图层开关**不在后端**，前端直接复用已登记的 NASA GIBS 图层 id(见前端契约)。

## 前端契约

### 共享类型 `frontend/src/utils/globalClimate/types.ts` (主控已写，子代理只 import，不改)
见该文件。字段与上面 API 一一对应。

### 侧栏
- 现有 `weather` 标签(图标 CloudSun)**改名「气候」**，内容换成 `ClimatePanel`(子页：概览 / 趋势 / 大气 / 台风)。原 `WeatherPanel`(单点气象)从该标签移除，代码保留(位置检查器仍用)。
- 新增 `localdata` 标签，label「本地数据」，图标 lucide `Database`，内容 `LocalDataPanel`。
- **Sidebar.tsx 只由主控修改**(挂载、Tab 联合类型、TABS 数组)，子代理只交付独立组件与 store，避免冲突。

### 文件归属(互不重叠)
- 子代理 A(后端-本地数据+历史台风)：`backend/app/services/local_data.py`、`ibtracs.py`、`tc_category.py`、`backend/app/api/v1/localdata.py`、`typhoon_history.py`、对应 tests；改 `osint.py` 仅限把 `_tc_category` 换成 import。
- 子代理 B(后端-气候)：`backend/app/services/climate.py`、`backend/app/api/v1/climate.py`、tests。B 读取缓存文件时**通过 A 提供的 `local_data` 模块函数** `local_path(id) -> Path`、`ensure_dataset(id) -> Path`(缺失则下载)；A 必须先实现并保证这两个函数签名。主控在派发前先写好 `local_data.py` 里这两个函数的**骨架**(含 LOCAL_DATA_DIR、数据集注册表、meta 读写)。
- 主控：router 注册、`types.ts`、`Sidebar.tsx`、本文档、集成验收。
- 子代理 C(前端-本地数据)：`frontend/src/store/localDataStore.ts`、`frontend/src/components/LocalData/*`。
- 子代理 D(前端-气候)：`frontend/src/store/climateStore.ts`、`frontend/src/components/Climate/{ClimatePanel,Overview,Trends,Atmosphere}.tsx` 与手写 SVG 图表。**台风子页占位**，由 E 提供 `<HistoricalTyphoonSection/>`。
- 子代理 E(前端-历史台风)：`frontend/src/store/typhoonHistoryStore.ts`、`frontend/src/components/Climate/HistoricalTyphoonSection.tsx`、`frontend/src/components/MapView/HistoricalTyphoonLayer.tsx`、纯函数 `frontend/src/utils/globalClimate/typhoonTrack.ts`(断线、着色分段、经纬包围盒)。

## 界面要求(D/E/C 共同)
- 中文、无 emoji、军工暗色风格，沿用 `var(--text-*)` 等 CSS 变量；参照 `components/Analysis/urbanThermal/charts/*` 与 `Power/PowerPanel.tsx` 的图表/面板写法(手写 SVG、可悬停十字线+tooltip、图例、数据表视图切换、暗色主题、`role/aria-label`)。
- 每张图必须显示来源名、数据更新时间(fetched_at)；缺数据/失败明写「暂无/不可用」及原因。
- 海平面上升在概览里显示为一张**灰色「暂无」卡**，写明原因，不画任何曲线。
- 图表配色遵循 dataviz 原则：分类色固定顺序、单序列不需图例、不做双 Y 轴、悬停命中区大于标记。
- 历史台风地图图层用原生 MapLibre GeoJSON 图层 + `useReconcile`，**不得用 `isStyleLoaded()` 当门**；点击台风路径点时不得同时触发位置检查器(参考 `utils/urbanThermal/clickGuard.ts` 的做法)。
- 历史台风库缺失时，台风子页显示「历史台风数据库尚未下载」+ 按钮「前往本地数据下载」(切换到 localdata 标签)，不请求 search。
- 现役台风列表(既有 `CycloneList`)保留在台风子页顶部；不要破坏现有 `/osint/cyclones*` 行为。

## 验收(主控)
后端全量 pytest 与 ruff 干净；前端 tsc + vitest 干净；真实浏览器：下载 1980+ 库(进度条走完)→ 检索「Haiyan」「Mangkhut」→ 选中在地图上显示 → 关闭；气候概览 9 张指标卡+1 张「暂无」；趋势图悬停；空气质量排名与卫星图层开关；「本地数据」标签的状态/检查更新/删除。

## 补充要求(用户 2026-09-21 追加)：可读性 / 地图可视化 / 交互 / 分析
全局性数据的展示与分析必须同时满足四点：**可读**、**地图可视化(部分可选)**、**可交互**、**能分析**。

- **可读**：每张图有标题(含单位)、坐标轴刻度与单位、图例、来源与更新时间；数值用千分位/合理小数；颜色对比度足够；
  不用双 Y 轴；数据表视图可切换；悬停显示精确值；小屏(侧栏宽约 400 px)内不溢出、标签不重叠。
- **地图可视化**(用户可开关)：
  1. 新图层 `climate-air-quality`：40 城 PM2.5/AQI 气泡(大小=PM2.5，颜色=US AQI 等级)，点击弹出详情。组件 `frontend/src/components/MapView/AirQualityLayer.tsx` 归子代理 D。
  2. 历史台风路径图层 `history-typhoon`(子代理 E)。
  3. 大气页「卫星与遥感图层」快捷开关，只做**已登记**图层：`weather-wind weather-temperature weather-precipitation weather-clouds weather-pressure weather-ocean-current weather-waves weather-sea-ice weather-cyclones osint-satellite`，读写 `useMapStore` 的 `activeLayerIds/toggleLayer`(参考 Sidebar.tsx 里 CycloneList 的写法)，开关状态与图层面板同步。**本批不新增 GIBS 栅格图层**。
  4. 排放排名/空气质量城市行点击 → 地图飞到该位置(城市)；国家行只展示数据，不飞行。
  - 图层注册(`LayerPanel.tsx` 的 `LAYER_ZH`、`layerRegistry.ts`、后端 `map.py` overlay 清单、`MapWorkspace` 挂载)**只由主控做**，子代理不要改这些文件，只需在交付说明里写出要注册的图层 id 与中文名。
- **可交互**：趋势图支持时间范围刷选/预设(近 10 年/30 年/全部)、悬停十字线联动读数、多年份叠加图可点击图例高亮/隐藏某年、指标卡点击进入对应趋势；台风检索有实时过滤、排序、分页；地图路径点悬停/点击显示该时刻风速气压。
- **分析**(全部由真实数据在前端/后端算出，不得硬编码结论)：
  - 线性趋势：CO₂/CH₄/N₂O 的**近 10 年年均增速**、气温距平的**近 30 年趋势(℃/十年)**，用最小二乘，界面显示所用区间和 R²。
  - 当前值排名：era5_t2 / oisst / seaice 展示「今天在 N 年记录中排第几高/低(百分位)」与相对 1991-2020 同日均值的偏差。
  - 年际对比：daily_by_year 图默认高亮最近一年 + 1991-2020 均值带 + 历史最高/最低年，可选年份叠加。
  - 排放：前 15 国柱状 + 占全球比例，人均/总量切换。
  - 历史台风：单个风暴的强度曲线(风速/气压随时间)、生命周期峰值时刻标注；筛选结果的统计小结(数量、平均最大风速、逐年数量迷你柱状)。
  - 所有分析类函数写成**纯函数 + 单测**(放 `frontend/src/utils/globalClimate/analysis.ts`，归子代理 D)，测试用手算参考值。
