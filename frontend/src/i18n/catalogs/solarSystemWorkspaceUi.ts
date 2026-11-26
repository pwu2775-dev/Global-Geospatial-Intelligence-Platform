import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 太阳系工作台（SolarSystemWorkspace.tsx）及其直接子组件
 * （SolarCatalog / SolarDetailCard / SolarSatCard / SolarSurfaceChrome /
 *   solarFormat / solarAxis）的目录文案。
 * 后端返回的天体名、任务名、清单 note 属于数据，不做翻译；
 * 已知枚举（天体 id、类型、导览故事标题）用精确映射查译名。
 */

/** 常用天体（DE440 / Horizons 数字 id）→ 通行译名。 */
export const SOLAR_BODY_TEXT: Record<string, Trio> = {
  "10": r("太阳", "Sun", "太陽"),
  "199": r("水星", "Mercury", "水星"),
  "299": r("金星", "Venus", "金星"),
  "301": r("月球", "Moon", "月"),
  "399": r("地球", "Earth", "地球"),
  "499": r("火星", "Mars", "火星"),
  "599": r("木星", "Jupiter", "木星"),
  "699": r("土星", "Saturn", "土星"),
  "799": r("天王星", "Uranus", "天王星"),
  "899": r("海王星", "Neptune", "海王星"),
  "134340": r("冥王星", "Pluto", "冥王星"),
};

/** 工作台本体 UI 文案。 */
export const SOLAR_WS_TEXT: Record<string, Trio> = {
  // ── 数据链路错误 ──
  ephemerisFailed: r(
    "星历更新失败，画面保留最后成功的位置。请检查后端与 DE440。",
    "Ephemeris update failed; the view keeps the last good positions. Check the backend and DE440.",
    "星暦の更新に失敗しました。画面には最後に成功した位置を保持しています。バックエンドと DE440 を確認してください。",
  ),
  orbitUnavailable: r("行星轨迹暂不可用", "Planet orbits temporarily unavailable", "惑星軌道は一時的に利用できません"),
  craftPartial: r("部分任务在此时刻没有可用星历", "Some missions have no ephemeris at this time", "一部のミッションはこの時刻の星暦がありません"),
  craftUpdateFailed: r("航天器更新失败，保留最后成功的位置", "Spacecraft update failed; last good positions kept", "宇宙機の更新に失敗しました。最後に成功した位置を保持します"),
  routeUnavailable: r("该任务的完整航线暂不可用", "Full mission trajectory temporarily unavailable", "このミッションの全航路は一時的に利用できません"),
  renderError: r("三维场景绘制中断，请重新载入场景。", "3D scene rendering interrupted. Reload the scene.", "3D シーンの描画が中断しました。シーンを再読み込みしてください。"),
  surfaceImageryError: r("部分 NASA Trek 影像未能加载，可重载重试。", "Some NASA Trek imagery failed to load; reload to retry.", "一部の NASA Trek 画像を読み込めませんでした。再読み込みでリトライできます。"),
  helioUnavailable: r("日心位置暂不可用", "Heliocentric position temporarily unavailable", "日心位置は一時的に利用できません"),
  skyUnavailable: r("视位置暂不可用（本地星历缺失或计算失败）", "Apparent position unavailable (local ephemeris missing or failed)", "視位置は一時的に利用できません（ローカル星暦の欠損または計算失敗）"),
  starCatalogFailed: r("恒星目录加载失败，星空暂不可用。", "Star catalog failed to load; the sky is unavailable for now.", "恒星カタログの読み込みに失敗し、星空は一時的に利用できません。"),
  orbitTruncated: r("部分外行星历史轨迹在星历边界处截断。", "Some outer-planet historical orbits are truncated at the ephemeris boundary.", "一部の外惑星の過去軌道は星暦境界で切断されています。"),
  playingNote: r(
    "播放中行星位置持续更新。轨道在跳转或暂停时重算，避免播放期间闪烁。",
    "Planet positions keep updating during playback. Orbits are recomputed on seek or pause to avoid flicker.",
    "再生中は惑星位置を継続更新します。軌道はシーク・一時停止時に再計算し、再生中のちらつきを防ぎます。",
  ),
  computingEphemeris: r("正在计算星历…", "Computing ephemeris…", "星暦を計算中…"),
  retry: r("重试", "Retry", "再試行"),

  // ── 顶栏 ──
  titleSpace: r("太阳系探索", "Solar System Explorer", "太陽系探索"),
  surfaceTitle: r("{{name}}表面", "{{name}} Surface", "{{name}}表面"),
  hintInspect: r("拖动环绕当前目标 · 滚轮缩放 · 重置回到全景", "Drag to orbit the target · scroll to zoom · reset returns to overview", "ドラッグで対象を周回 · ホイールでズーム · リセットで全景に戻る"),
  hintDefault: r("左键环绕太阳 · 滚轮缩放 · 右键平移 · Esc 返回", "Left-drag orbits the Sun · scroll to zoom · right-drag to pan · Esc to go back", "左ドラッグで太陽を周回 · ホイールでズーム · 右ドラッグで移動 · Esc で戻る"),
  btnCatalog: r("目录", "Catalog", "カタログ"),
  btnShare: r("分享", "Share", "共有"),
  btnBackMap: r("返回地图", "Back to map", "地図に戻る"),
  btnEarthCesium: r("地球 Cesium", "Earth (Cesium)", "地球 Cesium"),
  ariaModeSwitch: r("探索模式", "Explore modes", "探索モード"),
  modeSpace: r("太阳系", "Solar System", "太陽系"),
  modeMoon: r("月球表面", "Moon surface", "月表面"),
  modeMars: r("火星表面", "Mars surface", "火星表面"),
  presetInner: r("内太阳系", "Inner solar system", "内太陽系"),
  presetAll: r("太阳系全景", "Solar System overview", "太陽系全景"),
  following: r("跟随", "Following", "追従"),
  browsing: r("浏览", "Browsing", "閲覧"),

  // ── 探索面板 ──
  ariaPanel: r("探索设置", "Explore settings", "探索設定"),
  headingTarget: r("探索目标", "Explore target", "探索対象"),
  ariaClosePanel: r("关闭探索设置", "Close explore settings", "探索設定を閉じる"),
  panelIntro: r(
    "位置基于 DE440；符号适度放大，轨道距离保持比例。选中天体后，拖动和滚轮都围绕它，不会被甩回日心轨道。右键只在全景时平移。方向键也能转。",
    "Positions are based on DE440; symbols are moderately enlarged while orbital distances stay to scale. Once a body is selected, dragging and the wheel orbit it instead of snapping back to heliocentric view. Right-drag pans only in the overview. Arrow keys rotate too.",
    "位置は DE440 に基づきます。記号は適度に拡大されますが、軌道距離は縮尺を保ちます。天体を選択すると、ドラッグとホイールはその天体を中心に動き、日心軌道に戻されません。右ドラッグでの移動は全景時のみです。矢印キーでも回転できます。",
  ),
  legendSun: r("太阳", "Sun", "太陽"),
  legendPlanets: r("行星与月球", "Planets & moons", "惑星と月"),
  legendCraft: r("航天器 / 小天体", "Spacecraft / small bodies", "宇宙機 / 小天体"),
  legendRoute: r("任务轨迹", "Mission trajectory", "ミッション軌道"),
  ariaSearch: r("搜索天体或航天器", "Search bodies or spacecraft", "天体・宇宙機を検索"),
  phSearch: r("搜索天体或航天器", "Search bodies or spacecraft", "天体・宇宙機を検索"),
  utcLabel: r("UTC 时刻", "UTC time", "UTC 時刻"),
  ariaUtc: r("精确 UTC 时刻", "Exact UTC time", "正確な UTC 時刻"),
  showOrbits: r("显示行星轨迹", "Show planet orbits", "惑星軌道を表示"),
  unitsAu: r("AU · 日心", "AU · heliocentric", "AU · 日心"),
  unitsKm: r("km · 日心", "km · heliocentric", "km · 日心"),
  barycenter: r("系统质心", "system barycenter", "系の重心"),
  bodyCenter: r("天体中心", "body center", "天体中心"),
  headingPlanets: r("行星与月球", "Planets & moons", "惑星と月"),
  headingCraft: r("深空航天器", "Deep-space spacecraft", "深宇宙宇宙機"),
  craftNote: r("星历／预测，非实时遥测。以所选 UTC 时刻查询。", "Ephemeris / prediction, not live telemetry. Queried at the selected UTC time.", "星暦／予測であり、実時間テレメトリではありません。選択した UTC 時刻で照会します。"),
  routeNote: r(
    "航线：发射至今（实线，星历重建）+ 计划预测（虚线，机动或退役可能改变）。",
    "Trajectory: launch to date (solid, rebuilt from ephemeris) + planned prediction (dashed; maneuvers or retirement may change it).",
    "航路：打上げから現在まで（実線、星暦から再構成）＋計画予測（破線、軌道修正や運用終了で変わる可能性あり）。",
  ),
  headingEvents: r("小天体接近情报", "Small-body close approaches", "小天体接近情報"),
  eventsIntro: r(
    "距地球 0.05 AU 以内的未来 60 天预测，不代表撞击风险。点击目标查看所选时间的位置。",
    "60-day forecast for objects within 0.05 AU of Earth; not an impact risk assessment. Click a target to see its position at the selected time.",
    "地球から 0.05 AU 以内の天体の今後 60 日の予測です。衝突リスクの評価ではありません。対象をクリックすると選択時刻の位置を表示します。",
  ),
  btnNeo: r("近期近地天体", "Recent NEOs", "最近の地球接近天体"),
  btnComet: r("彗星", "Comets", "彗星"),
  queryingJpl: r("正在查询 JPL…", "Querying JPL…", "JPL に照会中…"),
  locating: r("正在定位目标…", "Locating target…", "対象を位置特定中…"),
  noEvents: r("该范围内暂无返回记录。", "No records returned in this range.", "この範囲ではまだ記録がありません。"),
  distRange: r("距离范围（3σ）", "Distance range (3σ)", "距離範囲（3σ）"),
  validationNote: r("验证版暂未接入完整任务轨迹和全量天体模型。", "The preview build does not yet include full mission trajectories or the complete set of body models.", "検証版はまだ完全なミッション軌道と全天体モデルに接続していません。"),
  surfaceOpsTail: r(
    " 操作与地球 Cesium 相同：左键平移、滚轮朝光标缩放、右键拖动缩放、中键倾斜旋转。",
    " Controls match Earth (Cesium): left-drag pans, the wheel zooms toward the cursor, right-drag zooms, middle-drag tilts and rotates.",
    " 操作は地球 Cesium と同じです。左ドラッグで移動、ホイールでカーソル方向にズーム、右ドラッグでズーム、中ドラッグで傾斜回転します。",
  ),
  terrainLoading: r(" 正在载入实测高程。", " Loading measured elevation.", " 実測標高を読み込み中です。"),
  terrainReady: r(" 已套用实测高程，按真实米数显示，分辨率 16 点/度。", " Measured elevation applied, shown in true meters at 16 points/degree.", " 実測標高を適用しました。実際のメートル表示、解像度は 16 点/度です。"),
  terrainMissing: r(" 高程网格缺失，当前仍是光滑参考球面。", " Elevation grid missing; the smooth reference sphere is still in use.", " 標高グリッドが欠損しており、現在は滑らかな参照球面のままです。"),
  shareHintCopied: r("链接已复制，地址栏也已更新", "Link copied; the address bar is updated too", "リンクをコピーしました。アドレスバーも更新済みです"),
  shareHintAddressBar: r("链接已写入地址栏，可直接复制", "Link written to the address bar; copy it from there", "リンクをアドレスバーに書き込みました。そこからコピーできます"),
  visualNoteFallback: r("当前使用示意纹理；真实贴图可在本地数据中下载。", "Currently using placeholder textures; real maps can be downloaded in Local Data.", "現在は仮のテクスチャを使用中です。実際の貼付画像はローカルデータからダウンロードできます。"),

  // ── 底部数据状态 ──
  ariaCredits: r("数据署名", "Data credits", "データクレジット"),
  creditsLine: r("星表 HYG · 星座连线 d3-celestial (BSD-3) · 小天体根数 JPL SBDB / Horizons · ", "Star catalog HYG · constellation lines d3-celestial (BSD-3) · small-body elements JPL SBDB / Horizons · ", "星カタログ HYG · 星座線 d3-celestial (BSD-3) · 小天体要素 JPL SBDB / Horizons · "),
  creditTextures: r("贴图 Solar System Scope / INOVE · CC BY 4.0", "Textures Solar System Scope / INOVE · CC BY 4.0", "テクスチャ Solar System Scope / INOVE · CC BY 4.0"),
  statusBodies: r("{{n}} 天体", "{{n}} bodies", "{{n}} 天体"),
  statusEphemLoading: r("星历载入中", "loading ephemeris", "星暦読み込み中"),
  statusElements: r("根数目标 {{n}}", "{{n}} element targets", "要素対象 {{n}}"),
  statusCraftLoading: r("航天器载入中", "loading spacecraft", "宇宙機読み込み中"),
  statusCraft: r("{{n}} 航天器", "{{n}} spacecraft", "宇宙機 {{n}}"),
  statusEph: r("星历 / 预测", "ephemeris / prediction", "星暦 / 予測"),
  statusNoticeStar: r("星空目录加载失败", "Star catalog failed to load", "星空カタログの読み込みに失敗"),
  statusLocating: r("正在定位小天体…", "Locating small body…", "小天体を位置特定中…"),
  btnShowUi: r("显示界面", "Show interface", "UI を表示"),

  // ── 表面模式 ──
  surfaceLoading: r("正在载入 NASA Trek 表面影像{{terrain}}{{tiles}}", "Loading NASA Trek surface imagery{{terrain}}{{tiles}}", "NASA Trek 表面画像を読み込み中{{terrain}}{{tiles}}"),
  surfaceLoadingWithElev: r("与高程", " and elevation", "と標高"),
  surfaceTilesLeft: r(" · 剩余 {{n}} 块", " · {{n}} tiles left", " · 残り {{n}} 枚"),
  terrainStatusLabelLoading: r("高程载入中", "loading elevation", "標高読み込み中"),
  terrainStatusLabelReady: r("实测高程", "measured elevation", "実測標高"),
  terrainStatusLabelMissing: r("高程缺失", "elevation missing", "標高なし"),

  // ── 目标选项分组 ──
  groupStar: r("恒星", "Star", "恒星"),
  groupPlanets: r("行星与月球", "Planets & moons", "惑星と月"),
  groupMoon: r("卫星", "Moons", "衛星"),
  groupDwarf: r("矮行星", "Dwarf planets", "準惑星"),
  groupAsteroid: r("小行星", "Asteroids", "小惑星"),
  groupComet: r("彗星", "Comets", "彗星"),
  groupCraft: r("航天器", "Spacecraft", "宇宙機"),
  groupEarthOrbit: r("地球轨道", "Earth orbit", "地球軌道"),
  groupOrbiter: r("{{name}}轨道器", "{{name}} orbiters", "{{name}}オービター"),
  visualNotePrefix: r("表面贴图：{{source}} · {{note}}", "Surface map: {{source}} · {{note}}", "表面貼付画像：{{source}} · {{note}}"),
  eventsUnavailable: r("接近事件暂不可用，请稍后重试。", "Close approaches temporarily unavailable; try again later.", "接近イベントは一時的に利用できません。後ほど再度お試しください。"),
  eventLocateFailed: r("该目标在所选时间无可用星历，或目标名称存在歧义。", "No ephemeris for this target at the selected time, or the designation is ambiguous.", "この対象には選択時刻の星暦がないか、名称が曖昧です。"),
  topicsHeading: r("专题", "Topics", "特集"),
};

/** 月球 / 火星表面（SURFACE 常量）的名称与影像说明。 */
export const SURFACE_BODY_TEXT: Record<"moon" | "mars", Trio> = {
  moon: r(
    "月球",
    "Moon",
    "月",
  ),
  mars: r(
    "火星",
    "Mars",
    "火星",
  ),
};

export const SURFACE_NOTE_TEXT: Record<"moon" | "mars", Trio> = {
  moon: r(
    "NASA Moon Trek · LRO WAC 全球镶嵌，约 100 米/像素；非实时、非全球亚米级。",
    "NASA Moon Trek · LRO WAC global mosaic, ~100 m/pixel; not real-time and not globally sub-meter.",
    "NASA Moon Trek · LRO WAC 全球モザイク、約 100 メートル/ピクセル。リアルタイムではなく、全球サブメートル級でもありません。",
  ),
  mars: r(
    "NASA Mars Trek · Viking MDIM 彩色镶嵌，约 232 米/像素，全球连续覆盖。",
    "NASA Mars Trek · Viking MDIM color mosaic, ~232 m/pixel, continuous global coverage.",
    "NASA Mars Trek · Viking MDIM カラーモザイク、約 232 メートル/ピクセル、全球を連続的にカバーします。",
  ),
};

/** 目标目录浮层（SolarCatalog.tsx）。 */
export const SOLAR_CATALOG_TEXT: Record<string, Trio> = {
  colStories: r("导览故事", "Guided stories", "ガイドストーリー"),
  countStories: r("时间跳转 · 星历回放", "time jumps · ephemeris replay", "時刻ジャンプ · 星暦再生"),
  barTitle: r("目标目录", "Target catalog", "対象カタログ"),
  barNote: r(
    "行星与月球位置来自 DE440，航天器来自 JPL Horizons；卫星、矮行星、小行星与彗星由 JPL 轨道根数做二体传播，属近似位置。接近事件来自 CNEOS CAD，不代表撞击风险。",
    "Planet and Moon positions come from DE440, spacecraft from JPL Horizons; moons, dwarf planets, asteroids and comets are two-body propagated from JPL orbital elements (approximate). Close approaches come from CNEOS CAD and are not impact-risk statements.",
    "惑星と月の位置は DE440、宇宙機は JPL Horizons によるものです。衛星・準惑星・小惑星・彗星は JPL 軌道要素による二体伝搬で、近似位置です。接近イベントは CNEOS CAD によるもので、衝突リスクを示すものではありません。",
  ),
  ariaCloseCatalog: r("关闭目标目录", "Close target catalog", "対象カタログを閉じる"),
  lede: r(
    "从行星到星际访客：选择一个目标，镜头会沿对数航线飞过去。带绿点的条目可在场景中实时定位。",
    "From planets to interstellar visitors: pick a target and the camera flies a logarithmic route to it. Entries with a green dot can be located live in the scene.",
    "惑星から星間訪問者まで：対象を選ぶと、カメラが対数航路で飛んでいきます。緑の点が付いた項目はシーン内でリアルタイムに位置特定できます。",
  ),
  searchAria: r("搜索目标", "Search targets", "対象を検索"),
  searchPh: r("搜索天体、航天器或小天体（支持英文名）", "Search bodies, spacecraft or small bodies (English names supported)", "天体・宇宙機・小天体を検索（英字名対応）"),
  liveMarkTitle: r("可在场景中定位", "Locatable in the scene", "シーン内で位置特定可能"),
  noMatch: r("无匹配目标", "No matching targets", "一致する対象なし"),
  ephNotLoaded: r("星历尚未载入", "Ephemeris not loaded yet", "星暦が未読み込みです"),
  catNotLoaded: r("目录尚未载入", "Catalog not loaded yet", "カタログが未読み込みです"),
  moonGroup: r("{{parent}}系 · {{n}}", "{{parent}} system · {{n}}", "{{parent}}系 · {{n}}"),
  radiusKm: r("半径 {{n}} km", "radius {{n}} km", "半径 {{n}} km"),
  orbitsAround: r("绕 {{p}}", "orbits {{p}}", "{{p}} を周回"),
  periodDays: r("周期 {{n}} 天", "period {{n}} d", "周期 {{n}} 日"),
  countPlanets: r("DE440 {{n}} 个 · 卫星 {{m}} 颗 · 日心 ICRF", "DE440 {{n}} · moons {{m}} · heliocentric ICRF", "DE440 {{n}} 個 · 衛星 {{m}} 個 · 日心 ICRF"),
  countSmall: r("{{n}} 个 · JPL SBDB 根数传播", "{{n}} · JPL SBDB element propagation", "{{n}} 個 · JPL SBDB 要素伝搬"),
  subDwarfs: r("矮行星 · {{n}}", "Dwarf planets · {{n}}", "準惑星 · {{n}}"),
  subAsteroids: r("小行星 · {{n}}", "Asteroids · {{n}}", "小惑星 · {{n}}"),
  dwarfLabel: r("矮行星", "dwarf planet", "準惑星"),
  asteroidLabel: r("小行星", "asteroid", "小惑星"),
  periodYears: r("公转 {{n}} 年", "orbits in {{n}} yr", "公転 {{n}} 年"),
  periodYearsAbout: r("公转周期约 {{n}} 年", "orbital period ≈ {{n}} yr", "公転周期 約 {{n}} 年"),
  neoHeading: r("近地天体接近", "NEO close approaches", "地球接近天体の接近"),
  btnQueryNeo: r("查询近期接近", "Query recent approaches", "最近の接近を照会"),
  querying: r("查询中…", "querying…", "照会中…"),
  noRecords: r("该范围内暂无返回记录", "No records returned in this range", "この範囲ではまだ記録がありません"),
  cometEventsHeading: r("彗星接近事件", "Comet close approaches", "彗星接近イベント"),
  btnQueryComet: r("查询彗星接近", "Query comet approaches", "彗星の接近を照会"),
  countComets: r("目录 {{n}} 条 · CNEOS 接近记录非撞击预警", "{{n}} entries · CNEOS approach records are not impact warnings", "カタログ {{n}} 件 · CNEOS 接近記録は衝突警報ではありません"),
  interstellar: r("星际天体 · 双曲线轨道", "Interstellar object · hyperbolic orbit", "星間天体 · 双曲線軌道"),
  countCraft: r("实时轨道 {{a}} 台 · 目录 {{b}} 条", "{{a}} live orbits · {{b}} catalog entries", "実時間軌道 {{a}} 機 · カタログ {{b}} 件"),
  craftAndSurfaceTitle: r("航天器与表面", "Spacecraft & surfaces", "宇宙機と表面"),
  heliocentricShort: r("日心", "heliocentric", "日心"),
  subCatalogCraft: r("目录航天器", "Catalog spacecraft", "カタログ宇宙機"),
  statusFallback: r("任务档案", "mission archive", "ミッション記録"),
  noOrbitNow: r("当前时刻无可用轨道", "No orbits available at this time", "現在の時刻で利用できる軌道はありません"),
  catalogModeSpace: r("太阳系全景", "Solar System overview", "太陽系全景"),
  catalogModeMoon: r("月球表面", "Moon surface", "月表面"),
  catalogModeMars: r("火星表面", "Mars surface", "火星表面"),
  statsMoons: r("卫星", "Moons", "衛星"),
  statsDwarfs: r("矮行星与小行星", "Dwarf planets & asteroids", "準惑星と小惑星"),
  statsConstellations: r("星座", "Constellations", "星座"),
  groupPlanets: r("行星与月球", "Planets & moons", "惑星と月"),
  groupComet: r("彗星", "Comets", "彗星"),
  groupCraft: r("航天器", "Spacecraft", "宇宙機"),
};

/** 目标详情卡（SolarDetailCard.tsx）。 */
export const SOLAR_DETAIL_TEXT: Record<string, Trio> = {
  typePlanet: r("行星", "planet", "惑星"),
  typeMoon: r("卫星", "moon", "衛星"),
  typeDwarf: r("矮行星", "dwarf planet", "準惑星"),
  typeAsteroid: r("小行星", "asteroid", "小惑星"),
  typeComet: r("彗星", "comet", "彗星"),
  typeSpacecraft: r("航天器", "spacecraft", "宇宙機"),
  orbitsParent: r("绕 {{p}}", "orbits {{p}}", "{{p}} を周回"),
  radiusKm: r("半径 {{v}} km", "radius {{v}} km", "半径 {{v}} km"),
  rotationHours: r("自转 {{v}} 小时", "rotation {{v}} h", "自転 {{v}} 時間"),
  yearDays: r("公转 {{n}} 天", "orbits in {{n}} d", "公転 {{n}} 日"),
  periodYears: r("公转周期约 {{n}} 年", "orbital period ≈ {{n}} yr", "公転周期 約 {{n}} 年"),
  moonsCount: r("已知卫星 {{n}} 颗", "{{n}} known moons", "既知の衛星 {{n}} 個"),
  planeEcliptic: r("黄道面", "ecliptic plane", "黄道面"),
  planeIcrf: r("ICRF 赤道面", "ICRF equatorial plane", "ICRF 赤道面"),
  inclination: r("轨道倾角 {{deg}}°（相对{{plane}}）", "orbital inclination {{deg}}° (relative to the {{plane}})", "軌道傾斜角 {{deg}}°（{{plane}}基準）"),
  eccentricity: r("偏心率 {{e}}", "eccentricity {{e}}", "離心率 {{e}}"),
  escape: r("（逃逸轨迹）", " (escape trajectory)", "（脱出軌道）"),
  statusLabel: r("状态：{{s}}", "Status: {{s}}", "状態：{{s}}"),
  ariaCard: r("目标详情", "Target details", "対象詳細"),
  ariaClose: r("关闭目标详情", "Close target details", "対象詳細を閉じる"),
  loadError: r("目标档案读取失败。", "Failed to read the target profile.", "対象ファイルの読み取りに失敗しました。"),
  loading: r("正在读取目标档案…", "Reading the target profile…", "対象ファイルを読み込み中…"),
  footerAvailable: r("位置可用 · {{s}}", "Position available · {{s}}", "位置利用可能 · {{s}}"),
  btnMeasure: r("测量与地球的距离", "Measure distance to Earth", "地球までの距離を測定"),
  btnSurface: r("探索高清表面 →", "Explore the high-res surface →", "高解像度表面を探索 →"),
  liveSun: r("距太阳", "Distance to the Sun", "太陽までの距離"),
  liveEarth: r("距地球", "Distance to Earth", "地球までの距離"),
  lightTime: r("至地球光行时", "Light time to Earth", "地球までの光行時間"),
};

/** 卫星详情卡（SolarSatCard.tsx）。 */
export const SOLAR_SAT_TEXT: Record<string, Trio> = {
  kindStation: r("空间站", "space station", "宇宙ステーション"),
  kindObservatory: r("空间天文台", "space observatory", "宇宙天文台"),
  kindEarth: r("对地观测", "Earth observation", "地球観測"),
  kindWeather: r("气象卫星", "weather satellite", "気象衛星"),
  kindScience: r("科学卫星", "science satellite", "科学衛星"),
  kindOrbiter: r("行星轨道器", "planetary orbiter", "惑星オービター"),
  ariaCard: r("卫星详情", "Satellite details", "衛星詳細"),
  ariaClose: r("关闭详情", "Close details", "詳細を閉じる"),
  altKm: r("轨道高度", "Orbital altitude", "軌道高度"),
  speed: r("轨道速度", "Orbital speed", "軌道速度"),
  inclination: r("轨道倾角", "Orbital inclination", "軌道傾斜角"),
  noData: r(
    "当前模拟时刻没有可用的轨道数据（星历窗口外或 TLE 已过期）。",
    "No orbital data at this simulated time (outside the ephemeris window or the TLE has expired).",
    "現在のシミュレーション時刻で利用できる軌道データがありません（星暦期間外または TLE 期限切れ）。",
  ),
  orbitsParent: r("绕 {{p}} 运行，周期 {{t}}", "Orbits {{p}}, period {{t}}", "{{p}} を周回、周期 {{t}}"),
  inclMean: r("轨道倾角取自两行根数（平均值），相对{{p}}赤道面", "Inclination from TLE mean elements, relative to {{p}}'s equatorial plane", "軌道傾斜角は二行要素（平均値）によるもので、{{p}}の赤道面基準です"),
  inclInstant: r("轨道倾角为瞬时（吻切）值，相对{{p}}赤道面，随摄动缓慢变化", "Inclination is the instantaneous (osculating) value, relative to {{p}}'s equatorial plane, drifting slowly with perturbations", "軌道傾斜角は瞬時（摂動楕円）値で、{{p}}の赤道面基準、摂動によりゆっくり変化します"),
  agencyLabel: r("机构：{{v}}", "Agency: {{v}}", "機関：{{v}}"),
  modelCredit: r(" · 模型 Courtesy NASA/JPL-Caltech", " · model courtesy NASA/JPL-Caltech", " · モデル提供 NASA/JPL-Caltech"),
  noModel: r("暂无官方开放授权的三维模型，以默认标记显示。", "No officially licensed 3D model yet; shown with the default marker.", "公式に公開許諾された 3D モデルはまだなく、既定のマーカーで表示しています。"),
  dataNote: r("位置为星历 / 两行根数传播值，不是实时遥测。", "Positions are ephemeris / TLE propagation values, not live telemetry.", "位置は星暦／二行要素の伝搬値であり、実時間テレメトリではありません。"),
  btnFly: r("飞往 {{p}}", "Fly to {{p}}", "{{p}} へ移動"),
  btnSurface: r("在 {{p}} 表面模式查看星下点 →", "View the ground track in {{p}} surface mode →", "{{p}}表面モードで星下点軌跡を表示 →"),
  hoursSuffix: r(" 小时", " h", " 時間"),
  minutesSuffix: r(" 分钟", " min", " 分"),
};

/** 表面读数条与星历卡（SolarSurfaceChrome.tsx）。 */
export const SOLAR_CHROME_TEXT: Record<string, Trio> = {
  readoutCenter: r("中心 ", "Center ", "中心 "),
  readoutCursor: r("光标 ", "Cursor ", "カーソル "),
  zoomLabel: r("缩放", "Zoom", "ズーム"),
  altitudeLabel: r("视高", "Eye alt.", "視点高度"),
  bearingLabel: r("方位", "Bearing", "方位"),
  pitchLabel: r("俯仰", "Pitch", "俯仰"),
  graticule: r("经纬网", "Graticule", "経緯網"),
  graticuleStepAria: r("经纬网间距", "Graticule spacing", "経緯網の間隔"),
  north: r("朝北", "Face north", "北向き"),
  top: r("俯视", "Top-down", "真上から"),
  ariaEphemeris: r("{{body}}实时位置", "{{body}} live position", "{{body}}の実時間位置"),
  currentUtc: r("{{body}} · 当前 UTC", "{{body}} · current UTC", "{{body}} · 現在 UTC"),
  heliocentric: r("日心", "heliocentric", "日心"),
  raLabel: r("赤经", "RA", "赤経"),
  decLabel: r("赤纬", "Dec", "赤緯"),
  altLabel: r("高度", "Altitude", "高度"),
  azLabel: r("方位", "Azimuth", "方位"),
  distLabel: r("距地", "Distance from Earth", "地球からの距離"),
  illumLabel: r("照亮", "Illumination", "照明率"),
  phaseLabel: r("相位", "Phase angle", "位相角"),
  subpointLabel: r("星下点", "Subpoint", "星下点"),
  readingSky: r("正在读取视位置…", "Reading apparent positions…", "視位置を読み込み中…"),
  observerNote: r("高度与方位相对地球观测者 {{pos}}", "Altitude and azimuth relative to an observer on Earth at {{pos}}", "高度と方位は地球上の観測者 {{pos}} 基準です"),
};

/** 自转轴标注（solarAxis.ts）。 */
export const SOLAR_AXIS_TEXT: Record<string, Trio> = {
  axisBodyMars: r("火星", "Mars", "火星"),
  axisBodyMoon: r("月球", "Moon", "月"),
  refOrbit: r("相对公转轨道面", "relative to its orbital plane", "公転軌道面基準"),
  refMoonOrbit: r("相对月球轨道面", "relative to the Moon's orbital plane", "月の軌道面基準"),
  northLabel: r("北极 · 自转轴\n轴倾角 {{deg}}°（{{ref}}）\n{{ecl}}°（相对黄道）", "North pole · rotation axis\ntilt {{deg}}° ({{ref}})\n{{ecl}}° (relative to the ecliptic)", "北極 · 自転軸\n軸傾斜角 {{deg}}°（{{ref}}）\n{{ecl}}°（黄道基準）"),
  southLabel: r("南极", "South pole", "南極"),
};

/** 导览故事（solarStories.ts）标题与摘要，按已知中文标题精确映射。 */
export const SOLAR_STORY_TEXT: Record<string, Trio> = {
  "阿波罗 11 号登月": r("阿波罗 11 号登月", "Apollo 11 Moon landing", "アポロ11号の月面着陸"),
  "阿波罗 13 号遇险": r("阿波罗 13 号遇险", "Apollo 13 in distress", "アポロ13号の事故"),
  "旅行者 2 号发射": r("旅行者 2 号发射", "Voyager 2 launch", "ボイジャー2号の打上げ"),
  "旅行者 1 号发射": r("旅行者 1 号发射", "Voyager 1 launch", "ボイジャー1号の打上げ"),
  "旅行者 1 号飞掠木星": r("旅行者 1 号飞掠木星", "Voyager 1 Jupiter flyby", "ボイジャー1号の木星フライバイ"),
  "旅行者 2 号飞掠海王星": r("旅行者 2 号飞掠海王星", "Voyager 2 Neptune flyby", "ボイジャー2号の海王星フライバイ"),
  "哈雷彗星近日点": r("哈雷彗星近日点", "Halley's Comet perihelion", "ハレー彗星の近日点"),
  "哈雷彗星远日点": r("哈雷彗星远日点", "Halley's Comet aphelion", "ハレー彗星の遠日点"),
  "暗淡蓝点": r("暗淡蓝点", "Pale Blue Dot", "ペール・ブルー・ドット"),
  "卡西尼号抵达土星": r("卡西尼号抵达土星", "Cassini arrives at Saturn", "カッシーニ、土星に到着"),
  "新视野号飞掠冥王星": r("新视野号飞掠冥王星", "New Horizons Pluto flyby", "ニュー・ホライズンズの冥王星フライバイ"),
  "朱诺号入轨木星": r("朱诺号入轨木星", "Juno enters Jupiter orbit", "ジュノー、木星軌道に投入"),
  "卡西尼号坠入土星": r("卡西尼号坠入土星", "Cassini's final plunge into Saturn", "カッシーニ、土星に突入"),
  "帕克探测器首次近日点": r("帕克探测器首次近日点", "Parker Solar Probe's first perihelion", "パーカー太陽探査機の最初の近日点"),
  "韦布望远镜首批图像": r("韦布望远镜首批图像", "Webb telescope's first images", "ウェブ望遠鏡の最初の画像"),
  "回到现在": r("回到现在", "Back to now", "現在に戻る"),
  noteApollo11: r("1969 · 静海基地着陆", "1969 · landing at Tranquility Base", "1969 · 静の海への着陸"),
  noteApollo13: r("1970 · 氧气罐爆炸，绕月返航", "1970 · oxygen tank explosion, loop around the Moon home", "1970 · 酸素タンク爆発、月を回って帰還"),
  noteVoyager2Launch: r("1977 · 大巡游先发一步", "1977 · the Grand Tour sets off first", "1977 · グランドツアーの先発"),
  noteVoyager1Launch: r("1977 · 大巡游起点", "1977 · where the Grand Tour begins", "1977 · グランドツアーの出発点"),
  noteVoyager1Jupiter: r("1979 · 距木星中心约 34.8 万公里", "1979 · about 348,000 km from Jupiter's center", "1979 · 木星中心から約 34.8 万 km"),
  noteVoyager2Neptune: r("1989 · 距海王星中心约 3 万公里", "1989 · about 30,000 km from Neptune's center", "1989 · 海王星中心から約 3 万 km"),
  noteHalleyPerihelion: r("1986 · 一个月后乔托号距彗核 596 km 飞过", "1986 · a month later Giotto passed the nucleus at 596 km", "1986 · 約1か月後、ジョットが彗星核から 596 km を通過"),
  noteHalleyAphelion: r("2023 · 海王星轨道外 35 AU 处折返，2061 年回归", "2023 · turning around 35 AU beyond Neptune's orbit; returns in 2061", "2023 · 海王星軌道の外 35 AU で折り返し、2061 年に回帰"),
  notePaleBlueDot: r("1990 · 旅行者 1 号回望，距地 40.5 AU", "1990 · Voyager 1 looks back from 40.5 AU", "1990 · ボイジャー1号が 40.5 AU から振り返る"),
  noteCassiniArrival: r("2004 · 入轨 SOI", "2004 · orbit insertion at SOI", "2004 · SOI での軌道投入"),
  noteNewHorizons: r("2015 · 柯伊伯带之前", "2015 · just before the Kuiper Belt", "2015 · エッジワース・カイパーベルトの手前"),
  noteJuno: r("2016 · 近木点（距木星中心约 7.6 万公里）", "2016 · perijove (about 76,000 km from Jupiter's center)", "2016 · 木星近点（木星中心から約 7.6 万 km）"),
  noteCassiniFinale: r("2017 · 终曲，任务终点", "2017 · the finale, end of mission", "2017 · フィナーレ、ミッション終了"),
  noteParker: r("2018 · 距太阳中心约 2480 万公里", "2018 · about 24.8 million km from the Sun's center", "2018 · 太陽中心から約 2480 万 km"),
  noteWebb: r("2022 · 日地 L2 的首批全彩图像发布", "2022 · first full-color images from Sun–Earth L2 released", "2022 · 太陽・地球 L2 からの最初のフルカラー画像を公開"),
  noteBackToNow: r("恢复实时时刻", "resume real time", "実時間に戻す"),
};

/** solarFormat 的展示回退文案（保留中文默认，测试兼容）。 */
export const SOLAR_FORMAT_TEXT: Record<string, Trio> = {
  unnamedTarget: r("未命名目标", "unnamed target", "名称未設定の対象"),
  noUncertainty: r("上游未提供不确定度", "upstream provides no uncertainty", "上流は不確かさを提供していません"),
};

/** 模拟时钟倍率档位（solarClock.ts rateLabel）。 */
export const SOLAR_CLOCK_TEXT: Record<string, Trio> = {
  replay: r("倒放", "reverse playback", "逆再生"),
  rateRealtime: r("实时 1×", "real time 1×", "リアルタイム 1×"),
  rateMinute: r("1 分钟 / 秒", "1 minute / second", "1 分 / 秒"),
  rateHour: r("1 小时 / 秒", "1 hour / second", "1 時間 / 秒"),
  rateDay: r("1 天 / 秒", "1 day / second", "1 日 / 秒"),
  rate30Days: r("30 天 / 秒", "30 days / second", "30 日 / 秒"),
};

/**
 * 工具浮层（SolarTools.tsx）：图层分组、两目标测距、顶栏搜索，
 * 以及 describeSeparation 的距离 / 光行时模板。
 */
export const SOLAR_TOOLS_TEXT: Record<string, Trio> = {
  // ── 图层面板 ──
  layersAria: r("图层", "Layers", "レイヤー"),
  layersTitle: r("图层", "Layers", "レイヤー"),
  closeLayers: r("关闭图层", "Close the layer panel", "レイヤーを閉じる"),
  groupBodies: r("天体", "Bodies", "天体"),
  groupWeather: r("空间天气", "Space weather", "宇宙天気"),
  groupBelts: r("小天体带", "Small-body belts", "小天体ベルト"),
  groupDynamics: r("动力学", "Dynamics", "力学"),
  groupLabels: r("标注", "Annotations", "注記"),
  groupSky: r("天球", "Celestial sphere", "天球"),
  layerMoons: r("行星卫星", "Planetary moons", "惑星の衛星"),
  hintMoons: r("靠近母星后显示", "Shown once you approach the parent planet", "母惑星に近づくと表示"),
  layerDwarfs: r("矮行星", "Dwarf planets", "準惑星"),
  hintDwarfs: r("含轨道", "Orbits included", "軌道を含む"),
  layerAsteroids: r("小行星", "Asteroids", "小惑星"),
  hintAsteroids: r("选中后画轨道", "Orbit drawn when selected", "選択時に軌道を描画"),
  layerComets: r("彗星与星际天体", "Comets and interstellar objects", "彗星と星間天体"),
  hintComets: r("选中后画轨道", "Orbit drawn when selected", "選択時に軌道を描画"),
  layerCraft: r("航天器", "Spacecraft", "宇宙機"),
  hintCraft: r("JPL Horizons", "JPL Horizons", "JPL Horizons"),
  layerSats: r("空间站与卫星", "Space stations and satellites", "宇宙ステーションと衛星"),
  hintSats: r("地球 / 月球 / 火星周围，靠近后显示", "Around Earth, the Moon and Mars; shown when close", "地球・月・火星の周回。近づくと表示"),
  layerHelio: r("日球层空间天气", "Heliospheric space weather", "日球圏の宇宙天気"),
  hintHelio: r("DONKI CME 锥体 / 耀斑 / 专题面板", "DONKI CME cones, flares and the topic panel", "DONKI の CME コーン・フレア・特集パネル"),
  layerParker: r("帕克螺旋", "Parker spiral", "パーカー螺旋"),
  hintParker: r("按实测太阳风速，需先开空间天气", "Uses measured solar-wind speed; turn on space weather first", "実測の太陽風速度に基づく。先に宇宙天気を有効化"),
  layerMagneto: r("地球磁层与辐射带", "Earth's magnetosphere and radiation belts", "地球磁気圏と放射線帯"),
  hintMagneto: r("磁层顶/弓激波/辐射带，随太阳风变化；拉近地球看", "Magnetopause, bow shock and radiation belts driven by the solar wind; zoom in on Earth", "磁気圏境界・バウショック・放射線帯。太陽風で変化するため地球にズーム"),
  layerAsteroidBelt: r("小行星带", "Asteroid belt", "小惑星帯"),
  hintAsteroidBelt: r("JPL 真实根数 3.3 万颗，含专题面板", "33,000 real JPL orbits, with a topic panel", "JPL の実軌道要素 3.3 万個。特集パネル付き"),
  layerKuiperBelt: r("柯伊伯带", "Kuiper belt", "エッジワース・カイパーベルト"),
  hintKuiperBelt: r("全部已知海王星外天体，按动力学分类着色", "Every known trans-Neptunian object, colored by dynamical class", "既知の海王星外天体すべて。力学的分類で色分け"),
  layerOortCloud: r("奥尔特云", "Oort cloud", "オールトの雲"),
  hintOortCloud: r("推断范围示意，拉远到 150 AU 外显示", "Inferred extent, shown once you zoom out past 150 AU", "推定範囲の模式図。150 AU より遠くへズームすると表示"),
  layerHalley: r("哈雷彗星", "Halley's Comet", "ハレー彗星"),
  hintHalley: r("常显轨道、彗尾与回归年表", "Orbit, tail and return timeline always shown", "軌道・彗星尾・回帰年表を常時表示"),
  layerLagrange: r("拉格朗日点与希尔球", "Lagrange points and Hill spheres", "ラグランジュ点とヒル球"),
  hintLagrange: r("日–行星与地–月 L1–L5，含零速度曲线面板", "Sun–planet and Earth–Moon L1–L5, with a zero-velocity curve panel", "太陽–惑星と地球–月の L1–L5。零速度曲線パネル付き"),
  layerOrbits: r("行星轨迹", "Planet orbits", "惑星軌道"),
  hintOrbits: r("DE440 历史轨迹", "DE440 historical tracks", "DE440 の履歴軌道"),
  layerLabels: r("目标名称", "Target labels", "対象名"),
  layerConstellations: r("星座连线", "Constellation lines", "星座線"),
  hintConstellations: r("IAU 88 星座", "IAU 88 constellations", "IAU 88 星座"),
  layerConstellationNames: r("星座名称", "Constellation names", "星座名"),
  layerMilkyWay: r("银河光带", "Milky Way band", "天の川の光帯"),
  hintMilkyWay: r("按银道坐标生成的示意", "Schematic generated from galactic coordinates", "銀河座標から生成した模式図"),

  // ── 测距 ──
  measureAria: r("测距", "Measure distance", "距離測定"),
  measureTitle: r("测距", "Measure distance", "距離測定"),
  closeMeasure: r("关闭测距", "Close the measure panel", "距離測定を閉じる"),
  measureStart: r("测距起点", "Measure from", "測定の始点"),
  measureEnd: r("测距终点", "Measure to", "測定の終点"),
  swapAria: r("交换起点与终点", "Swap start and end", "始点と終点を入れ替え"),
  swapTitle: r("交换", "Swap", "入れ替え"),
  distanceLabel: r("距离", "Distance", "距離"),
  auLabel: r("天文单位", "Astronomical units", "天文単位"),
  lightTimeLabel: r("单程光行时", "One-way light time", "片道光行時間"),
  sameTarget: r("请选择两个不同的目标。", "Pick two different targets.", "異なる2つの対象を選んでください。"),
  noPosition: r("其中一个目标在当前时刻没有可用位置。", "One of the targets has no position at this time.", "一方の対象はこの時刻に利用できる位置がありません。"),
  measureNote: r(
    "随模拟时间实时更新；小天体与卫星为根数传播的近似位置。",
    "Updates with the simulated time; small bodies and moons are approximate positions propagated from orbital elements.",
    "シミュレーション時刻に追従して更新されます。小天体と衛星は軌道要素からの伝搬による近似位置です。",
  ),

  // ── 顶栏搜索 ──
  searchAria: r("搜索并前往目标", "Search for a target to fly to", "対象を検索して移動"),
  searchPh: r("搜索行星、卫星、小行星、彗星、航天器", "Search planets, moons, asteroids, comets, spacecraft", "惑星・衛星・小惑星・彗星・宇宙機を検索"),
  searchNoHit: r("没有匹配的可定位目标", "No locatable target matches", "一致する位置特定可能な対象はありません"),

  // ── describeSeparation 模板 ──
  lightSeconds: r("{{v}} 秒", "{{v}} s", "{{v}} 秒"),
  lightMinSec: r("{{m}} 分 {{s}} 秒", "{{m}} min {{s}} s", "{{m}} 分 {{s}} 秒"),
  lightHourMin: r("{{h}} 小时 {{m}} 分", "{{h}} h {{m}} min", "{{h}} 時間 {{m}} 分"),
  kmValue: r("{{v}} km", "{{v}} km", "{{v}} km"),
  millionKm: r("{{v}} 百万 km", "{{v}} million km", "{{v}} 百万 km"),
  auValue: r("{{v}} AU", "{{v}} AU", "{{v}} AU"),
};

/** 太阳系 HUD（SolarHud.tsx）：导览卡、右侧工具列与底部时间条。 */
export const SOLAR_HUD_TEXT: Record<string, Trio> = {
  // ── 导览故事卡 ──
  storiesAria: r("精选导览", "Curated tours", "厳選ガイド"),
  storiesHeading: r("导览", "Tours", "ガイド"),
  storiesExpand: r("展开精选导览", "Expand the curated tours", "厳選ガイドを展開"),
  storiesCollapse: r("收起精选导览", "Collapse the curated tours", "厳選ガイドを折りたたむ"),
  storyJump: r("跳转到 {{note}}", "Jump to {{note}}", "{{note}} へ移動"),

  // ── 右侧工具列 ──
  railAria: r("场景工具", "Scene tools", "シーン操作"),
  btnCatalog: r("目标目录", "Target catalog", "対象カタログ"),
  btnInfo: r("详情面板", "Details panel", "詳細パネル"),
  titleInfo: r("详情", "Details", "詳細"),
  btnLayers: r("图层", "Layers", "レイヤー"),
  layersTitleSurface: r("图层：地名与航天任务", "Layers: place names and missions", "レイヤー：地名とミッション"),
  layersTitleSpace: r("图层：天体、标注与天球", "Layers: bodies, annotations and sky", "レイヤー：天体・注記・天球"),
  btnConstellations: r("星座", "Constellations", "星座"),
  hideConstellations: r("隐藏星座连线与名称", "Hide constellation lines and names", "星座線と星座名を非表示"),
  showConstellations: r("显示星座连线与名称", "Show constellation lines and names", "星座線と星座名を表示"),
  titleOrbits: r("行星轨迹", "Planet orbits", "惑星軌道"),
  btnBloom: r("泛光", "Bloom", "ブルーム"),
  bloomOff: r("关闭泛光", "Turn bloom off", "ブルームをオフ"),
  bloomOn: r("开启泛光", "Turn bloom on", "ブルームをオン"),
  btnUnits: r("切换距离单位", "Switch distance unit", "距離単位を切り替え"),
  unitsAuTitle: r("当前 AU，点击改为公里", "Currently AU; click to switch to kilometres", "現在 AU。クリックでキロメートルに変更"),
  unitsKmTitle: r("当前公里，点击改为 AU", "Currently kilometres; click to switch to AU", "現在キロメートル。クリックで AU に変更"),
  btnFlood: r("昼夜晨昏线", "Day/night terminator", "昼夜の明暗境界"),
  floodOffTitle: r("已关闭昼夜（全亮），点击开启晨昏线与夜面灯光", "Day/night is off (everything lit); click to enable the terminator and night-side lights", "昼夜表示はオフ（全面照明）。クリックで明暗境界と夜側の灯光を有効化"),
  floodOnTitle: r("已开启昼夜（晨昏线与夜面灯光），点击关闭改为全亮", "Day/night is on (terminator and night-side lights); click to make everything lit", "昼夜表示はオン（明暗境界と夜側の灯光）。クリックで全面照明に変更"),
  btnFollow: r("跟随选中目标", "Follow the selected target", "選択中の対象を追従"),
  btnAutoOrbit: r("自动环绕", "Auto orbit", "自動周回"),
  autoOrbitStop: r("停止自动环绕", "Stop the auto orbit", "自動周回を停止"),
  autoOrbitStart: r("镜头绕当前目标缓慢旋转", "The camera slowly orbits the current target", "カメラが現在の対象の周りをゆっくり周回します"),
  btnDynamics: r("天体动力学", "Body dynamics", "天体力学"),
  dynamicsTitle: r("天体动力学：发射窗口猪排图与引力弹弓分析", "Body dynamics: porkchop launch windows and gravity-assist analysis", "天体力学：打上げウィンドウのポークチョップ図とスイングバイ解析"),
  btnMeasure: r("测距", "Measure", "距離測定"),
  measureTitleSurface: r("测量地表两点距离", "Measure the distance between two points on the surface", "地表の2点間の距離を測定"),
  measureTitleSpace: r("测量两个目标之间的距离与光行时", "Measure the distance and light time between two targets", "2つの対象間の距離と光行時間を測定"),
  btnZoomIn: r("放大", "Zoom in", "拡大"),
  btnZoomOut: r("缩小", "Zoom out", "縮小"),
  btnReset: r("重置视角", "Reset the view", "視点をリセット"),
  resetTitle: r("回到全景", "Back to the overview", "全景に戻る"),
  btnHide: r("隐藏界面", "Hide the interface", "UI を隠す"),
  hideTitle: r("隐藏界面，右上角可恢复", "Hide the interface; restore it from the top right", "UI を隠します。右上から復元できます"),

  // ── 底部时间条 ──
  timeAria: r("模拟时间", "Simulated time", "シミュレーション時刻"),
  play: r("播放", "Play", "再生"),
  pause: r("暂停", "Pause", "一時停止"),
  prevDay: r("前一天", "Previous day", "前日"),
  nextDay: r("后一天", "Next day", "翌日"),
  scrubAria: r("模拟时刻", "Simulated instant", "シミュレーション時刻"),
  rateAria: r("回放速率", "Playback rate", "再生速度"),
  now: r("现在", "Now", "現在"),
  rateShortPrev30d: r("−30天", "−30 d", "−30日"),
  rateShortPrev1d: r("−1天", "−1 d", "−1日"),
  rateShortPrev1h: r("−1时", "−1 h", "−1時間"),
  rateShortPrev1m: r("−1分", "−1 min", "−1分"),
  rateShortRealtime: r("实时", "Real time", "リアルタイム"),
  rateShortNext1m: r("+1分", "+1 min", "+1分"),
  rateShortNext1h: r("+1时", "+1 h", "+1時間"),
  rateShortNext1d: r("+1天", "+1 d", "+1日"),
  rateShortNext30d: r("+30天", "+30 d", "+30日"),
};

/** 月球 / 火星表面浮层（SolarSurfaceLayers.tsx）：图层面板、地貌卡与表面测距卡。 */
export const SOLAR_SURFACE_LAYERS_TEXT: Record<string, Trio> = {
  // ── 图层面板 ──
  layersAria: r("表面图层", "Surface layers", "表面レイヤー"),
  panelTitle: r("{{body}}图层", "{{body}} layers", "{{body}}レイヤー"),
  closeLayers: r("关闭图层", "Close the layer panel", "レイヤーを閉じる"),
  searchAria: r("搜索地名或着陆点", "Search place names or landing sites", "地名や着陸地点を検索"),
  searchPh: r("搜索地名、任务（静海、阿波罗、祝融…）", "Search place names or missions (Tranquility, Apollo, Zhurong…)", "地名・ミッションを検索（静かの海、アポロ、祝融など）"),
  noMatch: r("没有匹配项。", "No matches.", "一致する項目はありません。"),
  orbiterPrefix: r("轨道器 · ", "Orbiter · ", "オービター · "),
  kindM: r("海 · 平原 · 盆地", "Maria · plains · basins", "海・平原・盆地"),
  kindC: r("撞击坑", "Impact craters", "衝突クレーター"),
  kindR: r("山脉 · 山峰", "Mountains · peaks", "山脈・山峰"),
  kindV: r("峡谷 · 谷地 · 沟槽", "Canyons · valleys · grooves", "峡谷・谷地・溝"),
  kindT: r("高地 · 台地", "Highlands · plateaus", "高地・台地"),
  namesHeading: r("地名（IAU 命名）", "Place names (IAU)", "地名（IAU 命名）"),
  namesToggle: r("显示地名", "Show place names", "地名を表示"),
  namesHint: r("{{n}} 个主要地貌", "{{n}} major features", "主要地形 {{n}} 件"),
  missionsHeading: r("航天任务", "Missions", "ミッション"),
  sitesToggle: r("着陆点与巡视器", "Landing sites and rovers", "着陸地点とローバー"),
  sitesHint: r("{{n}} 处", "{{n}} sites", "{{n}} 地点"),
  rotationHeading: r("自转", "Rotation", "自転"),
  axisToggle: r("自转轴与轴倾角", "Rotation axis and axial tilt", "自転軸と軸傾斜角"),
  axisHint: r("{{deg}}°（{{ref}}）", "{{deg}}° ({{ref}})", "{{deg}}°（{{ref}}）"),
  orbitersHeading: r("轨道器（实时）", "Orbiters (live)", "オービター（リアルタイム）"),
  orbitersToggle: r("轨道器位置与星下点轨迹", "Orbiter positions and ground tracks", "オービター位置と星下点軌跡"),
  orbitersOnline: r("{{n}} 台在线", "{{n}} online", "{{n}} 機オンライン"),
  orbitersPending: r("载入中或暂无数据", "Loading or no data yet", "読み込み中またはデータなし"),
  openMissions: r("在航天面板查看任务统计 →", "Open mission stats in the space panel →", "宇宙パネルでミッション統計を表示 →"),
  panelNote: r(
    "地名来源 USGS《行星命名表》（IAU）；着陆点据各任务公布的位置整理，精度约数百米到数公里。",
    "Place names come from the USGS Gazetteer of Planetary Nomenclature (IAU); landing sites are compiled from published mission coordinates, accurate to a few hundred metres up to a few kilometres.",
    "地名は USGS「惑星命名表」（IAU）によるものです。着陸地点は各ミッションが公表した位置を整理したもので、精度は数百メートルから数キロメートルです。",
  ),

  // ── 轨道器卡 ──
  orbiterCardAria: r("轨道器详情", "Orbiter details", "オービター詳細"),
  closeDetails: r("关闭详情", "Close the details", "詳細を閉じる"),
  openSpacePanel: r("在航天面板查看 →", "Open in the space panel →", "宇宙パネルで表示 →"),
  orbiterAgency: r("机构", "Agency", "機関"),
  orbiterSubpoint: r("星下点", "Subpoint", "星下点"),
  outOfWindow: r("窗口外", "Outside the window", "範囲外"),
  surfaceAltitude: r("距表面高度", "Altitude above the surface", "表面からの高度"),
  orbitalInclination: r("轨道倾角", "Orbital inclination", "軌道傾斜角"),
  orbiterNote: r(
    "位置为 JPL Horizons 星历计算值（每秒按本机时钟插值），不是实时遥测。橙色闭合曲线是一整圈轨道（惯性系，随天体自转同步转动），航天器始终落在线上。",
    "Positions come from JPL Horizons ephemerides, interpolated every second against the local clock; this is not live telemetry. The closed orange curve is one full orbit in the inertial frame, turning with the body's spin, and the spacecraft always lies on it.",
    "位置は JPL Horizons 星暦の計算値（毎秒、本機の時計で補間）であり、実時間テレメトリではありません。橙色の閉曲線は慣性系での1周分の軌道で、天体の自転に同期して回転し、宇宙機は常にその線上にあります。",
  ),

  // ── 地貌与着陆点卡 ──
  featureCardAria: r("地貌与任务详情", "Feature and mission details", "地形とミッションの詳細"),
  iauName: r("IAU 名称", "IAU name", "IAU 名"),
  category: r("类别", "Category", "分類"),
  diameter: r("直径 / 范围", "Diameter / extent", "直径・範囲"),
  center: r("中心", "Center", "中心"),
  mission: r("任务", "Mission", "ミッション"),
  siteType: r("类型", "Type", "種別"),
  position: r("位置", "Position", "位置"),
  approximate: r("（约）", " (approximate)", "（約）"),
  openPlanetMissions: r("在航天面板查看{{planet}}任务统计 →", "Open {{planet}} mission stats in the space panel →", "宇宙パネルで{{planet}}のミッション統計を表示 →"),
  iauNote: r(
    "{{planet}}地貌名称由国际天文学联合会（IAU）批准；范围圈按公布直径绘制，只表示大致尺度。",
    "{{planet}} feature names are approved by the International Astronomical Union (IAU); extent circles use the published diameters and only indicate approximate scale.",
    "{{planet}}の地形名は国際天文学連合（IAU）が承認したものです。範囲の円は公表された直径で描画しており、おおよその縮尺を示すだけです。",
  ),

  // ── 表面测距卡 ──
  measureAria: r("表面测距", "Surface measure", "表面の距離測定"),
  measureTitle: r("表面测距", "Surface measure", "表面の距離測定"),
  closeMeasure: r("关闭测距", "Close the measure panel", "距離測定を閉じる"),
  measureHint: r(
    "在地表依次点击两点，得到沿球面的大圆距离、方位角与高差。",
    "Click two points on the surface to get the great-circle distance, the bearing and the elevation difference.",
    "地表の2点を順にクリックすると、大円距離・方位角・高低差を求めます。",
  ),
  firstPoint: r("已选第一点：{{ll}}。再点击第二点。", "First point selected: {{ll}}. Click the second point.", "1点目を選択しました：{{ll}}。2点目をクリックしてください。"),
  surfaceDistance: r("沿球面距离", "Distance along the surface", "球面上の距離"),
  straightDistance: r("直线距离", "Straight-line distance", "直線距離"),
  startBearing: r("起点方位角", "Bearing at the start", "始点の方位角"),
  bearingValue: r("{{deg}}°（自北顺时针）", "{{deg}}° (clockwise from north)", "{{deg}}°（北から時計回り）"),
  startPoint: r("起点", "Start", "始点"),
  endPoint: r("终点", "End", "終点"),
  elevationValue: r("高程 {{v}} m", "elevation {{v}} m", "標高 {{v}} m"),
  heightDiff: r("高差", "Elevation difference", "高低差"),
  measureRestart: r(
    "再点击一次可重新开始。高程取自 16 点/度网格，仅反映大尺度地形。",
    "Click again to start over. Elevation comes from a 16 points/degree grid and only reflects large-scale terrain.",
    "もう一度クリックすると最初からやり直せます。標高は 16 点/度のグリッドによるもので、大規模な地形のみを反映します。",
  ),
};

/**
 * 天体动力学面板（DynamicsPanel.tsx）：发射窗口猪排图、引力弹弓能量分析、飞掠表。
 * 数值口径（km/s、km²/s²、天）随语言；行星名走 SOLAR_BODY_TEXT。
 */
export const SOLAR_DYNAMICS_TEXT: Record<string, Trio> = {
  // ── 外壳与子页 ──
  panelAria: r("天体动力学", "Body dynamics", "天体力学"),
  panelTitle: r("天体动力学", "Body dynamics", "天体力学"),
  closeAria: r("关闭天体动力学", "Close body dynamics", "天体力学を閉じる"),
  tabsAria: r("动力学子页", "Dynamics sub-pages", "力学のサブページ"),
  tabWindow: r("发射窗口", "Launch windows", "打上げウィンドウ"),
  tabFlyby: r("引力弹弓", "Gravity assist", "スイングバイ"),

  // ── 指标与行星选择 ──
  metricC3: r("出发 C3", "Departure C3", "出発 C3"),
  metricVinf: r("到达 v∞", "Arrival v∞", "到着 v∞"),
  metricDv: r("总 Δv", "Total Δv", "合計 Δv"),
  fromPlanet: r("出发行星", "Departure planet", "出発惑星"),
  toPlanet: r("目标行星", "Target planet", "目標惑星"),
  rangePrev: r("出发范围往前", "Shift the departure window earlier", "出発範囲を前に移動"),
  rangeCenter: r("以当前模拟时间为中心", "Center on the current simulated time", "現在のシミュレーション時刻を中心にする"),
  rangeNext: r("出发范围往后", "Shift the departure window later", "出発範囲を後ろに移動"),
  btnNow: r("当前", "Now", "現在"),

  // ── 状态与错误 ──
  computing: r("正在计算（DE440 + 兰伯特，约 1 秒）…", "Computing (DE440 + Lambert, about 1 s)…", "計算中（DE440 + ランベルト、約 1 秒）…"),
  errPorkchop: r("猪排图计算失败", "Porkchop computation failed", "ポークチョップ図の計算に失敗しました"),
  errFlyby: r("飞掠分析失败", "Flyby analysis failed", "フライバイ解析に失敗しました"),
  errNoTransfer: r("该组日期无直接转移解", "No direct transfer solution for this date pair", "この日付の組には直接遷移解がありません"),

  // ── 猪排图 ──
  chartPorkchopAria: r("发射窗口猪排图", "Launch-window porkchop plot", "打上げウィンドウのポークチョップ図"),
  daysValue: r("{{n}} 天", "{{n}} d", "{{n}} 日"),
  axisDeparture: r("出发日期（UTC）", "Departure date (UTC)", "出発日（UTC）"),
  axisArrival: r("到达日期", "Arrival date", "到着日"),
  chartHint: r(
    "横轴出发、纵轴到达；白线为所选指标等值线，蓝虚线为飞行时间。点格子画出转移轨道。",
    "Departure on the horizontal axis, arrival on the vertical; white lines are contours of the selected metric and blue dashes are time of flight. Click a cell to draw the transfer orbit.",
    "横軸が出発、縦軸が到着です。白線は選択した指標の等値線、青い破線は飛行時間です。セルをクリックすると遷移軌道を描画します。",
  ),
  hintAccuracy: r(
    "真实任务点的指标按其发射/到达日期直接计算，实际任务常含深空机动或断面轨道，与官方 C3 相差数 km²/s² 属正常。",
    "Real-mission markers use the published launch and arrival dates directly; actual missions usually include deep-space manoeuvres or broken-plane transfers, so a few km²/s² difference from the official C3 is normal.",
    "実ミッションの点は公表された打上げ・到着日から直接計算しています。実際のミッションは深宇宙マヌーバや断面軌道を含むことが多く、公式 C3 と数 km²/s² 違うのは正常です。",
  ),

  // ── 读数 ──
  synodic: r("会合周期", "Synodic period", "会合周期"),
  synodicNote: r("窗口约每 {{n}} 年一次", "windows recur about every {{n}} yr", "ウィンドウは約 {{n}} 年ごと"),
  bestC3: r("★ C3 最小", "★ Minimum C3", "★ C3 最小"),
  bestC3Note: r("C3 {{c3}} · {{tof}} 天", "C3 {{c3}} · {{tof}} d", "C3 {{c3}} · {{tof}} 日"),
  bestDv: r("总 Δv 最小", "Minimum total Δv", "合計 Δv 最小"),
  bestDvNote: r("{{dv}} km/s · {{tof}} 天", "{{dv}} km/s · {{tof}} d", "{{dv}} km/s · {{tof}} 日"),
  daysParen: r("（{{n}} 天）", " ({{n}} d)", "（{{n}} 日）"),
  transferStats: r(
    "C3 {{c3}} km²/s² · 到达 v∞ {{v}} km/s · 总 Δv {{dv}} km/s",
    "C3 {{c3}} km²/s² · arrival v∞ {{v}} km/s · total Δv {{dv}} km/s",
    "C3 {{c3}} km²/s² · 到着 v∞ {{v}} km/s · 合計 Δv {{dv}} km/s",
  ),
  transferNote: r(
    "转移轨道已画进场景，时间轴已拨到出发日，播放即可看到飞行过程。",
    "The transfer orbit is drawn in the scene and the timeline has been moved to the departure date; press play to watch the flight.",
    "遷移軌道をシーンに描画し、タイムラインを出発日に移動しました。再生すると飛行の様子が見られます。",
  ),
  routeLabel: r("{{from}} → {{to}} · {{date}}", "{{from}} → {{to}} · {{date}}", "{{from}} → {{to}} · {{date}}"),
  realMissions: r("真实任务（绿色圆圈）", "Real missions (green circles)", "実ミッション（緑の円）"),
  launchSite: r("发射场", "Launch site", "射場"),
  launchSiteTitle: r("在地图上查看：{{site}}", "View on the map: {{site}}", "地図で表示：{{site}}"),
  siteMarker: r("{{site}} · {{mission}} 发射场", "{{site}} · {{mission}} launch site", "{{site}} · {{mission}} 射場"),

  // ── 引力弹弓 ──
  craftAria: r("航天器", "Spacecraft", "宇宙機"),
  btnFull: r("全程", "Full span", "全期間"),
  fullTitle: r(
    "默认只显示发射到最后一次交会后 3 年；全程含几十年的计划预测",
    "By default only launch to three years after the last encounter is shown; the full span includes decades of planned prediction",
    "既定では打上げから最後の会合の 3 年後までを表示します。全期間には数十年にわたる計画予測が含まれます",
  ),
  flybyLoading: r(
    "正在读取完整航线并向 JPL Horizons 细查每次飞掠（首次约 10 秒，之后有缓存）…",
    "Reading the full trajectory and querying JPL Horizons for each flyby (about 10 s the first time, cached afterwards)…",
    "全航路を読み込み、各フライバイを JPL Horizons に照会中です（初回は約 10 秒、以後はキャッシュされます）…",
  ),
  chartEnergyAria: r("日心速度与轨道能量", "Heliocentric speed and orbital energy", "日心速度と軌道エネルギー"),
  escape: r("逃逸", "Escape", "脱出"),
  legendSpeed: r("日心速度 km/s", "Heliocentric speed km/s", "日心速度 km/s"),
  legendEscapeSpeed: r("当地逃逸速度", "Local escape speed", "その地点の脱出速度"),
  legendEnergy: r("比能量 km²/s²（右轴）", "Specific energy km²/s² (right axis)", "比エネルギー km²/s²（右軸）"),
  escapeNote: r(
    "{{date}} 起日心能量转正：已获得逃离太阳系的速度。",
    "From {{date}} on, heliocentric energy is positive: the probe has enough speed to leave the Solar System.",
    "{{date}} 以降は日心エネルギーが正になります。太陽系を脱出できる速度を得たということです。",
  ),
  colEncounter: r("交会", "Encounter", "会合"),
  colDate: r("日期", "Date", "日付"),
  colAltKm: r("高度 km", "Altitude km", "高度 km"),
  colVinf: r("v∞", "v∞", "v∞"),
  colDeflection: r("偏转", "Deflection", "偏向"),
  colDv: r("Δv", "Δv", "Δv"),
  colDEnergy: r("Δε", "Δε", "Δε"),
  inserted: r(" 入轨", " orbit insertion", " 軌道投入"),
  planned: r(" 计划", " planned", " 計画"),
  rowTitle: r("点击把时间轴拨到最接近时刻", "Click to move the timeline to the closest instant", "クリックでタイムラインを最も近い時刻へ移動"),
  flybyNote: r(
    "v∞ 为相对行星的双曲线剩余速度（km/s），Δv = 2·v∞·sin(偏转/2) 是飞掠给出的日心速度改变量；Δε 为飞掠前后日心比轨道能量差（km²/s²）。高度相对行星平均半径。",
    "v∞ is the hyperbolic excess speed relative to the planet (km/s); Δv = 2·v∞·sin(deflection/2) is the heliocentric speed change delivered by the flyby, and Δε is the change in heliocentric specific orbital energy across the flyby (km²/s²). Altitudes are measured from the planet's mean radius.",
    "v∞ は惑星に対する双曲線余剰速度（km/s）、Δv = 2·v∞·sin(偏向/2) はフライバイによる日心速度の変化量、Δε はフライバイ前後の日心比軌道エネルギーの差（km²/s²）です。高度は惑星の平均半径基準です。",
  ),
  sampleNote: r("航线采样约每 {{n}} 天一点。", "The trajectory is sampled about every {{n}} d.", "航路は約 {{n}} 日ごとに 1 点でサンプリングしています。"),

  // ── 探测器名（通行译名） ──
  craftVoyager2: r("旅行者 2 号", "Voyager 2", "ボイジャー2号"),
  craftVoyager1: r("旅行者 1 号", "Voyager 1", "ボイジャー1号"),
  craftNewHorizons: r("新视野号", "New Horizons", "ニュー・ホライズンズ"),
  craftPioneer10: r("先驱者 10 号", "Pioneer 10", "パイオニア10号"),
  craftPioneer11: r("先驱者 11 号", "Pioneer 11", "パイオニア11号"),
  craftJuno: r("朱诺号", "Juno", "ジュノー"),
  craftParker: r("帕克太阳探测器", "Parker Solar Probe", "パーカー太陽探査機"),
  craftBepiColombo: r("贝皮可伦坡号", "BepiColombo", "ベピ・コロンボ"),
  craftSolarOrbiter: r("太阳轨道器", "Solar Orbiter", "ソーラー・オービター"),
  craftLucy: r("露西号", "Lucy", "ルーシー"),
  craftJUICE: r("JUICE", "JUICE", "JUICE"),
  craftEuropaClipper: r("欧罗巴快船", "Europa Clipper", "エウロパ・クリッパー"),
  craftPsyche: r("Psyche", "Psyche", "Psyche"),
  craftOsirisApex: r("OSIRIS-APEX", "OSIRIS-APEX", "OSIRIS-APEX"),
};

/**
 * 小天体带面板（BeltsPanel.tsx）与 beltsMath / halleyMath 的可见标注：
 * 小行星带直方图、柯伊伯带 a–e 图、奥尔特云标尺、哈雷彗星子页。
 */
export const SOLAR_BELTS_TEXT: Record<string, Trio> = {
  // ── 外壳与子页 ──
  panelAria: r("小天体带", "Small-body belts", "小天体ベルト"),
  panelTitle: r("小天体带", "Small-body belts", "小天体ベルト"),
  closeAria: r("关闭小天体带", "Close small-body belts", "小天体ベルトを閉じる"),
  tabsAria: r("小天体带子页", "Small-body belt sub-pages", "小天体ベルトのサブページ"),
  tabAsteroids: r("小行星带", "Asteroid belt", "小惑星帯"),
  tabKuiper: r("柯伊伯带", "Kuiper belt", "エッジワース・カイパーベルト"),
  tabOort: r("奥尔特云", "Oort cloud", "オールトの雲"),
  tabHalley: r("哈雷彗星", "Halley's Comet", "ハレー彗星"),

  // ── 状态 ──
  idleHint: r(
    "在「图层 → 小天体带」打开小行星带、柯伊伯带或奥尔特云后载入统计数据。",
    "Turn on the asteroid belt, Kuiper belt or Oort cloud under Layers → Small-body belts to load the statistics.",
    "「レイヤー → 小天体ベルト」で小惑星帯・エッジワース・カイパーベルト・オールトの雲を有効にすると統計を読み込みます。",
  ),
  loadingHint: r("正在从 JPL 小天体数据库取数（首次约十几秒）…", "Fetching from the JPL small-body database (about ten seconds the first time)…", "JPL 小天体データベースから取得中です（初回は十数秒）…"),
  retrySuffix: r("（30 秒后重试）", " (retrying in 30 s)", "（30 秒後に再試行）"),

  // ── 小行星带 ──
  asteroidHeading: r("已编号小行星的半长轴分布（{{n}} 颗，对数纵轴）", "Semi-major axis distribution of numbered asteroids ({{n}} objects, log scale)", "番号付き小惑星の長半径分布（{{n}} 個、縦軸は対数）"),
  asteroidResonanceHint: r(
    "红线为与木星的平运动共振：4:1、3:1、5:2、7:3、2:1 处轨道被反复拉扯而变空（柯克伍德空隙）；绿线 3:2（希尔达群）和 1:1（特洛伊）反而是稳定的聚集。共振位置由开普勒第三定律从木星半长轴算出。",
    "Red lines are mean-motion resonances with Jupiter: at 4:1, 3:1, 5:2, 7:3 and 2:1 orbits are repeatedly tugged until they empty out (Kirkwood gaps); the green 3:2 (Hilda group) and 1:1 (Trojans) resonances are stable concentrations instead. Resonance positions follow Kepler's third law from Jupiter's semi-major axis.",
    "赤線は木星との平均運動共鳴です。4:1・3:1・5:2・7:3・2:1 では軌道が繰り返し引き伸ばされて空になります（カークウッドの空隙）。緑の 3:2（ヒルダ群）と 1:1（トロヤ群）は逆に安定な集積です。共鳴位置はケプラーの第 3 法則で木星の長半径から算出しています。",
  ),
  asteroidSampleNote: r(
    "场景里画的是 {{rule}}（直径大致 5 km 以上）的 {{n}} 颗，真实根数按时间轴二体传播（不含摄动）。主带总质量只有月球的约 3%，其中谷神星占约四成；平均间距在百万公里量级，远不是电影里那样拥挤。编号小行星偏向亮、近的天体，暗小天体被低估。",
    "The scene draws the {{n}} objects with {{rule}} (roughly 5 km in diameter and up), propagated two-body along the timeline without perturbations. The whole main belt holds only about 3% of the Moon's mass, about 40% of it in Ceres, and the mean separation is on the order of a million kilometres — nowhere near as crowded as the movies. Numbered asteroids skew bright and near, so faint small bodies are under-counted.",
    "シーンには {{rule}}（直径およそ 5 km 以上）の {{n}} 個を描画し、実際の軌道要素をタイムラインに沿って二体伝搬しています（摂動は含みません）。主帯の総質量は月の約 3% にすぎず、その約 4 割をケレスが占めます。平均間隔は百万 km 規模で、映画のように混み合ってはいません。番号付き小惑星は明るく近い天体に偏るため、暗い小天体は過小評価になります。",
  ),
  classNearEarth: r("近地（q < 1.3 AU）", "Near-Earth (q < 1.3 AU)", "地球近傍（q < 1.3 AU）"),
  classHungaria: r("匈牙利族", "Hungaria group", "ハンガリア群"),
  classInnerBelt: r("主带内区（S 型为主）", "Inner main belt (mostly S-type)", "主帯内側（主に S 型）"),
  classMiddleBelt: r("主带中区", "Middle main belt", "主帯中央"),
  classOuterBelt: r("主带外区（C 型为主）", "Outer main belt (mostly C-type)", "主帯外側（主に C 型）"),
  classHilda: r("希尔达群（3:2）", "Hilda group (3:2)", "ヒルダ群（3:2）"),
  classTrojan: r("木星特洛伊（1:1）", "Jupiter Trojans (1:1)", "木星トロヤ群（1:1）"),
  classOther: r("其他", "Other", "その他"),

  // ── 柯伊伯带 ──
  kuiperHeading: r("海王星外天体 a–e 图（{{n}} 颗）", "Trans-Neptunian objects: a–e plot ({{n}} objects)", "海王星外天体の a–e 図（{{n}} 個）"),
  kuiperHint: r(
    "竖虚线为与海王星的共振；冥王星在 3:2 共振里，所以虽然近日点在海王星轨道内却永远撞不上。红线 q = 30 AU（近日点到海王星轨道）以上的天体被海王星散射；绿线 q = 40 AU 以上的「独立天体」（赛德娜等）海王星已管不着，它们的成因是外太阳系研究热点。分类为按 a、q 的简化分法。场景里的蓝色光晕由这些天体当前位置撒点而成，呈团块状一半来自观测偏差：巡天只覆盖了部分天区，已知天体集中在被搜索过的方向。",
    "Vertical dashes are resonances with Neptune; Pluto sits in the 3:2 resonance, which is why it can never collide with Neptune despite a perihelion inside Neptune's orbit. Objects above the red line (q = 30 AU, perihelion reaching Neptune's orbit) are Neptune-scattered; those above the green line (q = 40 AU) are the detached objects (Sedna and kin) that Neptune no longer reaches — how they formed is a hot topic in outer Solar System research. The classes are a simplified split by a and q. The blue glow in the scene is splatted from current positions; its clumpiness is half observational bias, since surveys cover only part of the sky and known objects cluster where searches have looked.",
    "縦の破線は海王星との共鳴です。冥王星は 3:2 共鳴にあり、近日点が海王星軌道の内側にあっても決して衝突しません。赤線 q = 30 AU（近日点が海王星軌道に届く）より上の天体は海王星に散乱されたもの、緑線 q = 40 AU より上の「分離天体」（セドナなど）は海王星の影響が及ばず、その成因は外太陽系研究のホットトピックです。分類は a と q による簡略化した分け方です。シーンの青い光のかたまりは現在位置を散布したもので、まだらに見えるのは半分は観測バイアスによるものです。サーベイは天球の一部しか覆っておらず、既知の天体は探索された方向に集中しています。",
  ),
  notableHeading: r("著名天体", "Notable objects", "代表的な天体"),
  zoomKuiper: r("拉远看柯伊伯带（约 130 AU）", "Zoom out to the Kuiper belt (≈ 130 AU)", "エッジワース・カイパーベルトまで引く（約 130 AU）"),

  // ── 奥尔特云 ──
  oortHint: r(
    "奥尔特云从未被直接观测到：它的存在和范围是从长周期彗星轨道反推的（Oort 1950）。场景里的点是按推断范围生成的示意，不是真实天体；相机拉远到 150 AU 以外才显示。",
    "The Oort cloud has never been observed directly: its existence and extent are inferred from long-period comet orbits (Oort 1950). The points in the scene are a schematic generated from the inferred extent, not real bodies, and only appear once the camera pulls back beyond 150 AU.",
    "オールトの雲は直接観測されたことがありません。その存在と範囲は長周期彗星の軌道から逆算されたものです（Oort 1950）。シーンの点は推定範囲から生成した模式図であり実在の天体ではなく、カメラを 150 AU より遠くへ引くと表示されます。",
  ),
  zoomOort: r("拉远到奥尔特云尺度（25 万 AU）", "Zoom out to the Oort cloud scale (250,000 AU)", "オールトの雲のスケールまで引く（25 万 AU）"),
  rulerHeading: r("对数尺度标尺（每格 10 倍）", "Logarithmic scale ruler (each step ×10)", "対数スケールの目盛（1 目盛で 10 倍）"),
  oortVoyagerNote: r(
    "旅行者 1 号（{{au}} AU，每年约 {{rate}} AU）飞到内奥尔特云还要约 {{inner}} 年，穿出外缘约 {{outer}} 年。整个奥尔特云的总质量估计只有几个地球质量，彗核间距可达上亿公里。",
    "Voyager 1 ({{au}} AU, about {{rate}} AU per year) needs roughly {{inner}} more years to reach the inner Oort cloud and about {{outer}} years to cross the outer edge. The whole cloud is estimated to hold only a few Earth masses, with nuclei spaced up to a hundred million kilometres apart.",
    "ボイジャー1号（{{au}} AU、年約 {{rate}} AU）が内オールトの雲に届くまで約 {{inner}} 年、外縁を抜けるまで約 {{outer}} 年かかります。オールトの雲全体の質量は地球数個分と見積もられ、彗星核の間隔は 1 億 km に達することがあります。",
  ),

  // ── 长周期彗星 ──
  cometHeading: r("长周期彗星 1/a 分布（×10⁻⁶ AU⁻¹，{{n}} 颗 e > 0.98）", "Long-period comets: 1/a distribution (×10⁻⁶ AU⁻¹, {{n}} objects with e > 0.98)", "長周期彗星の 1/a 分布（×10⁻⁶ AU⁻¹、e > 0.98 の {{n}} 個）"),
  cometNote: r(
    "1/a 越接近 0，轨道越大。0–100（a > 1 万 AU）的尖峰共 {{spike}} 颗，就是来自奥尔特云的「新」彗星；红色为双曲（1/a < 0）{{hyper}} 颗，多数是进入行星区后被木星等扰动所致，并非星际来客。口径：SBDB 给的是当前密切根数，不是进入行星区之前的「原始」1/a，尖峰因而被展宽。",
    "The closer 1/a is to zero, the larger the orbit: the spike at 0–100 (a > 10,000 AU) holds {{spike}} objects, the \"new\" comets coming from the Oort cloud. The {{hyper}} red ones are hyperbolic (1/a < 0), mostly produced by Jupiter and other planets after entering the planetary region rather than by interstellar origin. Caveat: SBDB reports current osculating elements, not the primordial 1/a before entering the planetary region, which broadens the spike.",
    "1/a が 0 に近いほど軌道は大きくなります。0–100（a > 1 万 AU）の山には {{spike}} 個があり、オールトの雲から来た「新しい」彗星です。赤い {{hyper}} 個は双曲線（1/a < 0）で、多くは惑星領域に入った後に木星などに乱された結果で、星間起源ではありません。注意：SBDB が示すのは現在の接触軌道要素であり、惑星領域に入る前の「原始」1/a ではないため、山は広がって見えます。",
  ),
  cometSpikeLabel: r("奥尔特尖峰 1/a < 10⁻⁴", "Oort spike 1/a < 10⁻⁴", "オールトの山 1/a < 10⁻⁴"),
  farthestHeading: r("远日距最大的彗星（密切根数）", "Comets with the largest aphelion (osculating elements)", "遠日点が最も遠い彗星（接触軌道要素）"),
  farthestHint: r(
    "远日距超过约 20 万 AU 的值是密切根数外推的结果，实际轨道会被银河潮汐和过路恒星改变。",
    "Aphelia beyond about 200,000 AU come from extrapolating osculating elements; the real orbits are altered by galactic tides and passing stars.",
    "遠日点が約 20 万 AU を超える値は接触軌道要素の外挿結果で、実際の軌道は銀河潮汐や通過する恒星によって変わります。",
  ),
  dataNote: r(
    "数据：{{source}}{{fetched}}。奥尔特云范围：内云约 2,000–20,000 AU、外云至约 100,000 AU（文献估计差异较大）。",
    "Data: {{source}}{{fetched}}. Oort cloud extent: the inner cloud spans about 2,000–20,000 AU and the outer cloud reaches about 100,000 AU (published estimates vary widely).",
    "データ：{{source}}{{fetched}}。オールトの雲の範囲：内雲は約 2,000–20,000 AU、外雲は約 100,000 AU まで（文献による推定の幅が大きい）。",
  ),
  fetchedAt: r("，取于 {{date}}", ", fetched {{date}}", "、{{date}} 取得"),

  // ── 哈雷彗星子页 ──
  halleyLoading: r("正在载入哈雷彗星轨道根数（目录接口）…", "Loading Halley's orbital elements (catalog endpoint)…", "ハレー彗星の軌道要素を読み込み中です（カタログ API）…"),
  halleyDistSun: r("日心距", "Distance from the Sun", "日心距離"),
  halleyDistEarth: r("距地球", "Distance from Earth", "地球からの距離"),
  halleyToPerihelion: r("距下次近日点", "Until next perihelion", "次の近日点まで"),
  halleyPastPerihelion: r("已过近日点", "Past perihelion", "近日点を通過"),
  halleyDays: r("{{n}} 天", "{{n}} d", "{{n}} 日"),
  halleyNextNote: r("2061-07-28（JPL）", "2061-07-28 (JPL)", "2061-07-28（JPL）"),
  halleyApsides: r("近 / 远日点", "Perihelion / aphelion", "近日点 / 遠日点"),
  halleyApsidesNote: r("近日点在金星轨道内，远日点越过海王星", "Perihelion lies inside Venus's orbit; aphelion reaches beyond Neptune", "近日点は金星軌道の内側、遠日点は海王星の外側にあります"),
  halleyInclination: r("倾角", "Inclination", "傾斜角"),
  halleyRetrogradeNote: r("逆行：绕太阳方向与行星相反", "Retrograde: it orbits the Sun opposite to the planets", "逆行：太陽を回る向きが惑星と逆です"),
  halleyPeriod: r("周期", "Period", "周期"),
  halleyPeriodNote: r("受木星、土星摄动在 74–79 年间变化", "Jupiter and Saturn perturbations vary it between 74 and 79 years", "木星・土星の摂動で 74〜79 年の間で変動します"),
  halleyYears: r("{{n}} 年", "{{n}} yr", "{{n}} 年"),
  halleyFocus: r("在场景中选中", "Select in the scene", "シーン内で選択"),
  halleyJumpGiotto: r("跳到 1986 年乔托号飞掠", "Jump to the 1986 Giotto flyby", "1986 年のジョット接近へ移動"),
  halleyJumpAphelion: r("跳到 2023 年远日点", "Jump to the 2023 aphelion", "2023 年の遠日点へ移動"),
  showerHeading: r("它留下的流星雨（{{year}} 年，地球离哈雷轨道最近的日子）", "Meteor showers it leaves behind ({{year}}, the days Earth comes closest to Halley's orbit)", "ハレーが残した流星雨（{{year}} 年、地球がハレー軌道に最も近づく日）"),
  showerEtaAquariids: r("宝瓶座 η 流星雨", "Eta Aquariids", "みずがめ座 η 流星群"),
  showerOrionids: r("猎户座流星雨", "Orionids", "オリオン座流星群"),
  showerDate: r("{{m}} 月 {{d}} 日", "{{m}}/{{d}}", "{{m}} 月 {{d}} 日"),
  showerDistance: r("离轨道 {{d}} 百万 km", "{{d}} million km off the orbit", "軌道から {{d}} 百万 km"),
  showerHint: r(
    "日期由本页算出：逐日求地球到哈雷轨道的最近距离，取两个极小值。实际极大约在 5 月 6 日、10 月 21 日前后；尘埃流历经多次回归已经散开，所以离轨道几百万公里仍能看到。",
    "The dates are computed here: the distance from Earth to Halley's orbit is evaluated day by day and the two local minima are taken. The real peaks fall around 6 May and 21 October; the dust stream has spread out over many returns, which is why meteors still appear millions of kilometres off the orbit.",
    "日付はこのページで計算しています。地球からハレー軌道までの距離を毎日求め、2 つの極小値を取ります。実際の極大は 5 月 6 日と 10 月 21 日ごろです。ダスト流は何度も回帰するうちに広がったため、軌道から数百万 km 離れても流星が見えます。",
  ),
  apparitionsHeading: r("回归年表", "Return timeline", "回帰年表"),
  apparitionYearBce240: r("前 240", "240 BCE", "前240年"),
  apparitionYear1066: r("1066", "1066", "1066"),
  apparitionYear1682: r("1682", "1682", "1682"),
  apparitionYear1758: r("1758–59", "1758–59", "1758–59"),
  apparitionYear1910: r("1910", "1910", "1910"),
  apparitionYear1986: r("1986", "1986", "1986"),
  apparitionYear2023: r("2023", "2023", "2023"),
  apparitionYear2061: r("2061", "2061", "2061"),
  apparitionNoteBce240: r("《史记·秦始皇本纪》载「彗星先出东方」，公认最早的确切记录", "The Records of the Grand Historian note a \"broom star first seen in the east\" — the earliest generally accepted record", "『史記・秦始皇本紀』に「彗星先ず東方に出づ」とあり、最も早い確実な記録とされます"),
  apparitionNote1066: r("诺曼征服英格兰，被绣进贝叶挂毯", "The Norman conquest of England; embroidered into the Bayeux Tapestry", "ノルマンによるイングランド征服。バイユーのタペストリーに刺繍されました"),
  apparitionNote1682: r("哈雷观测，后推断 1531、1607、1682 是同一颗彗星", "Halley observed it and later deduced that the 1531, 1607 and 1682 apparitions were one comet", "ハレーが観測し、1531・1607・1682 年が同一の彗星だと後に推論しました"),
  apparitionNote1758: r("哈雷身后，按其预言回归（克莱罗算入木星、土星摄动，近日点预报误差约一个月）", "It returned after Halley's death as predicted (Clairaut included Jupiter and Saturn perturbations; the perihelion prediction was off by about a month)", "ハレーの死後、予言どおりに回帰（クレローが木星・土星の摂動を考慮し、近日点の予報誤差は約 1 か月）"),
  apparitionNote1910: r("地球穿过彗尾，引发「毒气」恐慌；首次被拍照", "Earth passed through the tail, triggering a \"poison gas\" panic; first photographed", "地球が尾を通過し「毒ガス」のパニックに。初めて写真に撮られました"),
  apparitionNote1986: r("「哈雷舰队」：乔托号距彗核 596 km，维加 1/2、彗星号、先驱号、ICE 同期观测", "The \"Halley Armada\": Giotto passed 596 km from the nucleus while Vega 1/2, Suisei, Sakigake and ICE observed in concert", "「ハレー艦隊」：ジョットが核から 596 km を通過し、ベガ 1/2・すいせい・さきがけ・ICE が同時観測"),
  apparitionNote2023: r("12 月 9 日过远日点（35 AU），开始返回", "Passed aphelion (35 AU) on 9 December and started back", "12 月 9 日に遠日点（35 AU）を通過し、戻り始めました"),
  apparitionNote2061: r("下次近日点 7 月 28 日，比 1986 年更利于北半球观测（超出本工作区 1950–2050 时间轴）", "Next perihelion on 28 July, better placed for northern observers than 1986 (beyond this workspace's 1950–2050 timeline)", "次の近日点は 7 月 28 日で、1986 年より北半球での観測に有利です（本ワークスペースの 1950–2050 の範囲外）"),
  halleyNote: r(
    "轨道根数：JPL SBDB（1986 年回归拟合），场景里按二体传播；离 1986 年越远，位置与实际（含行星摄动与彗星喷流的非引力力）偏差越大，2061 年的近日点时刻以 JPL 公布值为准。哈雷彗星属「哈雷型」彗星，一般认为最初来自奥尔特云。",
    "Elements: JPL SBDB (fitted to the 1986 return), propagated two-body in the scene; the further from 1986, the larger the deviation from reality (planetary perturbations and non-gravitational forces from outgassing), and the 2061 perihelion time follows JPL's published value. Halley is a \"Halley-type\" comet, generally thought to have come from the Oort cloud.",
    "軌道要素：JPL SBDB（1986 年回帰のフィット）で、シーンでは二体伝搬しています。1986 年から離れるほど、実際の位置（惑星摂動や噴出による非重力力を含む）との差が大きくなり、2061 年の近日点時刻は JPL の公表値に従います。ハレー彗星は「ハレー型」彗星で、もとはオールトの雲から来たと考えられています。",
  ),

  // ── 奥尔特云标尺（beltsMath.scaleMarks） ──
  markEarth: r("地球", "Earth", "地球"),
  markJupiter: r("木星", "Jupiter", "木星"),
  markNeptune: r("海王星", "Neptune", "海王星"),
  markKuiper: r("柯伊伯带 30–50", "Kuiper belt 30–50", "エッジワース・カイパーベルト 30–50"),
  markHeliopause: r("日球层顶 ≈ 120", "Heliopause ≈ 120", "ヘリオポーズ ≈ 120"),
  markVoyager1: r("旅行者 1 号 {{au}}", "Voyager 1 {{au}}", "ボイジャー1号 {{au}}"),
  markSedna: r("赛德娜远日点 ≈ 940", "Sedna aphelion ≈ 940", "セドナの遠日点 ≈ 940"),
  markOortInner: r("内奥尔特云 2,000", "Inner Oort cloud 2,000", "内オールトの雲 2,000"),
  markOortOuter: r("外奥尔特云 20,000", "Outer Oort cloud 20,000", "外オールトの雲 20,000"),
  markOortEdge: r("外缘 ≈ 100,000", "Outer edge ≈ 100,000", "外縁 ≈ 100,000"),
  markSunHill: r("太阳希尔球 ≈ 1 pc", "Solar Hill sphere ≈ 1 pc", "太陽のヒル球 ≈ 1 pc"),
  markProxima: r("比邻星 268,770", "Proxima Centauri 268,770", "プロキシマ・ケンタウリ 268,770"),

  // ── 光行时单位（beltsMath.lightTime） ──
  lightMinutes: r("{{v}} 光分", "{{v}} light-min", "{{v}} 光分"),
  lightHours: r("{{v}} 光时", "{{v}} light-hour", "{{v}} 光時"),
  lightDays: r("{{v}} 光日", "{{v}} light-day", "{{v}} 光日"),
  lightYears: r("{{v}} 光年", "{{v}} ly", "{{v}} 光年"),
};

/** 目录页左上角「旅行者的伟大旅程」画面（VoyagerHero.tsx）：三幕标题、探测器读数与来源署名。 */
export const SOLAR_VOYAGER_TEXT: Record<string, Trio> = {
  // ── 三幕 ──
  heroVoyagerTitle: r("旅行者的伟大旅程", "The Grand Journey of the Voyagers", "ボイジャーの偉大な旅"),
  heroCassiniTitle: r("卡西尼号的壮丽终章", "Cassini: The Grand Finale", "カッシーニの壮大な終幕"),
  heroApolloTitle: r("阿波罗 13 号：成功的失败", "Apollo 13: A Successful Failure", "アポロ13号：成功した失敗"),
  switchAria: r("切换画面", "Switch scenes", "シーンを切り替え"),
  prevScene: r("上一幕", "Previous scene", "前のシーン"),
  nextScene: r("下一幕", "Next scene", "次のシーン"),

  // ── 探测器读数 ──
  probeVoyager1: r("旅行者 1 号", "Voyager 1", "ボイジャー1号"),
  probeVoyager2: r("旅行者 2 号", "Voyager 2", "ボイジャー2号"),
  missionDay: r("第 {{n}} 天", "day {{n}}", "{{n}} 日目"),
  ephemerisUnavailable: r("星历暂不可用", "ephemeris unavailable", "星暦は一時的に利用できません"),
  computing: r("正在计算…", "Computing…", "計算中…"),
  lightTimeLabel: r("光行", "Light time", "光行時間"),
  receding: r("远离", "receding", "遠ざかる"),
  approaching: r("接近", "approaching", "近づく"),
  locateInScene: r("在场景中定位", "Locate in the scene", "シーン内で位置を特定"),
  lightTimeHms: r("{{h}} 小时 {{m}} 分 {{s}} 秒", "{{h}} h {{m}} min {{s}} s", "{{h}} 時間 {{m}} 分 {{s}} 秒"),

  // ── 卡西尼终章 ──
  lastSignal: r("最后的信号", "The last signal", "最後の信号"),
  lastSignalNote: r("地面收到最后信号的时刻", "The instant the last signal reached the ground", "地上が最後の信号を受信した時刻"),
  signalTravel: r("信号在路上走了约 {{m}} 分钟", "The signal spent about {{m}} minutes in transit", "信号は約 {{m}} 分かけて届きました"),
  backToMoment: r("回到那一刻", "Back to that moment", "その瞬間へ戻る"),
  inSaturnOrbit: r("土星轨道上", "In Saturn orbit", "土星軌道上"),
  daysUnit: r("天", "days", "日"),
  saturnOrbits: r("绕土星 {{n}} 圈", "{{n}} orbits of Saturn", "土星を {{n}} 周"),
  entrySpeed: r("进入大气约 {{v}} km/s", "entered the atmosphere at about {{v}} km/s", "大気圏に約 {{v}} km/s で突入"),
  antennaEarth: r("天线始终指向地球", "The antenna stayed pointed at Earth", "アンテナは常に地球を向いていました"),
  backToOrbitInsertion: r("回到入轨之日", "Back to orbit insertion", "軌道投入の日へ戻る"),

  // ── 阿波罗 13 号 ──
  tankExplosion: r("氧气罐爆炸", "Oxygen tank explosion", "酸素タンクの爆発"),
  apolloDistance: r("距地球约 {{d}} 万公里", "About {{km}} km from Earth", "地球から約 {{d}} 万 km"),
  sector4: r("服务舱 4 号扇区蒙皮被炸飞", "The service module's sector 4 panel was blown off", "サービスモジュールの 4 番セクターの外板が吹き飛びました"),
  splashdown: r("安全溅落", "Safe splashdown", "無事に着水"),
  missionDuration: r("任务时长", "Mission duration", "ミッション時間"),
  splashdownAt: r("溅落 {{t}} UTC", "Splashdown {{t}} UTC", "着水 {{t}} UTC"),
  maxDistance: r("最远距地 {{km}} km", "Farthest from Earth {{km}} km", "地球から最遠 {{km}} km"),
  aquariusLifeboat: r("登月舱「水瓶座」作救生艇", "The Aquarius lunar module served as a lifeboat", "月着陸船「アクエリアス」が救命艇の役割を果たしました"),

  // ── 来源署名 ──
  sourcesAria: r("数据与模型来源", "Data and model sources", "データとモデルの出典"),
  sourcesNote: r("距离由 Horizons 星历与 DE440 实时推算", "Distances computed live from Horizons ephemerides and DE440", "距離は Horizons 星暦と DE440 からリアルタイムに算出"),
  sourceTitle: r("{{name}}：{{note}}（打开官方首页）", "{{name}}: {{note}} (opens the official site)", "{{name}}：{{note}}（公式サイトを開く）"),
  sourceSascloudsName: r("自然资源卫星遥感云服务平台", "Natural Resources Satellite Remote Sensing Cloud Service Platform", "自然資源衛星リモートセンシングクラウドサービスプラットフォーム"),
  sourceNasaNote: r(
    "DE440 星历 · Horizons · SBDB · CNEOS · Eyes 与 3D Resources 模型（含空间站、哈勃、对地观测卫星、行星轨道器）· Solar System Treks · Black Marble 夜光",
    "DE440 ephemerides · Horizons · SBDB · CNEOS · Eyes and 3D Resources models (space stations, Hubble, Earth-observation satellites, planetary orbiters) · Solar System Treks · Black Marble night lights",
    "DE440 星暦 · Horizons · SBDB · CNEOS · Eyes と 3D Resources のモデル（宇宙ステーション、ハッブル、地球観測衛星、惑星オービター）· Solar System Treks · Black Marble の夜光",
  ),
  sourceJplNote: r(
    "Solar System Dynamics 组：DE440、Horizons、SBDB、CNEOS；NASA Eyes 由 JPL VTAD 制作",
    "Solar System Dynamics group: DE440, Horizons, SBDB, CNEOS; NASA Eyes is produced by JPL VTAD",
    "Solar System Dynamics グループ：DE440、Horizons、SBDB、CNEOS。NASA Eyes は JPL VTAD 制作",
  ),
  sourceEsaNote: r(
    "SciFleet 官方模型：贝皮可伦坡号、太阳轨道器（Blender 重建完整 PBR 材质）",
    "Official SciFleet models: BepiColombo, Solar Orbiter (full PBR materials rebuilt in Blender)",
    "SciFleet 公式モデル：ベピ・コロンボ、ソーラー・オービター（Blender でフル PBR マテリアルを再構築）",
  ),
  sourceUsgsNote: r(
    "Astrogeology 行星地质中心：卫星 / 矮行星全球镶嵌贴图、月球与火星 IAU 地名（行星命名表）",
    "Astrogeology Science Center: global mosaics of moons and dwarf planets, IAU place names for the Moon and Mars (Gazetteer of Planetary Nomenclature)",
    "Astrogeology 惑星地質センター：衛星・準惑星の全球モザイク、月と火星の IAU 地名（惑星命名表）",
  ),
  sourceSascloudsNote: r(
    "中国民用遥感卫星目录：高分、资源、海洋、陆地探测、高景等卫星的 NORAD 编号取自该平台轨道预测页的卫星目录，并经 TLE 源按名称核对；轨道位置由 TLE 计算，不依赖该平台",
    "Chinese civil remote-sensing satellite catalog: NORAD numbers for Gaofen, Ziyuan, Haiyang, Ludi Tance and SuperView satellites come from the satellite catalog on this platform's orbit-prediction pages and were cross-checked by name against TLE sources; positions are computed from TLEs and do not depend on the platform",
    "中国の民用リモートセンシング衛星カタログ：高分・資源・海洋・陸地探測・高景などの衛星の NORAD 番号は、このプラットフォームの軌道予測ページの衛星カタログから取得し、TLE ソースと名称で照合しました。軌道位置は TLE から計算しており、このプラットフォームには依存しません",
  ),
  sourceNoradNote: r(
    "地球轨道 76 个主要平台的公开两行根数（与 CelesTrak 同源，经 tle.ivanstanojevic.me 取得）：国际空间站、中国空间站与高分 / 资源 / 海洋 / 风云 / 陆地探测系列、日本 ALOS / GCOM / GOSAT / 向日葵、欧洲、印度与俄罗斯平台；SGP4 传播，精度约公里级，非实时遥测。中国与日本平台无开放授权三维模型，以默认标记显示",
    "Public two-line elements for 76 major Earth-orbit platforms (same source as CelesTrak, obtained via tle.ivanstanojevic.me): the ISS, the Chinese space station and the Gaofen / Ziyuan / Haiyang / Fengyun / Ludi Tance series, Japan's ALOS / GCOM / GOSAT / Himawari, plus European, Indian and Russian platforms; propagated with SGP4 to roughly kilometre accuracy — not live telemetry. Chinese and Japanese platforms have no openly licensed 3D models and are shown with the default marker",
    "地球周回の主要 76 プラットフォームの公開二行要素（CelesTrak と同源、tle.ivanstanojevic.me 経由で取得）：国際宇宙ステーション、中国宇宙ステーションと高分／資源／海洋／風雲／陸地探測シリーズ、日本の ALOS／GCOM／GOSAT／ひまわり、欧州・インド・ロシアのプラットフォーム。SGP4 で伝搬し、精度はおよそキロメートル級で、実時間テレメトリではありません。中国と日本のプラットフォームには公開許諾された 3D モデルがないため、既定のマーカーで表示しています",
  ),
};

/** 日球层空间天气面板（HelioPanel.tsx）：事件链、到达预报、预报验证、SEP 连通。 */
export const SOLAR_HELIO_TEXT: Record<string, Trio> = {
  // ── 外壳与子页 ──
  panelAria: r("日球层空间天气", "Heliospheric space weather", "ヘリオ圏の宇宙天気"),
  panelHelioTitle: r("日球层空间天气", "Heliospheric space weather", "ヘリオ圏の宇宙天気"),
  panelMagnetoTitle: r("地球磁层与辐射带", "Earth's magnetosphere and radiation belts", "地球磁気圏と放射線帯"),
  closeAria: r("关闭空间天气专题", "Close the space weather panel", "宇宙天気パネルを閉じる"),
  tabsAria: r("空间天气子页", "Space weather sub-pages", "宇宙天気のサブページ"),
  tabChain: r("事件链", "Event chains", "イベント連鎖"),
  tabArrival: r("到达预报", "Arrival forecast", "到達予報"),
  tabVerify: r("预报验证", "Forecast verification", "予報検証"),
  tabSep: r("SEP 连通", "SEP connectivity", "SEP 接続性"),
  tabMagneto: r("磁层", "Magnetosphere", "磁気圏"),

  // ── 事件种类 ──
  kindCme: r("日冕物质抛射", "Coronal mass ejection", "コロナ質量放出"),
  kindFlr: r("耀斑", "Solar flare", "太陽フレア"),
  kindSep: r("高能粒子", "Solar energetic particles", "太陽高エネルギー粒子"),
  kindIps: r("行星际激波", "Interplanetary shock", "惑星間衝撃波"),
  kindFlareWord: r("耀斑", "flare", "フレア"),

  // ── 读数与开关 ──
  readoutWind: r("太阳风（近地）", "Solar wind (near Earth)", "太陽風（地球近傍）"),
  windMissing: r("缺测，螺旋按 400", "missing; the spiral assumes 400", "欠測、渦状は 400 で計算"),
  readoutEvents: r("本窗口事件", "Events in this window", "この期間のイベント"),
  loading: r("正在从 DONKI 取事件…", "Fetching events from DONKI…", "DONKI からイベントを取得中…"),
  emptyDonki: r("DONKI 从 2010 年开始，当前时间没有目录数据。", "DONKI starts in 2010; there is no catalog data for this time.", "DONKI は 2010 年からです。この時刻のカタログデータはありません。"),
  toggleAllCmes: r("场景里画全部 CME", "Draw every CME in the scene", "シーンにすべての CME を描画"),
  toggleAllNote: r(
    "默认只画做过 ENLIL 模拟、≥ 800 km/s 或选中的；前沿显示到 2 AU",
    "By default only CMEs with an ENLIL run, at ≥ 800 km/s, or selected are drawn; fronts extend to 2 AU",
    "既定では ENLIL 計算済み、≥ 800 km/s、または選択中のものだけを描画し、前面は 2 AU まで表示します",
  ),

  // ── 事件链 ──
  chainEmpty: r("本时段没有关联事件链。", "No linked event chains in this period.", "この期間に関連したイベント連鎖はありません。"),
  evSeekTitle: r("把时间轴拨到该事件", "Move the timeline to this event", "タイムラインをこのイベントへ移動"),
  noGeometry: r("无几何参数", "no geometry", "幾何パラメータなし"),
  halfAngle: r("半角 {{deg}}°", "half angle {{deg}}°", "半角 {{deg}}°"),
  earthImpact: r("地球影响", "Earth impact", "地球への影響"),
  earthImpactTitle: r("在地球视图查看：{{label}}", "View on the Earth view: {{label}}", "地球ビューで表示：{{label}}"),
  impactFlare: r("耀斑 {{cls}}", "Flare {{cls}}", "フレア {{cls}}"),
  impactSep: r("太阳高能粒子事件", "Solar energetic particle event", "太陽高エネルギー粒子イベント"),
  impactShockStorm: r("激波到达地球后的地磁暴", "Geomagnetic storm after the shock reaches Earth", "衝撃波が地球に届いた後の地磁気嵐"),
  impactCmeStorm: r("CME 预计到达地球后的地磁暴", "Geomagnetic storm after the CME is expected at Earth", "CME が地球に到達した後の地磁気嵐"),

  // ── 到达预报 ──
  cmePickPh: r("选择一个 CME…", "Pick a CME…", "CME を選択…"),
  cmeDirection: r(
    "方向 HEEQ 经 {{lon}}° 纬 {{lat}}° · 半角 {{half}}° · 21.5 R☉ 时刻 {{time}}",
    "Direction HEEQ lon {{lon}}° lat {{lat}}° · half angle {{half}}° · 21.5 R☉ at {{time}}",
    "方向 HEEQ 経度 {{lon}}° 緯度 {{lat}}° · 半角 {{half}}° · 21.5 R☉ の時刻 {{time}}",
  ),
  enlilKpMax: r("ENLIL 估计最大 Kp {{kp}}", "ENLIL estimates Kp max {{kp}}", "ENLIL の最大 Kp 推定 {{kp}}"),
  thTarget: r("目标", "Target", "目標"),
  thAngle: r("夹角", "Angle", "角度"),
  thObserved: r("实测", "Observed", "実測"),
  thErr: r("误差 E / D", "Error E / D", "誤差 E / D"),
  glancing: r(" 擦边", " glancing", " かすめ"),
  outsideCone: r("锥外", "outside cone", "コーン外"),
  arrivalHint: r(
    "误差单位小时。时间为 UTC「日 时:分」。误差 = 实测 − 预报。DBM 为一维阻力模型（γ = 0.2×10⁻⁷ km⁻¹，风速取发射时实测），只作对照；目标位置取当前模拟时刻（地球按发射时刻计算）。",
    "Errors are in hours; times are UTC as day hour:minute. Error = observed − forecast. DBM is a one-dimensional drag model (γ = 0.2×10⁻⁷ km⁻¹, wind speed measured at launch time) and serves only as a comparison; target positions use the current simulated time (Earth is evaluated at launch time).",
    "誤差の単位は時間です。時刻は UTC の「日 時:分」。誤差 = 実測 − 予報。DBM は 1 次元抵抗モデル（γ = 0.2×10⁻⁷ km⁻¹、太陽風速度は打上げ時の実測値）で比較用です。目標位置は現在のシミュレーション時刻（地球は打上げ時刻で計算）です。",
  ),
  arrivalEmpty: r("在事件链里点一个 CME，或从上面的列表选择。", "Click a CME in the event chain, or pick one from the list above.", "イベント連鎖で CME をクリックするか、上のリストから選択してください。"),

  // ── 预报验证 ──
  thModel: r("模型", "Model", "モデル"),
  thSamples: r("样本", "Samples", "サンプル"),
  thBias: r("偏差", "Bias", "偏り"),
  thHit: r("命中", "Hit", "的中"),
  modelEnlil: r("ENLIL（官方）", "ENLIL (official)", "ENLIL（公式）"),
  modelDbm: r("DBM（本页）", "DBM (this page)", "DBM（本ページ）"),
  modelScoreboard: r("Scoreboard 基准", "Scoreboard baseline", "Scoreboard 基準"),
  verifyHint: r(
    "单位小时；误差 = 实测激波到达 − 预报；命中 = |误差| < 30 h。样本为本窗口（当前与上一个 30 天）里与 CME 关联的实测激波（DONKI IPS）。基准来自 CCMC CME Scoreboard（Kay et al. 2024）。样本少时统计不稳定。",
    "Hours; error = observed shock arrival − forecast; hit = |error| < 30 h. Samples are the observed shocks (DONKI IPS) linked to CMEs within this window (now and the previous 30 days). The baseline comes from the CCMC CME Scoreboard (Kay et al. 2024). Statistics are unstable with few samples.",
    "単位は時間。誤差 = 実測の衝撃波到達 − 予報、的中 = |誤差| < 30 h。サンプルはこの期間（現在と直前の 30 日）で CME に関連した実測衝撃波（DONKI IPS）です。基準は CCMC CME Scoreboard（Kay et al. 2024）によるものです。サンプルが少ないと統計は不安定です。",
  ),

  // ── SEP 连通 ──
  sepEmpty: r("本窗口没有 SEP 事件。", "No SEP events in this window.", "この期間に SEP イベントはありません。"),
  sepSource: r("源 {{loc}}（{{kind}}）", "Source {{loc}} ({{kind}})", "源 {{loc}}（{{kind}}）"),
  sepNoSource: r("未关联到有源位置的耀斑", "Not linked to a flare with a source location", "源位置のあるフレアに関連付けられません"),
  sepHint: r(
    "经度差 = 观测者帕克螺旋足点 − 源经度（HEEQ）。越接近 0°，磁连通越好，高能粒子越早、越强地到达；风速取事件时实测。做法同 Solar-MACH（Gieseler et al. 2023）。航天器位置取当前模拟时刻，请先点事件把时间拨过去。",
    "Longitude difference = the observer's Parker-spiral footpoint − the source longitude (HEEQ). The closer to 0°, the better the magnetic connectivity and the earlier and stronger the energetic particles arrive; wind speed is measured at the event time. Method as in Solar-MACH (Gieseler et al. 2023). Spacecraft positions use the current simulated time, so click an event first to move the clock there.",
    "経度差 = 観測者のパーカー螺旋の足点 − 源の経度（HEEQ）。0° に近いほど磁気接続が良く、高エネルギー粒子がより早く強く届きます。太陽風速度はイベント時の実測値です。手法は Solar-MACH（Gieseler et al. 2023）と同じです。宇宙機の位置は現在のシミュレーション時刻なので、先にイベントをクリックして時刻を移動してください。",
  ),

  // ── 页脚 ──
  openAnalysis: r("全量事件表与太阳风历史（太阳活动）", "Full event table and solar-wind history (solar activity)", "全イベント表と太陽風履歴（太陽活動）"),
  credit: r(
    "数据：NASA CCMC DONKI（初步研究产品，CME 方向经度误差可达 ±20°）· NASA OMNIWeb · NOAA SWPC。CME 锥体按 DBM 推进；耀斑方向为放大示意。",
    "Data: NASA CCMC DONKI (a preliminary research product; CME direction longitudes can be off by ±20°) · NASA OMNIWeb · NOAA SWPC. CME cones advance per DBM; flare directions are an exaggerated schematic.",
    "データ：NASA CCMC DONKI（予備的な研究プロダクトで、CME の方向経度は ±20° の誤差があり得ます）· NASA OMNIWeb · NOAA SWPC。CME のコーンは DBM で進め、フレアの方向は誇張した模式図です。",
  ),

  // ── DONKI 目标名（helioAnalysis.TARGET_ZH 的译名） ──
  targetEarth: r("地球", "Earth", "地球"),
  targetMercury: r("水星", "Mercury", "水星"),
  targetVenus: r("金星", "Venus", "金星"),
  targetMars: r("火星", "Mars", "火星"),
  targetJupiter: r("木星", "Jupiter", "木星"),
  targetSaturn: r("土星", "Saturn", "土星"),
  targetParker: r("帕克太阳探测器", "Parker Solar Probe", "パーカー太陽探査機"),
  targetJuno: r("朱诺号", "Juno", "ジュノー"),
  targetLucy: r("露西号", "Lucy", "ルーシー"),
  targetPsyche: r("Psyche", "Psyche", "Psyche"),
  targetBepiColombo: r("贝皮可伦坡号", "BepiColombo", "ベピ・コロンボ"),
  targetSolarOrbiter: r("太阳轨道器", "Solar Orbiter", "ソーラー・オービター"),
  targetEuropaClipper: r("欧罗巴快船", "Europa Clipper", "エウロパ・クリッパー"),
  targetJuice: r("JUICE", "JUICE", "JUICE"),
  targetStereoA: r("STEREO-A", "STEREO-A", "STEREO-A"),
  targetStereoB: r("STEREO-B", "STEREO-B", "STEREO-B"),
};

/** 火星沙尘季节曲线（MarsDustSeasonChart.tsx）。 */
export const SOLAR_MARS_DUST_TEXT: Record<string, Trio> = {
  chartTitle: r("{{label}}：沙尘季节曲线", "{{label}}: dust-season curve", "{{label}}：ダスト季節曲線"),
  chartSubtitle: r(
    "{{ll}} · 近可见光柱光学厚度 τ（归一到 610 Pa） · 横轴为太阳经度 Ls",
    "{{ll}} · near-visible column optical depth τ (normalised to 610 Pa) · the horizontal axis is solar longitude Ls",
    "{{ll}} · 可視光近傍の柱光学的厚さ τ（610 Pa に規格化） · 横軸は太陽黄経 Ls",
  ),
  sourceFallbackName: r("LMD 火星沙尘气候学", "LMD Mars dust climatology", "LMD 火星ダスト気候学"),
  licenseFallback: r("CC BY-SA 3.0", "CC BY-SA 3.0", "CC BY-SA 3.0"),
  licenseSuffix: r("。", ". ", "。"),
  footnoteNote: r(
    "重建图由多颗轨道器观测网格化并插值而成，不是实时数据，也不是预报。点位取最近的 3°×3° 格点插值，不能代表着陆点的局地风尘。",
    "The reconstruction is gridded and interpolated from several orbiters' observations; it is neither live data nor a forecast. The series uses the nearest 3°×3° grid cell, so it cannot represent local dust at a landing site.",
    "再構築図は複数の周回機の観測を格子化して補間したもので、実時間データでも予報でもありません。系列は最も近い 3°×3° の格子から補間するため、着陸地点の局地的なダストを表すものではありません。",
  ),
  errFallback: r("沙尘数据暂时不可用", "Dust data temporarily unavailable", "ダストデータは一時的に利用できません"),
  loadingFirstYear: r(
    "正在取数据…首次读取某个火星年时，后端要先下载约 57 MB，可能需要几十秒。",
    "Fetching data… the backend must first download about 57 MB for a Mars year, which can take tens of seconds.",
    "データ取得中…火星年の初回読み込みではバックエンドが約 57 MB をダウンロードするため、数十秒かかることがあります。",
  ),
  loadingPlain: r("正在取数据…", "Fetching data…", "データ取得中…"),
  scenarioCold: r("冷", "Cold", "寒冷"),
  scenarioClim: r("气候平均", "Climatology", "気候平均"),
  scenarioWarm: r("暖", "Warm", "温暖"),
  legendBand: r("冷–暖情景范围 / 气候平均", "Cold–warm scenario range / climatology", "寒冷〜温暖シナリオの範囲 / 気候平均"),
  showAction: r("显示", "Show", "表示"),
  hideAction: r("隐藏", "Hide", "非表示"),
  legendToggle: r("{{action}} 火星年 {{year}}", "{{action}} Mars year {{year}}", "火星年 {{year}} を{{action}}"),
  legendRemove: r("移除 MY{{year}}", "Remove MY{{year}}", "MY{{year}} を削除"),
  currentMark: r("（当前）", " (current)", "（現在）"),
  yearAddAria: r("叠加火星年", "Overlay a Mars year", "火星年を重ねる"),
  yearAddPh: r("叠加火星年…", "Overlay Mars year…", "火星年を重ねる…"),
  yearLoading: r("正在取新的火星年（首次约需下载 57 MB）…", "Fetching the new Mars year (about 57 MB the first time)…", "新しい火星年を取得中（初回は約 57 MB のダウンロード）…"),
  chartAria: r("{{label}}的沙尘季节曲线，纵轴为柱光学厚度 τ", "Dust-season curve for {{label}}; the vertical axis is column optical depth τ", "{{label}} のダスト季節曲線。縦軸は柱光学的厚さ τ"),
  dustSeasonBand: r("沙尘季（Ls 180–360°）", "Dust season (Ls 180–360°)", "ダスト季（Ls 180–360°）"),
  currentLs: r("当前 Ls {{v}}°", "Current Ls {{v}}°", "現在の Ls {{v}}°"),
  axisNote: r(
    "横轴：太阳经度 Ls（°）· 虚线彩线 = 重建可靠度低（<{{p}}%）",
    "Horizontal axis: solar longitude Ls (°) · dashed colour lines = low reconstruction confidence (<{{p}}%)",
    "横軸：太陽黄経 Ls（°）· 破線の色線 = 再構築の信頼度が低い（<{{p}}%）",
  ),
  dustSeasonTag: r(" · 沙尘季", " · dust season", " · ダスト季"),
  lowReliability: r("（可靠度低）", " (low confidence)", "（信頼度低）"),
};

/** 火星历法与沙尘量级（solarMarsTime.ts / solarMarsDust.ts）的译名。 */
export const SOLAR_MARS_TIME_TEXT: Record<string, Trio> = {
  seasonSpringEquinox: r("北半球春分", "northern spring equinox", "北半球の春分"),
  seasonSummerSolstice: r("北半球夏至", "northern summer solstice", "北半球の夏至"),
  seasonAutumnEquinox: r("北半球秋分", "northern autumn equinox", "北半球の秋分"),
  seasonWinterSolstice: r("北半球冬至", "northern winter solstice", "北半球の冬至"),
  seasonSpring: r("北半球春", "northern spring", "北半球の春"),
  seasonSummer: r("北半球夏", "northern summer", "北半球の夏"),
  seasonAutumn: r("北半球秋", "northern autumn", "北半球の秋"),
  seasonWinter: r("北半球冬", "northern winter", "北半球の冬"),
  seasonAxisSpringEquinox: r("春分", "Spring eq.", "春分"),
  seasonAxisSummerSolstice: r("夏至", "Summer sol.", "夏至"),
  seasonAxisAutumnEquinox: r("秋分", "Autumn eq.", "秋分"),
  seasonAxisWinterSolstice: r("冬至", "Winter sol.", "冬至"),
  solSuffix: r(" · 第 {{n}} 火星日", " · sol {{n}}", " · {{n}} 火星日目"),
  levelClear: r("清澈", "clear", "澄明"),
  levelBackground: r("常规背景", "normal background", "通常の背景"),
  levelHazy: r("偏浑浊", "hazy", "やや濁り"),
  levelRegional: r("区域沙尘暴", "regional dust storm", "地域的ダストストーム"),
  levelSevere: r("强沙尘暴 / 全球级", "major / global dust storm", "大規模／全球ダストストーム"),
};
