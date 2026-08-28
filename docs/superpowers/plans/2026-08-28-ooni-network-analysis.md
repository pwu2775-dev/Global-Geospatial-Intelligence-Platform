# OONI 网络干预分析实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 将 OONI 国家级网络干预测量聚合、地图着色、趋势与 ASN/测试类型/域名下钻接入 GGIP 现有分析页。

**架构：** 后端专用 OONI 服务白名单化调用官方 aggregation/measurements API，计算统一统计口径并短时缓存；前端专用 API/hook 管理可取消请求，Zustand 保存交互状态，MapLibre 原生国家 Polygon 图层负责空间表达，现有 AnalysisPanel 以折叠节呈现紧凑可视化。国家边界沿用 Natural Earth，OONI 不被伪装成精确点数据。

**技术栈：** FastAPI、httpx、pytest、React 18、TypeScript、Zustand、MapLibre GL JS、Vitest。

---

## 文件结构

- 创建 `backend/app/services/ooni.py`：OONI 参数映射、上游请求、统计归一化、缓存与降级。
- 创建 `backend/tests/test_ooni_service.py`：统计口径、白名单、低样本、缓存/错误测试。
- 修改 `backend/app/api/v1/osint.py`：增加两个严格参数验证的 OONI 路由。
- 修改 `backend/app/api/v1/map.py`：登记 `osint-ooni` 图层。
- 创建 `frontend/src/api/ooni.ts`：共享 DTO、API 请求与 AbortSignal。
- 创建 `frontend/src/api/ooni.test.ts`：URL 参数和 abort 行为测试。
- 修改 `frontend/src/store/analysisStore.ts`：OONI 控件和展示状态。
- 创建 `frontend/src/store/analysisStore.test.ts`：默认值、参数切换、关闭清理测试。
- 创建 `frontend/src/hooks/useOoniData.ts`：国家/详情请求、竞态取消和错误状态。
- 创建 `frontend/src/utils/ooni.ts`：Natural Earth ISO 字段关联与图层 GeoJSON 生成。
- 创建 `frontend/src/utils/ooni.test.ts`：关联、比率和低样本属性测试。
- 创建 `frontend/src/components/MapView/OoniCountryLayer.tsx`：国家 fill/line/selection 图层及 hover/click。
- 修改 `frontend/src/components/MapView/MapWorkspace.tsx`：挂载图层。
- 修改 `frontend/src/components/MapView/MapInteractions.tsx`：将 OONI 面层纳入点击抑制清单。
- 修改 `frontend/src/components/Analysis/AnalysisPanel.tsx`：折叠节、OONI 控件、趋势和下钻表格。
- 修改 `frontend/src/components/MapView/LayerPanel.tsx`：中文名称/描述。
- 修改 `docs/roadmap.md`：完成项和数据源核查结论。

### 任务 1：后端 OONI 统计核心

- [ ] **步骤 1：编写失败测试**

在 `backend/tests/test_ooni_service.py` 覆盖：

```python
def test_normalize_bucket_excludes_failures_from_rate():
    out = normalize_bucket({"ok_count": 70, "anomaly_count": 20,
                            "confirmed_count": 10, "failure_count": 50,
                            "measurement_count": 150})
    assert out["valid_count"] == 100
    assert out["anomaly_rate"] == 0.3
    assert out["failure_rate"] == 1 / 3


def test_build_query_rejects_unknown_category():
    with pytest.raises(ValueError):
        build_aggregation_params("7d", "arbitrary", axis_x="probe_cc")
```

同时测试 `valid_count=0`、`sample_sufficient=valid_count>=100`、窗口日期、类别白名单和上游 429 旧缓存降级。

- [ ] **步骤 2：运行测试确认失败**

运行：`python -m pytest backend/tests/test_ooni_service.py -q`  
预期：FAIL，`app.services.ooni` 尚不存在。

- [ ] **步骤 3：实现最小服务**

实现固定映射：

```python
WINDOW_DAYS = {"24h": 1, "7d": 7, "30d": 30}
CATEGORY_TESTS = {
    "web": ("web_connectivity",),
    "im": ("whatsapp", "facebook_messenger", "telegram"),
    "circumvention": ("tor", "psiphon", "riseupvpn"),
}
```

提供 `normalize_bucket`、`fetch_countries`、`fetch_country_detail`。多个 test_name 不能用未验证的自造语法时逐项请求并在服务端合并。缓存键包含窗口、类别、国家；全球 TTL 900 秒，详情 TTL 600 秒。域名榜单必须有请求页数/记录数硬上限并返回 `available` 状态。

- [ ] **步骤 4：运行测试确认通过**

运行：`python -m pytest backend/tests/test_ooni_service.py -q`  
预期：全部 PASS。

- [ ] **步骤 5：提交**

```bash
git add backend/app/services/ooni.py backend/tests/test_ooni_service.py
git commit -m "feat(网络分析): 增加 OONI 聚合服务与统计口径"
```

### 任务 2：后端 API 与图层登记

- [ ] **步骤 1：补充失败的路由测试**

在同一测试文件通过 FastAPI TestClient 或直接调用路由参数层验证：非法 `window/category/cc` 返回 422；合法 countries/detail 返回固定 DTO。

- [ ] **步骤 2：运行测试确认失败**

运行：`python -m pytest backend/tests/test_ooni_service.py -q`  
预期：OONI 路由不存在或断言失败。

- [ ] **步骤 3：实现路由与登记**

在 `osint.py` 增加：

```python
@router.get("/ooni/countries")
async def ooni_countries(window: Literal["24h", "7d", "30d"] = "7d",
                         category: Literal["web", "im", "circumvention"] = "web"):
    return await ooni_service.fetch_countries(window, category)

@router.get("/ooni/country/{cc}")
async def ooni_country(cc: str, ...):
    if not re.fullmatch(r"[A-Za-z]{2}", cc):
        raise HTTPException(422, "country code must be ISO alpha-2")
    return await ooni_service.fetch_country_detail(cc.upper(), window, category)
```

在 `map.py` 登记默认关闭的 `osint-ooni`。

- [ ] **步骤 4：运行后端测试**

运行：`python -m pytest backend/tests/test_ooni_service.py backend/tests/test_geo_service_stats.py -q`  
预期：全部 PASS。

- [ ] **步骤 5：提交**

```bash
git add backend/app/api/v1/osint.py backend/app/api/v1/map.py backend/tests/test_ooni_service.py
git commit -m "feat(API): 提供 OONI 国家总览与下钻接口"
```

### 任务 3：前端类型、状态与请求竞态

- [ ] **步骤 1：编写失败测试**

`analysisStore.test.ts` 验证默认 7d/web/null、关闭时清除选择与详情；`ooni.test.ts` 验证请求 URL 和 AbortSignal 传递。

- [ ] **步骤 2：运行测试确认失败**

运行：`npm test -- --run src/store/analysisStore.test.ts src/api/ooni.test.ts`（目录 `frontend`）  
预期：缺少模块/字段而 FAIL。

- [ ] **步骤 3：实现类型、store 与 API**

`api/ooni.ts` 定义 `OoniCounts`、`OoniCountrySummary`、`OoniCountryDetail`、趋势/排名 DTO；请求函数只允许联合类型参数并接受 `AbortSignal`。扩展 store 的 OONI 字段/setter，保持非持久化。

- [ ] **步骤 4：实现 useOoniData**

hook 使用 effect 内 `AbortController`；参数变化取消旧请求；只允许当前请求写回；关闭时清理 loading/error/selection/detail。国家详情仅在启用且有选择时请求。

- [ ] **步骤 5：运行测试和类型检查**

运行：`npm test -- --run src/store/analysisStore.test.ts src/api/ooni.test.ts && npm run typecheck`  
预期：PASS，TypeScript 0 errors。

- [ ] **步骤 6：提交**

```bash
git add frontend/src/api/ooni.ts frontend/src/api/ooni.test.ts frontend/src/store/analysisStore.ts frontend/src/store/analysisStore.test.ts frontend/src/hooks/useOoniData.ts
git commit -m "feat(网络分析): 增加 OONI 前端状态与可取消请求"
```

### 任务 4：国家聚合 GeoJSON 与原生地图图层

- [ ] **步骤 1：编写关联失败测试**

`utils/ooni.test.ts` 提供包含 `ISO_A2`、`WB_A2`、`ADM0_A3` 的边界样例，验证 ISO A2 正确关联；`-99` 不误关联；低样本属性为 `sample_sufficient=false`。

- [ ] **步骤 2：运行测试确认失败**

运行：`npm test -- --run src/utils/ooni.test.ts`  
预期：模块不存在。

- [ ] **步骤 3：实现纯函数**

`utils/ooni.ts` 导出 `countryCodeOfFeature` 与 `joinOoniCountries`；不修改输入 GeoJSON；把统计平铺到 feature properties；没有统计的国家标 `has_data=false`。

- [ ] **步骤 4：实现 OoniCountryLayer**

组件通过 `useReconcile` 创建 source/fill/line/selected line；请求边界一次并复用内存；统计变化只调用 `GeoJSONSource.setData`。导出 `OONI_PICK_LAYERS`。hover popup 必须用 `esc`，click 写 selectedCountry；清理所有监听器、图层、source 和 popup。

- [ ] **步骤 5：挂载与交互抑制**

在 `MapWorkspace.tsx` 挂载组件，在 `MapInteractions.tsx` 展开 `OONI_PICK_LAYERS`，避免同时触发天气检查器。

- [ ] **步骤 6：运行测试和类型检查**

运行：`npm test -- --run src/utils/ooni.test.ts src/components/MapView/MapNavigationLifecycle.test.tsx && npm run typecheck`  
预期：全部 PASS。

- [ ] **步骤 7：提交**

```bash
git add frontend/src/utils/ooni.ts frontend/src/utils/ooni.test.ts frontend/src/components/MapView/OoniCountryLayer.tsx frontend/src/components/MapView/MapWorkspace.tsx frontend/src/components/MapView/MapInteractions.tsx
git commit -m "feat(图层): 增加 OONI 国家级网络干预聚合图"
```

### 任务 5：紧凑分析面板与可视化

- [ ] **步骤 1：提取面板公共原语**

保持已有 `segBtn`、`Toggle`、`StatRow`、`Hint` 外观；增加 `AnalysisSection` 折叠容器，使密度、设施覆盖、OONI 默认仅展开最近操作项，开关状态不随折叠改变。

- [ ] **步骤 2：实现 OONI 控件与概览**

新增 `OoniSection`：主开关与 mapStore `osint-ooni` 同步；24h/7d/30d；网站/即时通信/规避工具；加载/错误/旧缓存/空状态；全球或选中国家三 KPI。

- [ ] **步骤 3：实现可访问趋势图**

新增小型内联 SVG 单轴趋势图；固定 ok/anomaly+confirmed/failure 三种状态；有图例；鼠标/键盘焦点显示当日 tooltip；下方保留可读表格或 aria 标签。不得双轴、渐变彩虹或逐点常驻数字。

- [ ] **步骤 4：实现下钻表格**

ASN/测试类型/域名页签；支持按测量量/异常率排序；域名不可用时展示后端原因；所有字符串走 React 文本渲染，不使用 `dangerouslySetInnerHTML`。

- [ ] **步骤 5：图层中文文案**

`LayerPanel.tsx` 增加“网络干预测量 / OONI 国家级异常与已确认测量聚合”。

- [ ] **步骤 6：验证前端**

运行：`npm test -- --run && npm run typecheck && npm run build`  
预期：全套测试、类型检查和生产构建通过。

- [ ] **步骤 7：提交**

```bash
git add frontend/src/components/Analysis/AnalysisPanel.tsx frontend/src/components/MapView/LayerPanel.tsx
git commit -m "feat(分析面板): 增加 OONI 趋势与网络下钻"
```

### 任务 6：真实接口、界面与回归验收

- [ ] **步骤 1：运行完整后端测试**

运行：`python -m pytest backend/tests -q`  
预期：全部 PASS；若环境依赖型既有测试失败，记录精确失败并确认与本改动无关。

- [ ] **步骤 2：运行完整前端验证**

运行：`npm test -- --run && npm run typecheck && npm run build`（目录 `frontend`）  
预期：全部 PASS。

- [ ] **步骤 3：启动真实应用**

使用项目 `run` 技能启动后端/前端；验证 `/api/v1/osint/ooni/countries`、`/country/IR`、非法参数及 OONI 429/失败降级。

- [ ] **步骤 4：浏览器验收**

检查：图层开关同步；国家着色；hover/click；7d 默认；三类别切换；ASN/测试/域名页签；低样本、许可和方法提示；pitch/rotation/globe 地理锚定；1080p 面板无横向溢出和不受控堆叠。

- [ ] **步骤 5：更新路线图**

在 `docs/roadmap.md` 将 OONI 标为已完成；保留 Digital Attack Map/Kaspersky/GSMA 因无可确认开放 API 而未接入的说明。

- [ ] **步骤 6：最终审查与提交**

运行 `git diff --check`、检查 `git status`，只提交本任务文件，不提交 `.superpowers/`、`.claude/worktrees/` 或 `output/`。

```bash
git add docs/roadmap.md
git commit -m "docs(roadmap): 记录 OONI 网络干预分析接入"
```
