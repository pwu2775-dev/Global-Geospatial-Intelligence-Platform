# Cesium 原型真实浏览器三轮验收

环境：2026-10-06，Windows / Chrome，2560×1271 CSS px，Cesium 1.146.0；复用现有 8000 / 5173 服务。分支 cesium-prototype，起点 55a0a19。不推送、不新增依赖、不修改密钥。鼠标输入通过浏览器原生 click / scroll / drag；scroll 0.08 页实际产生 deltaY=101.68px，约 1.0168 格，并非严格一格。

采样用临时 DOM output 探针读取相机高度、椭球拾取点及图层顺序；所有操作时检查 visibilityState=visible。探针将在最终交付前移除。绘制验证和计算测试分开：vitest 不证明 WebGL 画面正确。

## 第一轮：滚轮异常中断

实测：进入三维；中心缩小，再在 (1860,540) 边缘放大、重复及反向缩小。发现边缘滚轮不再改变状态栏，而左键拖动仍有效。浏览器捕获 `Uncaught DeveloperError: normalized result is not a number`，堆栈 `Cartesian3.normalize → keepUnderCursor → frame`。可见状态下复现，并非后台 rAF 停止。

根因：归一化方向相同时，点积舍入略小于 1，acos 得到假角度，而叉积为零；归一化零叉积抛异常，终止缩放循环。提取 `frontend/src/utils/cesium/cursorRotation.ts`，先检查叉积长度，再用 atan2(sin,cos) 计算稳定小角度；`cesiumScene.ts` 调用该函数。

先写测试并把原算法提取用于复现：3 个用例中 2 个失败（相同方向异常、1e-8 rad 角度丢失）。修复后 3/3 通过，含极区跨日期变更线。

回归：中心约一格放大，高度 3,003,433 → 2,606,875 m；range 3,003,580 → 2,607,008 m，倍率约 0.868（符合 0.87^1.0168）。边缘反向缩小：锚点 (124.698640°,24.766726°) → (124.698664°,24.766682°)，漂移约 5.4 m，在该尺度远小于一像素；俯仰 -89.4953° → -89.5120°。没有新滚轮异常，动画完成后继续响应。

检查：`npx tsc -b --pretty false` exit 0 / 零错误；`npx vitest run` 127 文件、1125 测试全部通过（现有 Vite 弃用及 jsdom canvas 提示，非测试失败）。完整输出见 `cesium-qa-round1-vitest.log`。

![第一轮回归](cesium-qa-evidence/round1.jpg)

## 第二轮：目标姿态交接及缩放边界

实测：用临时 QA 按钮准备目标 (121°,31°)、range=3,000,000 m、目标俯仰 -45° 的姿态，然后真实边缘滚轮、点击返回二维及重新进入。准备姿态使用 camera.lookAt，滚轮和切换使用真实鼠标；这不等价于已验证中键/Shift 拖动（当前浏览器工具的 drag 接口只支持左键，报告末列出此限制）。修复前 45° → 二维 31° → 三维 21°。最远准备高度 24,000,000 m，大步滚轮缩小后仍是 24,000,000；近地准备 100 m，大步放大后停在 100 m。另正俯视在最远视角出现方位 -122° 假跳转。

根因与修改：
- `cesiumCamera.ts` 原来用 camera.heading/pitch（相机正下方局部参考系），但 lookAt 需要目标点参考系。新增 `utils/cesium/targetOrientation.ts`，把 directionWC/upWC 转到目标点东/北/天。接近正俯视用屏幕上方向求方位，避免拾取误差使水平分量方位乱跳。
- `cesiumScene.ts` 原来越界时撤销整个移动并清空剩余量；首帧较大时根本无法接近边界。新增 `utils/cesium/zoomBounds.ts` 沿真实椭球高度二分截取可移动量，到达边界再停止。

TDD：3 个交接几何测试先全部失败；额外的正俯视噪声测试及 3 个边界测试先失败，修复后 7/7 通过。包括高纬、正俯视、地形绝对高度下限。

回归数值：倾斜边缘一格后目标俯仰 -45.000000° → -44.997707°，锚点约漂移 39 m（全球尺度小于一像素）。二维显示 45°；再次进入三维 target range 2,604,068.622256 → 2,604,068.620906 m（差 1.35 mm），pitch -0.785358141357 → -0.785358141657 rad，经纬度变化 <6e-8°。最远滚轮停在 24,999,999.33 m；近地停在 32.1795 m（由停止位置及下限逻辑推算地形约 2.1795 m +30 m），继续放大稳定。顶栏中心与底栏距离/俯仰随操作更新。

检查：tsc exit 0 / 零错误；vitest 129 文件、1132 测试全通过。输出见 `cesium-qa-round2-vitest.log`。

![第二轮倾斜交接回归](cesium-qa-evidence/round2.jpg)

## 第三轮：极区读数、工作区可操作性及资源回归

实测问题：三维没有图层/底图控制入口，需要退回二维才能操作；北极实际拾取中心 89.000000°，顶栏及底栏却显示 85.051129°。根因是状态同步直接采用 cesiumToMaplibre 的纬度，过早应用了二维墨卡托限制。

修改：新增 `CesiumControls.tsx` 的可折叠控制面板，只开放已接入图层及现有可用底图，共用 store，不挂载二维图层。新增 `cameraState.ts` 的 cesiumViewport，三维状态显示真实 ±90° 内纬度，切回二维仍保留原有墨卡托夹限。先运行两个缺失控制测试失败，再实现通过；极区读数测试先断言得到 85.051129 而失败，修复后通过。控制测试同时检查航空、卫星、地形的正确图层 id 和其他图层状态保留。

真实回归步骤及证据：
- 北极/南极准备中心 ±89°，真实中心滚轮放大：北极中心 89.002133°、南极 -88.997867°，高度均约 6,943,739 m，中心拾取成功；界面现在显示 N/S 89°。北极真实左键从 (1280,635) 拖到 (1390,760)，能跨极点并继续操作。两极可见连续地表，没有透出太空的圆洞或黑盘。影像拼接边缘和底图加载过程仍可见；未改栅格清晰度策略。
- 从深灰换卫星，再换浅灰、回深灰：场景影像层数量分别 2 / 2 / 3 / 2（浅灰为底图 + 两个纯色极冠），底图 URL 与选择一致，清理后没有层数累积。极区基础影像与卫星图存在颜色/分辨率接缝，不伪称影像无缝。
- 用临时 QA 数据准备 `abc123 / QA10000` 飞机（明确为测试样本，非真实航班），高度 10,000 m。暂停实时覆盖以稳定测量；真实 Billboard.position 转椭球高为 9999.999999997 m，屏幕投影 (1280,514.139)。原生鼠标点击 (1280,514)，scene.pick 返回 aircraft / abc123，右侧详情显示 QA10000、ABC123、10,000 m。关闭航空图层后 primitives 3 → 1（保留星点集合）。实时接口全局查询返回 500，浏览器还有 stats 网络错误，因此本轮不宣称实时 ADS-B 数据链路通过。
- 连续 5 次“返回二维 → 进入三维”，每个引擎稳定后 DOM canvas 均为 1；临时探针记录旧 Viewer.isDestroyed() 累计 1→5。见 `cycles.json`。这证明该轮 canvas / Viewer 销毁路径正常，未做长时间 heap/GPU 内存剖析。
- 星空点状星可见，未见黑月亮；近地隐藏星点。顶栏中心、底栏缩放/视高/方位/俯仰随相机更新。左键拖动松手后有继续滑动（第一轮采样中心纬度 31.5036→33.3471→33.6195），未用该非线性地理读数冒充谷歌地球 27% 精准校准。

临时探针/QA 按钮/样本及回放暂停均已移除并刷新浏览器；最终 DOM 检查 probe=0、fixture=false、canvas=1、visible。最终代码真实鼠标再次验证进入三维、底图选择和滚轮响应。

检查：最终代码 tsc exit 0 / 零错误；vitest 130 文件、1135 测试全通过；git diff --check 通过。见 `cesium-qa-round3-vitest.log`。

![北极与状态栏](cesium-qa-evidence/north-pole.jpg)
![南极覆盖](cesium-qa-evidence/south-pole.jpg)
![测试飞机高度与点击](cesium-qa-evidence/aircraft-click.jpg)
![最终干净页面](cesium-qa-evidence/round3.jpg)

## 最终修改定位（最终源码行号）

| 轮次 | 根因及修复 | 文件:行 |
|---|---|---|
| 1 | 零叉积异常、微小角度精度 | frontend/src/utils/cesium/cursorRotation.ts:4；frontend/src/components/Cesium/cesiumScene.ts:180 |
| 2 | 目标点/相机局部参考系混用、正俯视方位噪声 | frontend/src/utils/cesium/targetOrientation.ts:4；frontend/src/components/Cesium/cesiumCamera.ts:25 |
| 2 | 大步滚轮整步撤销卡住上下限 | frontend/src/utils/cesium/zoomBounds.ts:4；frontend/src/components/Cesium/cesiumScene.ts:203 |
| 3 | 极区纬度过早夹限 | frontend/src/utils/cesium/cameraState.ts:159；frontend/src/components/Cesium/CesiumWorkspace.tsx:111 |
| 3 | 三维缺少直接图层/底图入口 | frontend/src/components/Cesium/CesiumControls.tsx:14；frontend/src/components/Cesium/CesiumWorkspace.tsx:185 |

## 剩余验收及建议

1. 工具接口的 drag 仅支持左键，不能发送持有中键或 Shift 的拖动。本轮真实验证了左键/滚轮；倾斜姿态由 lookAt 准备后再用真实滚轮及切换验证。中键倾斜旋转、Shift+左键环视需要后续人工或具备按键保持能力的工具复测，不能标成已通过。
2. 保留 Cesium 原生左键惯性；未精确对齐谷歌地球 27%。建议以固定地面目标的屏幕轨迹对比测量，而非直接用经纬度差估算。
3. 高山、建筑碰撞及低空地形锚点仍需更广区域验收。本轮近地和极区测试不是全球地形碰撞完备证明；滚轮锚点仍采用椭球拾取。
4. 实时航空数据接口故障需独立排查后端/信源；本轮证明高度渲染与点击交接，不证明真实飞行器数据时效。气压高度直接当椭球高的原型限制保持不变。
5. 两极高程为边界渐变，底图是 Natural Earth II 或纯色补齐；可见拼接接缝属于原型数据限制。二维回到墨卡托时极区纬度仍按可用范围夹限。
6. 已做五次销毁回归，若正式推广应补长时 heap/GPU 内存采样。栅格加载先糊后清仍在任务外。

三轮共修复滚轮中断、微角度精度、姿态交接漂移、正俯视方位跳转、边界缩放卡住、极区中心读数错误，并补齐三维控制入口。未修改二维 MapLibre 图层、密钥或依赖。三个提交均为本地中文提交，无 AI 署名，不推送。
