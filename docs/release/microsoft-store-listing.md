# Microsoft Store 上架文档

日期：2026-12-02。应用名 **GGIP**，商店 ID `9N6HH77N1RQT`（须在 **2027-02-28** 前提交，否则名字被收回）。
账号、产品标识、MSIX 构建与 GitHub Actions 凭据的一次性设置见 [`desktop/STORE.md`](../../desktop/STORE.md)，本文只讲**提交时要填什么、写什么、怎么答**。

## 一、提交前检查清单

| # | 事项 | 状态 |
|---|---|---|
| 1 | 隐私政策网址可公开访问：`https://ggip.dpdns.org/privacy`（中英日三语） | 已上线 |
| 2 | 服务条款网址：`https://ggip.dpdns.org/terms` | 已上线 |
| 3 | 支持 / 网站网址：`https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform` | **仓库转公开后才可打开**，转公开前审核人员看不到，建议提交前先转公开 |
| 4 | 版本号一致：`desktop/src-tauri/tauri.conf.json`、`desktop/package.json`、`desktop/src-tauri/Cargo.toml`、`backend/app/version.py`（已有测试校验） | 发版时逐处改 |
| 5 | GitHub Variables：`MSIX_IDENTITY_NAME` / `MSIX_PUBLISHER` / `MSIX_PUBLISHER_DISPLAY_NAME` / `MSIX_DISPLAY_NAME` | 已设 |
| 6 | 构建出第一版 MSIX（Actions → release → Run workflow，版本 0.1.0，不勾提交） | 待做 |
| 7 | 本机用「开发人员模式」试装 MSIX（见 STORE.md「本地试 MSIX」），确认能启动、能出地图 | 待做 |
| 8 | 截图（见第四节）、图标素材 | 素材已有，需按下表选图 |
| 9 | 数据源条款：ACLED 等不得经应用对外输出，Demo 已剔除；桌面版按用户自备密钥使用 | 见 `docs/release/open-source-readiness-2026-11-27.md` |

## 二、商店列表文案

### 基本信息

- **类别**：导航与地图（备选：工具）
- **价格**：免费
- **市场**：全部。若审核因边界问题要求限制，可先去掉相关地区，不影响其余市场
- **网站**：GitHub 项目页；**支持联系**：GitHub Issues 页（`…/issues`）
- **隐私政策**：`https://ggip.dpdns.org/privacy`
- **版权与商标**：`GPL-3.0-only`，版权方填发布者显示名

### 简体中文

**名称**：GGIP - 全球地理空间情报平台

**简短描述**（≤100 字符）：把飞机、船舶、卫星、气象、灾害、新闻与太阳系的公开数据放到同一张二维 / 三维地球上。

**描述**：

GGIP 是一个开源的全球地理空间情报平台。它把来自世界各地的公开数据汇集到一张可交互的地图里，让你从地理位置出发，探索航空与海运动态、天气与海洋变化、灾害事件、基础设施、经济与能源。

你可以在平面地图、三维地球和太阳系工作区之间切换：浏览卫星影像与历史底图，查看地形与城市建筑，追踪飞机、船舶与在轨航天器，也可以进入太阳系工作区观察行星、小天体与空间天气。

主要功能：
- 二维地图与三维地球，支持地形、建筑、昼夜与大气效果
- 飞机、船舶、卫星与航天器位置，叠加港口、机场与航线
- 风场、海流、云图、台风、地震、洪水与野火，并可做灾害推演
- 太阳系探索：行星、卫星、航天器轨道与官方模型
- 实时新闻聚合、汇率与宏观指标、电网与电力数据
- 测量、标绘、历史回放与空间分析工具
- 可选的内置 AI 助手：连接你自己选择的模型服务，用对话驱动地图
- 三种界面语言：简体中文、English、日本語

隐私与数据：应用在你的电脑上运行，内置后端只监听本机地址；你填写的 API 密钥保存在本机，不会上传。部分图层需要你自备免费的 API 密钥。数据来自第三方公开来源，可能有延迟、缺失或错误，不应作为航行、飞行、灾害应对等安全攸关决策的唯一依据。

无需登录。在线演示：https://ggip.dpdns.org

**新增功能（版本说明）**（0.1.0）：首个公开版本。

### English

**Name**: GGIP - Global Geospatial Intelligence Platform

**Short description** (≤100 chars): Aircraft, ships, satellites, weather, disasters, news and the solar system on one 2D / 3D globe.

**Description**:

GGIP is an open-source global geospatial intelligence platform. It gathers public data from around the world onto one interactive map, so you can start from a place and explore air and sea traffic, weather and ocean changes, disasters, infrastructure, economy and energy.

Switch between a flat map, a 3D globe and a solar-system workspace: browse satellite imagery and historical base maps, look at terrain and city buildings, track aircraft, ships and spacecraft in orbit, or move out to planets, small bodies and space weather.

Highlights:
- 2D map and 3D globe with terrain, buildings, day/night and atmosphere
- Aircraft, ships, satellites and spacecraft, with ports, airports and routes
- Wind, currents, clouds, typhoons, earthquakes, floods and wildfires, with hazard simulation
- Solar system exploration: planets, moons, spacecraft orbits and official models
- Live news aggregation, FX and macro indicators, power grid and electricity data
- Measurement, plotting, history playback and spatial analysis tools
- Optional built-in AI assistant: connect a model service of your choice and drive the map by conversation
- Three interface languages: 简体中文, English, 日本語

Privacy and data: the app runs on your computer and its built-in backend listens only on the local address. API keys you enter stay on your machine and are never uploaded. Some layers need a free API key of your own. Data comes from third-party public sources and may be delayed, incomplete or wrong; do not use it as the sole basis for navigation, flight, disaster response or other safety-critical decisions.

No sign-in required. Online demo: https://ggip.dpdns.org

**What's new** (0.1.0): First public release.

### 日本語

**名称**：GGIP - 地理空間インテリジェンス・プラットフォーム

**短い説明**（100 文字以内）：航空機、船舶、衛星、気象、災害、ニュース、太陽系の公開データを 2D / 3D 地球に重ねて表示します。

**説明**：

GGIP はオープンソースの地理空間インテリジェンス・プラットフォームです。世界中の公開データを一枚のインタラクティブな地図に集め、場所を起点に、航空・海上の動き、気象や海洋の変化、災害、インフラ、経済とエネルギーを探索できます。

平面地図、3D 地球、太陽系ワークスペースを切り替えられます。衛星画像や歴史的な地図、地形や都市の建物を見たり、航空機・船舶・軌道上の宇宙機を追跡したり、惑星や小天体、宇宙天気まで広げて見られます。

主な機能：
- 地形、建物、昼夜、大気表現に対応した 2D 地図と 3D 地球
- 航空機、船舶、衛星、宇宙機の位置と、港湾・空港・航路
- 風、海流、雲、台風、地震、洪水、山火事、災害シミュレーション
- 太陽系の探索：惑星、衛星、探査機の軌道と公式モデル
- ニュース集約、為替・マクロ指標、電力網と電力データ
- 計測、作図、履歴再生、空間分析ツール
- 任意で使える内蔵 AI アシスタント：お好みのモデルサービスに接続し、対話で地図を操作
- 3 つの表示言語：簡体字中国語、English、日本語

プライバシーとデータ：アプリはお使いの PC 上で動作し、内蔵バックエンドはローカルアドレスのみで待ち受けます。入力した API キーは PC 内に保存され、アップロードされません。一部のレイヤーでは無料の API キーをご自身で用意する必要があります。データは第三者の公開ソースに由来し、遅延・欠落・誤りが含まれる場合があります。航行、飛行、災害対応など安全に関わる判断の唯一の根拠にしないでください。

ログイン不要。オンラインデモ：https://ggip.dpdns.org

### 搜索关键词（最多 7 条，每条 ≤30 字符）

`地理空间`, `OSINT`, `航班追踪`, `船舶追踪`, `卫星`, `三维地球`, `太阳系`
（英文市场用：`geospatial`, `OSINT`, `flight tracker`, `ship tracker`, `satellite`, `3D globe`, `solar system`）

### 应用功能列表（每条 ≤200 字符，最多 20 条）

直接使用上面「主要功能」八条。

## 三、年龄分级（IARC 问卷）的建议答案

据实回答，下表是按当前功能给出的参考，提交时以问卷实际题目为准：

| 题目 | 建议答案 | 说明 |
|---|---|---|
| 暴力、血腥、性内容、粗口、毒品 | 否 | 应用本身不含此类内容 |
| 用户之间交流 / 用户生成内容 | 否 | 无账号、无社交 |
| 分享位置 | 否 | 不上传用户位置；位置查询只在本机完成 |
| 在线购买 / 应用内购买 | 否 | 免费，无内购 |
| 展示第三方新闻或事件信息 | **是** | 新闻聚合、灾害与冲突事件由第三方公开来源提供；若问卷有「现实暴力的新闻或纪实内容」一类的题，选「是，仅文字 / 地图标记」 |
| 访问互联网 | 是 | 读取公开数据源 |

预期分级为 12+ 或 3+，取决于第三方新闻那一项的选择。

## 四、截图与图片素材

商店要求：至少 1 张截图，推荐 4–10 张，最小 1366×768，16:9。以下 8 张取自 `docs/images/`，均为 1920×1080 真实界面，无需加工：

| 文件 | 建议标题（可选） |
|---|---|
| `shot-cesium-day.jpg` | 三维地球 |
| `shot-maritime-singapore.jpg` | 海空态势 |
| `shot-cesium-dusk.jpg` | 昼夜与大气 |
| `shot-solar-overview.jpg` | 太阳系工作区 |
| `shot-solar-saturn.jpg` | 行星与航天器 |
| `shot-gibraltar-strait.jpg` | 海峡船舶 |
| `shot-nyc-3d.jpg` | 城市三维建筑 |
| `shot-cesium-night-lights.jpg` | 夜间灯光 |

注意：商店政策 10.2.x 要求截图必须是真实界面，且应用描述不能夸大；`readme-hero.jpg`（2400×1260）是宣传头图，可作为 16:9 英雄图的备选，但不要放进「截图」栏。
应用图标（已有）：`desktop/msix/Assets/`（Square44x44、Square150x150、Wide310x150、StoreLogo）。商店列表另需 **1080×1080 的方形图**（Box art），可由 `desktop/src-tauri/icons/icon.png` 放大并置于深色底上生成。

## 五、给认证人员的说明（Notes for certification）

可直接粘贴：

> GGIP is an open-source desktop application (GPL-3.0). It bundles a local Python backend and a web UI shown in a WebView2 window.
>
> **runFullTrust**: required because the shell (Tauri) launches the bundled backend executable (ggip-backend.exe) as a child process. The backend listens only on 127.0.0.1 on a local port and exits when the app closes.
>
> **No account or sign-in is needed.** Launch the app and the map is shown immediately. A first-run notice and a short guided tour appear once.
>
> **Network**: the app reads public data sources (weather, flights, news, map tiles). Some layers need the user's own free API keys, entered in the Keys panel; these are stored locally and never uploaded. Without keys the layers that need them are shown as locked, and keyless fallbacks are used for base maps.
>
> **Updates**: in the Store build the in-app "Check for updates" only opens the Microsoft Store updates page. The app does not download or install executable code by itself in the Store build. (Outside the Store, the installer build can self-update from GitHub releases; that code path is disabled when the package has a Store identity.)
>
> **Suggested test steps**: 1) launch the app and accept the first-run notice; 2) open the map and toggle a few layers such as Aircraft or Weather; 3) open the side panel "关于 / About" to see data sources, links, the privacy policy and the update section.
>
> Privacy policy: https://ggip.dpdns.org/privacy

## 六、更新机制（商店版与安装包版）

- **商店版**：包带有商店标识。应用内「检查更新」只读 GitHub 发布信息判断是否有新版，有则按钮「前往微软商店更新」，用 `ms-windows-store://downloadsandupdates` 打开商店的下载与更新页；**不会**自行下载、安装可执行文件（符合商店对「不得绕过商店更新」的要求）。实际更新由商店推送。
- **安装包版（NSIS）**：「检查更新」读取 GitHub 最新正式发布，有新版则应用内下载、校验 SHA-256（发布资产须带 digest）、一键安装并重启。
- 两种渠道都依赖仓库**公开且已发布正式 Release**，现在是私有 + 草稿，所以检查结果显示「暂时无法检查更新」。仓库地址转公开后不变，不需要改代码。
- 发版顺序建议：先让商店通过审核并上架，再发布 GitHub 正式 Release；这样商店用户不会先看到「有新版」而商店里还没有。

## 七、提交流程摘要

1. 转公开仓库（建议），发布 `v0.1.0` 之前先决定顺序（见上一节）。
2. Actions 构建出 MSIX → 下载 `msix-0.1.0`。
3. Partner Center → 新建提交：定价与可用性 → 属性（类别、隐私政策网址、系统要求：Windows 10 版本 2004（19041）及以上，64 位，与 MSIX 清单一致）→ 年龄分级 → 包（上传 MSIX）→ 商店列表（粘贴第二节文案，上传截图）→ 提交选项（粘贴第五节说明）。
4. 审核通常 1–3 个工作日。通过后建变量 `MSSTORE_PRODUCT_ID`，以后推 `v*` 标签即可自动提交新版本。
5. 若被退回，常见原因：描述与功能不符、截图非真实界面、缺少隐私政策、边界 / 地图内容的地区合规。应用内已有边界免责声明和首次使用声明，可在回复里指出。
