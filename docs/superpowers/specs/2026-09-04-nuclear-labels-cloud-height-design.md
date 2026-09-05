# 核爆范围标注与三维爆云高度设计规格

**日期：** 2026-09-04  
**状态：** 已获设计方向批准，待书面规格复核  
**所属功能：** 左侧栏「模拟」→「核打击推演」

## 目标

在现有核爆效应范围图层上增加两项彼此独立、可选择开启的视觉辅助：

1. **范围文字**：使用一个总开关控制所有效应圈文字；按“关键阈值常显、次级阈值放大后补充”的分层策略展示，避免城区地图被标签淹没。
2. **爆云高度**：使用一个总开关控制抽象线框爆云；它以爆心地面高程为起点，按真实米制高度竖立，并在地图俯仰、旋转、平面/三维地球投影切换时保持正确地理锚定。

两项功能只改变展示，不重新运行推演、不重新请求 API。

## 非目标

- 不绘制写实烟雾、体积云、粒子动画或爆炸动画。
- 不模拟随时间发展的爆云上升、扩散或风切变形变。
- 不把经验模型给出的爆云尺寸表述成实测或精确预测。
- 不为每个效应圈提供独立开关；范围文字只使用一个总开关。
- 不引入 deck.gl 或新的三维渲染依赖。
- 不改变既有火球、超压、热辐射、早期核辐射、弹坑、沉降与伤亡算法。

## 用户界面

在 `NuclearPanel.tsx` 的「图层显示」区域追加两个开关：

- **范围文字**
  - 默认关闭，避免首次推演后突然出现大量文字。
  - 开启时显示分层范围标签。
  - 关闭时只隐藏标签，既有效应圈、爆心和爆云高度保持不变。
- **爆云高度**
  - 默认关闭，避免平面俯视状态下在爆心中央产生不必要噪声。
  - 开启时显示真实米制三维高度线框。
  - 关闭时只移除自定义 WebGL 爆云层。

推演结果区增加「爆云估算」读数：

- 云底高度（海拔以上/地面以上均明确标注）
- 云顶高度
- 云冠半径
- 文案固定带“估算”二字

如果高程源不可用，三维线仍以海拔 0 m 为退化基准绘制，并在面板现有降级提示中明确高程不可用；相对地面高度仍正常显示。

## 范围文字设计

### 地理锚定

标签必须使用 MapLibre 原生 GeoJSON 点源和 `symbol` 图层，禁止使用 DOM 覆盖层手动 `project()`。这样标签能够正确跟随平移、缩放、旋转、投影切换和三维地球曲率，并复用 MapLibre 的碰撞避让。

后端效应多边形保持不变；前端纯函数从每个边界环计算文字锚点：

- 圆形效应圈：取边界环上相对爆心的东北象限候选点，使文字自然错开爆心和主要面板遮挡区域。
- 沉降羽流：取顺风轴线末段的等值线边界点，避免所有剂量标签堆在爆心。
- 跨 180° 经线时沿球面/规范化经度处理，不以经纬度算术平均求中心。

每个标注点包含：

- `label`：短文字
- `effect`：效应类别
- `priority`：关键标签优先级
- `min_zoom`：出现的最小缩放等级
- `color`：与效应类别一致的文字颜色

### 标签层级

**关键标签（低缩放级别即可参与碰撞布局）：**

- 冲击波：20 psi、5 psi、1 psi
- 热辐射：三度烧伤、一度烧伤
- 早期核辐射：500 rem
- 火球
- 弹坑（仅地爆）
- 沉降：1000、100、10 rad/h（仅地爆）

**次级标签（更高缩放级别才参与布局）：**

- 冲击波：10 psi、3 psi
- 热辐射：二度烧伤
- 早期核辐射：100 rem
- 沉降：300、30 rad/h

建议缩放门槛：

- 关键标签：`min_zoom = 7`
- 次级标签：`min_zoom = 10`
- 火球与弹坑因为范围很小：`min_zoom = 11`

实际可见性还受 MapLibre 碰撞检测控制。必须保持 `text-allow-overlap: false`；空间不足时宁可少显示，也不能压成一团。通过 `symbol-sort-key` 让优先级高的关键标签先占据空间。

### 标签文案

文案应短、可直接读出物理意义：

- `20 psi · 1.87 km · 全毁`
- `5 psi · 4.69 km · 严重破坏`
- `1 psi · 12.4 km`
- `三度烧伤 · 5.92 km`
- `500 rem · 2.29 km`
- `火球 · 565 m`
- `弹坑 · 235 m`
- `100 rad/h · 顺风 24 km`

标签使用效应代表色、近黑色文字描边、紧凑等宽字体。不得用标签颜色作为唯一语义：文字本身必须包含阈值/效应名称。

## 爆云尺寸模型

在 `backend/app/services/nuclear_effects.py` 增加纯函数：

```python
def mushroom_cloud_dimensions(yield_kt: float) -> dict[str, float]:
    ...
```

返回：

```python
{
    "cloud_base_m": float,       # 相对爆心地面的云冠底部高度
    "cloud_top_m": float,        # 相对爆心地面的云顶高度
    "cap_radius_m": float,       # 云冠最大水平半径
    "stem_radius_m": float,      # 菌柄抽象线框半径
}
```

模型使用公开历史核爆观测的经验标度拟合，适用范围与现有参考库一致（0.3 kt 至 50 Mt）。设计约束：

- 所有尺寸随当量严格单调递增。
- 15 kt、300 kt、1 Mt、50 Mt 必须分别落入公开历史观测的合理量级区间。
- 输入小于等于 0 时拒绝，而不是返回无意义的负高度或 `NaN`。
- 输出是经验估算，API 和前端必须保留 `estimated: true` 与来源说明。

`simulation.py` 把结果加入：

```json
{
  "summary": {
    "cloud": {
      "cloud_base_m": 0,
      "cloud_top_m": 0,
      "cap_radius_m": 0,
      "stem_radius_m": 0,
      "estimated": true,
      "source": "公开历史核爆观测经验标度"
    }
  }
}
```

爆心地面高程继续来自 `meta.elevation_m`，不混入相对高度模型。

## 三维爆云线框

### 渲染架构

新建独立组件 `NuclearCloud3DLayer.tsx`，职责仅为：

- 读取 `simulationStore.result` 和 `showCloudHeight`。
- 根据 `summary.cloud` 构建线段顶点。
- 管理 MapLibre 自定义 WebGL 3D 图层生命周期。
- 在样式重建后幂等恢复。
- 释放 WebGL program/buffer。

不把 WebGL 代码继续塞入 `NuclearBlastLayer.tsx`；后者只负责二维效应范围与文字标签。

自定义图层必须复用 `globeProjection.ts`：

- `lngLatToMercXY`
- `compileGlobeProgram`
- `setProjectionUniforms`
- 着色器中的 `projectTileFor3D(a_pos, a_elev)`

顶点绝对海拔为：

```text
absolute_elevation = (meta.elevation_m ?? 0) + relative_cloud_height
```

因此平面地图与三维地球都会使用真实米制高度；三维地球上沿球心至爆心的径向方向抬升，不会在相机旋转后相对地表漂移。

### 几何组成

线框保持抽象、简洁：

1. **菌柄中心线**：爆心地面 → 云底。
2. **菌柄双侧轮廓**：使用 `stem_radius_m` 在爆心两侧建立两条竖向轮廓线，顶部略向外展开。
3. **云冠轮廓**：在云底至云顶之间构建上下两道水平椭圆/圆环，并以少量弧线连接，表达菌状云冠，不做实体填充。
4. **高度刻度**：云底、云顶各一条短横线；只显示两端，不绘制密集标尺。
5. **云顶文字**：`爆云顶 · 估算 14.4 km`，由 MapLibre symbol 点源承载；WebGL 不负责字体。

水平云冠顶点通过 `destination_point` 或等价球面偏移计算真实经纬位置，不把米数直接换成固定经纬度差。

线框采用暖白至暗橙的低饱和配色，深度测试开启并与地图共享深度缓冲；地形和地球表面应按正常深度关系遮挡它。线宽保持 1–2 px，不绘制烟雾填充。

### 相机适配

- 地图 pitch 趋近 0° 时，竖向高度线在屏幕上会退化为接近一个点；此时按 pitch 将透明度从低值平滑提升，而不是突然显示/隐藏。
- 建议：pitch ≤ 10° 时约 0.15 不透明度，pitch ≥ 35° 时达到完整不透明度。
- 俯视状态下云顶文字仍允许显示，但服从碰撞避让。
- 不自动修改用户相机 pitch；开启爆云高度不能擅自倾斜地图。

## 状态与数据流

`simulationStore.ts` 新增：

```typescript
showEffectLabels: boolean;
setShowEffectLabels(v: boolean): void;
showCloudHeight: boolean;
setShowCloudHeight(v: boolean): void;
```

默认值均为 `false`。开关不清空 `result`，不改变当量/起爆方式，也不发请求。

数据流：

```text
运行推演
  → /simulation/nuclear 返回 summary.cloud + 既有效应 features
  → simulationStore.result
     ├─ NuclearBlastLayer：范围圈 + 可选范围标签
     ├─ NuclearCloud3DLayer：可选真实高度线框
     └─ NuclearPanel：开关与爆云尺寸读数
```

## 生命周期与故障处理

- 禁止以 `map.isStyleLoaded()` 作为挂载门；项目已三次证明瓦片流式加载期它可能长期为 `false`，从而饿死挂载。
- 使用 `useReconcile` + 幂等 `getSource/getLayer` 判定恢复结构。
- 样式真未就绪时捕获 `addSource/addLayer` 异常，等待下一次 `styledata/idle` 重试。
- 关闭开关立即移除/隐藏对应结构；组件卸载时释放所有 WebGL 资源。
- `summary.cloud` 缺失时（旧缓存/旧后端）不崩溃：面板不显示爆云读数，自定义层不挂载。
- WebGL2 或着色器编译失败时只隐藏爆云高度层并记录一次警告，不影响二维效应圈和其余地图功能。

## 文件边界

### 后端

- 修改 `backend/app/services/nuclear_effects.py`
  - 新增爆云尺寸纯函数与公开来源注释。
- 修改 `backend/app/api/v1/simulation.py`
  - 把爆云尺寸加入 `summary.cloud`。
- 修改 `backend/tests/test_nuclear_effects.py`
  - 锚点、单调性、非法输入测试。
- 修改 `backend/tests/test_simulation.py`
  - API 结构与值传递测试。

### 前端

- 修改 `frontend/src/utils/nuclearSim.ts`
  - 标签短文案、优先级、锚点计算的纯函数。
- 修改 `frontend/src/utils/nuclearSim.test.ts`
  - 关键/次级分类、缩放门槛、顺序、跨经线与空输入测试。
- 修改 `frontend/src/store/simulationStore.ts`
  - 两个总开关和 cloud 类型。
- 修改 `frontend/src/components/MapView/NuclearBlastLayer.tsx`
  - 标签源与 symbol 图层。
- 新建 `frontend/src/components/MapView/NuclearCloud3DLayer.tsx`
  - 原生 MapLibre WebGL 三维线框。
- 修改 `frontend/src/components/MapView/MapWorkspace.tsx`
  - 挂载三维爆云组件。
- 修改 `frontend/src/components/Simulation/NuclearPanel.tsx`
  - 两个总开关和估算尺寸读数。

## 测试与验收

### 自动化

- 后端：
  - 15 kt、300 kt、1 Mt、50 Mt 的尺寸落入公开历史量级。
  - 当量增加时云底、云顶、云冠半径、菌柄半径均严格增加。
  - 非法当量被拒绝。
  - `/simulation/nuclear` 返回完整 `summary.cloud`。
- 前端：
  - 关键/次级标签分类准确。
  - 标签短文案包含效应阈值与距离。
  - 锚点有限、经度合法、跨 180° 经线不产生 `NaN` 或错误长线。
  - 总开关关闭后标签集合为空；爆心仍显示。
  - store 开关不清空推演结果。
- 全量验证：
  - `python -m pytest -q`
  - `npx vitest run`
  - `npx tsc --noEmit`

### 浏览器实测

至少测试 15 kt、300 kt、1 Mt、50 Mt 四档：

1. 开启/关闭“范围文字”，确认不发新 API 请求。
2. 缩放 7、10、11，确认标签按层级出现且碰撞时不重叠。
3. 地图 pitch 为 0°、30°、60°，确认爆云透明度与真实高度透视合理。
4. 连续旋转方位角，确认高度线始终扎在爆心，不发生漂移。
5. 切换平面/三维地球以及底图，确认两层幂等恢复。
6. 测试接触地爆和空爆；二者爆云均可显示，弹坑标签仅地爆存在。
7. 模拟高程不可用，确认以 0 m 海拔退化并显示降级提示。
8. 检查卫星底图和深色底图上的标签描边、线框可读性。

## 完成判据

- 一个“范围文字”总开关控制所有标签，视觉结果符合已批准的 B 分层方案。
- 一个“爆云高度”总开关控制按真实米制比例竖立的三维线框。
- 标签与三维爆云都使用原生地理锚定，不使用 DOM 覆盖层。
- 爆云高度明确标注为公开经验模型估算。
- 不引入新渲染依赖、不重新请求推演 API、不破坏现有效应圈。
- 自动化测试与浏览器实测全部满足上述标准。
