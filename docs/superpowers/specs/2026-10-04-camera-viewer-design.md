# 监控快照查看器：窗口化 / 下载 / 历史影像

> 编制日期：2026-10-04
> 状态：已与用户确认方向（历史影像采用「上游原生历史 + 查看即留档」方案 B）
> 相关文件：`frontend/src/components/Surveillance/CctvPanel.tsx`、
> `frontend/src/utils/cameraFilter.ts`、`backend/app/api/v1/osint.py`、
> `backend/app/services/`（新增 `camera_archive.py`）

---

## 一、问题

当前静态摄像头只有两个显示面，且都是受限的小图：

| 显示面 | 位置 | 现状 |
|---|---|---|
| 地图弹窗 | `FeatureLayers.tsx` 的 `osint-cctv` 图层 + 共享弹窗 | 一张受 `maxHeight` 限制的 `<img>`，无任何操作 |
| 侧栏面板 | `CctvPanel.tsx` | 内联 `<img>`，`maxHeight: 150` |

用户需要（对标 windy.com）：

1. **窗口化放大** —— 可拖动、可缩放的窗口里看图
2. **下载** —— 把画面存到本地
3. **查看历史影像** —— 该点位过去时刻的画面

## 二、实测结论（决定了架构）

### 2.1 「历史」几乎无处可取

逐个探测本项目接入的 14 个快照源：

- **新加坡 LTA**（`api.data.gov.sg/v1/transport/traffic-images`）：**支持 `date_time` 参数**，
  实测可回溯 **≥1 年**（请求时刻与返回时刻误差约 15 秒；图片为
  `images.data.gov.sg/api/traffic-images/YYYY/MM/<uuid>.jpg` 稳定地址）。
- 其余 13 个源（TfL / WSDOT / 荷兰 RWS / 台湾 THB / 新西兰 NZTA / 俄勒冈 ODOT /
  密歇根 MiDrive / 香港运输署 / 加州 Caltrans / 澳洲 NSW / 安大略 511 / DriveBC /
  卡尔加里）**只有当前帧**，图片被上游原地覆盖，无历史接口。

windy.com 的时间轴并非上游提供，而是 Windy 自行归档的结果。本项目要覆盖那 13 个源，
同样必须自建归档。

### 2.2 「下载」必须经后端代理

跨域图片的 `<a download>` 会被浏览器忽略（退化为跳转打开）；在浏览器内 `fetch` 取
blob 需要 CORS 头。实测：

```
LTA 新加坡   200  117 KB  Access-Control-Allow-Origin=None   ← 浏览器 fetch 被拦
TfL 伦敦     200   15 KB  Access-Control-Allow-Origin=None   ← 同上
香港运输署   200   14 KB  Access-Control-Allow-Origin=*      ← 仅此源可直接下载
```

故下载能力依赖一个后端图片代理端点。

### 2.3 「窗口化」无需新造

项目已有通用浮窗外壳 `frontend/src/components/Layout/FloatingPanel.tsx`：
`createPortal` 到 body、可拖动、右下角可缩放、Esc 关闭、带 `meta` 说明行、
`children` 以函数形式回传内容区实测尺寸。气象图 / 探空 / 历史气象 / 雨滴分析
均在复用。查看器直接复用它。

### 2.4 前置修复：相机 id 不稳定（已完成）

原 `cameraFilter.ts` 的 id 为 `` `${kind}:${i}:${lon}:${lat}` ``，`i` 是遍历序号。
上游换序、或某个源失败掉出列表使后续相机全体前移时，同一台相机拿到不同 id——
侧栏展开态会串台，归档历史也会被拆成一堆互不相干的条目。

已改为 `cameraIdFor(kind, source, name, lon, lat)`：源 + 名称 + 坐标（5 位小数归一）
经 FNV-1a 压成 8 位十六进制短键；同时优先采用后端显式给出的 `cam_id`（若将来各源
补上自然主键，前端无需再改）。名称并入是为了避免同一路口的多路视角被并成一个键。

## 三、方案

**采用「上游原生历史 + 查看即留档」（用户已选）。**

不引入后台定时轮询：历史在用户实际打开或下载某路画面时自然积累，磁盘增长与实际
使用成正比，也不会给上游增加本项目主动发起的负载；新加坡这类有原生历史的源则直接
向上游回溯。

## 四、后端设计

### 4.1 新增服务 `app/services/camera_archive.py`

职责单一：归档的写入、索引与保留淘汰，纯逻辑为主以便单测。

- 目录：`backend/data/cameras/<cam_key>/`，帧文件 `<ISO 时间的文件名安全形式>.jpg`，
  索引 `index.json`（`[{t, bytes, sha1, origin}]`，按时间倒序）
- `save_frame(cam_key, data, taken_at, origin)` → 内容哈希去重（同一帧不重复存）
- `list_frames(cam_key)` → 帧列表
- `enforce_retention()` → 帧数上限 / 天数上限 / 全局字节上限，先进先出淘汰
- 默认保留策略：**每相机 200 帧、每相机 30 天、全局 2 GB**
- `clear_camera(cam_key)` → 清空某相机归档

### 4.2 端点

| 端点 | 作用 |
|---|---|
| `GET /osint/cctv/snapshot?cam=&url=` | 服务端抓图并回传；**同时落一份归档**（查看即留档） |
| `GET /osint/cctv/snapshot?...&download=1` | 同上，附 `Content-Disposition` 使浏览器直接保存 |
| `GET /osint/cctv/history?cam=` | 列出历史帧：本平台存档 + 上游原生历史（按源能力） |
| `GET /osint/cctv/history/frame?cam=&t=` 或 `&at=` | 取某一帧（存档帧读盘；新加坡按 `date_time` 向上游取） |
| `DELETE /osint/cctv/history?cam=` | 清空该相机归档 |

历史帧统一带 `origin` 字段：`"archive"`（本平台存档）或 `"upstream"`（上游原生）。
前端据此如实标注，绝不把两者混为一谈。

### 4.3 安全：图片代理即 SSRF 面

- **主机白名单**：只允许本项目 14 个快照源实际使用的主机，其余一律 400 并说明原因。
  白名单在代码中显式列出，不按后缀或正则泛匹配。
- 仅接受 `image/*` 响应；限制响应体大小；**禁止重定向到白名单外主机**。
- 沿用 `recon.py` 的 `_require_public_host` 思路拒绝私有/保留地址。

## 五、前端设计

### 5.1 新增 `components/Surveillance/CameraViewer.tsx`

复用 `FloatingPanel`。内容区：

- 快照：经 `/osint/cctv/snapshot` 代理显示（解决 CORS），支持放大
- 直播：沿用 YouTube iframe 嵌入
- 工具条：**下载**、**历史**、刷新
- 历史面板：帧列表/时间轴；每帧标注来源（本平台存档 / 上游历史）；
  新加坡额外提供任意日期时间选择器（真实回溯）；无历史时明确区分
  「本平台还没存过」与「上游不提供历史」
- 元信息：相机名、来源、城市、该帧时间

### 5.2 接线

- `CctvPanel.tsx`：展开区的小图改为「点击打开查看器」，并加放大/下载/历史入口
- 地图弹窗（`FeatureLayers.tsx` 的 `osint-cctv`）：弹窗内加同样的入口——
  用户截图中的痛点正是这个弹窗，必须一并改
- 两者共用同一个查看器组件与同一个 `cam` 键（由 `cameraIdFor` 派生）

## 六、错误处理

| 情况 | 行为 |
|---|---|
| 上游不可达 | 查看器显示「上游不可达」而非空白 |
| 归档写入失败 | **不阻塞看图**，降级为直连原图，仅记录 |
| 白名单外主机 | 400 并说明原因 |
| 历史为空 | 明确区分「本平台还没存过」与「上游不提供历史」 |
| 帧文件缺失（索引与磁盘不一致） | 列表项标灰并说明，不报错中断 |

## 七、测试

**后端**

- 主机白名单：放行已登记主机；拒绝未登记主机（含私有地址）
- 归档：写入 → 列出 → 内容哈希去重（同帧不重复存）
- 保留淘汰：超过帧数上限 / 天数上限 / 全局字节上限时按最旧淘汰
- 新加坡历史：`date_time` 参数按 SGT 本地时拼装；非法 `at` 拒绝
- `download=1` 附带 `Content-Disposition`；不带时不附
- 上游失败时不写入脏归档

**前端**

- 相机 id 稳定性（已随前置修复落地，5 项）
- 查看器：渲染、放大、下载触发、历史三态（存档 / 上游 / 空）
- 地图弹窗与侧栏面板都能打开同一个查看器

## 八、明确不做（YAGNI）

- 后台定时全量归档（用户已排除：存储与上游负载不可控）
- 对 13 个无历史源伪造时间轴——只显示真实存在的帧
- 视频回放/录像（上游快照源本身不提供视频）
- 云端同步归档（本平台为自托管单机）
