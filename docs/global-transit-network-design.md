# 全球公交/地铁网络信息接入 设计方案

> 2026-09-12。目标：调研全球各大城市的公交/地铁公开数据源，核实真实可行性后接入。
> 与"共享单车"(CityBikes 800+运营商聚合) 同思路——不做几十个城市各自的定制对接，
> 找一个聚合信源覆盖尽量多城市，代价是这个聚合信源本身需要一个免费 Key。

---

## 一、调研结论

### 静态路网(线路+站点)：Transitland 是最优聚合入口

调研过 Mobility Database、Transitland 两个 GTFS(公交地铁标准数据格式)聚合目录：

- **Mobility Database**（mobilitydata.org）实测需要 OAuth（GCIP token）才能查询
  （`curl` 空 key 直接 302 到登录），认证流程比简单 API Key 重得多，不适合本项目
  "界面填一个 Key 就能用"的既有密钥面板模式。
- **Transitland v2**（`transit.land/api/v2/rest/`，Interline 运营）实测**空 key
  返回 401 `{"error":"Unauthorized"}`**，认证方式简单：query 参数 `apikey=` 或
  header `Authorization: apikey <key>`，与本项目 `key_store.py` 现有的
  "填一个 api_key 字段"模式完全匹配。免费层可用（有速率限制，具体数字未在文档
  页面查到，需要真实 key 才能实测）。**本次选它作为聚合入口**。
- Transitland 按 bbox / 经纬度+半径 检索 feed（`spec=gtfs` 过滤只要静态数据，
  `spec=gtfs-rt` 过滤实时），覆盖据其自身文档号称"数千个 feed、99+ 国家"，
  与 Mobility Database 同源(两者可追溯到同一个社区维护的 feed 目录血统)，
  实际覆盖面预计北美/欧洲更密集，其它地区随各地开放数据程度而定——如实告知
  用户"能查到的城市取决于该城市是否发布了 GTFS"，不承诺覆盖任意城市。

**关键发现（决定了架构）**：Transitland 不仅代理静态 GTFS 下载
（`GET /feeds/{feed_key}/download_latest_feed_version` 返回原始 zip），**还代理
已缓存的实时数据并可直接输出 GeoJSON**：
`GET /feeds/{feed_key}/download_latest_rt/vehicle_positions.geojson`
——这意味着"实时车辆位置"不需要为每个城市单独写协议解码器，一个 Key 覆盖
Transitland 已经代理的所有城市（多少城市真的发布了 GTFS-RT 车辆位置，需要
实测才知道，很可能大多数城市只有静态数据没有实时数据，如实展示"无实时数据"
而不是伪装成有）。

### 弃用方案：逐城市定制对接实时车辆位置

原计划里考虑过参照已有的 OVapi(荷兰)/Digitraffic(芬兰) 模式，为柏林
(VBB，免密钥)等城市单独接入。**实测后放弃**：

- 柏林 VBB 的免密钥端点(`production.gtfsrt.vbb.de/data`，已用 `gtfs-realtime-
  bindings` 库实测解码，5146 个 entity)**只有 TripUpdates(到站延误)，没有
  VehiclePositions(车辆经纬度)**——这类数据能回答"这趟车晚点多久"，回答不了
  "车在地图上哪个位置"，与本平台"georeferenced 可视化"的定位不匹配，且要把
  延误信息落到地图上还需要该城市的静态站点坐标(又要一份独立的 GTFS 静态数据源)。
- 逐城市定制意味着每加一个城市就要重新核实"它到底发布了 TripUpdates 还是
  VehiclePositions还是都没有"、重新写一版协议解码——不可扩展到"全球各大城市"
  这个要求。统一走 Transitland 聚合入口更符合"覆盖面广"的核心诉求，也更符合
  本项目"共享单车"那次已经验证过的聚合器模式。

---

## 二、接口设计（`backend/app/api/v1/transport.py`，与既有 OVapi/Digitraffic 相邻新增）

### 密钥登记

`key_store.py` 新增 `KeySource("transitland", "Transitland 全球公交地铁", (KeyField("api_key","API Key"),), "https://www.transit.land/documentation/rest-api", ("transitland_api_key",))`。认证走 query 参数 `apikey=`（已用 curl 核实空 key 返回 401，真实参数名核实自 Transitland 官方文档，用真实 key 测试通过与否需要用户配置后验证）。

### 端点 1：`GET /transport/transit/feeds?south=&west=&north=&east=`

代理 `GET https://transit.land/api/v2/rest/feeds?bbox={w},{s},{e},{n}&apikey=`，
归一化返回：
```jsonc
{
  "feeds": [{
    "id": "f-9q9-bart",           // Transitland 的 onestop_id，下面两个端点要用
    "name": "Bay Area Rapid Transit",
    "spec": "gtfs",                // 或 "gtfs-rt"（本端点只保留 gtfs 静态 feed）
    "country": "US"                // 若字段存在则填，不存在为 null，不编造
  }],
  "meta": {"count", "bbox", "configured": true|false}
}
```
bbox 跨度上限 3°（同 Sentinel-2/CBERS-4A 惯例），15 分钟缓存 + 单飞。未配置密钥
返回 `{"feeds":[],"meta":{"configured":false}}`（同 TomTom 事故检索的诚实降级
写法，不伪装成"该区域无信源"）。

### 端点 2：`GET /transport/transit/network?feed_id=`

**这是本次最复杂的部分——GTFS zip 解析，务必按下面的算法实现，不要即兴发挥**：

1. 代理 `GET /feeds/{feed_id}/download_latest_feed_version?apikey=` 下载 zip
   （真实城市可能高达 **100MB**——本会话实测芝加哥 CTA 官方 GTFS zip 就是
   99.5MB，`shapes.txt` 单文件 5200 万行 130 万行——**必须设置下载大小上限**，
   建议 `MAX_GTFS_ZIP_BYTES = 80 * 1024 * 1024`，超过直接 502 并说明"该城市
   路网数据过大，暂不支持"，不要尝试硬扛全部塞进内存）。
2. 解析顺序（**不要用 `csv.DictReader` 把 `shapes.txt` 整个读进内存**，真实城市
   这个文件可以有百万行）：
   a. 解析 `routes.txt`（通常几十到几百行，直接读进内存）：
      `route_id → {name: route_short_name or route_long_name, route_type: int,
      color: "#"+route_color if present else 按 route_type 给默认色}`。
      `route_type` 是 GTFS 标准整数枚举（**不要在代码里重新发明色板，直接按
      这张表映射**）：`0`=Tram/Light rail(浅蓝) `1`=Subway/Metro(深蓝)
      `2`=Rail(紫) `3`=Bus(绿) `4`=Ferry(青) `5`=Cable car(橙) `6`=Gondola(橙)
      `7`=Funicular(橙) `11`=Trolleybus(绿) `12`=Monorail(深蓝)；不在表里的
      整数一律灰色，不要报错。
   b. 解析 `trips.txt`（可能几万到几十万行，流式读取即可，不需要全部保留在
      内存——只需要边读边构建 `route_id → 第一个遇到的 shape_id`
      这一个字典，其它字段丢弃）。**同一路线的多个交路变体（去程/回程/区间车）
      只取遇到的第一个 shape_id 作为该路线的代表线形**，这是有意的简化，
      不追求还原每一条交路变体，需要在响应里加一句
      `"note": "每条线路仅展示一条代表性线形，不逐一区分交路变体"`。
      若某路线在 `trips.txt` 里找不到对应 shape_id（该 agency 没发布
      `shapes.txt` 或该路线没有关联 trip），该路线**不产出线形**（不要试图
      拿 stops 连线伪造一条路径）。
   c. 流式逐行扫描 `shapes.txt`（用 `csv.reader` 配合文件迭代器，逐行判断
      `shape_id` 是否在步骤 b 收集到的"需要的 shape_id 集合"里，是则追加坐标，
      不是则跳过，不缓存整份文件），每个 shape_id 内部按 `shape_pt_sequence`
      排序后连成 LineString。
   d. 解析 `stops.txt`：只保留 `location_type` 为空或 `0`（真实站台/车站，
      排除 `1`=站群父节点等中间层级，避免站点重复），提取
      `stop_id/stop_name/stop_lat/stop_lon`；行数上限
      `MAX_STOPS = 20000`，超过时**均匀采样**降到这个数量并在 meta 里如实
      标注"已抽样"，不要直接截断前 N 行（那样会系统性偏向文件里先列出的
      片区）。
3. 输出：
   ```jsonc
   {
     "routes": {"type":"FeatureCollection","features":[
       {"type":"Feature","geometry":{"type":"LineString","coordinates":[...]},
        "properties":{"route_id","name","route_type","color"}}
     ]},
     "stops": {"type":"FeatureCollection","features":[
       {"type":"Feature","geometry":{"type":"Point","coordinates":[lon,lat]},
        "properties":{"stop_id","name"}}
     ]},
     "meta": {"feed_id","route_count","stop_count","note": "...",
              "stops_sampled": true|false}
   }
   ```
4. **磁盘缓存**（同 `airline_routes.geojson`/Vantor 事件目录的既有模式）：
   按 `feed_id` 缓存解析结果到 `backend/data/transit_networks/{feed_id}.json`，
   7 天过期（GTFS 静态数据通常按周/月更新，不需要每次现查）。

### 端点 3：`GET /transport/transit/vehicles?feed_id=`

代理 `GET /feeds/{feed_id}/download_latest_rt/vehicle_positions.geojson?apikey=`，
原样透传其 GeoJSON（不强行重新归一化字段，Transitland 已经是标准 GeoJSON），
60 秒缓存（实时数据）。**该 feed 没有发布 VehiclePositions 时 Transitland 大概率
返回空或 404**——两种都要能落地为 `{"type":"FeatureCollection","features":[],
"meta":{"has_realtime": false}}` 这种明确"无实时数据"的形态，不是报错，也不是
静默空结果混淆"无数据"与"未配置密钥"（未配置密钥单独返回
`{"meta":{"configured": false}}`）。

---

## 三、前端设计

不做成 LayerPanel 里的手动勾选框（本会话刚在交通拥堵功能上踩过"图层没注册进
`/map/layers` 的 overlays 目录导致完全不可见"的坑，见
[[road-traffic-congestion-signals]]）——这次直接照抄 Sentinel-2/CBERS-4A/Vantor
的"Analysis 面板搜索按钮驱动 `toggleLayer()`"模式，天然不需要碰那个目录：

- `AnalysisPanel.tsx` 新增 `TransitSection()`：
  - "检索当前视口公交/地铁信源"按钮 → `GET /transport/transit/feeds`（用当前
    视口 bbox）→ 信源卡片列表（名称+国家）。
  - 点击某个信源卡片 → 依次请求 `GET /transport/transit/network?feed_id=`（
    展示路网+站点，`toggleLayer("transit-network")`）与
    `GET /transport/transit/vehicles?feed_id=`（若 `has_realtime` 为 true 才
    `toggleLayer("transit-vehicles")`，否则如实提示"该信源未发布实时车辆位置"
    并不开启该图层）。
  - 面板文案必须写明"覆盖范围取决于当地是否发布 GTFS 公开数据，不保证任意
    城市可查"，以及"每条线路仅展示一条代表性线形，不逐一区分交路变体/上下行"。
- `TransitNetworkLayer.tsx`：路线 `line` 图层按 `route_type` 用上面约定的配色
  （data-driven `match` 表达式），站点 `circle` 图层，图层 id
  `transit-network`（source id 用 `ggip-transit-network` 前缀，避免重蹈
  [[road-traffic-congestion-signals]] 里"MapLibre 真实 source/layer id 与
  逻辑图层 id 撞名"的教训）。
- `TransitVehiclesLayer.tsx`：车辆位置点，60 秒轮询刷新（图层开启时才轮询），
  图层 id `transit-vehicles`。
- `store/transitStore.ts`：`feeds`、`selectedFeedId`、`network`、`vehicles`、
  `hasRealtime`。

---

## 四、必须守住的纪律

1. **诚实标注覆盖边界**：不承诺任意城市都能查到，能查到什么取决于当地是否
   发布了 GTFS；能查到静态路网不代表有实时车辆位置。
2. **每条线路只展示代表性线形，不隐瞒这个简化**——响应里带 `note` 字段，前端
   面板文案必须把这句话展示给用户，不能藏在 meta 里没人看。
3. **GTFS zip 大小上限 + 流式解析 `shapes.txt`**：真实城市的 GTFS 可以到
   ~100MB、shapes.txt 百万行，不能假设"随便读进内存"在真实数据下也成立。
4. **区分"未配置密钥"与"该信源确实没有实时数据"与"该区域查不到任何信源"**
   三种状态，全部要有各自独立、不互相冒充的返回形态。
5. 本会话没有真实 Transitland Key，三个端点的真实数据链路都**没有做端到端
   验证**，只能验证："未配置密钥"的优雅降级路径、以及 GTFS zip 解析算法用
   本会话实测下载的真实芝加哥 CTA 官方 GTFS zip（keyless 直连，不经过
   Transitland）离线跑一遍，验证解析逻辑本身在真实大规模数据下不崩、产出
   合理。用户后续在"密钥"面板填入免费申请的 Transitland Key 后，三个端点
   才会真正打通，需要用户自己或下次会话补做一次真实浏览器点击验证。
