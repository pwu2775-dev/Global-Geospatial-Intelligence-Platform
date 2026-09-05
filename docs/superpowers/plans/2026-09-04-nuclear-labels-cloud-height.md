# 核爆范围标注与三维爆云高度实现计划

> **面向 AI 代理的工作者：** 使用 executing-plans 内联逐任务实现本计划。步骤使用复选框跟踪。用户已明确要求直接实施、不等待额外审阅、不自动 commit。

**目标：** 为核打击推演增加一个“范围文字”总开关和一个“爆云高度”总开关，并按真实米制海拔渲染抽象三维爆云线框。

**架构：** 后端纯函数计算经验爆云尺寸并通过既有推演响应返回。前端把二维范围标签继续放在 `NuclearBlastLayer` 的原生 GeoJSON/symbol 结构中，把真实高度 WebGL 绘制隔离到新的 `NuclearCloud3DLayer`，复用现有 `globeProjection` 投影工具。两个开关只改变本地展示状态，不触发网络请求。

**技术栈：** Python/FastAPI/pytest；React/TypeScript/Zustand/Vitest；MapLibre GL JS v5 原生 symbol 图层与 WebGL2 custom layer。

---

## 文件结构

- 修改 `backend/app/services/nuclear_effects.py`：爆云经验尺寸纯函数。
- 修改 `backend/app/api/v1/simulation.py`：响应加入 `summary.cloud`。
- 修改 `backend/tests/test_nuclear_effects.py`：尺寸锚点、单调性、非法输入。
- 修改 `backend/tests/test_simulation.py`：API 结构传递。
- 修改 `frontend/src/utils/nuclearSim.ts`：范围标签文案、优先级、地理锚点与爆云线框几何纯函数。
- 修改 `frontend/src/utils/nuclearSim.test.ts`：标签与几何回归测试。
- 修改 `frontend/src/store/simulationStore.ts`：两个总开关及 cloud 类型。
- 修改 `frontend/src/components/MapView/NuclearBlastLayer.tsx`：标签 source/symbol layer。
- 创建 `frontend/src/components/MapView/NuclearCloud3DLayer.tsx`：真实海拔 WebGL2 线框。
- 修改 `frontend/src/components/MapView/MapWorkspace.tsx`：挂载新组件。
- 修改 `frontend/src/components/Simulation/NuclearPanel.tsx`：开关与爆云尺寸读数。

### 任务 1：爆云经验尺寸与 API

- [ ] 在 `test_nuclear_effects.py` 先写失败测试：`mushroom_cloud_dimensions()` 对 15/300/1000/50000 kt 返回严格递增的 `cloud_base_m/cloud_top_m/cap_radius_m/stem_radius_m`，锚点分别位于公开历史观测量级；0 或负当量抛 `ValueError`。
- [ ] 运行 `python -m pytest tests/test_nuclear_effects.py -q`，确认因函数不存在而失败。
- [ ] 在 `nuclear_effects.py` 实现幂律经验标度，并返回 `estimated/source` 元数据；每个尺寸函数仅依赖当量。
- [ ] 运行定向测试确认通过。
- [ ] 在 `test_simulation.py` 先写失败测试，断言 `compute_effects(...)["summary"]["cloud"]` 完整透传尺寸和估算来源。
- [ ] 在 `simulation.py` 调用尺寸函数并加入 `summary.cloud`；不改变任何既有效应。
- [ ] 运行两个后端测试文件。

### 任务 2：标签与三维几何纯函数、状态

- [ ] 在 `nuclearSim.test.ts` 先写失败测试：范围要素转标注点；关键/次级分类与 minzoom；文案含阈值和距离；沉降取末段锚点；跨 180° 经线坐标合法；空输入安全。
- [ ] 再写失败测试：`buildCloudWireframe()` 产生地面到云底、菌柄轮廓、云冠圆环、云底/云顶刻度；所有顶点海拔为 `groundElevation + relativeHeight`，经纬和海拔有限。
- [ ] 运行 `npx vitest run src/utils/nuclearSim.test.ts` 确认红灯。
- [ ] 在 `nuclearSim.ts` 实现 `buildEffectLabels()` 与 `buildCloudWireframe()`；圆形标签从边界东北象限取点，沉降取顺风末段；云冠用球面 destination 计算真实水平偏移。
- [ ] 运行定向测试确认绿灯。
- [ ] 修改 `simulationStore.ts`：加入 `showEffectLabels=false/setShowEffectLabels`、`showCloudHeight=false/setShowCloudHeight`，扩展 `NuclearSummary.cloud`；setter 不清空 result。

### 任务 3：二维标签图层与面板

- [ ] 修改 `NuclearBlastLayer.tsx`：增加独立标签 GeoJSON source、关键和次级两个 symbol layer；`text-allow-overlap=false`，按 priority 排序，效应色文字配暗色 halo；总开关关闭时清空/移除标签结构。
- [ ] 不使用 `isStyleLoaded()` 门；沿用 `useReconcile` 幂等自愈。
- [ ] 修改 `NuclearPanel.tsx`：在“图层显示”加入“范围文字”“爆云高度”两个 toggle；结果区加入云底、云顶、云冠半径和“估算”来源读数。
- [ ] 运行 TypeScript 类型检查与定向前端测试。

### 任务 4：原生 WebGL 三维爆云与集成

- [ ] 创建 `NuclearCloud3DLayer.tsx`：构建 MapLibre `renderingMode:"3d"` custom layer；使用 `projectTileFor3D(a_pos,a_elev)`；线段 buffer 来自 `buildCloudWireframe()`；每帧按 pitch 计算 alpha；开启 depth test/blend；销毁 program/buffer。
- [ ] 加入云顶文字 GeoJSON/symbol layer，锚点海拔投影由 CPU 侧 `projectTileFor3D_JS` 不承担 DOM 绘制；优先使用 MapLibre symbol 的 `symbol-z-elevate`/可用能力，若当前版本不支持带海拔 symbol，则由 custom layer 绘制刻度，面板承担文字读数，不引入 DOM 地理覆盖层。
- [ ] 在 `MapWorkspace.tsx` 挂载 `NuclearCloud3DLayer`。
- [ ] 运行前端定向测试、全量 Vitest、`tsc --noEmit`。
- [ ] 运行后端全量 pytest。
- [ ] 启动/复用实际应用，测试 15/300/1000/50000 kt、范围文字总开关、爆云高度总开关、pitch 0/30/60、旋转、平面/三维地球、底图切换，并检查开关不发新 API 请求。
- [ ] 更新 `docs/roadmap.md` 与 `simulation-nuclear-strike.md`，如实记录模型、验证结果与任何降级限制。

## 最终验证命令

```bash
cd backend && python -m pytest -q
cd ../frontend && npx vitest run
npx tsc --noEmit
```

完成判据：两个总开关独立工作；标签符合 B 分层方案且不重叠；爆云按真实米制海拔锚定爆心并随相机正确变化；无新依赖、无额外 API 请求、无 `isStyleLoaded()` 挂载门；全量测试和实际应用验证通过。
