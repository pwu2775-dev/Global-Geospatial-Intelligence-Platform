# 桌面版「检查更新」设计与任务书

日期：2026-12-02。实现者：GLM-5.4（OpenCode）。复核：Claude。

## 目标

桌面版应用内增加检查更新，按安装渠道分流：

| 渠道 | 判定 | 「检查更新」的行为 |
|---|---|---|
| 微软商店（MSIX） | 后端进程带包标识（`GetCurrentPackageFullName` 有返回），或可执行路径含 `WindowsApps` | 只检查并提示有新版；按钮「前往微软商店更新」，后端 `os.startfile("ms-windows-store://downloadsandupdates")` 打开商店的更新页（拿不到时退回 `ms-windows-store://pdp/?productid=9N6HH77N1RQT`） |
| 安装包（NSIS，当前用户安装） | 打包后的后端（`sys.frozen`）且不是商店包 | 应用内下载更新包 → 校验 → 一键安装并重启 |
| 开发 / 源码运行 | 未冻结 | 只显示当前版本与「无法自动更新」，给仓库 Releases 链接 |

演示站（`isDemo`）里整个功能不出现，且代码要被摇掉（用 `isDemo` 常量守卫，同 `FirstRunTour.tsx` 的 `NO_TEXT` 写法）。

## 更新源（关键约束）

- 仓库现在是私有的，将来转公开后地址不变：`pwu2775-dev/Global-Geospatial-Intelligence-Platform`。
  所以路径现在就按最终形态写：`GET https://api.github.com/repos/pwu2775-dev/Global-Geospatial-Intelligence-Platform/releases/latest`。
- 现在这个接口对未登录请求会返回 404（私有仓库）。**404 / 网络失败都必须当作「暂时无法检查」友好处理，不报错、不弹红字。**
  测试里用 mock 覆盖：正常有更新 / 已是最新 / 404 / 超时 / 返回体残缺。
- 不使用任何令牌，不发送任何用户数据（About 里写明：只访问 GitHub 公开发布接口）。
- `releases/latest` 会跳过草稿和预发布，符合预期。
- 版本号比较：去掉前导 `v`，按点分数字逐段比较（`0.1.0`、`0.2.0-beta.1` 这类预发布后缀视为低于同号正式版）。
- 安装包资产匹配：名字符合 `GGIP_<版本>_x64-setup.exe`（见 `.github/workflows/release.yml` 与 `desktop/STORE.md`；先读这两处确认真实命名再写正则）。
  GitHub 资产对象带 `digest`（形如 `sha256:...`）：有就必须校验，下载后 SHA-256 不符则删除文件并报「校验失败」；没有 `digest` 时拒绝自动安装，退回「去 Releases 页手动下载」。

## 后端

新增 `backend/app/services/app_update.py`（逻辑）与 `backend/app/api/v1/app_update.py`（路由，在 `backend/app/api/router.py` 注册，风格照 `desktop_settings.py`）：

- `GET /api/v1/app/update/info`：`{current_version, channel: "store"|"installer"|"dev", store_url, releases_url}`
- `GET /api/v1/app/update/check`：`{status: "latest"|"available"|"unavailable", latest_version, notes, published_at, asset: {name, size, url}|null, can_auto_install: bool}`；结果缓存 10 分钟，`?force=1` 跳过缓存
- `POST /api/v1/app/update/download`：商店 / dev 渠道返回 400；后台任务下载到 `<data-dir>/updates/`，**只允许下载 `github.com/pwu2775-dev/...` 与 `objects.githubusercontent.com` 等 GitHub 发布资产域名**（域名白名单，跟随重定向时也检查），限制最大 500 MB
- `GET /api/v1/app/update/progress`：`{state: "idle"|"downloading"|"verifying"|"ready"|"error", received, total, error}`
- `POST /api/v1/app/update/install`：仅 `state == "ready"` 且校验通过时可用；启动安装包（Tauri 的 NSIS 安装器支持 `/P` 被动模式与 `/R` 安装后重启应用，先在 Tauri 文档里确认参数再用），然后让外壳退出。
  外壳退出的办法：后端用 `--parent-pid` 对应的父进程（`os.getppid()`）；先用 `subprocess` 以 `DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW` 拉起一个等待父进程退出后再运行安装包的 PowerShell/cmd 小脚本，再 `taskkill` 父进程（外壳退出会连带结束后端，见 `desktop/src-tauri/src/main.rs` 的 `kill_backend`）。**不要改 Rust 外壳**。
- `POST /api/v1/app/update/open-store`：仅 store 渠道；用 `os.startfile` 打开商店协议地址。
- 当前版本只能有一个来源：新建 `backend/app/version.py` 写 `APP_VERSION = "0.1.0"`，并加一个测试断言它等于 `desktop/src-tauri/tauri.conf.json`、`desktop/package.json`、`desktop/src-tauri/Cargo.toml` 的版本，防止漂移。
- 渠道探测、版本比较、资产匹配、域名白名单、校验和失败路径都用 pytest 覆盖（mock `httpx`，不得真实联网、不得真实启动安装包）。
- 后端是系统 Python 3.11、热重载开发服务器；新增依赖要先确认已在 `backend/requirements.txt`（`httpx` 已有）。
- 打包：`desktop/backend.spec` 是否需要新增隐式导入，先看现有写法再决定，并保持 `backend/tests/test_desktop_bundle_data.py` 通过。

## 前端

- API 封装放 `frontend/src/api/` 下（用现有 `apiClient`），类型写全。
- 状态：新建 `frontend/src/store/updateStore.ts`（zustand，照其它 store 的写法）：`info / check / progress / lastCheckedAt`。
- 入口：
  1. `AboutModal.tsx`：现有「重看入门指引」旁边加「检查更新」区块：显示当前版本、渠道、上次检查时间、按钮与状态文字。
  2. 启动自动检查：打开应用后延迟约 8 秒静默检查一次，24 小时内不重复（`localStorage` 键 `ggip-update-last-check`，读写要 try/catch）；有新版时只在顶栏或状态栏出一个小红点 / 小标签，点开进入 About 的更新区块，**不弹模态框打断用户**。设置里加一个「自动检查更新」开关，默认开（`localStorage` 键 `ggip-update-auto`）。
  3. 商店渠道的主按钮文案「前往微软商店更新」，安装包渠道是「下载更新」→ 进度条 →「安装并重启」。dev 渠道只显示版本与 Releases 链接。
- 文案：三语目录（zh-CN / en / ja），放 `frontend/src/i18n/catalogs/appUpdate.ts`，`Trio` 写法同 `firstRunTour.ts`，并按其它目录的方式做「三语均非空」测试。
- 视觉：沿用 About 弹窗现有样式，无 emoji，军工美学，中文；**新代码禁止写 `vh` / `vw`，用 `calc(N * var(--zvh))`**。
- 组件测试：覆盖各渠道、各状态；演示模式下组件不渲染。

## 验收

- `pytest` 新增与相关既有测试全部通过；`npx vitest run`（相关文件）与 `npx tsc -b` 通过。
- 不要提交、不要推送、不要改 `frontend/src/demo/`、`scripts/demo/`、`.github/workflows/demo.yml`、Rust 外壳。
- 完成后输出：改了哪些文件、每个渠道的行为、测试命令与结果、已知缺口。
