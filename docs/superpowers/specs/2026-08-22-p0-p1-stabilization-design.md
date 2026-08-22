# GGIP P0/P1 稳定化设计

> 日期：2026-08-22
> 基线：`7165b83` 之后的 `fix/p0-p1-stabilization` 分支
> 依据：`docs/project-audit-2026-08-22.md`

## 1. 目标与项目尺度

GGIP 是业余爱好者维护的开源项目，不按商业 SaaS、企业 IAM 或多租户平台的标准过度建设。本轮只处理会导致崩溃、错误态势认知、明显安全风险、频繁竞态、桌面端不可用或日常开发无法验证的问题。

采用「可信核心 + 兴趣驱动增强」方案：

- **P0：** 地图卸载崩溃、广播解析 SSRF。
- **P1：** Overpass 滥用边界、航空与天气正确性、请求生命周期、天气模式一致性、桌面适配、Landing/地图拆包、基础质量门禁。
- **不作为本轮硬目标：** Kubernetes、多租户、完整 RBAC/审批、企业级审计、完整 Prometheus/SLO、手机地图工作区、Case/报告协作和复杂告警。
- **屏幕范围：** Landing 适配小屏；低于 1024 px 时，进入地图前提示使用 PC 浏览器且不加载地图 bundle；地图工作区支持 1024 px 及以上。
- **环境优先级：** 先在当前 Windows 测试环境完善；公网生产部署另列后续加固清单。

## 2. 架构边界

### 2.1 MapLibre 生命周期

新增按 `map` 实例维护的生命周期注册表。所有会在 cleanup 中访问 MapLibre 的组件都把清理函数注册为幂等 disposer。地图所有者销毁时执行以下固定顺序：

1. 状态切换为 `disposing`；
2. 同步执行并清空所有已注册 disposer；
3. 停止中央 reconcile 的待执行帧与事件监听；
4. 清除父级持有的实例；
5. 唯一一次调用 `map.remove()`；
6. 状态切换为 `disposed`。

React 随后再次调用各组件 cleanup 时，幂等 disposer 只返回，不再访问已销毁地图。不能以零散 `try/catch` 或 React 兄弟 cleanup 顺序作为正确性保证。

### 2.2 广播播放列表解析

`/broadcast/stream/resolve` 不是通用 URL 代理。现有代码只有后端生成的 Shoutcast tune-in URL 标记 `needs_resolve`，因此改为严格允许：

- 协议：`http` 或 `https`；
- 主机：`yp.shoutcast.com`；
- 路径：`/sbin/tunein-station.pls`；
- 参数：单个数字 `id`；
- 不自动跟随重定向；
- 流式读取，正文最多 128 KiB；
- 只接受播放列表文本；解析出的目标只允许 `http/https`。

这样保留现有功能，同时彻底删除任意 URL 请求能力。

### 2.3 请求生命周期

建立小型共享 primitive，而不是每个组件重复实现：

- `AbortController` 取消旧请求；
- 单调递增 generation 防止旧响应覆盖新状态；
- 地图网格请求在进行中收到新 bbox 时记录 dirty，完成后只补发最后一个 bbox；
- 成功空响应、失败保留旧数据、陈旧数据三种语义分开；
- 详情组合请求用 selection key + `Promise.allSettled`。

### 2.4 数据正确性

- 航空当前状态与历史采样分开；P1 先修统计口径为每架飞机最新快照/独立 ICAO，随后再迁移到 current-state UPSERT 表。
- HTTP 200 空航空快照必须权威替换为 `[]`；请求失败才保留旧数据并标记 stale。
- WeatherPoint 的 GeoAlchemy geometry 用 `to_shape()` 或 SQL `ST_X/ST_Y` 读取。
- 最近天气增加最大距离和时间优先级，不返回数千公里外的伪「附近天气」。
- 核心 live 响应逐步携带 `source`、`generated_at`、`observed_at`、`coverage`、`stale` 和 `partial`；不要求一次改完全部约 101 个路由。

### 2.5 UI 与性能

- 温度、降水、云量、气压属于单一互斥 `weatherMode`；按钮、图层和图例一一对应。
- Landing 与 MapWorkspace 用 `React.lazy` 分界；小屏不会下载 MapLibre/HLS/专题图层主体。
- viewport 只在 `moveend` 或 debounce 后持久化；光标和相机瞬时遥测不触发 localStorage 写入。
- 搜索使用 300 ms debounce、取消旧请求、generation 校验和原生 combobox/listbox 键盘语义。
- 预设提供替换/叠加和一步撤销；不在 P1 实现完整自定义预设编辑器。

## 3. 工作包与顺序

### 阶段 0：P0 门禁

1. **P0-A 地图生命周期：** registry/disposer、reconcile 销毁、StrictMode 与重复导航回归。
2. **P0-B 广播 SSRF：** Shoutcast allowlist、无重定向、流式大小限制和安全测试。

阶段退出：两项回归测试通过，前端 75 个既有测试和生产构建不退化，后端安全测试可复现。

### 阶段 1：P1 正确性与安全边界

3. **P1-A Overpass：** 受控操作集、bbox/响应/并发/超时限制，不引入完整用户系统。
4. **P1-B 航空正确性：** 独立目标统计、空快照、轨迹水位与排序。
5. **P1-C 天气正确性：** WKB、最近点距离与时间排序。
6. **P1-D 请求竞态：** 网格、详情、搜索、船舶、HLS。

### 阶段 2：P1 前端一致性与体验

7. **P1-E 天气互斥模式。**
8. **P1-F store 高频写与 selector。**
9. **P1-G 路由拆包与 1024 px 进入门槛。**
10. **P1-H Landing 媒体加载：** `preload="metadata"` 或延迟挂载；reduce-motion/Save-Data 不请求视频。视频重新剪辑和许可证闭环不是代码修复门禁。
11. **P1-I 搜索、预设和基础键盘语义。**

### 阶段 3：P1 可验证基线

12. **P1-J 前端门禁：** ESLint、typecheck、Vitest、Playwright 核心路径、bundle 预算。
13. **P1-K 后端门禁：** requirements-dev/约束、pytest、ruff、PostGIS 集成测试入口。
14. **P1-L Windows 本地启动验证：** 明确依赖安装，readiness 后再报告启动，不按端口误杀无关进程。

## 4. 验收总表

- 地图默认图层、全部图层、后端在线/离线下各执行 20 次「地图 → 首页 → 地图」，无 ErrorBoundary 和未处理异常。
- SSRF 用例拒绝 loopback、私网、任意公网域名、非 HTTP 协议、重定向、大响应和慢响应；合法 Shoutcast tune-in 可解析。
- 航空接口先返回 1 架再返回 HTTP 200 `[]` 时，地图清空；网络失败保留旧目标并显示 stale。
- 延迟 A 晚于 B 返回时，详情、搜索和网格最终只展示 B；持续拖图后必请求最后 bbox。
- 天气选择状态、实际 MapLibre 图层和图例一一对应。
- 390 px Landing 可用；点击进入显示 PC 提示；1024、1280、1366、1920 px 地图无水平溢出和不可达核心控件。
- Landing 初始 bundle 不含 MapLibre/HLS 主体；reduce-motion/Save-Data 首次加载不请求视频。
- 新 clone 按文档命令可运行前后端基础 lint/test/build。

## 5. AI 代理与额度策略

主控负责架构、任务书、差异核实、集成和最终验收。任务卸载优先级：

1. 本地 `ollama/qwen3-coder:30b`：搜索、机械修改、测试草稿和首轮 review；
2. `bailian/qwen3.7-flash-2026-07-15` 或 `bailian/deepseek-v4-flash-0731`：低中复杂度实现和独立复核；
3. `bailian/qwen3.7-max-2026-06-08`：复杂跨文件实现；
4. Claude 内置子代理：地图生命周期、安全边界、最终审查和疑难调试。

opencode 调用严格串行；不允许它自行运行 Git；主控预取 diff 后经 stdin 提供；任何第三方审查结论都逐条对照实际代码核实。

## 6. 回滚与提交策略

- 每个工作包至少一个原子提交；测试、实现和文档一起提交。
- 数据库迁移前保留备份；P1 不做破坏性 schema 清理。
- 不把 `.claude/worktrees/`、模型输出或凭据加入 Git。
- 若某工作包改变公共 API，前后端同一提交或连续提交完成，不保留长期不兼容中间态。
