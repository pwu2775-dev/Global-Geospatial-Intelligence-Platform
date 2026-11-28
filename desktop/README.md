# GGIP 桌面版（Tauri 2）

Windows 安装即用版本：Tauri 外壳 + PyInstaller 冻结的 Python 后端（sidecar）+ 后端同源提供的前端页面。用户机器不需要装 Python、Node 或数据库。

## 结构

| 路径 | 作用 |
|---|---|
| `src-tauri/src/main.rs` | 外壳：找空闲端口 → 启动 `ggip-backend.exe` → 轮询 `/api/v1/health` → 窗口跳到 `http://127.0.0.1:<端口>/`；单实例；外部链接交给系统浏览器；退出时结束后端 |
| `splash/index.html` | 后端就绪前显示的启动页，启动失败时显示日志位置 |
| `backend.spec` | PyInstaller 配置（onedir，排除 Celery 任务与离线脚本） |
| `../backend/desktop_entry.py` | 冻结后的后端入口；`--parent-pid` 让外壳崩溃时后端也退出 |
| `../backend/app/paths.py` | `GGIP_DATA_DIR` 设置时所有写入落到该目录；源码运行行为不变 |
| `scripts/build.ps1` | 一键构建 |
| `scripts/smoke-test.ps1` | 安装 → 启动 → 二次启动 → 关闭 → 卸载的冒烟测试 |

运行时目录：安装到 `%LOCALAPPDATA%\GGIP`（当前用户，无需管理员）；数据、缓存、密钥、日志在 `%APPDATA%\GGIP`（`logs\backend.log`）。卸载不删除数据目录。

## 构建

需要：Rust（stable）、Node 18+、Python 3.11。

```powershell
powershell -ExecutionPolicy Bypass -File desktop/scripts/build.ps1
```

产物：`desktop/src-tauri/target/release/bundle/nsis/GGIP_<版本>_x64-setup.exe`。`-SkipFrontend` / `-SkipBackend` 可跳过已构建的部分。后端在 `desktop/build/venv` 这个只装 `requirements.txt` 的干净虚拟环境里冻结，不要用全局 Python（会把 numba、pyarrow 等无关包带进来，后端从 183 MB 涨到 479 MB）。

## 体积（0.1.0）

| 部分 | 大小 |
|---|---|
| 安装包 | 246 MB |
| 安装后 | 401 MB |
| 后端（冻结） | 183 MB，大头 scipy / numpy |
| 前端 | 约 215 MB，其中首页视频只带 1080p webm（96 MB），mp4 与 720p 副本不打包 |

## 已知问题

- 在本仓库目录里直接运行安装器会弹 "NSIS Error: Error writing temporary file"。原因是仓库根目录上有其他 AI 沙箱设置的显式 ACL（`CodexSandboxUsers`、`S-1-4-…` 能力 SID、`Everyone` 拒绝删除子项），与盘符、杀毒软件无关：同一文件放到 `M:\` 下其他目录或 C: 都正常。最终用户不受影响；本机测试时先把安装包复制到仓库外（冒烟测试脚本已这样做）。
- 没有代码签名，首次运行会出现 SmartScreen「未知发布者」。
- 未带 Redis / PostgreSQL，后端按原有降级逻辑运行，日志里会有 Redis 重连提示。
- MCP 服务器不在桌面版里。
- 只出 Windows；macOS / Linux 的 Tauri 用 WebKit，需另行验证 Cesium 与页面缩放。
