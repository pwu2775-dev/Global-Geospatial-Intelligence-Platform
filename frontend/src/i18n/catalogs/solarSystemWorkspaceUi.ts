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
