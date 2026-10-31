# 搜索功能升级（多源地理编码）——进展与待办

日期：2026-10-31。目标：把搜索框从「单一 Nominatim 源」升级为「多源聚合 + 更快 + 更智能 +
多语言 + 可切换搜索源」。方案已经确认采用**开放数据源多源聚合**（不做 Google/Apple/Bing/
百度/高德，因这些商业地图服务的 ToS 要求「结果必须在自家地图展示」，与项目免费/开放数据
定位冲突）。

## 一、方案（已确认）

- 后端多源聚合：并发查询 **Nominatim（OSM，免 key）**、**Photon（Komoot 维护的 OSM 搜索，
  免 key，本轮新增）**、**GeoNames（需免费用户名）**、**OpenCage（需免费 key）** 四个
  开放源，归一化、按坐标去重、importance 优先排序、LRU 缓存、支持 `sources` 过滤。
- 前端：SearchBox 加「源」下拉（自动/单源）+ 结果行「源」徽标。
- 未配置 key 的源标 `disabled`、上游失败标 `failed`，绝不把失败写成「0 结果」。

## 二、已完成（本轮，未提交）

工作区现状（HEAD = `2a5b016`）：

```
 M backend/app/api/v1/places.py          （新增 GET /places/search-all）
?? backend/app/services/geosearch.py     （聚合服务，4 源并发+归一+去重+排序+LRU）
?? backend/app/services/photon.py        （Photon 源服务，免 key，parse_feature 归一化）
?? backend/tests/test_geosearch.py       （5 项测试，已通过）
```

细节：

1. **`services/photon.py`**：Photon（`https://photon.komoot.io/api/`，免 key，返回 GeoJSON
   FeatureCollection）。`parse_feature` 归一化（GeoJSON 坐标序 [lon,lat]；`extent` = [w,s,e,n]；
   拼 `display_name`）。5 分钟缓存。失败静默返回空（由聚合层标 failed）。
2. **`services/geosearch.py`**：`search_all(q, limit, language, viewbox, bounded, sources)`。
   - `_FETCHERS` = nominatim/photon/geonames/opencage 四个取数函数，各返回 `(rows, status)`，
     status ∈ ok/empty/disabled/failed。
   - 归一化统一形状：`{source, display_name, latitude, longitude, category, place_type,
     importance, bbox, country_code}`。
   - 去重：`(round(lat,3), round(lon,3), 归一化名称前 40 字符)`。
   - 排序 `_score`：有 importance（Nominatim/OpenCage）直接作主分；无 importance
     （GeoNames/Photon）用人口对数归一化但**封顶 0.3**（避免 GeoNames 中文子串误配噪声
     顶掉最相关结果）。
   - GeoNames 每源取数收窄到 `max(1, min(limit, 5))`（它是对名称子串匹配的 gazetteer，
     对 CJK query 易误配，如「北京」匹配到「北井/Kitazakai」）。
   - LRU 缓存 60s（`_cache`，256 上限），保护 Nominatim 匿名 1 req/s 限流。
3. **`places.py`**：新增 `GET /places/search-all`，参数 `q/limit/language/viewbox/bounded/sources`。
4. **`tests/test_geosearch.py`**：5 项通过——聚合+source 标记、importance 优先、
   跨源按坐标去重、sources 过滤、失败降级不拖垮整批。

端到端实测（真实数据）：
- 「北京」聚合：nominatim「北京市」(imp 0.795) 排第一、geonames 10 条、opencage 1 条、
  photon 中文 empty。
- 仅 photon「London」：返回 Canada/UK 各两条，正常。

## 三、待办（继续时按此执行）

### P0（本轮收尾，必须）

1. **[ruff]** `geosearch.py:230` 的 `zip(wanted, results)` 需加 `strict=True`（B905，当前 1 处
   错误未修复）。
2. **[前端] api/map.ts**：新增 `searchPlacesAll(query, opts)` 调 `/places/search-all`；
   `types/index.ts` 的 `PlaceSearchResult` 需支持多源结果形状（或新建 `SearchAllResult`
   类型含 `source` 字段）。
3. **[前端] SearchBox.tsx**：加「源」下拉（自动 / Nominatim / GeoNames / OpenCage / Photon，
   未配置源灰显或标注）；结果行加源徽标（复用 SearchBox 现有 resultTypeLabel 风格）；默认
   「自动」走 search-all，单源时只传对应 source。
4. **[status/拓扑/数据源]**：新增 Photon 探针（status_catalog 或 status.py）+ 前端
   serviceConsumers 消费方映射（诚实口径：新源要可被状态页追踪）。
5. **[文档] README**：功能清单补充「多源搜索」；API 表 `/api/v1/places` 补充 `/search-all`。
6. **[验证]** 后端全量 pytest + ruff 全通过；前端全量 vitest + tsc + build；提交推送。

### P1（后续，本轮不做）

- 手动语言切换下拉（覆盖 `preferredSearchLanguages`，用户临时切 en/de/…）。
- 搜索历史、热门建议、拼音/模糊。

### 已知局限（诚实口径，记录在案）

- GeoNames 对 CJK query 存在名称子串误配（「北京」→「北井」等），已用「取数收窄 + 排序降权」
  缓解，但无法根治（上游固有行为）；前端必须用源徽标让用户知道结果来自哪个源。
- 各源索引/评分不同，同一地名排序/坐标可能有差异（已在 note 写明）。

## 四、关键契约（供继续时对齐）

`search_all` 返回：
```json
{
  "results": [{"source","display_name","latitude","longitude","category","place_type","importance","bbox","country_code"}],
  "sources": [{"id","name","status","count"}],
  "note": "…"
}
```
前端 SearchBox 当前调 `/places/search`（Nominatim 单源），需切换到 `/places/search-all`
（自动）或 `sources=<id>`（单源）。坐标结果（`parseCoordinateQuery`）仍在本地解析，不走后端。