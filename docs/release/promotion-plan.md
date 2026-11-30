# GGIP 发布推广方案与帖子正文

- 整理日期：2026-11-30。渠道部分来自 2026-11-28 的讨论，当时只写在对话里、没有存文档，这里补上并按现状更新。
- X 算法部分来自用户 2026-11-30 用 Grok 查到的社区资料（xai-org/x-algorithm 开源代码、Buffer、Sprout 的统计）。这些都是第三方统计和代码里的默认值，线上实际参数可能不同，用自己账号的数据验证。
- 有些渠道的投稿规则没有查到官方原文，表里已经标出，发帖前以各渠道当时的规则为准。

---

## 一、发布前必须先做完的事

| 项目 | 现状 | 为什么必须 |
|---|---|---|
| 英文 README | **还没有**，只有第 9 行一段英文摘要 | X、Hacker News、Reddit 的读者基本都看英文。点进来看不懂，就不会 star |
| 30–60 秒演示视频 | 首页视频是城市背景素材，不是功能演示 | X 上原生视频的效果远好于外链；HN 和 Reddit 也靠 README 顶部的 GIF 留住人 |
| 仓库设置 | 待确认 | 社交预览图、topics（`gis` `osint` `maplibre` `cesium` `geospatial` `self-hosted` `situational-awareness` `mcp`）、Discussions、Issue 模板 |
| 下载入口 | 待确认 | README 顶部放：GitHub Release 安装包（未签名，写明 SmartScreen 提示怎么点）、商店链接（审核通过后）、源码 `start.bat` |
| 一句话定位 | 见下 | 所有帖子共用同一个说法 |

**一句话定位（英文）：** *A free, open-source geospatial intelligence platform for your desktop — 2D map, Cesium 3D globe and a solar-system view, 100+ live layers, and a built-in AI assistant that can read the news and fly the map for you.*

**一句话定位（中文）：** 免费开源的桌面版地理情报平台：二维地图、三维地球、太阳系三个视角，一百多个实时图层，内置 AI 助手能读新闻、查数据、帮你把地图飞到现场。

**和 World Monitor（约 8.9 万 star，最接近的知名项目）的差异点**，帖子里只挑两三条说，不要贬低对方：
- Cesium 三维地球和太阳系工作区；
- 灾害推演（地震、洪水、海啸、野火、风暴）和人员疏散推演；
- Windows 安装包，装完就能用，不用部署；
- 内置 AI 助手，可以接任意 OpenAI 兼容模型，包括本地 Ollama / LM Studio；
- 中、英、日三语界面，每个指标都标注来源和报告期。

**可以引用的数字**（2026-11-30 实测）：约 108 家新闻源；MCP 能力目录 14 个数据域、155 个图层；20 个 MCP 工具；测试共约 4900 个（后端 2348、前端 2470、MCP 114）。

---

## 二、X（推特）发帖规则（来自 Grok 整理的资料）

1. **链接放评论区，不放正文。** Buffer 的统计显示带外链的帖子互动率明显偏低：免费号中位数 0%，Premium 约 0.28%，纯文字约 0.9%。正文只放视频和文字，第一条回复放 GitHub 链接。
2. **Premium 的已知加成只在回复区排序**，For You 推荐里没有找到给 Premium 加倍的代码。不要指望会员身份带量，要靠内容本身。
3. **权重最高的是"复制链接分享"、回复、引用。** 开源代码里的默认权重：复制链接分享 20，回复 5，引用 5，私信分享 5，关注作者 4，转帖 1，点赞约 0.7。举报（-234）、隐藏（-58.8）、"不感兴趣"（-53）扣分很重。所以：
   - 结尾用一个真实问题引导回复，比如"你最想在地图上看到什么数据？"；
   - 发出后头 2 小时守着回复每一条评论；
   - 不要标签堆砌、不要一天连发好几条同样内容，避免被点"不感兴趣"。
4. **超过 48 小时的帖子基本不再进推荐**，所以首发时间要挑准，之后靠新帖，不靠老帖。
5. **语言**：2026 年 4 月起 X 对全球上线了 Grok 自动翻译，英文帖会被推给非英语用户，反过来也一样。主帖用英文（受众最大）。中文圈另发一条中文帖，不要逐句翻译，换成适合中文读者的写法。少用只有中文圈才懂的梗。
6. **发帖时间按受众的当地时间算。** Buffer 统计里最好的是周二上午 9 点，其次周三上午；Sprout 的结论是周二到周四中午到傍晚；周五、周六和晚上 6–11 点较差。

---

## 三、发布节奏与时间（全部换算成北京时间）

美国目前是冬令时（EST，UTC-5），到 2027-03-14 才切回夏令时，所以**北京时间 = 美东时间 + 13 小时**。

| 时间 | 渠道 | 北京时间 | 做法 |
|---|---|---|---|
| 第 0 天（周二） | **Show HN** | **21:00–22:00**（美东 8:00–9:00） | 标题和正文见第四节。发完守评论区 3–4 小时，有问必答，不要拉票（HN 会降权）。 |
| 第 0 天（周二） | **X 英文主帖串** | **22:00**（美东 9:00，正好是统计最好的时段） | 视频 + 正文，链接放第一条回复，置顶。只在确实相关时 @CesiumJS、@maplibre。 |
| 第 1 天（周三） | **r/selfhosted** | 21:00–23:00 | 项目不满 3 个月要发在**周三的新项目汇总帖**里（规则来自第三方汇总，发前看侧栏）。 |
| 第 1–3 天 | **r/opensource、r/gis、r/OSINT** | 21:00–23:00 | 一天一个版块，每个版块单独写，不要同一段文字到处贴。r/OSINT 据说要先私信版主；r/gis 先看侧栏或问版主。 |
| 第 2 天（周四） | **X 中文帖** | **12:00 或 20:30** | 中文受众在国内就按北京时间。周二到周四都可以。 |
| 第 2–5 天 | **中文社区** | 工作日 10:00 或 20:00–22:00 | V2EX「分享创造」、掘金、Linux.do、知乎（技术长文）、B 站（演示视频，三维和太阳系画面适合）。 |
| 第 2–5 天 | **GIS / 技术社区** | 不挑时间 | Cesium 论坛「Showcase your work」帖、OSGeo Discourse、MapLibre 的 GitHub Discussions 或 OSM US Slack #maplibre、LinkedIn GIS 群组。 |
| 第 3–7 天 | **日文社区** | 工作日 **7:00–8:00 或 11:00–12:00**（东京 8–9 点或午休） | Zenn 或 Qiita 发一篇文章；X 发日文帖，标签 #GIS #地理空間情報。重点放 PLATEAU 三维建筑和东京湾画面。 |
| 第 3–7 天 | **AI 相关展示板** | 不挑时间 | 见第五节。 |
| 持续 | **清单和收录站** | — | awesome-gis、awesome-osint、awesome-maplibre、awesome-cesium 各提一个 PR；awesome-selfhosted 看它的 CONTRIBUTING（一般要发布满一段时间）；AlternativeTo（标为 Google Earth、World Monitor 的替代品）、LibHunt、selfh.st；Product Hunt 单独挑一个周二或周三，太平洋时间 0:01 上线（北京时间 16:01）。中文另投 HelloGitHub 月刊和《科技爱好者周刊》（投稿方式以官网为准）。 |

**Show HN 和 X 首发放在同一天的原因**：HN 上了首页会带来一波访问，X 帖同时在线可以接住；两边的讨论也能互相引用。如果只能选一个先发，先发 HN。

---

## 四、帖子正文

> 以下草稿里的功能和数字都按 2026-11-30 的代码核对过。发之前再检查一遍：截图是否最新、下载链接是否可用、README 是否已有英文版。

### 1. X 英文主帖串（第 0 天）

**第 1 条（配 45 秒演示视频：二维地图 → 三维地球 → 太阳系 → AI 助手把地图飞到新闻现场）**

> I built a free, open-source geospatial intelligence platform that runs on your own machine.
>
> 2D map, Cesium 3D globe and a solar-system view — 100+ live layers: flights, ships, quakes, weather, power grids, satellites, news.
>
> And an AI assistant that can read the news and fly the map for you. 🧵

**第 2 条（配图：新闻面板 + 要闻栏）**

> Live news from ~108 publisher RSS feeds — wires, major outlets, official agencies, think tanks, plus Chinese and Japanese sources.
>
> Stories are clustered across outlets, so you see what 8 newsrooms are reporting, not 8 copies of the same headline.

**第 3 条（配短视频：在对话里问一个问题，AI 调工具、读正文、地图飞过去）**

> The built-in assistant calls the platform's own tools: it reads the full articles (not just headlines), checks the data and moves the map to show you.
>
> Bring any model: Claude, or any OpenAI-compatible API — DeepSeek, Qwen, Kimi, GLM, OpenRouter, even local Ollama / LM Studio.

**第 4 条（配图：地震或海啸推演）**

> Scenario tools for earthquakes, floods, tsunamis, wildfires and storms, plus evacuation routing on real road networks.
>
> They're estimates from published scaling laws, clearly labeled — not decision-grade models.

**第 5 条（配图：三语界面或来源标注）**

> Every number shows its source and reporting period. Missing data shows "—", never 0.
>
> UI in English / 简体中文 / 日本語. GPLv3. Windows installer, or run from source.
>
> What data would you want on the map next?

**第一条回复（链接放这里）**

> GitHub: https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform
> Download (Windows): <Release 链接>

### 2. Show HN（第 0 天）

**标题**（80 字符以内）：

> Show HN: GGIP – open-source geospatial intel desktop app with a built-in AI agent

**正文：**

> Hi HN, I've been building GGIP, a self-hosted geospatial situational-awareness platform. It started as a weekend map and grew into three linked workspaces: a MapLibre 2D map (100+ layers), a Cesium 3D globe (terrain, 3D buildings, live aircraft/ships/spacecraft, real day-night lighting), and a solar-system view driven by local DE440 ephemerides.
>
> Some things that may be interesting:
>
> - ~108 publisher RSS feeds, clustered across outlets by title similarity, so the alert panel ranks stories by how many independent outlets carry them.
> - A built-in assistant that uses the same tools as the bundled MCP server (20 tools over 155 layers). It can read article bodies, query weather/hazard data, and fly the map. It works with Anthropic or any OpenAI-compatible endpoint, including local Ollama.
> - Earthquake/flood/tsunami/wildfire/storm scenarios from published scaling laws, plus evacuation routing over OSRM. These are rough estimates and labeled as such.
> - Every metric carries its source and reporting period; failed sources are shown as failed rather than as "no events".
> - Windows desktop build (Tauri + a frozen Python backend), UI in English/Chinese/Japanese, GPLv3.
>
> I used AI coding agents heavily. Quality is held by ~4,900 automated tests (backend, frontend, MCP) and by checking agent output against the real app before merging; I'm happy to talk about that workflow.
>
> Feedback I'd most like: which data sources are missing, and where the 3D globe feels slow on your hardware.
>
> GitHub: https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform

（HN 正文可以放链接；对用了 AI 写代码要主动讲清楚，不要回避。）

### 3. Reddit r/selfhosted（第 1 天，发在周三新项目汇总帖里）

> **GGIP – self-hosted geospatial intelligence platform (map + 3D globe + live data + optional AI assistant)**
>
> Runs locally: FastAPI backend + React frontend, or a Windows installer that bundles both. No account needed; most layers are key-free, some use free API keys you add in the Keys panel (stored on your machine only).
>
> Includes flights, AIS ships, weather, quakes, power grids, satellites, live news from ~108 RSS feeds, and an optional AI assistant you can point at a local Ollama / LM Studio model, so nothing has to leave your machine.
>
> GPLv3. Repo: <链接>. Feedback welcome, especially on install friction.

r/opensource、r/gis、r/OSINT 各自改写：r/gis 讲 MapLibre / Cesium 实现和投影、地形；r/OSINT 讲来源标注、新闻跨源聚类和"失败不冒充没有数据"，**不要**拿政治敏感图层当卖点。

### 4. X 中文帖（第 2 天）

> 做了一个免费开源的桌面版地理情报平台 GGIP，装完就能用。
>
> 二维地图、三维地球、太阳系三个视角，一百多个实时图层：航班、船舶、地震、气象、电网、卫星、新闻。
>
> 内置 AI 助手：问它新闻里的事，它会自己读原文、查数据，再把地图飞到现场。模型随你选，DeepSeek、通义、Kimi、智谱都能接，也能用本地 Ollama。
>
> 中英日三语界面，GPLv3。你最想在地图上看到什么数据？

（链接放第一条回复。）

### 5. V2EX「分享创造」（标题 + 正文要点）

**标题：** 开源了一个桌面版地理情报平台：三维地球 + 一百多个实时图层 + 能读新闻的 AI 助手

**正文要点：**
- 一段话说清是什么、能装就用（附安装包和源码链接）；
- 三张图：三维地球、新闻和要闻栏、AI 对话把地图飞到现场；
- 技术栈：FastAPI、React、MapLibre、Cesium、Tauri；
- 国内网络说明：哪些图层需要代理、哪些国内直连（和风天气、天地图）；
- 诚实说明：推演是公开公式估算，不是专业模型；新闻聚类是启发式；
- 欢迎提 Issue，最想要的反馈是缺什么数据源。

### 6. 日文 Zenn / Qiita 文章（标题方向）

> 地図・3D 地球・太陽系を 1 つに：オープンソースの地理空間インテリジェンス基盤「GGIP」を作った

重点写：PLATEAU 三维建筑、东京湾船舶、日语界面、日文新闻源（5 家）。日文要请会日语的人看一遍，不要直接发机翻。

---

## 五、AI 相关展示板（这一轮有变化）

| 渠道 | 说明 |
|---|---|
| **Claude 官方社区** claude.com/community | 有"Share your project"表单，入选可能出现在 Claude 官方宣传里。开发主力是 Claude，现在应用里又内置了 Claude 原生协议支持，最该投。 |
| builtwithclaude.dev / ClaudeFolio / Claude Creations | 第三方展示站，自己提交，有人工审核。 |
| awesome-opencode | 开发时用了 OpenCode 子代理，可以提 PR。 |
| **DeepSeek 等厂商的集成清单**（如 awesome-deepseek-integration） | **这一轮变了**：上次说"运行时不调用它们，不符合条件"。现在内置 AI 助手确实可以在运行时调用 DeepSeek、通义、Kimi、智谱等 OpenAI 兼容接口，算是真实集成，可以投。提交前看清各清单的要求，必要时写一段该模型的接入说明。 |
| Codex for Open Source | 不是展示板，是给维护者的福利，仓库公开后可以申请。 |

"一个人调度多个模型协作开发"这件事本身也可以写成一篇文章（X 长帖、掘金或知乎），写清楚哪些活交给便宜模型、子代理说"完成了"为什么必须复核、四千多个测试怎么守质量。用量截图里的金额是按 API 价格折算的，不是实际支出，发出去要写明。

---

## 六、风险提醒

- **敏感图层**：台海周边军事活动、乌克兰战线、军事基地等图层容易把项目卷进政治争论。帖子里不拿它们当卖点，被问到只讲数据来源和技术实现。
- **新闻与 AI**：演示视频里 AI 读新闻的例子，挑中性题材（天气、地震、航班），不要用政治人物。
- **数据源条款**：ACLED 已经退出 MCP；仅限非商业用途的信源（如 Blitzortung）在 README 里已标注，被问到如实回答。
- **不要刷 star，不要参加互赞**：容易被识别，可能导致仓库被 GitHub 标记。
- **未签名安装包**：Windows 会弹 SmartScreen 警告，README 和帖子里提前写怎么处理，否则会有人以为是病毒。

---

## 七、发布后持续运营

- X 每周一条功能短片：太阳系 → 模拟飞行 → 推演 → 海峡船舶 → 航班回放，轮换着发。借时事（台风、地震、火箭发射）发"在 GGIP 里看是什么样"，避开政治话题。
- 每年 11 月的 #30DayMapChallenge 和 GIS Day（今年已过，明年提前准备）；FOSS4G 可以投演讲。
- 播客和新闻信：MapScaping、Geoawesomeness 接受项目推荐。
- 早期 Issue 及时回应，修好的问题和新功能就是下一条帖子的素材。
