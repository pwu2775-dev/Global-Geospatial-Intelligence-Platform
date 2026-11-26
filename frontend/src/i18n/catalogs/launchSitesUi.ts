import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 航天发射场分区（LaunchSites.tsx）的目录文案。
 * 发射场本体（名称/国家/运营方/简介）在 catalogs/launchSites.ts 的
 * LAUNCH_SITE_TEXT（按实体 id 维护）；回收场/着陆场在 RECOVERY_RECOVERY_TEXT
 * 按实体 id 维护。此处只放界面文案与已知枚举译名。
 */

export const LAUNCH_SITES_UI_TEXT: Record<string, Trio> = {
  // ── 顶部说明 ──
  intro: r(
    "世界主要航天发射场：点击卡片查看本场简介、当地时间/天气、未来发射计划与历史发射，并定位到地图。",
    "Major spaceports of the world: click a card for the site profile, local time/weather, upcoming and past launches, and map location.",
    "世界の主要宇宙発射場：カードをクリックすると各発射場の概要、現地時間・天気、今後と過去の発射計画を確認し、地図に位置表示できます。",
  ),

  // ── 未来/历史发射列表 ──
  upcomingTitle: r("未来发射（30 天内）", "Upcoming launches (30 days)", "今後の発射（30日以内）"),
  previousTitle: r("历史发射（30 天内）", "Past launches (30 days)", "過去の発射（30日以内）"),
  noUpcoming: r("未来 30 天内本场暂无发射计划", "No launches scheduled at this site in the next 30 days", "今後30日以内にこの発射場の発射予定はありません"),
  noPrevious: r("过去 30 天内本场暂无发射记录", "No launches recorded at this site in the past 30 days", "過去30日以内にこの発射場の発射記録はありません"),
  errLaunches: r(
    "发射计划加载失败（Launch Library 2 免费层限流较严），稍后重试",
    "Failed to load the launch schedule (Launch Library 2's free tier is rate-limited); try again later",
    "発射計画の読み込みに失敗しました（Launch Library 2 無料枠のレート制限が厳しいため）。後ほど再試行してください",
  ),

  // ── 详情：时间与天气 ──
  localTime: r("当地时间", "Local time", "現地時間"),
  currentWeather: r("当前天气", "Current weather", "現在の天気"),
  weatherUnavailable: r("天气源暂不可用", "Weather source unavailable", "気象データ源が利用できません"),
  loadingShort: r("加载中…", "Loading…", "読み込み中…"),
  wind: r("风", "Wind", "風"),
  cloudCover: r("云量", "Cloud cover", "雲量"),

  // ── 操作按钮 ──
  locateOnMap: r("在地图上定位", "Locate on map", "地図上で表示"),
  allHistoryLaunches: r("本场全部历史发射", "Full launch history of this site", "この発射場の全発射履歴"),
  allHistoryTitle: r(
    "切到「历史档案」并按本场筛选（1957 年至今全部轨道发射）",
    "Switch to the archive and filter by this site (all orbital launches from 1957)",
    "「発射アーカイブ」に切り替えてこの発射場で絞り込み（1957年以降の全軌道発射）",
  ),
  zhWiki: r("中文维基", "Chinese Wikipedia", "中国語 Wikipedia"),
  enWiki: r("English Wikipedia", "English Wikipedia", "英語 Wikipedia"),

  // ── 详情脚注 ──
  detailFoot: r(
    "天气来自 Open-Meteo（与顶部城市天气同链路）；发射计划来自 Launch Library 2（30 分钟缓存，按本场 location id 内存过滤，不新增上游请求）；「本场全部历史发射」切到历史档案分区（1957 年至今本地静态快照，可按年代/结果/任务继续筛选）；卡片背景图与机构 Logo 来自 Wikipedia/Wikimedia Commons（经后端代理），版权归属原始权利人，仅作识别用途。",
    "Weather from Open-Meteo (same pipeline as the city weather strip); launch schedule from Launch Library 2 (30-minute cache, filtered in memory by the site's location id, no extra upstream requests); \"Full launch history of this site\" switches to the archive section (local static snapshot from 1957, further filters by decade/outcome/mission); card backgrounds and agency logos from Wikipedia/Wikimedia Commons (via backend proxy), copyright of the original rights holders, for identification only.",
    "天気は Open-Meteo（上部の都市天気と同じ経路）。発射計画は Launch Library 2（30分キャッシュ、発射場の location id でメモリ内フィルタ、追加の上流リクエストなし）。「この発射場の全発射履歴」で発射アーカイブ区画に切り替わります（1957年以降のローカル静的スナップショット、年代・結果・ミッションでさらに絞り込み可能）。カード背景と機関ロゴは Wikipedia/Wikimedia Commons より（バックエンド経由）。著作権は元の権利者に帰属し、識別目的のみに使用します。",
  ),

  // ── 回收场 ──
  recoveryTitle: r("回收场 · 着陆场", "Recovery & landing sites", "回収場・着陸場"),
  recoveryIntro: r(
    "复用火箭/返回舱/飞船的标志性回收与着陆场地：点击卡片查看使用机构、回收记录与简介，并定位到地图。",
    "Landmark recovery and landing sites for reusable rockets, return capsules and spacecraft: click a card for the operating agencies, recovery records and profile, and map location.",
    "再使用ロケット・帰還カプセル・宇宙船の代表的な回収・着陸サイト：カードをクリックすると使用機関、回収記録、概要を確認し、地図に位置表示できます。",
  ),
  recoveryKind: r("回收场/着陆场", "recovery / landing site", "回収場／着陸場"),
  usersLabel: r("使用机构", "Operating agencies", "使用機関"),
  missionsTitle: r("回收记录 / 代表性任务", "Recovery records / representative missions", "回収記録／代表的ミッション"),
  recoveryFoot: r(
    "坐标为回收场中心/着陆区的近似位置；使用机构与回收记录为公开报道的定性说明，非穷举；背景图来自 Wikipedia/Wikimedia Commons，版权归属原始权利人，仅作识别用途。",
    "Coordinates are approximate centers of the recovery/landing areas; operating agencies and recovery records are qualitative summaries of public reporting, not exhaustive; background images from Wikipedia/Wikimedia Commons, copyright of the original rights holders, for identification only.",
    "座標は回収場中心／着陸エリアの概略位置です。使用機関と回収記録は公開報道に基づく定性的な説明で、網羅的ではありません。背景画像は Wikipedia/Wikimedia Commons より。著作権は元の権利者に帰属し、識別目的のみに使用します。",
  ),

  // ── 徽章单位 ──
  hoursUnit: r("{{n}} 小时", "{{n}} h", "{{n}}時間"),
  daysUnit: r("{{n}} 天", "{{n}} d", "{{n}}日"),
  beforeAgo: r("{{unit}}前", "{{unit}} ago", "{{unit}}前"),
};

/** 已知 LL2 发射状态缩写 → 三语译名。未知状态原样显示（仅用于可达处）。 */
export const LL2_STATUS_TEXT: Record<string, Trio> = {
  Go: r("准备就绪", "Go", "Go（準備完了）"),
  TBD: r("待定", "TBD", "TBD（未定）"),
  TBC: r("待确认", "TBC", "TBC（未確認）"),
  Hold: r("推迟/保持", "Hold", "ホールド"),
  "In Flight": r("飞行中", "In flight", "飛行中"),
  Success: r("成功", "Success", "成功"),
  Failure: r("失败", "Failure", "失敗"),
  "Partial Failure": r("部分失败", "Partial failure", "部分失敗"),
};

/** 回收场 / 着陆场静态目录的三语数据（按实体 id 维护，供 LaunchSites.tsx 渲染）。 */
export const RECOVERY_SITE_TEXT: Record<string, {
  name: Trio; country: Trio; users: Trio; desc: Trio; missions: Trio[];
}> = {
  "lz-12": {
    name: r("卡纳维拉尔角着陆区 LZ-1/LZ-2", "Landing Zones 1 & 2 (LZ-1/LZ-2)", "ケープカナベラル着陸地点 LZ-1/LZ-2"),
    country: r("美国佛罗里达", "Florida, United States", "米国・フロリダ州"),
    users: r("SpaceX（原 LC-13，2015 年改建为着陆区）", "SpaceX (former LC-13, converted to landing zones in 2015)", "SpaceX（旧 LC-13、2015年に着陸地点へ改築）"),
    missions: [
      r("猎鹰 9 反推返回（RTLS）一级着陆：Crew-1 等载人任务与大批星链任务", "Falcon 9 boostback return-to-launch-site first-stage landings: crewed missions such as Crew-1 and many Starlink flights", "ファルコン9のブーストバック（RTLS）による1段着陸：Crew-1 などの有人ミッションや多数のスターリンク任務"),
      r("猎鹰重型两侧助推器 2018 年 2 月同步精确着陆（Thaicom-8、Arabsat-6A 等任务）", "Simultaneous precision landing of both Falcon Heavy side boosters in February 2018 (Thaicom-8, Arabsat-6A and other missions)", "ファルコンヘビー両側ブースターの2018年2月の同時精密着陸（Thaicom-8、Arabsat-6A など）"),
    ],
    desc: r(
      "大西洋边的两块水泥着陆坪：猎鹰 9 号/重型完成入轨任务后飞回原发射场附近的垂直着陆区，是复用火箭“飞回去”模式的标志性现场。",
      "Two concrete landing pads by the Atlantic: after reaching orbit, Falcon 9 / Heavy boosters fly back to vertical landing zones near the launch site — the iconic scene of the fly-back reuse model.",
      "大西洋岸の2つのコンクリート着陸パッド：ファルコン9／ヘビーは軌道投入後、発射場近くの垂直着陸地点へ飛び戻ります。再使用ロケットの「飛んで帰る」方式を象徴する場所です。",
    ),
  },
  starbase: {
    name: r("星际基地（博卡奇卡）", "Starbase, Texas", "スターベース（ボカチカ）"),
    country: r("美国得克萨斯", "Texas, United States", "米国・テキサス州"),
    users: r("SpaceX", "SpaceX", "SpaceX"),
    missions: [
      r("超重型助推器由发射塔“筷子”机械臂半空捕获回收（IFT-5 起多次成功）", "Super Heavy booster caught mid-air by the launch tower \"chopstick\" arms (multiple successes since IFT-5)", "スーパーヘビーブースターを発射タワーの「箸」アームが空中で捕捉（IFT-5 以降に複数回成功）"),
      r("星舰/超重型组合体组合试飞（IFT 系列集成飞行试验）", "Integrated Starship / Super Heavy flight tests (IFT series)", "スターシップ／スーパーヘビー合体試験飛行（IFT シリーズ）"),
    ],
    desc: r(
      "得州最南端墨西哥湾畔的星舰基地：超重型助推器不落地面，由发射塔机械臂在半空“夹住”回收——迄今最大的复用飞行器回收方式。",
      "The Starship base on the Gulf Coast at the southern tip of Texas: the Super Heavy booster never touches the ground — it is caught mid-air by the tower's arms, the largest recovery of a reusable vehicle to date.",
      "テキサス州最南端、メキシコ湾岸のスターシップ基地：スーパーヘビーブースターは地面に着かず、発射タワーのアームが空中で捕捉して回収します。現在までで最大の再使用機の回収方式です。",
    ),
  },
  slf: {
    name: r("航天飞机着陆设施 SLF", "Shuttle Landing Facility (SLF)", "シャトル着陸施設（SLF）"),
    country: r("美国佛罗里达", "Florida, United States", "米国・フロリダ州"),
    users: r("NASA（肯尼迪航天中心），现亦供 SpaceX、美国空军等使用", "NASA (Kennedy Space Center); also used by SpaceX, the US Air Force and others", "NASA（ケネディ宇宙センター）。現在は SpaceX や米空軍なども使用"),
    missions: [
      r("航天飞机时代绝大多数 KSC 直接着陆（亚特兰蒂斯号 STS-135 于 2011 年在此谢幕）", "Most Shuttle-era landings directly at KSC (Atlantis' final touchdown, STS-135, in 2011)", "シャトル時代の KSC への着陸の大半（2011年の STS-135 でアトランティス号が最後の着陸）"),
      r("X-37B 空天飞机等自主返回着陆", "Autonomous return landings such as the X-37B spaceplane", "X-37B 宇宙往還機などの自律帰還着陸"),
    ],
    desc: r(
      "肯尼迪航天中心 4.6 公里跑道——全球最长的单一跑道之一，航天飞机 30 年间从这里滑翔返回地面，如今仍是各类再入飞行器的着陆场。",
      "KSC's 4.6 km runway — one of the longest single runways in the world. Space Shuttles glided home here for 30 years; it remains a landing site for various re-entry vehicles.",
      "ケネディ宇宙センターの4.6キロの滑走路——世界有数の長さを誇る単一滑走路です。スペースシャトルは30年間ここへグライディング帰還し、現在も各種再突入機の着陸場として使われています。",
    ),
  },
  cornranch: {
    name: r("一号发射场（西得州）", "Corn Ranch (Launch Site One)", "コーン・ランチ（発射場1）"),
    country: r("美国得克萨斯", "Texas, United States", "米国・テキサス州"),
    users: r("蓝色起源", "Blue Origin", "ブルーオリジン"),
    missions: [
      r("新谢泼德亚轨道任务助推器垂直回收（NS 系列多次成功）", "Vertical recovery of New Shepard suborbital boosters (multiple NS-mission successes)", "ニューシェパード弾道飛行ブースターの垂直回収（NS シリーズで複数回成功）"),
      r("载人舱降落伞着陆于附近的沙漠平地", "Crew capsule lands under parachute on the nearby desert plain", "有人カプセルはパラシュートで近くの砂漠平地に着陸"),
    ],
    desc: r(
      "范霍恩以西的沙漠航天港：新谢泼德火箭升空后助推器垂直落回发射场附近的着陆坪，载人舱则由降落伞送回沙漠——亚轨道旅游的完整闭环在这里完成。",
      "A desert spaceport west of Van Horn: the New Shepard booster drops vertically back to a pad near the launch site while the capsule returns under parachute — the full suborbital-tourism loop happens here.",
      "ヴァンホーン西の砂漠にある宇宙港：ニューシェパードのブースターは発射場近くのパッドへ垂直帰還し、カプセルはパラシュートで砂漠へ戻ります。弾道飛行観光の一連の流れがここで完結します。",
    ),
  },
  dongfeng: {
    name: r("东风着陆场", "Dongfeng Landing Site", "東風着陸場"),
    country: r("中国内蒙古", "Inner Mongolia, China", "中国・内モンゴル"),
    users: r("中国载人航天工程（酒泉卫星发射中心搜索回收分队）", "China crewed space program (search & recovery unit of Jiuquan Satellite Launch Center)", "中国有人宇宙事業（酒泉衛星発射センターの捜索回収部隊）"),
    missions: [
      r("神舟十二号起历次载人飞船返回（神舟十二/十三/十四/十五…）", "Crewed Shenzhou returns since Shenzhou-12 (Shenzhou-12/13/14/15…)", "神舟12号以降の有人宇宙船の帰還（神舟12・13・14・15号…）"),
      r("新一代载人飞船试验船返回（2020 年）", "Return of the next-generation crewed spacecraft test vehicle (2020)", "次世代有人宇宙船試験機の帰還（2020年）"),
    ],
    desc: r(
      "巴丹吉林沙漠东南缘的广阔戈壁：神舟一号至十一号曾落于四子王旗，自神舟十二号起载人返回任务东移至东风着陆场——搜救力量与发射场同区部署，响应更快。",
      "Vast gobi on the southeastern rim of the Badain Jaran Desert: Shenzhou-1 through 11 landed at Siziwang Banner; since Shenzhou-12 crewed returns moved east to Dongfeng — search-and-rescue forces are co-located with the launch center for faster response.",
      "バダインジャラン砂漠南東縁の広大なゴビ：神舟1号〜11号は四子王旗に着陸していましたが、神舟12号以降は東の東風着陸場に変更されました。捜索回収部隊が発射センターと同じ地域に配備され、対応が迅速になっています。",
    ),
  },
  siziwang: {
    name: r("四子王旗着陆场", "Siziwang Banner Landing Site", "四子王旗着陸場"),
    country: r("中国内蒙古", "Inner Mongolia, China", "中国・内モンゴル"),
    users: r("中国载人航天工程（原主用着陆场，现保留备用）", "China crewed space program (former primary landing site, now standby)", "中国有人宇宙事業（旧主着陸場、現在は予備）"),
    missions: [
      r("神舟一号至十一号载人飞船返回（1999–2016）", "Returns of crewed Shenzhou-1 through -11 (1999–2016)", "神舟1号〜11号の帰還（1999〜2016年）"),
      r("嫦娥五号月球样品返回舱着陆（2020 年 12 月）", "Chang'e 5 lunar-sample return capsule landing (December 2020)", "嫦娥5号の月試料帰還カプセル着陸（2020年12月）"),
    ],
    desc: r(
      "阿木古郎草原——“阿木古郎”蒙语意为“平安”：神舟飞船前 11 次任务的经典着陆场，嫦娥五号带回的月球样品也降落在阿木古郎草原。",
      "Amugulang grassland — \"Amugulang\" means \"peace/safety\" in Mongolian: the classic landing site of the first 11 Shenzhou missions; Chang'e 5's lunar samples also landed here.",
      "アムグラン草原——モンゴル語で「平安」を意味する地名：神舟の最初の11回の任務を支えた代表的着陸場で、嫦娥5号が持ち帰った月試料もここに降り立ちました。",
    ),
  },
  zhezkazgan: {
    name: r("哈萨克草原回收区（杰兹卡兹甘）", "Zhezkazgan Landing Area", "カザフ草原回収地域（ジェスカズガン）"),
    country: r("哈萨克斯坦", "Kazakhstan", "カザフスタン"),
    users: r("Roscosmos / 哈萨克斯坦（俄方搜索回收部队越境作业）", "Roscosmos / Kazakhstan (Russian search-and-recovery teams operate across the border)", "Roscosmos／カザフスタン（ロシアの捜索回収部隊が越境活動）"),
    missions: [
      r("联盟号载人飞船历代草原着陆（远征队轮换返回）", "Soyuz crewed landings on the steppe across the decades (expedition-crew returns)", "ソユーズ有人宇宙船のステップ着陸（遠征クルーの交代帰還）"),
      r("进步号货运飞船等无人器的受控离轨落区", "Controlled de-orbit drop zone for uncrewed vehicles such as Progress freighters", "プログレス補給機などの無人機の制御離軌落下区域"),
    ],
    desc: r(
      "哈萨克中部半干旱草原：联盟号半个多世纪的返回落区——返回舱以伞降+反冲火箭软着陆，地面搜索队与直升机随即赶赴现场开舱。",
      "Semi-arid steppe in central Kazakhstan: the Soyuz return drop zone for over half a century — capsules soft-land under parachute plus retro-rockets, and ground recovery teams with helicopters arrive to open the hatch.",
      "カザフスタン中部の半乾燥ステップ：半世紀以上にわたるソユーズの帰還落下区域——カプセルはパラシュートと逆推進ロケットで軟着陸し、地上の捜索隊とヘリコプターが直ちに現場へ向かいます。",
    ),
  },
};
