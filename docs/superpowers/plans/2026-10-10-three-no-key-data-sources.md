# 三个免密钥数据源接入 实现计划

> **面向 AI 代理的工作者：** 逐任务实现。步骤用复选框（`- [ ]`）跟踪。设计契约见
> `docs/superpowers/specs/2026-10-10-three-no-key-data-sources-design.md`，**实现前先读它**。
> 只允许新文件的批次交给 opencode/big-pickle（用 Write 工具写文件，本机 shell 是 PowerShell，
> 严禁 bash heredoc）；改动共享文件（local_data/路由/README/数据源页）一律由主控做并验收。

**目标：** 接入三个免密钥源——芬兰 AIS（海事实测）、WRI 全球电厂清单（能源真数据）、NOAA NDBC 浮标（海上实测）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `backend/app/services/ndbc.py`（新） | NDBC 站表 + 最新观测解析（免密钥） |
| `backend/app/services/power_plants.py`（新） | WRI 电厂 CSV 解析 + 检索（本地优先） |
| `backend/tests/test_ndbc.py`（新） | ndbc 服务测试（合成数据，不联网） |
| `backend/tests/test_power_plants.py`（新） | 电厂服务测试（合成数据） |
| `backend/app/services/local_data.py`（改·主控） | 登记 `wri-power-plants` |
| `backend/app/api/v1/ships.py`（改·主控） | 加 `GET /ships/finland` |
| `backend/app/api/v1/power.py`（改·主控） | 加 `/power/plants` `/power/plants/facets` |
| `backend/app/api/v1/ocean.py`（新·主控） | `GET /ocean/buoys` |
| `backend/app/api/router.py`（改·主控） | 注册 `ocean_router` |
| 前端 Power/电力海事各区块 + api 模块 + 测试（新·代理） | 三个前端区块 |
| README.md / DataSourcesPage / status / mcp_catalog（改·主控） | 文档与登记 |

---

## 任务 A（big-pickle：只建两个服务 + 测试）

- [ ] 读设计文档与 `services/owid_energy.py`（本地优先缓存的既有写法）、
      `services/local_data.py` 的 `local_file_or_none`。
- [ ] 写 `backend/app/services/ndbc.py`（契约见设计第三节）。
- [ ] 写 `backend/app/services/power_plants.py`（契约见设计第二节）。
- [ ] 写 `backend/tests/test_ndbc.py`、`backend/tests/test_power_plants.py`，
      全部用合成数据 + monkeypatch，不联网；覆盖设计里列的全部函数与诚实规则
      （`MM`→None、空串→None、capacity 缺失排序靠后、countries/facets 正确、load 失败抛异常、
      `estimated_generation_gwh` 逐年回调）。
- [ ] 自检：`cd backend; .venv\Scripts\python.exe -m pytest tests/test_ndbc.py tests/test_power_plants.py -q`
      全绿；`.venv\Scripts\python.exe -m ruff check app/services/ndbc.py app/services/power_plants.py tests/test_ndbc.py tests/test_power_plants.py` 无输出。
- [ ] 汇报。**绝不改动任务 A 四个文件之外的任何文件。**

## 任务 B（主控：共享文件接线 + 真数据验收）

- [ ] `local_data.py` 登记 `wri-power-plants`（11.4 MB，mirrors=()）。
- [ ] `ships.py` 加 `GET /ships/finland`（复用 Digitraffic 头，假造 `transport.py` 的写法）。
- [ ] `power.py` 加 `/power/plants` 与 `/power/plants/facets`。
- [ ] 新建 `ocean.py` + `router.py` 注册。
- [ ] 真数据端到端验证三端点；全量 pytest 只许既有 2 失败。

## 任务 C（big-pickle：前端三个区块）

- [ ] 读设计文档与 `Power/WorldEnergySection.tsx`、`Maritime/LocodeSearch.tsx`、`api/powerEnergy.ts`。
- [ ] `api/powerEnergy.ts` 加 `fetchPowerPlants*`；`api/maritime.ts` 或新 `api/marine.ts` 加
      `fetchFinlandAis`、`fetchBuoys`。
- [ ] `Power/PowerPlantsSection.tsx`（+挂进 `PowerPanel`）。
- [ ] MaritimePanel 加「芬兰 AIS」与「浮标实测」区块（不放子标签，滚动追加）。
- [ ] 新建测试文件覆盖：WRI note/非实时披露、无坐标标「无坐标」且不落图、
      容量缺失显示「—」不显示 0、芬兰 AIS 上游失败显示原因、浮标 `MM`→「—」。
- [ ] 自检：`cd frontend; npm test -- --reporter=dot`；`npx tsc --noEmit`；不用 `Array.at`。
- [ ] 汇报。只碰列出的前端文件与测试。

## 任务 D（主控：文档与收尾）

- [ ] README：三源入库（数据源列表、API 表 `/ships` `/power` `/ocean`、本地数据 +`wri-power-plants`）。
- [ ] `DataSourcesPage.tsx` + 其 test：三源条目 + 各自局限。
- [ ] `status.py` +2 探针（Digitraffic 芬兰 AIS、NDBC）；`mcp_catalog.py` +3 图层
      （`movement.finland_ais`、`movement.ndbc_buoys`、`energy.power_plants`，如适用）。
- [ ] 全量验证 + commit + push，本地==远端。