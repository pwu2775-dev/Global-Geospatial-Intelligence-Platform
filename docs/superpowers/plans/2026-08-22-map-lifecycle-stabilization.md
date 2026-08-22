# MapLibre 生命周期稳定化实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 修复从地图返回 Landing 时 MapLibre 已被父组件销毁、兄弟组件 cleanup 仍访问地图而导致的整页崩溃。

**架构：** 用按 map 实例维护的 `MapLifecycle` 注册表集中拥有子组件 disposer。地图所有者在 `map.remove()` 前同步排空注册表并标记 disposing；子组件自己的 React cleanup 继续调用同一个幂等 disposer，因此无论 React cleanup 顺序如何都不会访问已销毁 style。中央 reconcile 调度器接入该生命周期，并取消尚未运行的 rAF。

**技术栈：** React 18、TypeScript、MapLibre GL 5、Vitest、Testing Library。

---

## 文件结构

- 创建：`frontend/src/utils/mapLifecycle.ts` — 按 map 实例维护阶段和幂等 disposer。
- 创建：`frontend/src/utils/mapLifecycle.test.ts` — 验证顺序、幂等、晚注册与异常隔离。
- 修改：`frontend/src/utils/reconcileScheduler.ts` — 注册中央监听器的 disposer，并取消待执行 rAF。
- 修改：`frontend/src/utils/reconcileScheduler.test.ts` — 验证 dispose 后不再执行回调。
- 修改：`frontend/src/components/MapView/MapView.tsx` — 在 `map.remove()` 前排空 lifecycle，并清理本组件事件。
- 修改：`frontend/src/hooks/useReconcile.ts` — 保持公共调用方式不变，由 scheduler 统一登记。
- 修改：所有包含 `map.getLayer/getSource/off/removeLayer/removeSource` cleanup 的 MapView 子组件 — 把 cleanup 包装为生命周期登记的幂等 disposer。
- 创建：`frontend/src/components/MapView/MapNavigationLifecycle.test.tsx` — Mock MapLibre，验证地图卸载时 disposer 全部先于 `remove()`。

### 任务 1：建立生命周期注册表

- [ ] **步骤 1：编写失败测试**

在 `frontend/src/utils/mapLifecycle.test.ts` 覆盖以下行为：

```ts
const map = {} as maplibregl.Map;
const calls: string[] = [];
const releaseA = registerMapDisposer(map, () => calls.push("a"));
registerMapDisposer(map, () => calls.push("b"));

disposeMap(map);
releaseA();
disposeMap(map);

expect(calls).toEqual(["a", "b"]);
expect(getMapPhase(map)).toBe("disposed");
```

另加测试：一个 disposer 抛错不阻止其他 disposer；disposing/disposed 后的新登记立即执行且只执行一次。

- [ ] **步骤 2：运行测试验证失败**

运行：`npm --prefix frontend test -- src/utils/mapLifecycle.test.ts --reporter=verbose`

预期：FAIL，模块 `./mapLifecycle` 不存在。

- [ ] **步骤 3：实现最小注册表**

在 `mapLifecycle.ts` 导出：

```ts
export type MapPhase = "active" | "disposing" | "disposed";
export function registerMapDisposer(map: maplibregl.Map, cleanup: () => void): () => void;
export function disposeMap(map: maplibregl.Map): void;
export function getMapPhase(map: maplibregl.Map): MapPhase;
export function isMapActive(map: maplibregl.Map): boolean;
```

实现约束：

- `WeakMap<maplibregl.Map, Entry>` 保存状态；
- 每个 disposer 经 `once()` 包装；
- `disposeMap` 先设 `disposing`，复制并清空集合，再逐个执行；
- 单个异常只 `console.warn("[mapLifecycle]", error)`；
- 最终设 `disposed`；
- disposed 后注册时立即执行包装后的 cleanup。

- [ ] **步骤 4：运行测试验证通过**

运行：`npm --prefix frontend test -- src/utils/mapLifecycle.test.ts --reporter=verbose`

预期：新增测试全部 PASS。

- [ ] **步骤 5：提交**

```bash
git add frontend/src/utils/mapLifecycle.ts frontend/src/utils/mapLifecycle.test.ts
git commit -m "fix(地图): 建立 MapLibre 销毁生命周期注册表"
```

### 任务 2：让中央 reconcile 可确定性销毁

- [ ] **步骤 1：扩充失败测试**

在 `reconcileScheduler.test.ts` 添加：注册回调，触发 `styledata` 排入 rAF，调用 `disposeMap(map)`，再执行保存的 rAF；断言回调次数不增加，`map.off("styledata", ...)` 与 `map.off("idle", ...)` 均被调用。

- [ ] **步骤 2：运行测试验证失败**

运行：`npm --prefix frontend test -- src/utils/reconcileScheduler.test.ts --reporter=verbose`

预期：FAIL，dispose 后回调仍执行或监听器未移除。

- [ ] **步骤 3：接入生命周期**

修改 `Registry`：

```ts
interface Registry {
  callbacks: Set<() => void>;
  scheduledFrame: number | null;
  disposed: boolean;
  onStyleData: () => void;
  onIdle: () => void;
}
```

`ensureRegistry()` 创建后通过 `registerMapDisposer(map, cleanup)` 登记：

- 设置 `disposed = true`；
- 若存在 `scheduledFrame`，调用 `cancelAnimationFrame`；
- `map.off` 两个监听器；
- 清空 callbacks；
- 从 WeakMap 删除 registry（通过 `registries.delete(map)`）。

`schedule()` 和 `runAll()` 在 disposed 或 `!isMapActive(map)` 时立即返回。

- [ ] **步骤 4：运行相关测试**

运行：`npm --prefix frontend test -- src/utils/mapLifecycle.test.ts src/utils/reconcileScheduler.test.ts --reporter=verbose`

预期：全部 PASS。

- [ ] **步骤 5：提交**

```bash
git add frontend/src/utils/reconcileScheduler.ts frontend/src/utils/reconcileScheduler.test.ts
git commit -m "fix(地图): 在销毁前停止中央图层调度器"
```

### 任务 3：地图所有者执行有序销毁

- [ ] **步骤 1：编写组件级失败测试**

创建 `MapNavigationLifecycle.test.tsx`。Mock `maplibre-gl` 的 Map，记录 `remove`；挂载 MapView，并用测试子注册 `registerMapDisposer(map, () => calls.push("child"))`；卸载后断言：

```ts
expect(calls).toEqual(["child", "remove"]);
expect(onMapReady).toHaveBeenLastCalledWith(null);
```

- [ ] **步骤 2：运行测试验证失败**

运行：`npm --prefix frontend test -- src/components/MapView/MapNavigationLifecycle.test.tsx --reporter=verbose`

预期：FAIL，当前 props 不接受 `null`，且 `remove` 没有生命周期前置排空保证。

- [ ] **步骤 3：修改 MapView 所有权接口**

将 props 改为：

```ts
interface MapViewProps {
  onMapReady?: (map: maplibregl.Map | null) => void;
}
```

初始化时仍回调实例；cleanup 顺序固定为：

```ts
cleanupNavRef.current?.();
disposeMap(m);
onMapReady?.(null);
mapRef.current = null;
m.remove();
```

同时把 MapView 自身使用匿名函数注册的 `move/mousemove/mouseout` 改成具名 handler，并在 `remove()` 前 `off`；保存 `requestAnimationFrame` id，cleanup 时取消。

- [ ] **步骤 4：运行组件测试与完整前端测试**

运行：

```bash
npm --prefix frontend test -- src/components/MapView/MapNavigationLifecycle.test.tsx --reporter=verbose
npm --prefix frontend test -- --reporter=verbose
npm --prefix frontend run build
```

预期：生命周期测试 PASS；全部测试 0 失败；构建成功。

- [ ] **步骤 5：提交**

```bash
git add frontend/src/components/MapView/MapView.tsx frontend/src/components/MapView/MapNavigationLifecycle.test.tsx
git commit -m "fix(地图): 在 remove 前排空子组件清理函数"
```

### 任务 4：迁移子图层 cleanup

- [ ] **步骤 1：建立迁移清单**

用内容搜索列出所有 cleanup 中调用以下 API 的文件：`getLayer`、`getSource`、`removeLayer`、`removeSource`、`off`、`setTerrain`。至少包括审计确认的：

- `MapInteractions.tsx`
- `TerrainLayer.tsx`
- `TerminatorLayer.tsx`
- `OsintFeedLayers.tsx`
- `MilitaryAircraftLayer.tsx`
- `SatelliteLayer.tsx`
- `CycloneLayer.tsx`

- [ ] **步骤 2：逐文件改为幂等 disposer**

每个相关 effect 使用统一模式：

```ts
useEffect(() => {
  if (!map) return;
  const dispose = registerMapDisposer(map, () => {
    map.off("event", handler);
    if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
    if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
  });
  return dispose;
}, [map]);
```

禁止在 cleanup 外再直接访问 map；禁止仅包 `try/catch` 代替登记。

- [ ] **步骤 3：增加静态守卫测试**

在 `mapLifecycle.test.ts` 增加一个源码清单测试或建立 `scripts/check-map-cleanups.mjs`，扫描 `src/components/MapView`，确保已知高风险文件包含 `registerMapDisposer`。该守卫只覆盖本次迁移清单，不对所有 `getLayer` 误报。

- [ ] **步骤 4：运行完整验证**

运行：

```bash
npm --prefix frontend test -- --reporter=verbose
npm --prefix frontend run build
```

预期：全部测试 0 失败；构建成功；无 TypeScript 错误。

- [ ] **步骤 5：提交**

```bash
git add frontend/src/components/MapView frontend/src/utils/mapLifecycle.test.ts
git commit -m "fix(地图): 统一登记图层卸载清理函数"
```

### 任务 5：真实导航回归与文档

- [ ] **步骤 1：启动前端并执行浏览器回归**

使用项目 `run` 技能或文档启动命令。在默认图层和全部可用图层两种状态下，各连续执行 20 次「进入态势地图 → 首页 → 再进入」。后端离线重复一组。

- [ ] **步骤 2：检查资源趋势**

记录浏览器控制台未处理异常；观察 MapLibre canvas/WebGL context、window 事件监听器和活动计时器没有随循环单调增长。

- [ ] **步骤 3：更新审计状态**

在 `docs/project-audit-2026-08-22.md` 的 P0-FE-01 下追加修复提交、自动测试、手工验证结果与仍有限制，不删除原始证据。

- [ ] **步骤 4：最终验证**

运行：

```bash
npm --prefix frontend test -- --reporter=verbose
npm --prefix frontend run build
git diff --check
```

预期：75 个既有测试加新增测试全部通过；构建成功；diff 无 whitespace error。

- [ ] **步骤 5：提交**

```bash
git add docs/project-audit-2026-08-22.md
git commit -m "docs(审计): 记录地图生命周期修复验证"
```
