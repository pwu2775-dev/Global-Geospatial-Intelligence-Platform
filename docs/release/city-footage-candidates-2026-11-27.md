# GGIP 首页循环背景视频：「现代繁华都市」4K+ 镜头候选清单

- 访问/核实日期：**2026-11-27**（下文所有链接均于当日访问）
- 用途：GPLv3 开源项目首页右侧无声循环背景，成片 1920×1080，约 25 秒城市段（4–6 个镜头 × 4–8 秒），随代码在 GitHub 公开分发
- 工作方式：只搜索、读取公开页面与公开 API；**未下载任何视频文件、未注册/登录、未付费**。为核对画面昼夜与机位，仅查看了页面自带的预览缩略图（JPG）。
- 核实方法：
  - **Wikimedia Commons**：通过公开 API `commons.wikimedia.org/w/api.php`（imageinfo + extmetadata + 文件元数据 + 页面 wikitext）读取分辨率、帧率、时长、文件大小、作者、许可与许可审核状态。码率 = 文件大小 × 8 ÷ 时长（Commons 上 WebM/VP9 文件的平均码率，**不是**相机原始码率）。
  - **Pexels**：直接 curl 被 403（Cloudflare），用 WebFetch 逐条打开视频页读取页面字段（作者、License、Dimensions、Duration、FPS、Date）。Pexels 页面**不显示文件大小/码率**。
  - **Pixabay**：curl 与无头浏览器均被 Cloudflare 拦截（"Just a moment…"）；WebFetch 部分页面能读到 "Resolution / FPS"，部分读不到。**读不到分辨率的一律未收录**。
- 过滤规则：只收录页面**明确写出** ≥3840 宽、≥2160 高的横屏素材；竖屏（2160×3840）、1080p、3450×2300 等一律剔除。

> ⚠️ 关于“运动方式”：页面文字通常只写“aerial / drone / timelapse”，**不标注推进、环绕还是悬停**。下表“画面描述”里的机位/昼夜来自页面标题、描述、标签和预览缩略图；凡写「运动方式页面未注明」的，需在页面在线预览中确认无手持抖动、非静止空镜后再定稿。

---

## 1. 候选总表（24 条，覆盖 10 个目标城市）

许可列逐字照录页面字样：Pexels 页面写的是 `Free`（链接到 Pexels License）；Pixabay 写 `Free for use under the Pixabay Content License`；Commons 写 extmetadata 的 `LicenseShortName`。

| # | 城市 | 画面描述（机位、运动方式、昼夜） | 页面链接 | 作者 | 许可（页面原文） | 原片分辨率 | 帧率 | 时长 | 文件大小 / 码率 | 航拍/稳定 | 推荐指数与理由 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 上海 | 陆家嘴夜景航拍，东方明珠与摩天楼群灯光（预览图为高空俯瞰）；运动方式页面未注明 | [Pexels 39410948](https://www.pexels.com/video/aerial-view-of-shanghai-at-night-39410948/) | LayG Traveller | Free | 3840×2160 | 25 | 0:15 | 未查到 | 航拍（页面称 aerial view） | ★★★★ 夜景，CBD 楼群规模感强，时长够剪 4–8 秒；Pexels 许可与 GPL 有张力（见第 3 节） |
| 2 | 上海 | 陆家嘴夜间航拍，暗调楼群（预览偏暗，疑似高位）；运动方式页面未注明 | [Pexels 39423467](https://www.pexels.com/video/aerial-night-view-of-lujiazui-shanghai-skyline-39423467/) | LayG Traveller | Free | 3840×2160 | 25 | 0:07 | 未查到 | 航拍（页面称 aerial） | ★★★ 色调最暗，贴合深色主题；只有 7 秒，余量小；预览暗部有反光，需确认是否隔玻璃拍摄 |
| 3 | 上海 | 夜间俯拍上海中心一带楼群，霓虹蓝/青色调；运动方式页面未注明 | [Pexels 41165813](https://www.pexels.com/video/breathtaking-night-aerial-view-of-shanghai-skyline-41165813/) | Acres of Film | Free | 3840×2160 | 24 | 0:09 | 未查到 | 航拍（页面称 aerial view） | ★★★★ 冷色调、俯视秩序感好，最贴“科技感”；2026-11-21 新上传，下载少 |
| 4 | 纽约 | 曼哈顿下城夜景无人机合集（炮台公园、世贸一号楼、华尔街、西侧高速），预览为高空俯拍街网 | [Commons](https://commons.wikimedia.org/wiki/File:Aerial_views_of_Downtown_Manhattan,_New_York_City,_USA_at_night_including_Battery_Park,_Freedom_Tower,_Wall_Street,_The_Oculus,_West_Side_Highway_and_Hudson_River.webm) | the Dronalist | CC BY 3.0 | 3840×2158 | 30 | 8:33.5 | 1084.2 MB / 约 16.9 Mbps | 无人机航拍 | ★★★★★ CC BY，GPL 仓库里风险最低；8.5 分钟可挑多个 4–8 秒稳定片段；Commons 许可审核尚未完成（见第 3 节） |
| 5 | 纽约 | 中城东夏夜无人机合集（洛克菲勒、帝国大厦、53W53、111W57），夜景 | [Commons](https://commons.wikimedia.org/wiki/File:Aerial_views_of_East_Midtown,_Top_of_the_Rock,_Empire_State_Building,_53w53_and_111w57_on_a_summer_night,_New_York_City,_USA.webm) | the Dronalist | CC BY 3.0 | 3840×2160 | 29.97 | 8:50.2 | 1162.6 MB / 约 17.5 Mbps | 无人机航拍 | ★★★★ 中城摩天楼群夜景；部分片段靠近单栋楼或中央公园，需挑天际线段 |
| 6 | 纽约 | 从布鲁克林方向航拍曼哈顿夜景天际线与大桥（标签含 Brooklyn Bridge） | [Pexels 5729409](https://www.pexels.com/video/aerial-video-of-a-city-at-night-5729409/) | CityXcape | Free | 3840×2160 | 29.97 | 0:27 | 未查到 | 航拍（页面称 aerial） | ★★★★ 经典桥 + 天际线全景，夜景，27 秒余量足 |
| 7 | 洛杉矶 | 洛杉矶市中心夜景无人机合集（Wilshire Grand、U.S. Bank Tower、Two California Plaza） | [Commons](https://commons.wikimedia.org/wiki/File:Aerial_views_of_Downtown_Los_Angeles,_California,_USA_at_night_including_Wilshire_Grand_Center,_U.S._Bank_Tower,_and_Two_California_Plaza.webm) | the Dronalist | CC BY 3.0 | 3840×2158 | 30 | 6:12.1 | 699.5 MB / 约 15.0 Mbps | 无人机航拍 | ★★★★★ 唯一查到的 CC BY 洛杉矶 CBD 夜景航拍；YouTube 原标题 "5k"，但 Commons 文件为 3840×2158 |
| 8 | 洛杉矶 | 洛杉矶天际线夜景航拍，摩天楼群（预览为远眺暗调城区） | [Pexels 13907598](https://www.pexels.com/video/aerial-views-of-city-buildings-at-night-13907598/) | Grind 4K videos | Free | 3840×2160 | 29.97 | 0:38 | 未查到 | 航拍（页面称 aerial footage） | ★★★ 夜景，时长足；预览较暗、主体不突出 |
| 9 | 洛杉矶 | 洛杉矶市中心日落无人机合集（同一作者），黄昏转蓝调 | [Commons](https://commons.wikimedia.org/wiki/File:Aerial_views_of_downtown_Los_Angeles,_USA_at_sunset_including_U.S._Bank_Tower,_Wilshire_Grand_Center,_Aon_Center,_Two_California_Plaza_and_Bank_of_America_Plaza.webm) | the Dronalist | CC BY 3.0 | 3840×2158 | 30 | 8:00.0 | 881.1 MB / 约 14.7 Mbps | 无人机航拍 | ★★★ 只取后段蓝调时刻可用；日落段偏暖，与冷色调不搭 |
| 10 | 旧金山 | 湾区大桥、船只与城景，日落/蓝调时刻航拍（预览为粉紫天空） | [Pexels 17603981](https://www.pexels.com/video/bay-bridge-and-boats-at-blue-hour-17603981/) | Scott Unfried | Free | 3840×2160 | 23.98 | 0:34 | 未查到 | 航拍（页面称 aerial footage） | ★★★ 唯一查到的旧金山蓝调 4K 航拍；偏暖粉色，需调色成冷调 |
| 11 | 旧金山 | 金融区与海湾大桥白天俯拍（预览为高空俯视楼群） | [Pexels 13175370](https://www.pexels.com/video/drone-footage-of-downtown-san-francisco-and-the-bay-bridge-13175370/) | Offgrideli | Free | 3840×2160 | 29.97 | 0:27 | 未查到 | 无人机（页面称 drone footage） | ★★ **白天**（算作全表 1–2 个白天名额之一）；俯视秩序感强 |
| 12 | 香港 | 港岛夜景，维港沿岸摩天楼与摩天轮（预览为低空航拍） | [Commons](https://commons.wikimedia.org/wiki/File:Hong_Kong_Island_Night_Cityscape_2020.webm) | Bert Brothers | CC BY 3.0 | **4096×2160** | 23.976 | 0:51.7 | 280.3 MB / 约 **43.4 Mbps** | 航拍 | ★★★★★ 全表码率最高；CC BY 且 Commons 已完成 Vimeo 许可审核（2020-11-14）；来源为 Vimeo CC BY |
| 13 | 香港 | 香港夜景天际线高空航拍，暮色转夜，霓虹密集 | [Pexels 5538825](https://www.pexels.com/video/drone-footage-of-a-city-night-lights-5538825/) | Henry | Free | 3840×2160 | 30 | 0:06 | 未查到 | 无人机（页面称 drone footage） | ★★★★ 画面最“繁华”；仅 6 秒，刚好够一个镜头 |
| 14 | 香港 | 维港两岸夜景高空俯瞰 | [Pexels 40449672](https://www.pexels.com/video/aerial-view-of-hong-kong-skyline-at-night-40449672/) | HONG SON | Free | 3840×2160 | 30 | 0:05 | 未查到 | 航拍（页面称 from above） | ★★★ 全景感好；只有 5 秒，无余量 |
| 15 | 东京 | 东京塔与周边城区夜景航拍 | [Pexels 4711694](https://www.pexels.com/video/an-aerial-footage-of-the-tokyo-tower-4711694/) | Jose Carlos | Free | 3840×2160 | **60** | 1:03 | 未查到 | 无人机（标签 drone） | ★★★★ 东京唯一达标的夜景横屏航拍；60fps 便于平滑变速；东京塔是画面主体，偏“单一地标” |
| 16 | 东京 | 东京天际线与彩虹桥暮色（预览为偏低机位远眺） | [Pexels 38007467](https://www.pexels.com/video/twilight-view-of-tokyo-and-rainbow-bridge-38007467/) | Ola Ayeni | Free | 3840×2160 | 29.97 | 0:10 | 未查到 | 页面未说明航拍/三脚架 | ★★ 主题对口（彩虹桥），但机位偏低、天色偏灰 |
| 17 | 新加坡 | 滨海湾金沙与天际线夜景，水面倒影（预览为隔湾平视远景） | [Pexels 35061518](https://www.pexels.com/video/stunning-night-view-of-singapore-skyline-with-marina-bay-sands-35061518/) | Nirjhar Basak | Free | 3840×2160 | 29.92 | 0:17 | 未查到 | 页面未说明（预览似固定机位） | ★★★ 夜景干净、蓝色调；**非航拍**，偏平视全景 |
| 18 | 新加坡 | 滨海湾天际线蓝调时刻，灯光倒映水面（隔水远景） | [Pexels 15999788](https://www.pexels.com/video/the-singapore-skyline-at-night-with-the-singapore-skyline-and-the-marina-bay-15999788/) | Towfiqu barbhuiya | Free | 3840×2160 | 29.97 | 0:16 | 未查到 | 页面未说明（预览似固定机位） | ★★★ 蓝调冷色最贴主题；同样非航拍 |
| 19 | 迪拜 | 迪拜夜景 motion-lapse 延时，从高楼俯瞰楼群与街区（标签 motion lapse / timelapse） | [Pexels 7277163](https://www.pexels.com/video/city-of-dubai-at-night-7277163/) | Deepak Bokinala | Free | 3840×2160 | 30 | 0:14 | 未查到 | 延时（制高点） | ★★ 有运动（移动延时）；画面含红色发光店招和停车场，需裁切；**不是**谢赫扎耶德路 |
| 20 | 迪拜 | 迪拜摩天楼群夜景航拍 | [Pexels 35027116](https://www.pexels.com/video/stunning-aerial-night-view-of-dubai-skyscrapers-35027116/) | Magda Ehlers | Free | 3840×2160 | 29.97 | 0:29 | 未查到 | 航拍（页面称 aerial） | ★★★ 夜景时长足；预览偏近楼，规模感一般；地点页面未写明谢赫扎耶德路 |
| 21 | 芝加哥 | 芝加哥市中心夜景无人机合集（汉考克中心、Vista Tower、千禧公园等） | [Commons](https://commons.wikimedia.org/wiki/File:Aerial_views_at_night_of_Downtown_Chicago,_Illinois,_USA.webm) | the Dronalist | CC BY 3.0 | 3840×2160 | 30 | 6:08.1 | 778.8 MB / 约 16.9 Mbps | 无人机航拍 | ★★★★★ CC BY 夜景 CBD 合集，可挑段落；Commons 许可审核尚未完成 |
| 22 | 芝加哥 | 芝加哥夜景天际线（汉考克中心蓝色顶灯） | [Commons](https://commons.wikimedia.org/wiki/File:Chicago_in_4k.webm) | ArtaiosMoonraven | CC BY 3.0 | 3840×2160 | 29.97 | 0:12.7 | 42.0 MB / 约 26.5 Mbps | 页面未说明航拍 | ★★★★ 构图紧凑、冷色夜景；Commons 已完成许可审核（2017-05-06）；运动方式需预览确认 |
| 23 | 芝加哥 | 芝加哥天际线夜景航拍 | [Pexels 36244312](https://www.pexels.com/video/aerial-night-view-of-chicago-skyline-36244312/) | Yura Forrat | Free | 3840×2160 | 30 | 0:19 | 未查到 | 航拍（页面称 aerial footage） | ★★★ 夜景，可作替补 |
| 24 | 首尔 | 首尔夜景无人机，汉江与跨江大桥灯光（预览为高空远眺） | [Pixabay 275717](https://pixabay.com/videos/seoul-night-view-drone-shot-275717/) | SAHN_VIT | Free for use under the Pixabay Content License | 3840×2160 | 29 | 未查到 | 未查到 | 无人机（页面称 drone shot） | ★★★★ 首尔唯一达标的夜景航拍；跨江大桥符合“桥梁 + 城市秩序”；时长 WebFetch 未读到 |

### 备选（核实过，但未进主表）

- 首尔：[Pexels 39618233](https://www.pexels.com/video/seoul-cityscape-aerial-view-at-dusk-39618233/)（FREE VIDEO HAPPY，Free，3840×2160，30fps，0:11）。黄昏，以林地和住宅为主，城市感弱，2 星。
- 芝加哥：[Commons "Chicago Day and Night"](https://commons.wikimedia.org/wiki/File:Chicago_Day_and_Night.webm)（eli noto，CC BY 3.0，3840×2160，29.97fps，34.2s，53.6 MB ≈12.5 Mbps，已审核）。昼夜混剪测试片，天际线加湖滨高速，可截取夜段。
- 香港：[Pexels 37760047](https://www.pexels.com/video/stunning-hong-kong-night-skyline-aerial-view-37760047/)（Alex Shmakov，Free，3840×2160，25fps，0:10）。夜景，但预览很暗、山体占比大。
- 纽约：Commons 上 the Dronalist 另有 [Hell's Kitchen/东中城夜景](https://commons.wikimedia.org/wiki/File:Aerial_views_of_Hells_Kitchen_and_East_Midtown_Manhattan_in_New_York_City,_USA_at_night.webm)（3840×2158，30fps，6:46，783.9 MB ≈15.4 Mbps）和 [Hudson Yards 夜景](https://commons.wikimedia.org/wiki/File:Aerial_views_of_Hudson_Yards_and_Midtown_Westside_Port_Authority_Bus_Terminal_in_New_York_City,_USA_at_night.webm)（3840×2158，30fps，5:26，510.4 MB ≈12.5 Mbps），均为 CC BY 3.0。
- 上海：[Pexels 33009785](https://www.pexels.com/video/stunning-night-view-of-shanghai-city-skyline-33009785/)（Maciej Głowiński，Free，**4096×2304**，25fps，0:11，延时）。外滩隔江看陆家嘴，地面三脚架机位而非航拍，标签含 "woman"，可能有人物入镜。

### 已核实但剔除（避免重复踩坑）

| 页面 | 剔除原因 |
|---|---|
| [Pexels 30995856 东京夜景](https://www.pexels.com/video/stunning-night-view-of-tokyo-skyline-30995856/)、[Pexels 38464916 迪拜延时](https://www.pexels.com/video/stunning-dubai-night-skyline-timelapse-38464916/) | 竖屏 2160×3840 |
| [Pexels 34068389 彩虹桥 + 东京塔夜景](https://www.pexels.com/video/stunning-night-view-of-rainbow-bridge-and-tokyo-tower-34068389/) | 3450×2300，宽度不足 3840 |
| [Pexels 11471509 洛杉矶夜景延时](https://www.pexels.com/video/time-lapse-of-city-at-night-11471509/)、[Pexels 7206746 香港夜景](https://www.pexels.com/video/hong-kong-city-at-night-7206746/) | 1920×1080 |
| [Pexels 31044175 东京](https://www.pexels.com/video/stunning-night-skyline-of-tokyo-from-above-31044175/) | 页面写夜景，但预览图是白天，标签含 "cityviewobservatory"（观景台隔玻璃），存疑 |
| [Pexels 31491803 曼哈顿暮色](https://www.pexels.com/video/drone-aerial-view-of-manhattan-skyline-at-twilight-31491803/) | 页面 3840×2160，但抓到的预览图与标题不符，无法确认画面 |
| [Pexels 36713079 滨海湾金沙](https://www.pexels.com/video/aerial-view-of-iconic-marina-bay-sands-singapore-36713079/) | 白天阴天，单一地标特写 |
| [Pexels 14950194 洛杉矶市中心](https://www.pexels.com/video/city-cars-people-street-14950194/) | 白天，页面描述含 "homeless tents"（人物 / 伦理风险） |
| [Pixabay 212404 上海外滩](https://pixabay.com/videos/shanghai-tall-buildings-the-bund-212404/)、[Pixabay 2860 香港夜景](https://pixabay.com/videos/city-hong-kong-night-aerial-view-2860/) | 页面未读到分辨率，按规则不收录 |
| [Pixabay 233983](https://pixabay.com/videos/buildings-city-night-lights-drone-233983/) | 3840×2160，但城市未标明 |
| [Pixabay 29298 洛杉矶](https://pixabay.com/videos/la-downtown-drone-city-landscape-29298/) | 3840×2160，但为白天（白天名额已占用） |
| Commons "DJI Mavic Pro in Marina Bay Singapore 2017"、Google Earth Timelapse（浦东 / 迪拜 / 首尔）、NASA "World of Change: Sprawling Shanghai" | 前者白天且标题带厂商名；后两类是卫星影像变化图，不是城市镜头 |
| Mixkit 全部城市夜景 / 航拍条目 | 见第 3 节：免费 4K 条目里没有一条是航拍天际线 |
| Coverr 4K 城市条目（如 [Downtown Los Angeles landscape](https://coverr.co/videos/downtown-los-angeles-landscape-duh6ottuaq) 4608×2160、[Houston at night](https://coverr.co/videos/houston-texas-at-night-cv0v0bel04) 3840×2160） | 页面描述自称 "still shot"（静止空镜）；纽约等搜索结果里混有 AI 生成条目和 Premium 条目 |
| Envato、Storyblocks、Raw.film、Getty、Depositphotos、PIXTA、VJshi 等搜索命中 | 付费 / 扩展授权站，按要求排除 |

---

## 2. 按城市推荐 1 条最佳候选

| 城市 | 最佳候选 | 理由 |
|---|---|---|
| 上海 | #3 [Pexels 41165813](https://www.pexels.com/video/breathtaking-night-aerial-view-of-shanghai-skyline-41165813/) | 夜间俯拍，霓虹蓝青色调，最接近“冷峻科技感”；9 秒可截 6 秒。如果更看重 GPL 兼容性，上海**没有找到** CC0 / CC BY / 公有领域的 4K 夜景航拍 |
| 纽约 | #4 [Commons 下城夜景](https://commons.wikimedia.org/wiki/File:Aerial_views_of_Downtown_Manhattan,_New_York_City,_USA_at_night_including_Battery_Park,_Freedom_Tower,_Wall_Street,_The_Oculus,_West_Side_Highway_and_Hudson_River.webm) | CC BY 3.0，8.5 分钟素材里可挑最稳的俯拍推进段；高空街网的“秩序感”契合情报平台调性 |
| 洛杉矶 | #7 [Commons 市中心夜景](https://commons.wikimedia.org/wiki/File:Aerial_views_of_Downtown_Los_Angeles,_California,_USA_at_night_including_Wilshire_Grand_Center,_U.S._Bank_Tower,_and_Two_California_Plaza.webm) | 唯一 CC BY 的 CBD 夜景航拍，可挑含高速车流的段落 |
| 旧金山 | #10 [Pexels 17603981](https://www.pexels.com/video/bay-bridge-and-boats-at-blue-hour-17603981/) | 唯一的蓝调航拍，海湾大桥入画；需调成冷色 |
| 香港 | #12 [Commons 港岛夜景 2020](https://commons.wikimedia.org/wiki/File:Hong_Kong_Island_Night_Cityscape_2020.webm) | 4096×2160，约 43 Mbps，全表画质最好；CC BY 且已审核 |
| 东京 | #15 [Pexels 4711694](https://www.pexels.com/video/an-aerial-footage-of-the-tokyo-tower-4711694/) | 唯一达标的夜景横屏航拍，60fps；**新宿、涩谷没有找到合格的免费 4K 航拍** |
| 新加坡 | #18 [Pexels 15999788](https://www.pexels.com/video/the-singapore-skyline-at-night-with-the-singapore-skyline-and-the-marina-bay-15999788/) | 蓝调冷色最贴主题；但不是航拍，适合放在序列末尾做“定场” |
| 迪拜 | #20 [Pexels 35027116](https://www.pexels.com/video/stunning-aerial-night-view-of-dubai-skyscrapers-35027116/) | 夜景航拍，29 秒余量足；**谢赫扎耶德路没有找到合格的免费 4K 横屏素材** |
| 芝加哥 | #21 [Commons 市中心夜景](https://commons.wikimedia.org/wiki/File:Aerial_views_at_night_of_Downtown_Chicago,_Illinois,_USA.webm) | CC BY 夜景 CBD 合集，可挑段落；#22 可作已审核的备份 |
| 首尔 | #24 [Pixabay 275717](https://pixabay.com/videos/seoul-night-view-drone-shot-275717/) | 汉江跨江大桥夜景航拍，唯一达标 |

**建议的 25 秒序列（优先选 CC BY，降低 GPL 仓库风险）**：#12 香港（6s）→ #4 纽约下城（5s）→ #21 芝加哥（4s）→ #7 洛杉矶（5s）→ #3 上海（5s）。五段全是夜景，其中四段为 CC BY 3.0，只有上海是 Pexels License。

---

## 3. 风险提示

### 3.1 许可兼容性：Pexels / Pixabay / Mixkit / Coverr 与 GPLv3 仓库

- **核心张力**：GPLv3 要求下游拿到的“作品”可以自由复制、修改、再分发。如果把成片当作 GPLv3 作品的一部分，或在 README 里笼统写“本仓库全部 GPLv3”，下游就会以为可以把视频（乃至截出的原始片段）随意再分发，而素材站许可不允许你转授这种权利。
  - **Pexels License**：允许修改和商用，但写明 "Don't redistribute or sell the photos and videos on other stock photo or wallpaper platforms" 和 "Don't sell unaltered copies…"（[原文](https://www.pexels.com/license/)）。它不是 CC 许可，不能被重新许可为 GPL。
  - **Pixabay Content License**：禁止 "sell or distribute Content … on a Standalone basis"（未经创作加工、与原站基本一致的形式），并对含商标的内容另有限制（[摘要](https://pixabay.com/service/license-summary/)）。OpenGameArt 社区 2019 年就警告 Pixabay 新许可 "Not compatible with CC or GPL anymore"（[讨论](https://opengameart.org/forumtopic/warning-pixabay-has-changed-the-license-not-compatible-with-cc-or-gpl-anymore)）。Wikimedia Commons 因此不再接受 2019-01-09 之后的 Pixabay 文件（[模板说明](https://commons.wikimedia.org/wiki/Template:Pixabay/Pixabay_discontinued_free_license)）。
  - **Mixkit**：Free License 允许 "download, copy, modify, distribute…"，但 "subject to User Terms"（[Free 许可弹窗](https://mixkit.co/license/modal/videoFree/)）；Restricted License 仅限个人非商用（[Restricted 许可弹窗](https://mixkit.co/license/modal/videoRestricted/)）。
  - **Coverr**：禁止 "selling, giving away or uploading the raw files…"，并明确 "Logos and trademarks in the footage aren't licensed to you"，也不提供地标或品牌授权（[许可页](https://coverr.co/license)，页面标注 2026-11-04 更新）。
- **CC BY / CC0 / 公有领域**：FSF 明确 **CC BY 4.0** "compatible with all versions of the GNU GPL"，CC0 和公有领域也与 GPL 兼容（[FSF 许可列表](https://www.gnu.org/licenses/license-list.html#ccby)）。但本表 Commons 素材都是 **CC BY 3.0**，FSF 列表只点名了 4.0，所以 3.0 的兼容性**未查到 FSF 的明确表态**，按“独立媒体资产、单独署名”处理最稳。
- **建议做法**：
  1. 视频放在独立目录（如 `assets/media/`），附 `LICENSE-ASSETS.md` 或 `NOTICE`，声明“本目录媒体不属于 GPLv3 授权范围”，并逐条列出来源 URL、作者、许可和访问日期。
  2. 如果追求严格 GPL 兼容，优先只用 CC BY 素材（#4/#5/#7/#9/#12/#21/#22），并在 CREDITS 中按 CC BY 3.0 要求写明作者、标题、来源和许可链接；Pexels/Pixabay 镜头只作“首页展示资产”，不进入 GPL 作品范围。
  3. 不要在仓库里放未剪辑的原始素材文件，只提交 1920×1080 成片，避免构成 Pixabay 所说的 "Standalone" 分发或 Pexels 所说的转售/再分发。
  4. 以上不构成法律意见。
- **个案许可歧义**：
  - **the Dronalist 的 5 个 Commons 文件**（#4/#5/#7/#9/#21）页面带有未填写参数的 `{{LicenseReview}}`，即 Commons **尚未完成 YouTube CC BY 许可人工审核**。定稿前建议打开对应 YouTube 原视频（Commons 页 "Credit" 字段已给出链接和 archive.org 存档入口）确认仍标注 CC BY。
  - **#12 香港**（2020-11-14 Vimeo 审核）和 **#22 芝加哥**（2017-05-06 审核）已完成审核，可信度更高。
  - **Pexels 页面不显示 AI 生成标识**，本次无法排除其中有 AI 生成内容；Coverr 搜索结果中已确认混有 `isAiGenerated:true` 条目（如 [Aerial View of New York City and Central Park](https://coverr.co/videos/aerial-view-of-new-york-city-and-central-park)）。
  - 部分 Pexels 上传者同时在付费站销售素材（如搜索中出现的 Altaf Shah 简介含 Pond5 推广链接）；本表入选条目未查到“同一镜头另有付费独家授权”的冲突案例。

### 3.2 地标、商标、广告牌、人脸与车牌

- **#19 迪拜 7277163**：预览中有大面积红色发光店招和商场标识，需裁切或换镜头。Pixabay、Coverr 许可都写明商标、品牌不在授权内。
- **#12 / #13 / #14 香港维港**：楼顶常见银行、企业霓虹广告，4K 下可辨认，缩到 1080p 后弱化，但建议避开特写段。
- **#5 纽约东中城、备选里的帝国大厦/麦迪逊广场花园段**：Commons 同作者的“帝国大厦–麦迪逊广场花园”片段可见 MSG 圆顶标识，已未收录；时代广场相关片段（Midtown 合集）也未收录，以避开大量广告牌。
- **#15 东京塔、#17 滨海湾金沙、#3 上海中心/东方明珠**：属于以地标为主体的画面。素材站均声明不提供地标、物业授权（Coverr 原文："We don't hold releases for brands, trademarks, landmarks or private property"）。用作网站背景一般风险较低，但不要把地标做成 Logo 或商标元素（Pexels、Pixabay 均禁止把素材用作商标或商号）。
- **人脸 / 车牌**：入选的夜景高空航拍基本无法识别个人；#19 停车场车牌在 4K 下可能局部可辨，需缩小或模糊；备选 Pexels 33009785 标签含 "woman"，可能有人物。
- **无人机合规**：在部分城市核心区夜航本身受管制，素材的合法性由拍摄者负责，未查到这些具体镜头涉及处罚的案例。

### 3.3 来源站点条款变更史（附链接）

| 站点 | 变更 | 来源 |
|---|---|---|
| Pixabay | 2019-01-09 起由 CC0 改为 Pixabay License（后更名为 Pixabay Content License）；此前上传的素材仍为 CC0，但站方不标注是哪些 | [Commons 模板](https://commons.wikimedia.org/wiki/Template:Pixabay/Pixabay_discontinued_free_license) · [OpenGameArt 讨论（2019-05）](https://opengameart.org/forumtopic/warning-pixabay-has-changed-the-license-not-compatible-with-cc-or-gpl-anymore) · [现行条款](https://pixabay.com/service/terms/) |
| Pexels | 2018-07-05 前为 CC0，之后改为 Pexels License | [Commons Template:Pexels-Cc-zero](https://commons.wikimedia.org/wiki/Template:Pexels-Cc-zero) |
| Mixkit | 本次实测：抓取的 228 个城市相关视频页中，163 个只提供 "Free Download - 720p Version for Personal Use only"（Restricted License），4K 版本导向 Envato 付费订阅；36 个仍为 Free License，其中只有 8 个提供 4096×2160 下载，且都是街景、人群、剪影等，**没有一条是航拍天际线**。例如 [Fast traffic in Shanghai highway at night](https://mixkit.co/free-stock-video/fast-traffic-in-shanghai-highway-at-night-30984/)（Restricted）、[Atop the city of Tokyo at night](https://mixkit.co/free-stock-video/atop-the-city-of-tokyo-at-night-4455/)（Free，但最高 1920×1080） | [Mixkit 许可页](https://mixkit.co/license/) |
| Coverr | 许可页标注 2026-11-04 更新；库内混入 AI 生成内容和需订阅的 Premium 内容，另有 Shutterstock/iStock 赞助内容不适用 Coverr 许可 | [Coverr License](https://coverr.co/license) |
| Videvo | 2022 年被 Freepik 收购；本次实测 videvo.net 搜索页 301 跳转到 `freepik.com/videos` 并返回 403，无法核实任何免费条目 | [EU-Startups 收购报道](https://www.eu-startups.com/2022/06/malaga-based-freepik-acquires-uk-based-videvo-adding-audio-and-video-to-its-growing-content-portfolio/) · [Photutorial：what happened to Videvo](https://photutorial.com/videvo-net-review/) |

### 3.4 本次覆盖缺口（如实说明）

- **没有找到合格免费素材**：上海延安路高架、东京新宿/涩谷、迪拜谢赫扎耶德路、洛杉矶高速立交夜景（免费站里只有竖屏或白天版本；4K 横屏夜景全在 Envato、Raw.film 等付费站）。
- **上海、东京、新加坡、迪拜、首尔**没有找到 CC0 / CC BY / 公有领域的 4K 夜景航拍，只能用 Pexels / Pixabay 素材。
- **Vimeo CC 视频**：未直接检索 Vimeo（需要登录或 API token），只通过 Commons 收录的 Vimeo CC BY 转存（#12）间接覆盖。
- **NASA**：Commons 上的 [Ocean Moon Glint and City Night Lights in 4K UHD](https://commons.wikimedia.org/wiki/File:Ocean_Moon_Glint_and_City_Night_Lights_in_4K_UHD.webm)（NASA Johnson，Public domain，3840×2160，59.94fps，16.8s，41.2 MB ≈19.6 Mbps）是国际空间站拍摄的旧金山至丹佛夜间城市灯光延时。公有领域、与 GPL 完全兼容，但属于太空视角，不是城市航拍，可作“从轨道俯瞰城市”的过渡镜头备选。

---

## 4. 来源站点许可原文链接（访问日期均为 2026-11-27）

| 来源 | 许可 / 条款原文 |
|---|---|
| Pexels | https://www.pexels.com/license/ · https://www.pexels.com/terms-of-service/ |
| Pixabay | https://pixabay.com/service/license-summary/ · https://pixabay.com/service/terms/ |
| Mixkit | https://mixkit.co/license/ · Free：https://mixkit.co/license/modal/videoFree/ · Restricted：https://mixkit.co/license/modal/videoRestricted/ |
| Coverr | https://coverr.co/license |
| Wikimedia Commons（CC BY 3.0） | https://creativecommons.org/licenses/by/3.0/ · Commons 许可政策：https://commons.wikimedia.org/wiki/Commons:Licensing |
| Wikimedia Commons（公有领域，NASA） | NASA 媒体使用指南：https://www.nasa.gov/nasa-brand-center/images-and-media/ |
| FSF 许可兼容列表（CC BY 4.0 / CC0） | https://www.gnu.org/licenses/license-list.html#ccby |
| Videvo（现跳转 Freepik/Magnific） | https://www.videvo.net/ → https://www.freepik.com/videos（实测 403） |
| Commons 公开 API（元数据核实） | https://commons.wikimedia.org/w/api.php |

> 注：NASA 媒体指南、CC BY 3.0 法律文本和 Commons:Licensing 三条为标准条款入口，本次未逐字核读全文；其余链接均已打开核实。
