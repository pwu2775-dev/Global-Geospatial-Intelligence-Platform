# 医疗与科技数据扩展规划（待审阅）

> 日期：2026-10-26。状态：**已实施（2026-10-26）**——医疗/科技/教育三域落地；
> 教育域为实施时新增（用户追加），卡片迷你趋势（年度序列）与专题地图联动均已实现；
> 修正 SH.DTH.MORT（死亡人数）→ SH.DYN.MORT（死亡率）口径错误。目标：补齐宏观工作台的医疗与科技数据短板，
> 沿用项目既有的数据/图表设计规范（诚实口径、报告期标注、源失败不写 0），并复用
> 现有的国家专题地图基建做地图联动。本文审阅通过后再动工。

## 1. 现状盘点（短板在哪）

### 1.1 已有覆盖（避免重复建设）

| 领域 | 已有 | 位置 |
|---|---|---|
| 医疗·事件 | WHO 疾病暴发通报（DON，按国名解析落图）、GDACS 灾害（含疫情类）、ReliefWeb 人道通报 | 人道图层/宏观实时情报流 |
| 医疗·指标 | 出生时预期寿命、基本饮用水/环境卫生（挂在「民生」子页） | macro.INDICATORS |
| 科技·事件 | OONI 网络干预、IODA 断网、abuse.ch C2、CISA KEV、NVD、GDELT 科技新闻 | OSINT 图层/情报面板/宏观实时 |
| 科技·指标 | 无（宏观 25 项指标里科技类为 0） | —— |

### 1.2 缺口

- **医疗**：无「卫生体系」量化指标（医生/床位密度、卫生支出、免疫接种、儿童死亡等），
  宏观各国子页看不到一个国家的医疗卫生基本面；事件层有暴发通报但没有体系能力对照。
- **科技**：宏观完全没有科技维度（互联网渗透、研发投入、专利、高科技出口、移动/宽带）。
  科技事件丰富但"国家科技基本面"空白。

## 2. 信源调研结论（2026-10-26 本网络实测）

| 信源 | 结论 | 依据 |
|---|---|---|
| **世界银行 WDI** | **主信源（采纳）** | 免密钥；医疗/科技指标实测全部 200（医生密度、卫生支出%GDP、互联网用户%、研发%GDP、专利申请均验证）；项目已有 macro/thematic 管线、缓存、重试封装，增量成本最低。注意 `mrnev=1` 在**多国批量**路径会 400（roadmap 已有记录），按国家逐个查或用 date 范围 |
| WHO GHO API（ghoapi.azureedge.net） | 排除 | 网关稳定 500（4 种路径实测），且与 WDI 高度重叠 |
| UNICEF data / ITU DataHub | 排除 | Cloudflare 盾 403，本网络不可达 |
| M-Lab 网速 | 缓（P2 观察项） | 实测代理抖动中未打通，正确 API 路径待查；网速数据重（Ookla 教训），不阻塞本轮 |
| OWID CSV | 备选 | jsDelivr 可达但需逐数据集找路径；WDI 已覆盖本轮所需，不用 |

## 3. 指标设计（全部 WDI，免密钥）

### 3.1 医疗（10 项，WDI `SH.*`）

| id | WDI 代码 | 标签 | 单位 | 口径备注 |
|---|---|---|---|---|
| physicians | SH.MED.PHYS.ZS | 医生密度 | 人/千人 | 官方序列，多数国家 1–4 年一报 |
| nurses_midwives | SH.MED.NUMW.P3 | 护理与助产人员密度 | 人/千人 | 同上 |
| hospital_beds | SH.MED.BEDS.ZS | 医院床位密度 | 张/千人 | 覆盖年份不连续，缺失≠零 |
| health_exp_pct | SH.XPD.CHEX.GD.ZS | 卫生总支出占 GDP | % | 含公共+私人 |
| health_exp_pc | SH.XPD.CHEX.PC.CD | 人均卫生支出 | 美元 | 现价 |
| oop_exp_pct | SH.XPD.OOPC.CH.ZS | 自付医疗占比 | % | 越高＝保障越弱，标注方向 |
| uhc_index | SH.UHC.SRVS.CV.XD | 全民健康覆盖指数 | 0–100 | 服务覆盖综合指数 |
| immun_dpt | SH.IMM.IDPT | 百白破接种率 | % | 12–23 月龄 |
| immun_measles | SH.IMM.MEAS | 麻疹接种率 | % | 一剂 |
| child_mortality | SH.DTH.MORT | 五岁以下儿童死亡率 | ‰ | **方向反向**（越低越好），UI 标注 |

### 3.2 科技（8 项，WDI `IT.*`/`GB.*`/`IP.*`/`TX.*`）

| id | WDI 代码 | 标签 | 单位 | 口径备注 |
|---|---|---|---|---|
| internet_users | IT.NET.USER.ZS | 互联网使用人口占比 | % | 个体口径，ITU 数据经 WDI 转发 |
| mobile_subs | IT.CEL.SETS.P2 | 移动蜂窝签约 | 部/百人 | 可 >100（多卡） |
| broadband | IT.NET.BBND.P2 | 固定宽带签约 | 部/百人 | — |
| rnd_pct | GB.XPD.RSDV.GD.ZS | 研发支出占 GDP | % | 多国数年一报，缺失≠零 |
| patents | IP.PAT.RESD | 专利申请量（居民） | 件 | 受理口径非授权；中国等近年波动注明 |
| hightech_export | TX.VAL.TECH.CD | 高科技出口额 | 现价美元 | 制造业口径 |
| ict_imports | TM.VAL.ICTG.ZS.UN | ICT 货物进口占比 | % | 总货物进口中 ICT 占比 |
| ict_exports | TX.VAL.ICTG.ZS.UN | ICT 货物出口占比 | % | 同上 |

### 3.3 诚实口径（沿用项目规范，逐项落实）

1. 每张卡/行标注**报告期**（WDI 各指标年份不同步，绝不统一伪造成同年）。
2. **缺失不写 0**：显示「缺失」（医院床位/R&D/专利数年一报是常态）。
3. 方向性指标（自付占比、儿童死亡率）在 UI 明示"越低越好"。
4. 专利=受理申请非授权量；接种率=12–23 月龄口径；全部写进 description。
5. 源失败显示「源不可用」（既有 macro 管线行为，不变）。

## 4. 接入规划（分层）

### 4.1 后端（增量小，走既有管线）

1. **`services/macro.py` INDICATORS 扩表**：新增上列 18 项（带各自 description/口径备注），
   `get_metric` 的 WDI 取数路径直接复用；新增 `domain` 字段（health/tech）供分组。
2. **`economy.py /thematic`**：`domain` pattern 从 `^(economy|production)$` 扩为
   `^(economy|production|health|tech)$`——`services/thematic.py` 的 `metadata()` 表查找
   加两个 domain，**国家专题地图（ choropleth）零改动复用**。
3. **`macro.py /metric`** 的白名单校验随扩表自动放行。
4. 测试：INDICATORS 扩表项的 WDI 代码有效性（离线）、thematic domain 扩展路由、
   既有 1486+ 项回归。

### 4.2 前端宏观工作台（两个新子页 + 子页内国家联动）

1. **`MacroWorkspace.tsx` 的 pages 加两项**：
   - `["health", "医疗", Stethoscope]`、`["tech", "科技", Cpu]`（lucide 已在依赖内）。
2. **新组件 `MacroDomainSection.tsx`**（或并入 MacroDataViews）：复用既有 metrics 卡网格
   + 单指标趋势（点击卡片 → trend 子页看该国/全球历史序列）+ 多国对比（compare 管线）。
   「地区」子页（各国子页面）的画像表格自动纳入新指标（indicators 列表驱动）。
3. **地图联动（三处）**：
   - **国家专题地图**：医疗/科技任一指标可一键上色全球 choropleth（复用经济/生产已有的
     thematic 前端管线，见图例/分位/悬停）；
   - **「地区」子页「定位地图」**：沿用现有 locate() 飞行（新指标自动可用）；
   - **事件层对照**：医疗子页侧栏提示可对照的既有事件图层（WHO 疾病暴发通报点、
     GDACS 疫情类），科技子页提示 OONI/断网/KEV 图层——在子页面板底部给出
     「开启对应事件图层」按钮（调既有 toggleLayer），指标+事件一屏并读。
4. **宏观实时情报流**：不新增源（WHO/GDACS/NVD/KEV 已在流内），仅类目徽标微调
   （现有"健康/漏洞"类目保留）。

### 4.3 明确不做（本轮）

- WHO GHO/UNICEF/ITU（不可达）；M-Lab 网速（重数据+网络不稳，P2 观察）。
- 疫情实时统计（COVID 类历史专题，时效性已过）。
- 医院级/设备级 POI 图层（另一量级的调研，未授权抓取不碰）。

## 5. 工作量与验证预估

- 后端 ~0.5 天：扩表 18 项 + thematic domain 扩展 + 测试。
- 前端 ~1 天：两个子页 + MacroDomainSection + 地图联动按钮 + 联动测试。
- 验证：后端 pytest 全量回归；前端 vitest/typecheck/build；无头 Chrome 实测
  （子页渲染、指标卡报告期标注、专题地图上色、事件图层联动开关）。

## 6. 备选与风险

- **风险**：WDI 单请求偶发超时（本网络代理间歇抖动，实测约 50% 成功率）——既有
  `_get_json` 3 次重试 + 缓存（macro 已有）可覆盖；不新增自建镜像。
- **备选**：若审阅希望"事件感"更强，可加 **ReliefWeb 医疗类灾害**（现有人道管线加
  category 过滤，成本 ~0.5 天），或 WHO DON 的子分类标签上色（现有图层增强）。
- 数据滞后性：WDI 医疗指标普遍滞后 1–3 年，卡片口径文案必须带报告期（规范已含）。
