# 太阳系工作区：NASA Eyes 视觉/交互对齐升级计划

日期：2026-11-11。状态：**P0–P5 全部完成并实机 QA**。
本轮产出：浏览器实测证据（`output/nasa-eyes-research/`，该目录被 .gitignore 覆盖、不入库）、
本计划文档、P1 全景视觉/HUD、P2 连续时间/分享/跟随、P3 目录与本地资产层、P4 近景贴图球与环、
P5 故事导览/MCP 登记/README 同步。

参考对象：`https://eyes.nasa.gov/apps/solar-system/`（JPL VTAD 团队，2022 年 Web 版重写）。
本计划的"相同效果"指**默认全景视图的观感 + HUD + 交互方式 + 近景的贴图/模型体验**，不是复制 NASA 站点代码或资产（其 `app.js` / `vendors.js` / `.dyn` 授权未明，不分发、不入库）。

---

## 1. 浏览器实测证据（1440×900 headless Chromium + SwiftShader，WebGL2 可用）

| 项 | 实测结果 |
| --- | --- |
| 页面 | 单个全屏 canvas；标题 `Eyes on the Solar System - Home - NASA/JPL` |
| 脚本 | `config.js`(128B)、`preload.js`(133KB)、`commons.js`(2.2KB)、`app.js`(1.74MB)、`vendors.js`(2.53MB)，webpack 打包 |
| 配置 | `config.js` 只有 `staticAssetsUrl=https://eyes.nasa.gov/assets/static`、`dynamicAssetsUrl=.../assets/dynamic` |
| 技术栈 | `app.js` 中 `THREE` 1508 次、`WebGLRenderer`、`ShaderMaterial` 14、`Bloom` 8、`Sprite` 88、`GLTFLoader`、`.gltf` 759、`.bin` 84、`dynamo` 1144、`j2000` 19；**`SPICE` 0 次**——客户端不做轨道计算 |
| 数据资产 | `assets/dynamic/dynamo/<object>/<center>/orb/def.dyn`、`ori/def.dyn`、`pos/def.dyn`、`quat/*.dyn` 预计算二进制；`assets/static/models/.../*.gltf\|.bin\|.png`；`autoplay.json` 驱动故事/事件（`type/id/target/time/rate/lighting/surfaceMapTiling/hd/duration`） |
| 表面瓦片 | `trek.nasa.gov/tiles/Moon/EQ/.../LRO_WAC_Mosaic_Global_303ppd_v02`、`.../Mars/.../Mars_Viking_MDIM21_ClrMosaic_global_232m`——**与本项目现有 moon/mars 模式同源** |
| 目录规模 | Menu 实测：Stories **9**、Planets & Moons **459**、Dwarf Planets & Asteroids **60**、Comets **11**、Spacecraft **174** |
| 默认视图 | 黑底稀疏星点 + 黄白发光太阳 + 极细彩色轨道椭圆 + 圆圈标记/引线 + 大写细体字标签 + 航天器标签 + 彗星长轨迹。**全景尺度下行星不是贴图大球**，贴图球只在目标近景出现 |
| HUD | 顶栏（NASA logo/标题、搜索、分享、菜单）；左侧 4 张 Featured Stories 卡（带模型缩略图）；右侧竖排工具（info / layers / zoom± / measure / 单位 / 隐藏 UI / Flood-Shadow 光照 / auto camera）；底部 `●LIVE` + 日期 + `REAL RATE` + 时间 + 弧形滑杆 |
| 交互 | Menu 五列目标目录；Share 链接带 `time` / `target` / `rate` 等参数；光照模式、公制/英制、跟随相机、隐藏 UI |

证据文件：`eyes-solar-system.png`（默认视图）、`eyes-menu.png`、`eyes-closeup.png`（目录浮层）、`probe.json` / `interact.json` / `closeup.json`（DOM、按钮、网络资产）、`config.js` / `app.js` / `vendors.js` / `autoplay.json`（本地调研副本）。

---

## 2. 本项目现状与差距

| 维度 | GGIP 现状 | NASA Eyes | 差距 / 可复用 |
| --- | --- | --- | --- |
| 引擎 | Cesium 1.146（锁定、无 ion），`globe:false` + Entity 点/线 + 自定义自由相机 + HYG 点星空 | Three.js r185 + shader/bloom | 结构已对（全景就是点+线+标签）；**不必换引擎** |
| 尺度 | 1 AU = 1e8 场景单位，轨道真实比例、符号固定像素 | 同 | 已对齐，继续保留并明示"符号放大" |
| 天体 | 9 行星/月球 + 3 深空探测器 + 1 小天体 | 459 + 60 + 11 + 174 | 目录与数据资产是最大差距 |
| 时间 | UTC 分钟选时、±1/±10 日步进、1.5s 离散 tick、1850–2149 | LIVE 实时速率、连续拖拽、1950–2050、倍速档 | 需连续时间引擎与滑杆 |
| 轨迹 | DE440 现算 512 点历史轨迹；JPL Horizons 每次现场请求 | 预计算 `.dyn` 静态资产 | 需预计算 + 本地缓存，避免限流/代理抖动 |
| 视觉 | 纯色点、2px 轨道、简单标签、无泛光、星点无银河 | 光晕、细线、圆圈引线标签、银河背景 | Phase 1 重点 |
| HUD | 306px 常驻说明面板 + 多按钮时间条 | 极简顶栏/工具列/故事卡/目录浮层/弧形时间条 | Phase 1 重点 |
| 表面 | Moon LRO WAC / Mars CTX WMTS，按真实半径构造椭球 | 同一 trek.nasa.gov WMTS | **已对齐** |
| 数据 | DE440、JPL Horizons、CNEOS CAD、HYG | 同源 + 自有任务资产 | 骨架齐全，缺本地资产层 |

---

## 3. 技术路线（结论：A，继续用 Cesium 1.146）

| 路线 | 成本 | 结论 |
| --- | --- | --- |
| **A. 继续 Cesium 1.146** | 锁定版本里已核实存在 `PostProcessStageLibrary.createBloomStage`、`Model.fromGltfAsync`、`EllipsoidGeometry`、`BillboardCollection`、`PolylineCollection`；贴图球可用 `Primitive + EllipsoidGeometry + Material`，光晕可用 canvas 渐变 Billboard，航天器模型可用 glTF。不新增引擎、不破坏三工作区互斥，现有导航/星空/相机可复用 | **推荐** |
| B. 引入 Three.js r18x 重写 | 与 NASA 同栈，shader/bloom/GLTF 生态最好；但需新依赖（现有 `three@0.134` 只是 mapillary-js 的传递依赖，版本过旧不可直接当主引擎）、重写约 600 行、两套 WebGL 上下文、Moon/Mars 表面模式重做 | 仅在 Phase 5 证明 Cesium 达不到效果时再立项 |
| C. Cesium 全景 + Three.js 近景混合 | 两引擎并存、状态与生命周期最复杂 | 不推荐 |

---

## 4. 分阶段计划与验收

### Phase 0 · 调研与规划（本轮完成）
浏览器实测、差距清单、路线选择、计划文档、证据归档。
验收：本文件 + `output/nasa-eyes-research/` 截图与网络记录。

### Phase 1 · 全景视觉与 HUD 对齐（**已开工**）
目标：默认视图一眼看上去与 `eyes-solar-system.png` 同构。
- 目标目录浮层（Menu 五列：故事 / 行星与月球 / 小天体 / 彗星 / 航天器），点击飞往目标；**本轮已实现首个版本**
- 太阳：canvas 径向渐变 Billboard 光晕 + 泛光后处理（或亮度阈值 custom stage），替换纯色大圆点
- 轨道：1px 细线、按天体配色、远处渐隐；标签改为小圆圈 + 引线 + 字距排版，加入避让
- 星空：HYG 点 + NASA SVS Deep Star Map 2020 银河带（公有领域）作远景
- HUD：顶栏（标题/搜索/分享/目录）、右侧竖排工具、左侧故事卡、底部 `LIVE / REAL RATE` 弧形滑杆；现有 306px 说明面板收进"详情"抽屉，默认收起
- 光照二态（flood / natural）：近景用太阳方向 uniform，远景先做视觉开关
- 收纳 Cesium 默认 credit：实机截图左下角出现 `CESIUM ion` 图标，与极简 HUD 冲突；需保留 NASA Trek 影像的署名（改为小字），不能一刀切隐藏
- Phase 1 已完成的首个功能：**目标目录浮层**（`SolarCatalog.tsx` + `solarTypes.ts` + CSS），顶栏「目录」按钮打开，五列、搜索、点击聚焦、导览时间跳转、表面模式切换，Esc 优先关闭目录
验收：与参考图逐项对照（光晕/细线/圆圈标签/星野/顶栏/工具列/故事卡/时间条）；`tsc` 零错误、vitest 全绿、真机截图 QA。

**Phase 1 实机 QA（2026-11-11，两轮）**：`http://localhost:5173` → 进入地图 → 侧栏「太阳系探索（验证版）」→ 9 颗行星/月球的真实日心距离、轨道椭圆、太阳与星空正常渲染；三个 `solar-system` 接口全部 200、无页面异常；目录浮层五列有 9 个行星目标与 2 台航天器。截图：`p1-workspace.png`、`p1-details.png`、`p1-catalog.png`（第一轮 `ggip-solar-*-live.png` 保留作为对照）。

**第二轮完成**：① 太阳改为 canvas 径向渐变光晕 Billboard + 亮核，接入 Cesium `createBloomStage`（能力探测 + 失败静默降级，工具列可开关）；② 轨道线 2px→1px 并降低透明度，天体改为「空心圆 + 短引线 + 左对齐标签」的程序化 Billboard；③ 顶栏精简、左侧 4 张可折叠故事卡、右侧竖排工具列（详情/轨道/泛光/单位/缩放/步进/隐藏界面），详情面板默认收起；④ 底部时间条改为 `●LIVE + 日期 + REAL RATE + UTC 时间 + 弧形装饰线`，只有当前时刻才显示 LIVE，避免把日步进播放伪装成实时速率；⑤ Cesium credits 收进自建小字容器，隐去 `CESIUM ion` 图标但保留 NASA Trek 影像署名；⑥ AU/km 单位切换统一走 `formatDistance`。

**P1 剩余**：银河带背景（NASA SVS Deep Star Map 2020 或 HYG 密度生成）、内行星密集区标签二次避让、弧形滑杆目前仅装饰（真实 1950–2050 拖拽归 P2）、月球/火星近景贴图球（P4）。

### Phase 2 · 时间与相机
- 连续时间引擎：`requestAnimationFrame` 驱动 LIVE 实时速率，去掉 1.5s 离散 tick；播放期间轨迹按节流重算（`/orbits` 实测 42ms，注意每次约 200KB 流量）
- 1950–2050 拖拽滑杆、倍速档（秒/分/时/日/月/年）、`现在`、倒放
- 相机状态机：飞往目标 → 环绕 → 跟随/锁定，平滑过渡与 `cancelFlight`
- 分享链接：`?engine=solar-system&at=&target=&rate=&mode=`，启动时解析回场景
验收：时间连续、拖动不卡顿、跟随稳定、链接可复现。

**Phase 2 已完成（2026-11-11）**：
- `solarClock.ts`：`requestAnimationFrame` 连续推进 UTC 毫秒（1950–2050 夹取、到边界自动暂停），rAF 只写 ref、UI 100ms 节流，去掉原来的 1.5s 离散 tick；倍率单位是「模拟秒/现实秒」，档位 1× / 1 分钟 / 1 小时 / 1 天 / 30 天 及对应倒放。
- 采样分层：`positions` 按固定 900ms 现实间隔请求（便宜、连续）；`orbits` + Horizons `spacecraft` 只在挂载 / 时间跳转 / 播放暂停切换 / 模式切换时刷新，**不会随倍率放大请求频率**；新响应到达前保留上一份数据，消除轨道环闪烁。
- 底部时间条：显示到秒的连续 UTC、`●LIVE / REAL RATE`（仅当前时刻 + 1× 播放时出现）、1950–2050 真实 `<input type=range>`（拖动先预览、松开才提交）、`现在 / LIVE`、倒放档、分享反馈；精确时刻输入移入详情面板。
- 分享链接：`utils/solarShare.ts` 编解码 `engine/at/rate/mode/target`，复制剪贴板 + `history.replaceState` 写地址栏；`main.tsx` 启动时恢复 `view=map` 与 `engine=solar-system`（两者都不持久化）。
- 相机跟随：工具列「跟随」开关，按目标位移同步平移相机并保留当前方位/缩放。
- 实机 QA（`output/nasa-eyes-research/qa-p2.json`）：LIVE→`1 天/秒` 播放 3.5 秒日期从 11-10 推进到 11-14；时间轴按键提交跳到 11-16；跟随 `aria-pressed=true`；分享链接 `?engine=solar-system&at=...&rate=86400&mode=space&target=399` 打开后**直接落在太阳系工作区**；三个接口无失败、无 pageerror。截图 `p2-orbits-a.png`、`p2-share.png`。
- 未做（留 P2 尾/P3）：播放期间航天器位置仍按暂停时刻冻结（需预计算轨迹才能连续）、相机「环绕」动画与 `cancelFlight` 状态机、真实曲线滑杆与非整数倍速。

**P2 期间定位并修复的渲染 Bug（轨道环时有时无）**：
1. 真正根因：轨迹 effect 每次采样都 `setTrail([])` 生成新数组，而轨道实体 effect 依赖 `trail`，
   于是播放期间**每 900ms 删掉并重建 8×512 点轨道线**，软件 WebGL 下常常来不及画出来。
   修复：`setTrail(prev => prev.length ? [] : prev)` 消除无意义状态变更，并把任务轨迹实体拆成独立 effect，
   轨道实体只依赖 `orbits/showOrbits/mode`。
2. 次要因素：`createBloomStage` 的 `contrast/brightness` 作用在输入纹理上，原先
   `brightness=-0.42 / contrast=148` 会把 1px 细线压黑。改为中性输入
   （`contrast=128 / brightness=0 / glowOnly=false`），泛光开启时细线不再被吞。
3. 诊断手段：根节点加 `data-orbits` / `data-bodies`，用 Playwright 读属性区分「数据没到」与「渲染没画」；
   对照截图 `bloom-on.png` / `bloom-off.png` / `p2-stable-a.png` / `p2-stable-b.png`。
   修复后两次独立加载（1440×900、泛光开启）轨道环均稳定可见。

### Phase 3 · 目标目录与本地资产层（**已完成 2026-11-11**）
- 后端新增 `solar_catalog.py` 服务：目录/物理参数为随代码发布的静态事实表（`/catalog`、
  `/bodies/{id}` 优先读本地数据面板副本，缺失回退内置快照，断网可用）；`/tracks` DE440
  轨迹按参数写盘缓存；`/spacecraft-positions` 按月预取 Horizons ±30 天窗口写盘后**本地插值**，
  解决 P2 遗留的「播放期间航天器位置冻结」，播放期零上游请求；轨迹缓存登记「本地数据」面板
  （`solar-catalog` / `solar-trajectories` / `solar-assets` 三个本地生成数据集）
- 前端目录扩容：`/catalog` 接入目录浮层，行星与月球列合并实时目标与目录卫星（19 条），
  矮行星与小行星列 16 条 + CNEOS 事件，彗星列目录 9 条 + 接近事件，航天器列合并实时轨道与
  目录任务档案；搜索支持英文名
- 目标详情卡（`SolarDetailCard.tsx`）：半径/自转/公转/卫星数/状态 + 位置可用性如实标注
  （「目录条目，暂无实时位置」），不冒充可定位；点击实时目标同样打开
- 测试：`test_solar_catalog.py`（9 例）+ solar 相关扩充；前端 SolarCatalog/SolarDetailCard 测试
验收：断网时仍可浏览目录与已缓存轨迹；单源失败不影响其余 ✓

### Phase 4 · 近景贴图球与 3D 模型（**已完成 2026-11-11**）
- 新增 `/assets-file` 白名单文件端点（仅接受资产清单内文件名，路径穿越 422、未放置 404）
- 前端 `solarTextures.ts`：km→场景单位换算（1 AU = 1e8 单位）、轴倾角/半径/自转周期事实表、
  程序化纹理（气态行星云带、岩质斑纹与极冠、径向环带），canvas 不可用时降级纯色
- 近景实现（**Cesium 1.146 无 RingGeometry，手写环形几何 `solarRing.ts`**）：选中行星/月球时
  以 Primitive + MaterialAppearance(TEXTURED) 渲染真实比例贴图球，`preRender` 监听按连续时钟
  自转 + 跟随采样位置；土星附 1.24R–2.27R 简化环（双面渲染）；相机最小距离放宽到 2000 单位
  支持贴近；航天器 glTF 能力（`solar/models/*.glb` 放置后近景自动加载，缺失静默跳过）
- **踩坑记录**：① 实体 `CallbackPositionProperty`（动态位置）路径不支持图片材质，椭球渲染为
  白色默认纹理——改用 Primitive + Material（与环同链路）解决；② effect 清理函数捕获的 viewer
  可能已被 viewer 清理销毁（React 清理按声明顺序执行），访问 `destroyed.entities` 会抛错并触发
  错误边界——清理一律重读 `view.current` 并判断 `isDestroyed()`；③ MOONS 目录条目漏 `type:"moon"`
  导致目录卫星列被过滤为空
- 验收（headless SwiftShader 截图 `output/nasa-eyes-research/p4-*.png`）：土星近景 = 米黄云带
  贴图球 + 倾斜环带 + 详情卡，与 NASA Eyes 目标视图同构；地球 = 蓝海绿陆极冠；QA 无 pageerror、
  无 solar-system 请求失败

### Phase 5 · 故事导览与工程化收尾（**已完成 2026-11-11**）
- 故事升级：`SolarStory` 增加 `rate`（回放倍速档）与 `target`（主角 DE440/Horizons id），
  点击故事卡 = 时间跳转 + 进入回放 + 聚焦主角 + 打开详情卡；目录浮层同步
- MCP 登记：`mcp_catalog.py` 新增 `space` 域 6 个图层（日心位置/轨迹采样/目标目录/目标详情/
  航天器连续位置/接近事件），目录测试同步通过
- README 工作区章节与 API 表更新；程序化纹理如实标注「示意性配色而非真实测绘」
- 性能预算：播放期 positions 采样 900ms 一次（DE440 本地计算，毫秒级）；近景球/环为单个
  Primitive（~1500 三角形），preRender 只更新 modelMatrix 不重建几何；轨道仍为挂载/跳转时
  一次性 8×512 点 polyline；遵守「运动期不动态改图层 visibility」（2026-11-09 教训）
- 全量回归：前端 1738 例全绿、后端 solar/MCP/local_data 相关测试通过

### 可选 Phase 6
若 Cesium 确达不到 NASA 级 shader 效果，单独立项评估 Three.js 重写，不在本计划内默认执行。

---

## 5. 数据与许可清单

| 资源 | 用途 | 许可 / 注意 |
| --- | --- | --- |
| JPL DE440（本地 119MB） | 行星/月球位置、轨道 | 美国联邦政府作品，公有领域；已在本地数据面板登记 |
| JPL Horizons / CNEOS CAD / SBDB | 探测器、小天体、接近事件 | NASA 公开接口；结果标注"星历或预测，非实时遥测" |
| NASA Solar System Treks WMTS | 月球/火星表面 | 公有领域；与本项目现有 URL 同源 |
| Solar System Scope 纹理 | 行星贴图 | **CC BY 4.0，必须署名**；未测绘区域为虚构地形，需如实说明 |
| NASA SVS Deep Star Map 2020 | 银河背景 | 公有领域，署名 NASA/Goddard SVS |
| NASA 3D Resources glTF | 航天器模型 | 公有领域；署名 NASA，不得暗示背书、不得使用 NASA 徽标 |
| HYG 星表（项目已有） | 星空点 | **CC BY-SA 4.0（相同方式共享）**，衍生星空数据需注意 |
| Cesium 1.146 | 渲染引擎 | Apache-2.0，项目锁版本、无 ion |

**禁止**：把 NASA Eyes 站点自身的 `app.js` / `vendors.js` / `.dyn` / glTF 资产复制进本项目或再分发；本轮下载到 `output/` 的副本仅供本地分析。

---

## 6. 风险与约束

1. 三工作区互斥：`engineStore` 维持 `maplibre | cesium | solar-system`，不把太阳系逻辑混进 MapLibre/Cesium 工作区。
2. 不因视觉放大符号而破坏真实轨道距离比例，UI 常驻说明"符号适度放大"。
3. 国外站点必须走系统代理；大纹理/模型包复用 `local_data` 的下载/重试/缓存/失败隔离机制。
4. 泛光与 glTF 会增帧成本，需先量后加；播放期间避免整批重建实体（本轮已把轨道与天体更新拆链）。
5. headless SwiftShader 可跑 WebGL2（已验证），但泛光、纹理、发光需真机目测。
6. 所有时间统一 UTC 并在 UI 标注；`utc_offset_seconds` 之类的时区问题不要带进太阳系（无地点语义）。
7. 项目为纯中文界面，视觉语言对齐 NASA Eyes，但文案保持中文。
8. **浏览器 QA 的入口必须用 `http://localhost:5173`**：根目录 `.env` 把 `VITE_API_BASE_URL` 设成绝对路径 `http://localhost:8000/api/v1`，后端 CORS 白名单只含 `localhost:5173` 等；用 `127.0.0.1:5173` 打开会被 CORS 拦掉全部接口（实测 `net::ERR_FAILED`，页面只剩太阳和星空）。这是 QA 环境约束，不是产品缺陷。

---

## 7. 下一步（P0–P5 已全部完成）

已完成：P1 全景视觉/HUD（泛光太阳、细轨道线、圆圈引线标签、五列目录、故事卡/工具列/时间条）、
P2 连续时间与相机跟随与分享链接（并定位修复轨道环闪烁与泛光压黑细线两个渲染 Bug）、
P3 目录与本地资产层（`/catalog` `/bodies/{id}` `/spacecraft-positions` 本地插值 + 本地数据面板登记）、
P4 近景贴图球/轴倾角自转/土星环/glTF 能力、P5 故事导览升级/MCP `space` 域登记/README 同步。
全部改动已实机 QA（`output/nasa-eyes-research/qa-p3p4.cjs` + 截图），前端 1738 例回归全绿。

可选后续（不在本计划内默认执行）：
- 真实贴图包：放入 `backend/data/local/solar/textures/`（Solar System Scope CC BY 4.0，需署名）即自动生效
- 银河带背景（NASA SVS Deep Star Map 2020）、内行星标签二次避让、环绕（auto camera）动画
- 目录规模继续向 NASA Eyes 量级扩充（JPL SBDB 小行星批量接入）
