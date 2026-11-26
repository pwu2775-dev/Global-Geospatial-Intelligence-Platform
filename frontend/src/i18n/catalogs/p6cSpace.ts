import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6C_SPACE: Record<string, Trio> = {
  orgIntro: r(
    "全球主要航天机构与企业：点击卡片查看机构简介、总部当地时间/天气、承办的发射计划，并可定位总部与所属发射场。",
    "Major space agencies and space companies: click a card for the agency profile, headquarters local time and weather, launches it handles, and map locations for its headquarters and associated launch sites.",
    "世界の主要な宇宙機関・企業：カードをクリックすると機関概要、本部の現地時刻・天気、担当する発射計画を確認し、本部と関連発射場を地図上に表示できます。",
  ),
  orgNoUpcoming: r(
    "未来 30 天内暂无该机构承办的发射",
    "No launches handled by this agency in the next 30 days",
    "今後30日以内にこの機関が担当する発射はありません",
  ),
  orgNoPast: r(
    "过去 30 天内暂无该机构承办的发射",
    "No launches handled by this agency in the past 30 days",
    "過去30日以内にこの機関が担当した発射はありません",
  ),
  orgHqLocalTime: r("总部当地时间", "Headquarters local time", "本部の現地時刻"),
  orgHqWeather: r("总部当前天气", "Current weather at headquarters", "本部の現在の天気"),
  orgSitesLabel: r("所属发射场：", "Associated launch sites: ", "関連発射場："),
  orgUpcomingTitle: r("承办 · 未来发射（30 天内）", "Handled · upcoming launches (30 days)", "担当 · 今後の発射（30日以内）"),
  orgPastTitle: r("承办 · 历史发射（30 天内）", "Handled · past launches (30 days)", "担当 · 過去の発射（30日以内）"),
  orgLocateHq: r("定位总部（{{name}}）", "Locate headquarters ({{name}})", "本部を表示（{{name}}）"),
  orgFootnote: r(
    "总部坐标为公开地址的近似位置；承办发射按 LL2 的 launch service provider 匹配（30 分钟缓存，JPL 等不直接承办发射的机构可能长期为空）；照片/Logo 来自 Wikipedia/Wikimedia Commons，版权归属原始权利人。",
    "Headquarters coordinates are approximate positions of public addresses; handled launches are matched by the LL2 launch service provider (30-minute cache, and agencies such as JPL that do not directly handle launches may remain empty for long periods); photos and logos come from Wikipedia/Wikimedia Commons, with copyright held by the original rights holders.",
    "本部座標は公開住所からの概略位置です。担当発射は LL2 の launch service provider で照合（30分キャッシュ）。JPL のように直接発射を担当しない機関は長期間空になる場合があります。写真・ロゴは Wikipedia/Wikimedia Commons 出典で、著作権は元の権利者に帰属します。",
  ),

  facilityIntro: r(
    "全球航天天文科研设施：射电阵列/单体射电/深空网测控站/光学天文台（清单与坐标取自项目半静态图层预设表，与地图「射电望远镜/天文台」图层同源），以及运行中的在轨空间望远镜。点击卡片查看简介与关键参数；地面设施可定位到台址，在轨望远镜无地面位置、不提供定位。",
    "Space and astronomy research facilities worldwide: radio arrays, single radio dishes, deep-space network stations and optical observatories (the list and coordinates come from the project's semi-static layer preset, shared with the map's radio telescope / observatory layer), plus operational space telescopes in orbit. Click a card for the profile and key parameters; ground facilities can be located at their sites, while orbiting telescopes have no ground position and cannot be located.",
    "世界の宇宙・天文研究施設：電波アレイ、単体電波望遠鏡、深宇宙網の管制局、光学天文台（一覧と座標はプロジェクトの半静的レイヤー設定、地図の「電波望遠鏡／天文台」レイヤーと同源）と、運用中の軌道宇宙望遠鏡。カードをクリックすると概要と主要パラメータを確認できます。地上施設は台址へ位置表示、軌道望遠鏡には地上位置がないため位置表示はありません。",
  ),
  facilityOrbitLabel: r(
    "在轨空间望远镜（无地面位置，不定位）",
    "Space telescopes in orbit (no ground position, no map location)",
    "軌道宇宙望遠鏡（地上位置なし、位置表示なし）",
  ),
  facilityMarker: r("{{name}}（科研设施）", "{{name}} (research facility)", "{{name}}（研究施設）"),
  facilityUsersLabel: r("使用机构：", "Operating agencies: ", "使用機関："),
  facilityLocalTime: r("台址当地时间", "Site local time", "台址の現地時刻"),
  facilityWeather: r("台址当前天气", "Current weather at the site", "台址の現在の天気"),
  facilityLocate: r("在地图上定位台址", "Locate the site on the map", "地図上で台址を表示"),
  facilitySwitchTitle: r(
    "切换到发射场页签并展开 {{name}} 的详情",
    "Switch to the launch-site tab and open the details for {{name}}",
    "「発射場」タブに切り替えて {{name}} の詳細を開く",
  ),
  facilityLaunchDetail: r("发射场详情 · {{name}}", "Launch site details · {{name}}", "発射場の詳細 · {{name}}"),
  facilityFootnote: r(
    "设施清单与坐标取自项目半静态图层预设表（与地图「射电望远镜/天文台」图层同源）；坐标为台址近似位置；关键参数为公开资料的定性概括；背景图来自 Wikipedia/Wikimedia Commons，版权归属原始权利人，仅作识别用途。",
    "The facility list and coordinates come from the project's semi-static layer preset (shared with the map's radio telescope / observatory layer); coordinates are approximate site positions; key parameters are qualitative summaries of public sources; background images come from Wikipedia/Wikimedia Commons, with copyright held by the original rights holders and used for identification only.",
    "施設一覧と座標はプロジェクトの半静的レイヤー設定（地図の「電波望遠鏡／天文台」レイヤーと同源）によるものです。座標は台址の概略位置、主要パラメータは公開資料の定性的要約です。背景画像は Wikipedia/Wikimedia Commons 出典で、著作権は元の権利者に帰属し、識別目的のみに使用します。",
  ),

  bodySpace: r("深空探测器", "Deep-space probes", "深宇宙探査機"),
  orbitersUnavailable: r(
    "轨道器星历暂不可用（JPL Horizons）。",
    "Orbiter ephemerides are temporarily unavailable (JPL Horizons).",
    "軌道器の星暦が利用できません（JPL Horizons）。",
  ),
  landingTile: r("着陆 / 撞击点", "Landing / impact sites", "着陸 / 衝突点"),
  successTile: r("任务成功", "Successful missions", "ミッション成功"),
  successHint: r("含巡视与采样返回", "Including rovers and sample returns", "探査車と試料回収を含む"),
  orbitersTile: r("在线轨道器", "Active orbiters", "運用中の軌道器"),
  horizonsEphemeris: r("Horizons 星历", "Horizons ephemerides", "Horizons 星暦"),
  enterSurface: r(
    "进入{{name}}表面（叠加地名、着陆点与轨道器）",
    "Enter the {{name}} surface (with place names, landing sites and orbiters overlaid)",
    "{{name}}表面へ（地名・着陸地点・軌道器を重ねて表示）",
  ),
  orbitTrackTitle: r("轨道器 · 星下点实时位置", "Orbiters · live sub-satellite positions", "軌道器 · 直下点のリアルタイム位置"),
  loadingLong: r("载入中…", "Loading…", "読み込み中…"),
  landingStats: r("着陆点统计", "Landing-site statistics", "着陸地点の統計"),
  filterAll: r("全部 ({{n}})", "All ({{n}})", "すべて ({{n}})"),
  launchesNext30: r("未来 30 天相关发射", "Related launches in the next 30 days", "今後30日間の関連発射"),
  windowTitle: r(
    "在太阳系工作区打开地球→火星发射窗口猪排图",
    "Open the Earth-to-Mars launch-window porkchop plot in the Solar System workspace",
    "太陽系ワークスペースで地球→火星の発射ウィンドウ・ポークチョップ図を開く",
  ),
  viewWindow: r("看发射窗口", "View launch window", "発射ウィンドウを見る"),
  noLaunchToBody: r(
    "窗口内没有前往{{body}}的发射记录。",
    "No launches to {{body}} in this window.",
    "この期間内に{{body}}へ向かう発射記録はありません。",
  ),
  timeTbd: r("时间待定", "Time TBD", "時刻未定"),
  launchTimelineHint: r("· 点击在发射时间线中查看", "· Click to view in the launch timeline", "・発射タイムラインで表示を開く"),
  craftsUnavailable: r(
    "深空探测器位置暂不可用（JPL Horizons 限流或离线）。",
    "Deep-space probe positions are temporarily unavailable (JPL Horizons rate-limited or offline).",
    "深宇宙探査機の位置が利用できません（JPL Horizons のレート制限またはオフライン）。",
  ),
  craftTile: r("在册深空探测器", "Catalogued deep-space probes", "登録済みの深宇宙探査機"),
  craftHint: r("Horizons 有星历者", "With Horizons ephemerides", "Horizons 星暦あり"),
  enterOverview: r("进入{{name}}", "Enter {{name}}", "{{name}}へ"),
  craftSunAu: r("{{label}} {{v}} AU", "{{label}} {{v}} AU", "{{label}} {{v}} AU"),
  craftEarthAu: r(
    "{{label}} {{v}} AU · {{light}} {{h}} h",
    "{{label}} {{v}} AU · {{light}} {{h}} h",
    "{{label}} {{v}} AU · {{light}} {{h}} h",
  ),
  deepIntro: r(
    "与太阳系工作区联动：这里的轨道器、着陆点和探测器都能一键跳进月球 / 火星表面或太阳系全景并自动定位；在那边的详情卡也能回到本页签。",
    "Linked with the Solar System workspace: orbiters, landing sites and probes here can jump to the Moon / Mars surface or the full Solar System view in one click and be located automatically; detail cards there can return to this tab.",
    "太陽系ワークスペースと連携：ここに表示される軌道器、着陸地点、探査機は、月・火星表面または太陽系全景へワンクリックで移動して自動的に位置を表示できます。向こうの詳細カードからこのタブへ戻ることもできます。",
  ),
  deepFootnote: r(
    "数据：JPL Horizons（星下点 / 日心位置，星历计算值而非遥测）· 着陆点据各任务公布位置整理 · 发射来自 Launch Library 2。中国的天问一号、鹊桥等不在 Horizons 收录范围内。",
    "Data: JPL Horizons (sub-satellite and heliocentric positions, ephemeris computations rather than telemetry) · landing sites compiled from mission-published positions · launches from Launch Library 2. China's Tianwen-1 and Queqiao are not covered by Horizons.",
    "データ：JPL Horizons（直下点 / 日心位置、星暦計算値でありテレメトリではない）・着陸地点は各ミッション公表位置に基づく整理・発射は Launch Library 2。中国の天問一号や鵲橋などは Horizons に収録されていません。",
  ),

  archiveUpdateFallback: r("更新脚本", "Update script", "更新スクリプト"),
  archiveMediaFallback: r("图片索引脚本", "Image index script", "画像インデックススクリプト"),

  astroPanelTitle: r(
    "天文观测工作台 · 官方日月事件 / 时序统计 / 台址光污染",
    "Astronomy observing workbench · official Sun and Moon events / time-series statistics / site light pollution",
    "天文観測ワークベンチ · 公式の日出・月出入 / 時系列統計 / 台址の光害",
  ),
  astroPanelLabel: r("天文观测工作台", "Astronomy observing workbench", "天文観測ワークベンチ"),
  astroPanelAria: r("天文观测工作区", "Astronomy observing workspace", "天文観測ワークスペース"),
  astroLoading: r("正在加载天文观测工作区…", "Loading astronomy observing workspace…", "天文観測ワークスペースを読み込み中…"),
  analyticsPanelLabel: r("航天发射统计与分析", "Space launch statistics and analytics", "宇宙発射統計・分析"),
  analyticsLoading: r("正在加载发射统计工作区…", "Loading launch statistics workspace…", "発射統計ワークスペースを読み込み中…"),
};
