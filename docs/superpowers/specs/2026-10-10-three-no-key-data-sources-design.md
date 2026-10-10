# 三个免密钥数据源接入——设计

2026-10-10。在「能源面板四条腿」之后，继续接入三个**免密钥、实测 200** 的数据源。本设计锁定契约与诚实披露规则，作为实现依据。

## 一、Digitraffic 芬兰 AIS（海事 · 船舶实测）

**为何**：项目已用同一 Fintraffic 体系的列车与公路 TMS（`transport.py`），加一个海事端点即可；给「本地 AIS」做真实上游对照。

### 上游（实测）

- `GET https://meri.digitraffic.fi/api/ais/v1/locations` → **GeoJSON FeatureCollection**，851 个 feature。
  响应与你已用的 `rata/tie.digitraffic.fi` 一样要求 `Digitraffic-User` 头（项目已有 `_DIGITRAFFIC_HEADERS`）。
- 结构：
  ```json
  {"type":"FeatureCollection","dataUpdatedTime":"...","features":[
    {"mmsi":230643000,"type":"Feature",
     "geometry":{"type":"Point","coordinates":[22.953378,59.82093]},  // [lon, lat]
     "properties":{"mmsi":...,"sog":0.0,"cog":283.3,"navStat":5,"rot":0.0,
                   "posAcc":true,"raim":false,"heading":239,
                   "timestamp":43,"timestampExternal":1791610965521}}]}
  ```
- `sog`=对地航速(节)、`cog`=对地航向(度)、`navStat`=航行状态码、`heading`=艏向(度)。

### navStat 映射（只用常见码，其余回落「其他」）

| 码 | 中文 | 码 | 中文 |
|---|---|---|---|
| 0 | 动力航行 | 5 | 系泊 |
| 1 | 锚泊 | 7 | 捕捞作业 |
| 3 | 操纵受限 | 8 | 帆船航行 |

### 后端

在 `backend/app/api/v1/ships.py`（已有 `router = APIRouter(prefix="/ships")`）加一个端点，**复用其既有 `_cache`/`httpx`/`_DIGITRAFFIC_HEADERS` 写法**（若无 `_DIGITRAFFIC_HEADERS` 则仿 `transport.py` 定义）：

- `GET /ships/finland` → 拉 `/locations`，返回：
  ```json
  {"type":"FeatureCollection","dataUpdatedTime":"...",
   "features":[{"mmsi":...,"sog":...,"cog":...,"navStat":...,"navStatName":"系泊",
                "heading":...,"coordinates":[lon,lat]}...],
   "meta":{"count":851,"source":"Digitraffic/Fintraffic 芬兰海事 AIS",
           "note":"仅芬兰经济区实测船位，约每分钟更新"}}
  ```
  上游失败 → `upstream_error`（照 `transport.py` 的 Digitraffic 失败写法，别返回空 features 冒充没有船）。

### 前端

`MaritimePanel.tsx` 的 ports/local 分支之外，新增一个「芬兰 AIS」区块（不放子标签，滚动追加，样式仿 `LocodeSearch`）：
- 调 `/ships/finland`，显示「在航 N 艘 · 数据时间 T」，可刷新；
- 列表展示 `mmsi / navStatName / 航速(节) / 航向(度)`，点击行 `flyTo(coordinates[1], coordinates[0], 8)`；
- 页脚署名「Digitraffic/Fintraffic · 仅芬兰经济区实测」。

## 二、WRI 全球电厂清单（能源 · 基础设施真数据）

**为何**：能源面板目前**没有任何可落图的真实设施数据**（电厂只有 OpenInfraMap 瓦片 + 静态清单）。

### 上游（实测）

- GEM(Global Energy Monitor) 下载页是 **Google 表格 form 门槛，不能程序化直取** → 不用。
- 改用 **WRI Global Power Plant Database**（同一数据家族，CC BY 4.0，免密钥）：
  `https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv`
  → **11.4 MB / 34,938 行**。
- 列（关键）：`country`,`country_long`,`name`,`gppd_idnr`,`capacity_mw`,`latitude`,`longitude`,
  `primary_fuel`,`other_fuel1..3`,`commissioning_year`,`owner`,`source`,`geolocation_source`,
  `year_of_capacity_data`,`generation_gwh_2013..2019`,`estimated_generation_gwh_2013..2017`。
- **诚实关键**：这是**快照库，不是实时**。每座电厂有 `year_of_capacity_data`（约 2013–2021 不等，少数更早/缺失）——界面必须标注「装机数据截至各电厂 year_of_capacity_data 字段，并非当前」；缺失一律 `None` 不写 0。

### 后端

1. `backend/app/services/local_data.py` 登记 `wri-power-plants`（group="base"，
   11.4 MB，主地址上面那一个；**无可靠镜像**——jsDelivr 对 >9 MB 文件返回 0 字节，已实测，
   故 mirrors=() 并在 license_note 说明只有 GitHub 单地址）。
2. 新建 `backend/app/services/power_plants.py`：
   ```python
   DATASET_ID="wri-power-plants"
   ATTRIBUTION="World Resources Institute Global Power Plant Database · CC BY 4.0"
   FUELS=("Coal","Gas","Oil","Hydro","Nuclear","Wind","Solar","Biomass","Waste","Geothermal","Cogeneration","Other")
   FUEL_ZH={...}
   def parse_csv(text)->list[dict]         # 记录见下
   def fuel_facets(items)->list[dict]      # 按 primary_fuel 汇总 {fuel,label,plants,capacity_mw}
   def countries(items)->list[dict]        # {code,country,plants,capacity_mw}
   def browse(items,*,country:str|None,fuel:str|None,min_capacity:float|None,q:str|None,limit:int,offset:int)->tuple[list[dict],int]
   def stats(items)->dict
   async def load()->tuple[list[dict],dict]  # 本地优先，线程解析，内存缓存，失败抛异常
   def reset_cache()
   ```
   - 记录：`{"country","country_long","name","capacity_mw","lat","lon","primary_fuel",
     "other_fuels":[...非空项...],"commissioning_year","owner","year_of_capacity_data",
     "estimated_generation_gwh"}`
   - `estimated_generation_gwh` 取 `estimated_generation_gwh_2017`，无则回调 2016... 直至 None。
   - `browse`：`country` 用 ISO 大写字头/国名前缀匹配；`q` 大小写不敏感的 `name` 子串；
     `fuel` 严格等于 `primary_fuel`；`min_capacity` 过滤 `capacity_mw>=x`（None 的自然被排除）；
     排序：`capacity_mw` 降序（None 排最后），再 `name` 升序。`lat`/`lon` 缺失的行照常返回（前端标「无坐标」）。
3. `backend/app/api/v1/power.py` 加两个端点（复用其 `_cache`/`_store`）：
   - `GET /power/plants?country=&fuel=&min_capacity=&q=&limit=&offset=` → `{"items":[...],"total":N,"attribution":...}`；limit 默认 50、上限 200。
   - `GET /power/plants/facets` → `{"fuels":[...],"countries":[...],"meta":{...}}`（meta 含 rows/years/source）。
   - `load()` 失败 → `upstream_error`。

### 前端

能源面板加新区块 `PowerPlantsSection.tsx`（仿 `WorldEnergySection` 结构，不放子标签）：
- 顶部一行提示「全球电厂清单 · WRI 快照库，装机数据截至各电厂 year_of_capacity_data，非实时」；
- 筛选：国家下拉（来自 `/facets`）、燃料下拉、最小装机容量(number)、名称关键字；
- 列表（容量降序，默认前 50），每条 `name · country · primary_fuel · capacity_mw MW · year_of_capacity_data`；
  有坐标才可 `flyTo`，无坐标标「无坐标」（同 `LocodeSearch` 的做法，**绝不回落 0,0**）；
- 页脚署名 + `—` 表示缺失（容量/年份缺失不写 0）。

## 三、NOAA NDBC 浮标（气象海洋 · 海上实测）

**为何**：现有气象海洋全是模式/再分析（Open-Meteo、NASA POWER）；浮标是**海上现场实测**，补「实测 vs 模式」缺口。

### 上游（实测）

1. `https://www.ndbc.noaa.gov/activestations.xml`（273 KB）→ 1354 个站点：`id/name/owner/pgm/type/lat/lon/elev`。
   类型实测分布：`fixed`710 / `buoy`441 / `dart`76 / `oilrig`54 / `tao`48 / `usv`2 / `other`23。
2. `https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt`（100 KB，844 行）→ 固定宽文本，
   表头两行：
   ```
   #STN LAT LON YYYY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES PTDY ATMP WTMP DEWP VIS TIDE
   #text deg deg  yr mo day hr mn degT m/s m/s  m  sec sec degT hPa hPa degC degC degC nmi ft
   ```
   - 数据行按空白切分后 22 列，顺序即上面字段；**缺失值用字面 `MM`**（→ `None`，不是 0）。
   - 单位：WDIR/MWD degT、WSPD/GST m/s、WVHT m、DPD/APD s、PRES/PTDY hPa、ATMP/WTMP/DEWP degC、VIS nmi、TIDE ft。

### 后端

1. 新建 `backend/app/services/ndbc.py`：
   ```python
   STATIONS_URL/LATEST_URL
   TYPE_ZH={"buoy":"浮标","fixed":"固定平台","dart":"DART 海啸浮标","oilrig":"石油平台","tao":"锚系浮标","usv":"无人船","other":"其他"}
   FIELD_ZH={"WDIR":"风向","WSPD":"风速","GST":"阵风","WVHT":"波高","DPD":"主波周期","APD":"平均周期",
             "MWD":"波向","PRES":"气压","PTDY":"气压倾向","ATMP":"气温","WTMP":"水温","DEWP":"露点","VIS":"能见度","TIDE":"潮位"}
   def parse_stations(xml_text)->list[dict]
   def parse_latest(text)->dict[str,dict]      # id -> {"obs_time":..., "fields":{...}}
   async def stations()->tuple[list[dict],dict]
   async def buoys(types:list[str]|None)->dict # 站表 + 最新观测 join
   def reset_cache()
   ```
   - `parse_latest`：跳过 `#` 开头行；`tokens=line.split()`，按位置 0..21 取；`MM`/空 → None；
     时间列拼成 ISO `YYYY-MM-DDTHH:MM`；数值转 float。
   - `buoys` 返回 `{"count":N,"updated":"2026-10-10T04:00","points":[{"id","name","lat","lon","type"}
     ,...（带 coordinates）],"observations":{"<id>":{...}}}`
   - 两地址失败 → 抛异常（不返回空列表冒充没有浮标）。
2. 新路由：看仓库现有气象/海样路由放在哪个文件（`weather.py` 或新建 `ocean.py`），
   加 `GET /ocean/buoys`。若已有 `/ocean` 前缀就挂进去，否则建 `api/v1/ocean.py` 并注册进 `router.py`。

### 前端

海事面板（或气象面板，实现时看哪个更贴）加「浮标实测」区块：
- `GET /ocean/buoys` 后：总数 + 更新时间 + 类型筛选（GET 参数 `types=buoy,fixed`，前端用下拉复选或多选）；
- 列表：`name · type_zh · 经纬度`，展开显示该站观测字段（中文标签 + 数值 + 单位），`MM` 已转 None → 该字段显示「—」；
- 点击 `flyTo(lat, lon, 6)`；
- 页脚署名「NOAA NDBC · 海上现场实测（buoy/fixed/oilrig/tao 等），约 10 分钟更新」。

## 通用诚实规范（三条都必须遵守）

1. **缺失就缺失**：上游的空串、`MM`、`null`、无数据 → 一律 `None`，前端显示 `—`，**绝不写 0**。
2. **不冒充实时**：WRI 是快照、NDBC 有观测时刻、Digitraffic 是芬兰局部——各自在界面与 `meta.note` 明说。
3. **无坐标不许落图**：`lat`/`lon` 缺失的行照常展示，但标「无坐标」，绝不回落 `(0,0)`。

## 验收尺度

- 后端：新增 test 全绿；`ruff check` 干净；全量 pytest 只允许那 2 个既有失败。
- 前端：`npm test` 全绿；`npx tsc --noEmit` 为 0；`npm run build` 成功；**不在组件里用 `Array.prototype.at`**。
- 文档：README（图层/数据源/API 行）、首页 `DataSourcesPage.tsx`（+其 test）同步。
