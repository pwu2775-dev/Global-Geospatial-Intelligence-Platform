# 服务状态与拓扑登记说明（2026-10-13）

## 覆盖范围

当前登记 59 项扩展公共信源探测，登记 18 类鉴权信源，并补齐现有探针的具体消费方。登记依据为项目实际接口、图层和工具，不将外部地图跳转链接作为项目数据源。

列表与分类拓扑共用 `/api/v1/status/services/stream`；完整拓扑的信源名称与 `frontend/src/utils/serviceConsumers.ts` 一一对应。完整拓扑支持信源 → 消费方、消费方 → 信源的双向悬停/键盘聚焦高亮。状态圆点保留健康颜色，关联节点与连线使用主题强调色。

## 状态含义与频率

- 正常/缓慢/中断：公共端点响应与鉴权测试结果。公共连通性不等同于所有地区的数据完整度。
- 未检测：尚未配置密钥、接收机停用或尚未收到快照，灰色显示并单独统计。前端 MapTiler/Mapillary/OpenWeather 密钥独立于后端探针。
- 正常新增公共探测缓存 5 分钟；正常鉴权测试缓存 10 分钟，失败鉴权缓存 1 分钟。GeoNames 复用密钥面板的 JSON 语义校验，不将 HTTP 200 的额度错误视为正常。
- 本地 ADS-B/AIS 只读取现有接收结果，不主动启动连接；过期快照为缓慢。删除接收机后，完整的一轮 SSE 检测结束会清除旧节点。

## 新增公共信源

| 信源 | 分类 | 探测方法 |
| --- | --- | --- |
| EOX Sentinel-2 2024 Cesium | basemap | HEAD |
| Marine Regions 海上边界 | geo | HEAD |
| OpenInfraMap 基础设施 | infra | HEAD |
| OpenRailwayMap 铁路 | transport | HEAD |
| OpenSeaMap 海图 | transport | HEAD |
| OSM2World 三维建筑 | geo | GET |
| OSM 3D Model Repository | geo | POST |
| NASA POWER 气候资源 | weather | GET |
| Global Solar Atlas 太阳能 | economy | GET |
| IODA 网络中断 | humanitarian | GET |
| TfL 伦敦交通摄像头 | transport | HEAD |
| WSDOT 华盛顿摄像头 | transport | HEAD |
| 新加坡交通摄像头 | transport | HEAD |
| NDW 荷兰摄像头 | transport | HEAD |
| 台湾公路摄像头 | transport | HEAD |
| NZTA 新西兰摄像头 | transport | HEAD |
| ODOT 俄勒冈摄像头 | transport | HEAD |
| 香港交通摄像头 | transport | HEAD |
| Caltrans 加州摄像头 | transport | GET |
| NSW 澳大利亚摄像头 | transport | HEAD |
| Ontario 加拿大摄像头 | transport | HEAD |
| DriveBC 加拿大摄像头 | transport | HEAD |
| Calgary 加拿大摄像头 | transport | GET |
| adsbdb 航空器资料 | aircraft | GET |
| OurAirports 机场数据 | aircraft | HEAD |
| NGA 世界港口索引 | transport | HEAD |
| OVAPI 荷兰公交 | transport | HEAD |
| Digitraffic 道路传感器 | transport | GET |
| Open-Meteo 空气质量 | weather | GET |
| Open-Meteo 洪水 | weather | GET |
| NOAA 潮汐 | weather | GET |
| Live Cloud Maps 全球云图 | imagery | HEAD |
| AWS Terrarium 地形 | geo | HEAD |
| Mapterhorn 地形 | geo | HEAD |
| Macrostrat 地质 | geo | GET |
| Natural Earth 地理数据 | geo | HEAD |
| Wikidata 结构化数据 | geo | GET |
| Wikimedia Commons 在线照片 | imagery | GET |
| OsmAnd 照片索引 | imagery | GET |
| PLATEAU 日本建筑 | geo | GET |
| 美国财政部 FiscalData | economy | GET |
| UN Comtrade 贸易 | economy | GET |
| 英国 Carbon Intensity | economy | GET |
| OWID 能源数据 | economy | HEAD |
| WRI 全球发电厂 | infra | HEAD |
| WHO 疾病暴发 | humanitarian | GET |
| OpenSanctions OFAC | humanitarian | HEAD |
| Median Monitor 台湾空情 | military | HEAD |
| Element84 Sentinel STAC | imagery | GET |
| INPE CBERS STAC | imagery | GET |
| Vantor 开放灾害影像 | imagery | GET |
| KiwiSDR 接收站目录 | broadcast | HEAD |
| OpenStreetMap 官方瓦片 | basemap | HEAD |
| Esri Wayback 历史影像 | basemap | GET |

## 鉴权信源

| 信源 | 分类 |
| --- | --- |
| OpenWeatherMap 气象瓦片 | weather |
| MapTiler 地形/影像 | basemap |
| ACLED 冲突事件 | humanitarian |
| ReliefWeb 灾害目录 | humanitarian |
| FRED 经济数据 | economy |
| EIA 能源数据 | economy |
| Bing Maps 卫星影像 | basemap |
| TomTom 交通 | transport |
| Transitland 公交 | transport |
| Mapillary 街景 | imagery |
| NVD 漏洞数据库 | internal |
| NASA FIRMS 火点 | hazard |
| 天地图行政边界 | geo |
| OpenSky 到离港 OAuth | aircraft |
| Shoutcast 电台目录 | broadcast |
| OpenAQ 空气质量 | weather |
| OpenCage 地理编码 | geo |
| GeoNames 全球地名 | search |

## Cesium 云层排查与修改

源站实际 GET 返回 HTTP 200、有效 4096 × 2048 JPEG，允许跨域；本机 `/api/v1/map/clouds` 实际返回同尺寸图片。新增固定源同源代理，成功结果缓存 2 小时，校验 JPEG 标识并限制最大 8 MB；加载失败回退源站。

云层显隐/透明度更新从 preRender 移到 preUpdate，使其在生成绘制指令前执行；材质采用 flat，避免重复叠加 Phong 光照。保留原始云图阈值、高度渐隐和展示光源。面板显示加载中/已加载/失败，加载超时或失败后每分钟重试。默认低于 3,000 km 隐藏，10,000 km 完整显示；现实模式下夜侧云层会变暗。

按用户要求没有浏览器实测；源站和同源代理的响应已验证，实际 GPU 渲染效果待用户验收。

## 验证

后端状态/SSE/云图代理测试，前端类型检查、拓扑布局与双向高亮测试、Cesium 控件和云层纯函数测试通过；前端生产构建通过。

## 现有航空/海运信源产品扩展

同步新增 OurAirports 导航设施、Eurostat 机场统计、Eurostat 港口季度统计、UNCTAD 商船队、UNCTAD 在港绩效 5 个产品端点。世界银行节点追加航空/港口 WDI 消费方；具体查询口径与验证见 [现有信源扩展说明](existing-source-expansion-2026-10-13.md)。UNCTAD 探针确认元数据可达，真实业务数据由查询接口验证。