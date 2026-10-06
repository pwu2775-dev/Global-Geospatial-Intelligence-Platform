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

第二轮待测：倾斜后滚轮、上下限、切换交接。初步观察相同视角再次进入三维时俯仰变化，需要检查目标点与相机局部坐标系差异。
