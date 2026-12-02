# GGIP 首次启动指引（First-run Tour）设计

日期：2026-12-01。范围：仅 `frontend/src`。不引入新依赖。

## 1. 目标

- 新用户第一次进入地图页，在 **3 分钟内**知道：有三个工作区、侧栏有哪些主要面板、顶栏预设与警铃是什么、AI 助手需要先配模型连接、密钥是可选的。
- 老用户（已看过指引）零打扰：不弹窗、不占焦点、不改任何设置。
- 指引只"讲"不"改"：不替用户切工作区、不开图层、不填密钥。所有跳转按钮都只是把用户送到对应入口。

## 2. 与现有首次声明弹窗的先后顺序

现有链路：进入地图页 → `Sidebar` 挂载 → `<FirstRunNotice />` 检查 `ggip-first-run-notice`，未确认则弹「使用声明」。

新顺序：**使用声明 → 指引**。理由：声明是合规性质（数据来源/使用范围/隐私），必须先于任何功能介绍；`BoundaryDisclaimer` 只在用户主动打开边界图层时才弹，与本指引无冲突。

衔接方式：`FirstRunNotice` 点「我已了解」后 `setOpen(false)`；**等 `FadeModal` 淡出结束、DOM 卸载后**（`onExited` 回调）才把 `useUIStore.tourPending` 置 `"auto"`（仅当指引未看过）。`FirstRunTour` 挂在 `Sidebar` 里 `<FirstRunNotice />` 之后，监听 `tourPending` 为 `"auto"` 且未看过时启动。这样：

- 声明弹窗**淡出完**指引才出现，不会在淡出的半秒里两个弹窗叠在一起。`FadeModal` 新增可选 `onExited`：监听遮罩自身 `transitionend` 后触发；`transitionend` 没触发时由已有的兜底定时器（`DURATION * 4`）兜底。
- 关掉动效开关（`modalFx=false`）时 `FadeModal` 关闭即同步卸载，`onExited` 立刻触发，不需要等待。
- 老用户（声明已确认）刷新后 `FirstRunNotice` 不弹，`tourPending` 保持 `false`，指引自然不出现；由 `FirstRunTour` 自己在挂载时补查一次「声明已确认 且 指引未看过」（覆盖"声明 v1 已确认、本次升级新增指引"的存量用户）。
- `FadeModal` 的 zIndex 为 500，指引遮罩层 zIndex 600，即便时序异常也不会被盖住。

## 3. 流程（共 7 步 + 结束页）

每步一个目标元素（`data-tour` 属性锚点，不用易变的 class 或结构选择器）。文案在 `i18n/catalogs/firstRunTour.ts`。

| # | id | 讲什么 | 目标锚点 | 高亮组件/选择器 |
|---|---|---|---|---|
| 0 | welcome | 欢迎 + "约 1 分钟，可随时 Esc 跳过" | 无（居中卡片） | — |
| 1 | workspace | 三个工作区：二维地图 / 三维地球 / 太阳系，视角互相交接 | 侧栏「图层」页内的入口 | `[data-tour="workspace-cesium"]`、`[data-tour="workspace-solar"]`（在 `Sidebar.tsx` 的 `EnterCesiumButton` / `EnterSolarSystemButton` 外包一层） |
| 2 | sidebar | 左侧图标条 = 全部面板：图层/搜索/航空/海事…/宏观/新闻/智能体/外观 | 整条图标条 | `.ggip-rail` |
| 3 | presets | 顶栏预设：一键开关一组图层（航空/海事/气象…） | 预设按钮行 | `.ggip-preset-row` |
| 4 | alerts | 警铃：高权重事件汇总，悬停展开 | 警铃按钮 | `[data-tour="alerts"]`（`AlertBell.tsx` 的按钮加该属性） |
| 5 | news | 新闻面板：约 108 家 RSS，跨源聚类；AI 简报需配模型 | 侧栏「新闻」页签 | `[data-tab-id="news"]` |
| 6 | agent | AI 助手：会调用平台数据工具并把结论推回地图；**需先配模型连接**。卡片上有「去密钥面板配模型」按钮 | 侧栏「智能体」页签 | `[data-tab-id="agent"]` |
| 7 | keys | 密钥面板：可选。不配也能用大部分功能；AI 模型连接也在这里 | 侧栏「密钥」页签 | `[data-tab-id="keys"]` |
| end | done | 结束：提示"可从「关于」重看"，按钮「完成」 | 无 | — |

步骤 6 的「去密钥面板配模型」：点击后结束指引、标记已看、执行 `useUIStore.setState({ sidebarTab: "keys", keysAnchor: "ai-connections" })`（复用 `AgentChat.tsx:217` 同一机制，`KeysPanel.tsx:398` 已处理滚动与高亮）。

步骤 1 需要侧栏处于「图层」页签且未收起才能找到目标。处理见 §4 降级。

## 4. 交互

- **上一步 / 下一步 / 跳过**：卡片底部三个按钮；最后一步「下一步」变「完成」。第一步禁用「上一步」。
- **Esc** 关闭并标记已看（视为完成）。**←/→** 切换步骤。键盘监听挂在 `window`，`e.stopPropagation()` 防止 ←/→ 同时平移地图（Cesium 键盘控制用的是 canvas 焦点，遮罩层截获点击后不会获得焦点，但保险起见仍阻止冒泡）。
- **遮罩**：四个 `position: fixed` 的矩形拼出镂空（上/下/左/右），镂空区域 = 目标 `getBoundingClientRect()` 外扩 6px，经 `toCssPx()` 换算成 CSS 像素（页面缩放下 `getBoundingClientRect` 返回视觉像素，见 `utils/pageZoom.ts`）。遮罩 `pointer-events: auto` 拦截点击（防止用户在引导中途误操作），目标区域由镂空自然可见但不可点。
- **卡片定位**：优先放在目标右侧（侧栏目标）或下方（顶栏目标）；用 `viewportW()/viewportH()` 做贴边夹取。
- **重看入口**：`AboutModal` 底部新增按钮「重看入门指引」，点击后 `onClose()` 并 `startTour()`（不重置已看状态，只是播放）。
- **降级**（目标元素不存在）：
  - 通用：`document.querySelector(selector)` 为 null → 该步**不画镂空**，卡片居中显示，文案末尾追加目录 `targetMissing` 提示"（该入口当前未显示）"。步骤仍可下一步，不跳过。
  - 侧栏收起：步骤 1/5/6/7 的目标在 `.ggip-rail` 里始终存在（图标条不随收起消失），但步骤 1 的两个入口在内容面板里。进入步骤 1 时若 `document.querySelector('[data-tour="workspace-cesium"]')` 为 null，调用 `useUIStore.setState({ sidebarTab: "layers" })`（`Sidebar.tsx:493` 的 effect 会展开侧栏并切到图层页），220ms 后重算位置。这只改变侧栏展开状态，不改图层/视角，属于可接受的 UI 状态变更。
  - 非MapLibre 工作区：指引只在 `MapWorkspace` 内挂载（`Sidebar` 在 `MapWorkspace.tsx:283`），Cesium/太阳系工作区没有侧栏，指引自然不出现；若用户在指引中途切走，`Sidebar` 卸载 → 指引卸载，`tourPending` 已消费为 `false`，不会再次自动弹出。
  - 目标在屏幕外：`readRect` 先 `el.scrollIntoView({ block: "nearest", inline: "nearest" })` 再量。侧栏图标条可滚动，「智能体」「密钥」页签在 1080 高屏上落在可视区外，不滚进来量到的坐标是错的。
  - 窗口 resize / 侧栏宽度动画：监听 `resize` 与每步 `setTimeout(…, 220)` 重算一次（侧栏 `width 0.18s ease` 过渡，见 `Sidebar.tsx:630`）。
- **卡片定位**：优先放在目标右侧（侧栏目标）或下方（顶栏目标）；用 `viewportW()/viewportH()` 做贴边夹取。卡片高度用 ref + `useLayoutEffect` 量实际值（`cardH`），`placeCard` 按实际高度夹在视口内（不再写死 220；220 只作量到之前的估计值）。

## 5. 状态

- **已看过**：`localStorage["ggip-first-run-tour"] = "<version>"`，与 `FirstRunNotice` 同模式（值等于当前版本才算看过）。
- **版本号**：`FIRST_RUN_TOUR_VERSION = "1"`。
- **新功能亮点（只提示新增步骤）**：每步定义里带 `since: number`。存储值记录用户看过的**最大步骤版本**。启动时：若未看过 → 完整指引；若已看过但存在 `since > seenVersion` 的步骤 → 只播放这些步骤的"亮点"子集（`mode: "whatsnew"`，卡片标题改为「新功能」）。看完后写入新的最大 `since`（与 `FIRST_RUN_TOUR_VERSION` 取较大者）。v1 所有步骤 `since: 1`，机制先建好、不额外弹。
- **启动请求**：`useUIStore` 新增 `tourPending: false | "auto" | "full"`（不持久化，与 `sidebarTab` 同样在 `partialize` 里排除）。`"auto"`：声明确认后接续，按已看版本决定播哪些；`"full"`：从「关于」重看，无视已看记录播完整指引，且**不改动**已看记录。
- **桌面版同步**：`desktopSettingsSync.ts` 同步整份 localStorage（`snapshot` 遍历所有键），`ggip-first-run-tour` 以 `ggip-` 开头会自动被备份/恢复，无需改后端。浏览器版按 origin 存储，与桌面版互不相通（现状，与声明弹窗一致）。

## 6. 三语、界面风格、缩放、动效

- 三语走 catalogs：`i18n/catalogs/firstRunTour.ts` 导出 `FIRST_RUN_TOUR_TEXT: Record<string, Trio>`，`incompleteIds` 与 `jaNotCopiedFromZh.test.ts` 自动覆盖（后者 `import.meta.glob("./catalogs/*.ts")`）。
- 页签名等动态文案不在目录里重复，步骤定义只存锚点；卡片上"这是哪个页签"用目录里手写的名称（三语），避免在 catalogs 模式下调用 `t()` 的键联合类型。
- 颜色全部用变量：`--panel-bg`、`--border`、`--accent`、`--accent-hi`、`--text-1/2/3`、`--bg-active`。镂空描边 `--accent-hi`。三种风格/亮暗色由变量自动适配，不写死色值。
- 遮罩半透明 `rgba(0,0,0,0.55)`（与 `FadeModal` 同量级，亮色主题下也用暗遮罩以保证镂空突出）。
- 缩放：所有 fixed 定位的数值来自 `toCssPx()`；最大高度 `calc(80 * var(--zvh))`；不写 vh/vw。
- 动效（卡片、镂空、遮罩三者同一时长与缓动，切步骤时一起平滑移动）：
  - **时长与缓动**：统一 `240ms cubic-bezier(0.22, 1, 0.36, 1)`（ease-out）。镂空与四块遮罩 `transition: all`；卡片只过渡 `left top width height transform`（不写 `all`，避免 `background` 等被一起插值）。
  - **切步骤**：`useLayoutEffect` 在绘制前同步量一次新目标位置，镂空和卡片在同一帧改到新坐标，由 CSS 过渡滑过去。卡片是同一个 DOM 节点、只改 style 数值，所以居中步骤 ↔ 贴边步骤之间也是连续滑动，不会跳。高度变化（不同步骤文案长短不同）同样走 `height` 过渡。
  - **首次出现不飞入**：入场分 `enter → in` 两个阶段。`enter` 阶段整层 `opacity: 0`、卡片 `scale(0.98)`，同一轮 layout effect 里先量卡片实际高度（位置按实际高度重算），等高度稳定后强制回流（读 `offsetHeight`，与 `FadeModal` 同一技巧，不依赖 rAF），再翻到 `in`。所以第一帧就在最终位置，只会原地淡入 + 轻微缩放，不会从 (0,0) 飞进来。
  - **关闭淡出**：`finish()` 先置 `closing`（整层 `opacity: 0`、卡片 `pointer-events: none`、不再响应 Esc/方向键），监听**容器自身**的 `transitionend` 才卸载；`DURATION * 4` 兜底定时器防止 `transitionend` 不触发。
  - **尊重动效设置**：`useAppearanceStore.modalFx` 为 `false` 或 `document.documentElement.dataset.motion === "reduced"` 时，所有 `transition` 为 `none`，入场直接可见、关闭直接卸载。`:root[data-motion="reduced"]` 另由 `index.css` 全局压成 0.01ms。
  - 不引入第三方动画库。

## 7. 不做什么（YAGNI）

**不引入第三方引导库**（driver.js / react-joyride / shepherd）。理由：
1. 需求面很窄（8 步、线性、单页），自研约 300 行；库带来的体积（driver.js ~20KB gz）与样式覆盖成本（本项目三种界面风格 + CSS zoom，库的 popover 定位不经过 `toCssPx` 换算会偏位）不划算。
2. 仓库已有全部积木：`FadeModal`、`useCatalog`、`pageZoom`、`uiStore`。
3. 没有多页路由引导、无 localStorage 以外的进度保存需求。

也不做：进度条（8 步用 "3 / 8" 文本足够）、按角色/语言差异化步骤、视频/图片。（原「不自动滚动目标到可视区」已改：目标可能落在可滚动的侧栏图标条可视区外，`readRect` 现在先 `scrollIntoView({ block: "nearest", inline: "nearest" })` 再量。）

## 8. 组件与文件划分

**新建**

| 文件 | 职责 |
|---|---|
| `components/Layout/FirstRunTour.tsx` | 指引容器：读状态、键盘、遮罩、卡片、定位与降级。导出 `FIRST_RUN_TOUR_KEY`、`FIRST_RUN_TOUR_VERSION`、`startTour(mode?)`、`tourSeenVersion()`、`writeTourSeen(v)`、`collectTourSteps(seen)` |
| `components/Layout/firstRunTourSteps.ts` | 步骤定义（id、selector、since、side）。纯数据 + `collectTourSteps` 便于单测 |
| `i18n/catalogs/firstRunTour.ts` | 三语文案 |
| `components/Layout/FirstRunTour.test.tsx` | 组件与状态测试 |
| `components/Layout/firstRunTourSteps.test.ts` | 步骤筛选测试 |

**修改**

| 文件 | 改动 |
|---|---|
| `store/uiStore.ts` | 加 `tourPending: boolean`（默认 `false`，不持久化） |
| `components/Layout/FirstRunNotice.tsx` | `accept()` 里 `setOpen(false)`；把 `tourPending: "auto"` 的置位移到 `<FadeModal onExited>`（淡出结束、DOM 卸载后） |
| `components/common/FadeModal.tsx` | 新增可选 `onExited?: () => void`：关闭且卸载后调用一次（`transitionend` 或兜底定时器）；`modalFx=false` 时关闭即同步卸载并立刻回调 |
| `components/Layout/Sidebar.tsx` | (a) `EnterCesiumButton` 按钮 `data-tour="workspace-cesium"`；(b) `viewModeBlock` 与新风格图层页里 `<EnterSolarSystemButton />` 外包 `<div data-tour="workspace-solar">`；(c) `<FirstRunNotice />` 后挂 `<FirstRunTour />`；(d) 把 `data-tab-id` 保持不变（已存在，`Sidebar.tsx:612`） |
| `components/Layout/PresetSwitcher.tsx` | `.ggip-preset-row` 已存在（`PresetSwitcher.tsx:106`），不改 |
| `components/Layout/AlertBell.tsx` | 按钮加 `data-tour="alerts"` |
| `components/Layout/AboutModal.tsx` | 底部加「重看入门指引」按钮 |
| `components/Layout/FirstRunNotice.test.tsx` | 新增「确认后 tourPending 为 "auto"」断言 |

## 9. 测试计划

**vitest（jsdom）**
- `firstRunTourSteps.test.ts`：`collectTourSteps(0)` 返回全部；`collectTourSteps(1)` 返回空；`since` 单调；每步 selector 非空。
- `FirstRunTour.test.tsx`：
  - 未看过且 `tourPending=true` → 渲染 `role="dialog"`，文案含欢迎语。
  - 看过 → 不渲染。
  - 点「跳过」→ `localStorage` 写版本，dialog 消失。
  - 「下一步」8 次后按钮变「完成」，点击写版本。
  - 键盘：`ArrowRight` 前进、`ArrowLeft` 后退（第一步不动）、`Escape` 关闭。
  - 目标不存在（jsdom 默认无元素）→ 显示 `targetMissing` 提示，不抛错。
  - 英文/日文无中文残留；`incompleteIds(FIRST_RUN_TOUR_TEXT)` 为空。
- 回归：`FirstRunNotice.test.tsx` 新增「确认后 tourPending 为 true」断言。

**第二轮补充（动效与衔接）**
- `FirstRunTour.test.tsx`「上一轮修复回归」：目标在屏幕外时 `scrollIntoView` 被以 `{ block: "nearest", inline: "nearest" }` 调用；mock 卡片内容区量到 400 高（> 220 估计值）时，`top + height <= innerHeight` 且 `top >= 8`。
- `FirstRunTour.test.tsx`「动效」：卡片 / 镂空 / 遮罩均为 `240ms cubic-bezier(0.22, 1, 0.36, 1)`；入场后容器 `opacity: 1`、卡片 `scale(1)` 且 `left` 已是最终居中值（不飞入）；关闭后容器 `opacity: 0`、卡片 `pointer-events: none`，卡片冒泡上来的 `transitionend` 不卸载、容器自身的才卸载，兜底定时器到点也卸载；淡出期间 Esc / 方向键不响应；`modalFx=false` 与 `data-motion="reduced"` 时所有 `transition` 为 `none`；居中 ↔ 贴边切换时卡片是同一个 DOM 节点。
- `FirstRunNotice.test.tsx`：确认后 `tourPending` 仍为 `false`，遮罩 `transitionend` 后才变 `"auto"`；兜底定时器到点也会置位；`modalFx=false` 时确认后立刻为 `"auto"`。

**需真实浏览器验证**
- 页面缩放 80% / 125% 下镂空是否对齐。
- 三种界面风格 × 亮/暗色下卡片可读性。
- 侧栏收起时进入步骤 1 是否自动展开并对准。
- Cesium 键盘（方向键平移地球）在指引打开时是否被抑制。
- 桌面版端口变化后「已看过」是否随备份恢复。

## 10. 风险与待用户决定

1. **遮罩是否拦截点击**：本设计拦截（防误操作）。**已拍板：保持拦截，不改。**
2. **步骤 1 自动展开侧栏**：会改变用户的侧栏收起状态。可接受 / 改为仅居中讲解，待定。
3. **存量用户**：已确认声明 v1 的老用户首次升级后会被 `FirstRunTour` 的补查逻辑触发完整指引。是否要对老用户静默（例如只在 `ggip-first-run-notice` 缺失时才算新用户），待定。
4. **步骤 1 的两个入口在经典风格与新风格下位置不同**（`Sidebar.tsx:778` vs `792`）：设计用 `data-tour` 属性两种都打上，但同一时刻只渲染一处，选择器不冲突；需浏览器确认。
5. **新功能亮点**机制已建但 v1 无触发；以后加步骤时需手动填 `since`。
6. AlertBell 的选择器：实现时直接给警铃按钮加 `data-tour="alerts"`，不再依赖 `aria-haspopup`（`PresetSwitcher.tsx:126` 的预设按钮也有该属性，会冲突）。已落地。

## 参考的现有代码

- `README.md`（亮点、概述、功能特性开头）
- `frontend/src/components/Layout/FirstRunNotice.tsx`、`FirstRunNotice.test.tsx`
- `frontend/src/components/Layout/BoundaryDisclaimer.tsx`
- `frontend/src/components/Layout/AboutModal.tsx`
- `frontend/src/components/Layout/Sidebar.tsx`
- `frontend/src/components/Layout/Header.tsx`
- `frontend/src/components/Layout/StatusBar.tsx`
- `frontend/src/components/Layout/PresetSwitcher.tsx`
- `frontend/src/components/Layout/AlertBell.tsx`
- `frontend/src/components/common/FadeModal.tsx`
- `frontend/src/components/Agent/AgentChat.tsx`（`manageKeys`）
- `frontend/src/components/Keys/KeysPanel.tsx`（`keysAnchor` 消费）
- `frontend/src/components/Space/EnterSolarSystemButton.tsx`
- `frontend/src/store/uiStore.ts`、`store/engineStore.ts`、`store/appearanceStore.ts`
- `frontend/src/utils/desktopSettingsSync.ts`、`utils/pageZoom.ts`
- `frontend/src/hooks/useAppearance.ts`
- `frontend/src/i18n/catalog.ts`、`i18n/catalogs/firstRunNotice.ts`、`i18n/catalogs/boundaryDisclaimer.ts`、`i18n/locales/zh-CN.ts`、`i18n/jaNotCopiedFromZh.test.ts`
- `frontend/src/styles/index.css`、`styles/uiStyles.css`
- `frontend/src/components/MapView/MapWorkspace.tsx`
