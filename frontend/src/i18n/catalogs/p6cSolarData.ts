import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6C_SOLAR_DATA: Record<string, Trio> = {
  lagrangeSunMercury: r("日–水", "Sun–Mercury", "太陽–水星"),
  lagrangeSunVenus: r("日–金", "Sun–Venus", "太陽–金星"),
  lagrangeSunEarth: r("日–地", "Sun–Earth", "太陽–地球"),
  lagrangeSunMars: r("日–火", "Sun–Mars", "太陽–火星"),
  lagrangeSunJupiter: r("日–木", "Sun–Jupiter", "太陽–木星"),
  lagrangeSunSaturn: r("日–土", "Sun–Saturn", "太陽–土星"),
  lagrangeSunUranus: r("日–天王", "Sun–Uranus", "太陽–天王星"),
  lagrangeSunNeptune: r("日–海王", "Sun–Neptune", "太陽–海王星"),
  lagrangeEarthMoon: r("地–月", "Earth–Moon", "地球–月"),
  lagrangeNoneFound: r("未发现", "None found", "未発見"),
  lagrangeSunMarsTrojans: r("约 17（以 L5 为主）", "~17 (mostly at L5)", "約17個（主にL5）"),
  lagrangeSunJupiterTrojans: r("约 1.5 万（露西号探访中）", "~15,000 (being visited by Lucy)", "約1.5万個（ルーシー探査中）"),
  lagrangeSunSaturnTrojans: r("1（2019 UO14，暂时性）", "1 (2019 UO14, temporary)", "1個（2019 UO14、一時的）"),
  lagrangeSunNeptuneTrojans: r("约 30", "~30", "約30個"),
  lagrangeEarthMoonTrojans: r("无（L4/L5 仅有尘埃云的争议观测）", "None (disputed dust cloud observations only at L4/L5)", "なし（L4/L5に塵雲の観測報告あり・議論中）"),
  lagrangeSunVenusTrojans: r("1（2013 ND15）", "1 (2013 ND15)", "1個（2013 ND15）"),
  lagrangeSunEarthTrojans: r("2（2010 TK7、2020 XL5）", "2 (2010 TK7, 2020 XL5)", "2個（2010 TK7、2020 XL5）"),
  lagrangeSunUranusTrojans: r("2（2011 QF99、2014 YX49）", "2 (2011 QF99, 2014 YX49)", "2個（2011 QF99、2014 YX49）"),

  beltsKuiperInner: r("柯伊伯带内缘 30 AU（海王星）", "Kuiper Belt inner edge 30 AU (Neptune)", "カイパーベルト内縁 30 AU（海王星）"),
  beltsKuiperOuter: r("柯伊伯带外缘 50 AU", "Kuiper Belt outer edge 50 AU", "カイパーベルト外縁 50 AU"),
  beltsHeliopause: r("日球层顶 ≈ 120 AU（旅行者 1 号 2012 年穿越）", "Heliopause ≈ 120 AU (crossed by Voyager 1 in 2012)", "ヘリオポーズ ≈ 120 AU（ボイジャー1号が2012年に通過）"),
  beltsOortInner: r("内奥尔特云（希尔斯云）内缘 ≈ 2,000 AU", "Inner Oort cloud (Hills cloud) inner edge ≈ 2,000 AU", "内オールト雲（ヒルズ雲）内縁 ≈ 2,000 AU"),
  beltsOortDivide: r("内 / 外奥尔特云分界 ≈ 20,000 AU", "Inner/outer Oort cloud boundary ≈ 20,000 AU", "内/外オールト雲境界 ≈ 20,000 AU"),
  beltsOortOuter: r("外奥尔特云外缘 ≈ 100,000 AU（1.6 光年）", "Outer Oort cloud edge ≈ 100,000 AU (1.6 ly)", "外オールト雲外縁 ≈ 100,000 AU（1.6光年）"),
  beltsSunHill: r("太阳在银河潮汐下的希尔球 ≈ 1 pc（20 万 AU）", "Sun's Hill sphere under galactic tide ≈ 1 pc (200,000 AU)", "銀河潮汐下での太陽のヒル球 ≈ 1 pc（20万AU）"),
  beltsProxima: r("比邻星 4.25 光年（26.9 万 AU）", "Proxima Centauri 4.25 ly (269,000 AU)", "プロキシマ・ケンタウリ 4.25光年（26.9万AU）"),
  beltsHalleyLabel: r("哈雷彗星 · {{dist}} AU", "Halley's Comet · {{dist}} AU", "ハレー彗星 · {{dist}} AU"),
  beltsHalleyPerihelion: r("近日点 0.57 AU（{{last}} · 下次 {{next}}）", "Perihelion 0.57 AU ({{last}} · next {{next}})", "近日点 0.57 AU（{{last}} · 次回 {{next}}）"),
  beltsHalleyAphelion: r("远日点 35 AU（{{date}} 已过，正在返回）", "Aphelion 35 AU ({{date}} passed, returning)", "遠日点 35 AU（{{date}} 通過済み、帰還中）"),

  bodyTerrainMetaError: r("高程说明 {{status}}", "Terrain metadata {{status}}", "標高メタデータ {{status}}"),
  bodyTerrainFormatError: r("高程网格格式不符", "Terrain grid format mismatch", "標高グリッド形式が不一致"),
  bodyTerrainGridError: r("高程网格 {{status}}", "Terrain grid {{status}}", "標高グリッド {{status}}"),
  bodyTerrainLengthError: r("高程网格长度 {{got}}，应为 {{expected}}", "Terrain grid length {{got}}, expected {{expected}}", "標高グリッド長 {{got}}、期待値 {{expected}}"),

  gravityFreeAir: r("自由空气异常", "Free-air anomaly", "自由空気異常"),
  gravityFreeAirHint: r("地表下质量多（盆地下的质量瘤、火山）为正，质量亏缺为负", "Positive where subsurface mass is excess (mascons under basins, volcanoes); negative where mass is deficient", "地下の質量過剰（盆地下のマスコン、火山）で正、質量不足で負"),
  gravityGeoid: r("大地水准面", "Geoid", "ジオイド"),
  gravityGeoidHint: r("等势面相对参考椭球的起伏（月面 / 火面的「海平面」）", "Equipotential surface undulation relative to reference ellipsoid (the \"sea level\" of Moon/Mars)", "準拠楕円体に対する等ポテンシャル面の起伏（月面/火星面の「海面」）"),

  obsLabel: r("观测重建", "Observation reconstruction", "観測再構築"),
  marsDustCold: r("冷（少尘）", "Cold (low dust)", "寒冷（少塵）"),
  marsDustWarm: r("暖（多尘）", "Warm (high dust)", "温暖（多塵）"),
  marsDustColdScenario: r("冷情景", "Cold scenario", "寒冷シナリオ"),
  marsDustWarmScenario: r("暖情景", "Warm scenario", "温暖シナリオ"),

  helioFlareName: r("耀斑 {{class}}", "Flare {{class}}", "フレア {{class}}"),

  solarTexturesPublicDomain: r("NASA 3D Resources（公有领域）", "NASA 3D Resources (public domain)", "NASA 3D Resources（パブリックドメイン）"),
  solarTexturesEsa: r("ESA SciFleet 官方模型 · Courtesy ESA", "ESA SciFleet official models · Courtesy ESA", "ESA SciFleet 公式モデル · Courtesy ESA"),

  solarRouteLaunch: r("发射 {{date}}", "Launch {{date}}", "打上げ {{date}}"),
  solarRouteForecast: r("预测至 {{date}}", "Forecast to {{date}}", "予測 {{date}} まで"),

  solarTransferDepart: r("出发 · {{label}}", "Depart · {{label}}", "出発 · {{label}}"),
  solarTransferArrive: r("到达", "Arrive", "到着"),

  solarSurfaceAxis: r("自转轴", "Rotation axis", "自転軸"),

  useGravityError: r("重力场暂不可用", "Gravity field temporarily unavailable", "重力場は一時的に利用できません"),

  solarMagnetoLabel: r("磁层顶 {{r0}} Re{{geo}}", "Magnetopause {{r0}} Re{{geo}}", "磁気圏界面 {{r0}} Re{{geo}}"),
  solarMagnetoGeoExposed: r(" · 已压入 GEO", " · compressed inside GEO", " · GEO内に圧縮"),

  solarStarfieldHttp: r("星表 HTTP {{status}}", "Star catalog HTTP {{status}}", "星表 HTTP {{status}}"),

  useBeltsError: r("小天体带数据暂不可用", "Small-body belt data temporarily unavailable", "小天体帯データは一時的に利用できません"),

  solarAttitudeHga: r("高增益天线对准地球", "High-gain antenna pointed at Earth", "高利得アンテナを地球に向ける"),
  solarAttitudeSpin: r("自旋稳定，天线盘对准地球", "Spin-stabilized, antenna dish pointed at Earth", "スピン安定、アンテナ皿を地球に向ける"),
  solarAttitudeCruise: r("巡航段天线盘对准地球", "Cruise phase antenna dish pointed at Earth", "巡航段のアンテナ皿を地球に向ける"),
  solarAttitudeHeatShield: r("热防护罩始终朝向太阳", "Heat shield always facing the Sun", "遮熱シールドを常に太陽に向ける"),
  solarAttitudeSunshield: r("遮阳板朝向太阳，望远镜背向太阳", "Sunshield facing the Sun, telescope facing away", "サンシールドを太陽に向け、望遠鏡は太陽と反対側へ"),
  solarAttitudeSolarArray: r("太阳能板面对准太阳", "Solar arrays facing the Sun", "太陽電池パネルを太陽に向ける"),
  solarAttitudeNadir: r("标称姿态：对地面朝星下点，沿轨道飞行", "Nominal attitude: nadir-pointing, along-track flight", "標準姿勢：天底方向を向き、軌道方向に飛行"),
  ephemeris: r("星历", "ephemeris", "星暦"),


  marsDustClimHint: r("12 个月的月度 CDOD 平均，消除尘暴年际变化", "Monthly CDOD climatology averaged over 12 months, smoothing interannual dust storm variation", "12か月の月平均CDOD気候値。年々のダストストーム変動を平滑化"),
  marsDustColdHint: r("低尘透明大气（MY30 无大型尘暴）", "Low-dust clear atmosphere (MY30, no major dust storm)", "低ダストの透明な大気（MY30、大規模ダストストームなし）"),
  marsDustWarmHint: r("高尘/尘暴年（MY28 全球尘暴）", "High-dust / dust storm year (MY28 global dust storm)", "高ダスト/ダストストーム年（MY28全球ダストストーム）"),
  marsDustObsHint: r("MCS/MGS/TES 等仪器逐日拼接（MY24-37）", "Daily stitched observations from MCS/MGS/TES and other instruments (MY24-37)", "MCS/MGS/TESなどの観測機器による日次結合（MY24-37）"),
  marsDustColdScenHint: r("多年月的冷年包络", "Multi-year cold-year envelope", "複数年の寒冷年エンベロープ"),
  marsDustClimScenHint: r("各火星年同 Ls 的多年月均", "Multi-year mean for the same Ls across Mars years", "各火星年の同一Lsにおける複数年平均"),
  marsDustWarmScenHint: r("多年月的暖年包络", "Multi-year warm-year envelope", "複数年の温暖年エンベロープ"),
};
