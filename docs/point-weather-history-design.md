# 点位历史气象参考图 —— 共享契约

2026-09-22。用户要求：点击地图任一点后右侧弹出的「气象详情」面板，新增一张历史参考图/表
（类似天气 App 的"过去12个月温度趋势"：今年曲线 + 历史同日均值虚线 + 可选叠加往年），
可读性/交互性要与本项目已有的城市热环境看板、全球气候面板一致。降水/湿度/风速同样需要。

**直接复用**已实现、已测试的 `frontend/src/components/Climate/charts/YearOverlayChart.tsx`
（`export default function YearOverlayChart({title, unit, years, source, note, digits, baseFrom, baseTo})`，
`years: {year:number, values:(number|null)[366]}[]`，自带：基线年均值带、悬停十字线读数、
"今天"同日历史最高/最低年标注、图例可隐藏/高亮某年、下拉框追加任意年份、数据表视图）。
**不要改这个文件**，只 import 使用；4 个指标各渲染一份，用标签页切换。

## 数据源（已真实请求验证，见下方"实测记录"）
- Open-Meteo **Archive API**：`https://archive-api.open-meteo.com/v1/archive?latitude=&longitude=&start_date=&end_date=&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max&timezone=auto`
  - 实测：`start_date=2026-09-14&end_date=2026-09-21`（即当日）能拿到数据，**滞后很小，不是通常认为的几天延迟**，可放心把"今年"曲线一路取到最近几天。
  - 实测：`1991-01-01`~`2020-12-31`（30 年、4 个变量）单次请求约 4 秒、返回约 355KB，可行但不便宜——**必须按经纬度做服务端缓存**，不能每次点击地图都重新拉。
  - 湿度字段是 `relative_humidity_2m_mean`（日均值），不是 max/min。
- Open-Meteo **Forecast API**（`api.open-meteo.com/v1/forecast`，`forecast_days=16`，`timezone=auto`）：补最近几天到未来 16 天的预报尾巴，拼在"今年"曲线的末尾。已实测确认 `daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,relative_humidity_2m_mean` 五个字段可以在同一次请求里直接拿到（湿度日均值不需要自己拿 hourly 聚合），字段名与 archive API 完全一致，直接拼接即可。
- 全部字段以 **kt/mm/%/km/h** 等真实单位为准，不要臆造单位换算。

## 后端 `GET /api/v1/weather/point-history`（backend/app/api/v1/weather.py 或新文件 backend/app/api/v1/weather_history.py + backend/app/services/weather_history.py）
Query: `lat, lon`（必填），`extra_years`（可选，逗号分隔的年份列表，最多 4 个，用于用户在前端额外勾选的历史年）。

```
Response = {
  lat, lon, generated_at: ISO,
  baseline_from: number, baseline_to: number,      // 固定 1991-2020
  current_year: number,
  metrics: {
    temp_max:      { unit: "°C",   name_zh: "每日最高气温", years: YearSeries[] },
    temp_min:      { unit: "°C",   name_zh: "每日最低气温", years: YearSeries[] },
    precipitation: { unit: "mm",   name_zh: "每日降水量",   years: YearSeries[] },
    humidity:      { unit: "%",    name_zh: "日均相对湿度", years: YearSeries[] },
    wind:          { unit: "km/h", name_zh: "每日最大风速", years: YearSeries[] },
  },
  source_name: "Open-Meteo Archive/Forecast API",
  source_url: "https://open-meteo.com/",
  note: string | null,   // 如实说明预报尾巴覆盖到哪天、若某一步失败则说明降级
}
YearSeries = { year: number, values: (number|null)[] }   // 长度 366，按"月-日"对齐到槽位，
                                                          // 平年 2 月 29 日(索引 59)为 null——
                                                          // 与 backend/app/services/climate.py
                                                          // 里 daily_by_year 对齐的规则完全一致，
                                                          // 可以直接复用/参考那段代码的对齐逻辑。
```
行为：
1. `years` 固定包含 **最近 15 个完整年**（`current_year-15` .. `current_year-1`）+ **当前年**（真实数据取到最近可用日，再用 forecast 的 16 天预报续到未来，预报部分与实测部分**必须是同一条 values 数组、只是来源不同**，前端不需要区分——按天覆盖即可，若某天两个来源都缺就是 null）。
2. `extra_years` 里如果有不在上面 15 年默认范围内的年份，额外单独请求补齐（一次 archive 请求可以指定任意起止年份，不必是连续区间时分别请求，但年份数最多 4 个，超出直接 422）。
3. **服务端缓存**：按 `round(lat,1)/round(lon,1)` 做 key，`baseline`（15 年历史）缓存 TTL 24 小时（历史数据几乎不变），`current_year`（含预报尾巴）缓存 TTL 30 分钟。参考本文件已有的 `_wxloc_cache`/`_grid_cache` 写法（`backend/app/api/v1/weather.py` 顶部已有类似的 `dict[str, tuple[float, dict]]` 模式，直接效仿，不要用 Redis）。
4. **诚实降级**：archive/forecast 任一请求失败，该指标缺的那部分年份/日期就是 `null`，`note` 里说明，**不得**编数据填充；不是"整个接口 500"，其它指标/年份能出的都要出。
5. 单元测试：日期对齐(复用/对照 climate.py 的规则)、15 年默认范围计算、extra_years 超过 4 个报 422、单个上游失败时其余指标仍返回、per-point 缓存命中不重复请求上游（mock httpx 验证调用次数）。全部离线 mock，不访问网络。跑 `cd backend && python -m pytest tests/test_weather_history.py -q` 与全量 `pytest -q`（基线 877 passed）。
6. 做一次**真实**调用（不进单测），验证：某个真实经纬度返回的 `metrics.temp_max.years` 至少包含 16 个 year 条目(15+当年)，当年数组末尾几天是否覆盖到今天附近，湿度字段确实是百分比范围(0-100)。

## 前端
### 新文件
- `frontend/src/api/weatherHistory.ts`：`fetchPointWeatherHistory(lat, lon, extraYears?: number[])`，仿照 `frontend/src/api/weather.ts` 的写法(`apiClient.get(...)`)。
- `frontend/src/components/Layout/PointWeatherHistory.tsx`（默认导出，props `{ lat: number; lon: number }`）：
  - 挂载点：`frontend/src/components/Layout/DetailPanel.tsx` 的 `WeatherView` 里，在现有 `48 小时气象图` 那个 section **之后**（即 `{fc && fc.daily && ...}` 那块"未来几日"列表之后，或紧接在它前面均可，你决定更合理的顺序），加一个新 section：`<SectionTitle>历史气象参考</SectionTitle><PointWeatherHistory lat={lat} lon={lon} />`。**只加这一处 JSX，不要改动 WeatherView 其余任何逻辑**（48 小时图、浮窗、当前实况等都不要动，那是这次会话前一部分刚修完的）。
  - 内部：请求 `/weather/point-history`（组件自己 `useEffect` 拉取，lat/lon 变化时用 `AbortController` 取消上一个请求，参照 `WeatherView` 自己的写法），拉取中/失败态要有文字提示（参照本文件里其它 section 的写法，例如"历史气象数据加载中…"/"历史气象数据暂不可用"，失败要展示后端返回的 detail，不吞错）。
  - 指标标签页：温度(同图叠加 temp_max 和 temp_min 两条 YearOverlayChart？**不要**——`YearOverlayChart` 一次只画一个指标的多年份叠加，所以温度拆成"最高温"/"最低温"两个可切换的子标签，加上"降水"/"湿度"/"风速"，共 5 个标签，横向 tab 切换，默认选中"最高温"。
  - 每个标签渲染一个 `<YearOverlayChart title={...} unit={...} years={metric.years} source={{name: resp.source_name, url: resp.source_url, fetchedAt: resp.generated_at}} note={...} digits={ 温度=1, 降水=1, 湿度=0, 风速=0 } baseFrom={resp.baseline_from} baseTo={resp.baseline_to} />`。
  - "用户可自由选择历年该点数据加入比较"：`YearOverlayChart` 自带的年份下拉框只能加**已经在 `years` 数组里**的年份（默认只有最近 15 年 + 今年）。如果用户想加更早的年份，本组件需要提供一个"添加更早年份"的输入(年份数字框 + 按钮)，选中后调用 `fetchPointWeatherHistory(lat, lon, extraYears=[...])` 重新请求(带上已经请求过的 extra_years 累加，去重，最多 4 个，超过时提示"最多同时对比 4 个额外年份，请先移除一个")，拿到新数据后合并进本地 state 的 `years` 数组（同一年份不重复），再重渲染。
  - 中文、无 emoji、军工暗色风格，沿用 `var(--text-*)` 等本文件已有的 CSS 变量写法(不要引入 `.ut-dash`/`.cl-root` 那类需要额外样式作用域的 token)。
- 测试 `frontend/src/components/Layout/PointWeatherHistory.test.tsx`：mock `apiClient`/`fetchPointWeatherHistory`，覆盖：加载态、失败态展示后端 detail、5 个标签渲染、切换标签、"添加更早年份"触发新请求并合并、超过 4 个额外年份时的提示。`frontend/src/api/weatherHistory.test.ts` 可选(纯粹是 apiClient.get 的薄封装，视情况决定要不要测)。
- 运行 `cd frontend && npx tsc --noEmit` 与 `npx vitest run` 你新增的测试文件全绿；再跑一次完整 `npx vitest run` 确认没有破坏既有测试（基线 756 passed）。

## 诚实性
- 图表标题/说明要写清「诊断/历史统计，不是官方气候预测」这类免责措辞不需要刻意加（这不是降尺度估算，是真实观测/再分析数据），但要如实标注数据来源与更新时间，预报尾巴部分要能让用户看出"这段是预报不是实测"（`YearOverlayChart` 目前没有区分预报/实测的视觉标记——如果做不到无缝复用，就在 `note` 文案里写清"最近 N 天为预报数据"，不强行改 YearOverlayChart 本身）。
