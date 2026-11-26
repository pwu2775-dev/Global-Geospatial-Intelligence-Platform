import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_SIM_EFFECT_TEXT: Record<string, Trio> = {
  fallout: r("放射性沉降", "Radioactive fallout", "放射性降下物（フォールアウト）"),
  thermal: r("热辐射烧伤", "Thermal radiation burns", "熱放射による熱傷"),
  overpressure: r("冲击波超压", "Blast overpressure", "爆風過圧"),
  radiation: r("早期核辐射", "Initial nuclear radiation", "初期核放射線"),
  fireball: r("火球", "Fireball", "火球"),
  crater: r("弹坑", "Crater", "クレーター"),
  "ground-zero": r("爆心", "Ground zero", "爆心"),
  damageTotal: r(" · 全毁", " · Total destruction", " · 全壊"),
  damageSevere: r(" · 严重破坏", " · Severe damage", " · 重大損壊"),
  burn1: r("一度烧伤", "First-degree burns", "一度熱傷"),
  burn2: r("二度烧伤", "Second-degree burns", "二度熱傷"),
  burn3: r("三度烧伤", "Third-degree burns", "三度熱傷"),
  downwind: r("顺风", "Downwind", "風下"),
  labelOverpressure: r("{{psi}} psi · {{distance}}{{damage}}", "{{psi}} psi · {{distance}}{{damage}}", "{{psi}} psi · {{distance}}{{damage}}"),
  labelThermal: r("{{degree}} · {{distance}}", "{{degree}} · {{distance}}", "{{degree}} · {{distance}}"),
  labelRadiation: r("{{rem}} rem · {{distance}}", "{{rem}} rem · {{distance}}", "{{rem}} rem · {{distance}}"),
  labelFireball: r("火球 · {{distance}}", "Fireball · {{distance}}", "火球 · {{distance}}"),
  labelCrater: r("弹坑 · {{distance}}", "Crater · {{distance}}", "クレーター · {{distance}}"),
  labelFallout: r("{{dose}} rad/h · {{downwind}} {{distance}}", "{{dose}} rad/h · {{downwind}} {{distance}}", "{{dose}} rad/h · {{downwind}} {{distance}}"),
  labelEjecta: r("喷出物 ≥{{amount}} {{unit}} · {{distance}}", "Ejecta ≥{{amount}} {{unit}} · {{distance}}", "噴出物 ≥{{amount}} {{unit}} · {{distance}}"),
  labelTsunami: r("波幅 ≥{{amplitude}} m · {{distance}}", "Wave amplitude ≥{{amplitude}} m · {{distance}}", "波高 ≥{{amplitude}} m · {{distance}}"),
  labelDust: r("尘羽 {{concentration}} mg/m³ · {{downwind}} {{distance}}", "Dust plume {{concentration}} mg/m³ · {{downwind}} {{distance}}", "ダストプルーム {{concentration}} mg/m³ · {{downwind}} {{distance}}"),
  exportFilenamePrefix: r("核打击推演", "NuclearStrike", "核攻撃シミュレーション"),
};

export const P6D_SIM_DENSITY_TEXT: Record<string, Trio> = {
  densityIcyName: r("冰质/彗星", "Icy (cometary)", "氷質（彗星）"),
  densityIcyNote: r("强度低，更小的直径即在高空解体", "Low strength; smaller bodies break up at high altitude", "強度が低く、より小さい直径でも高高度で分解する"),
  densityStonyName: r("石质", "Stony", "石質"),
  densityStonyNote: r("最常见的小行星成分", "The most common asteroid composition", "最も一般的な小惑星の組成"),
  densityIronName: r("铁质", "Iron", "鉄質"),
  densityIronNote: r("强度高，通常能到达地面成坑", "High strength; usually reaches the ground and forms a crater", "強度が高く、通常は地表に達してクレーターを形成する"),
};

export const P6D_SIM_SCALE_TEXT: Record<string, Trio> = {
  scaleNone: r("无", "None", "なし"),
  scaleR: r("R{{level}} {{severity}}", "R{{level}} {{severity}}", "R{{level}} {{severity}}"),
  scaleS: r("S{{level}} {{severity}}", "S{{level}} {{severity}}", "S{{level}} {{severity}}"),
  scaleG: r("G{{level}} {{severity}}", "G{{level}} {{severity}}", "G{{level}} {{severity}}"),
  scaleSeverity1: r("轻微", "Minor", "軽微"),
  scaleSeverity2: r("中等", "Moderate", "中程度"),
  scaleSeverity3: r("强", "Strong", "強"),
  scaleSeverity4: r("严重", "Severe", "重大"),
  scaleSeverity5: r("极端", "Extreme", "極端"),
};

export const P6D_SIM_SEVERITY_TEXT: Record<string, Trio> = {
  lethal: r("致命", "Lethal", "致命的"),
  severe: r("严重", "Severe", "重大"),
  moderate: r("中等", "Moderate", "中程度"),
  light: r("轻微", "Light", "軽微"),
  severityNone: r("不在危险区", "Outside hazard zones", "危険区域外"),
};

export const P6D_SIM_EVAC_TEXT: Record<string, Trio> = {
  routeUnknown: r("未知（该候选没有真实路由几何）", "Unknown (no real route geometry for this candidate)", "不明（この候補には実際の経路ジオメトリがありません）"),
  routeNone: r("未穿越危险区", "No hazard zones crossed", "危険区域を通過していません"),
  routeCrossingPrefix: r("穿越：", "Crossing: ", "通過："),
  routeMore: r("（共穿越 {{total}} 个危险区，按严重等级择要显示）", " ({{total}} hazard zones crossed in total; showing the most severe)", "（合計 {{total}} 件の危険区域を通過、重大度順に抜粋表示）"),
  timeAlready: r("危险已作用于起点，不存在撤离时间窗", "The hazard is already affecting the origin — no evacuation time window", "危険が起点にすでに作用しているため、避難の時間ウィンドウはありません"),
  timeNone: r("无时间窗", "No time window", "時間ウィンドウなし"),
  timeWindow: r("耗时 {{duration}} / 窗口 {{window}} / 富余 {{margin}}{{late}}", "Travel {{duration}} / window {{window}} / margin {{margin}}{{late}}", "所要時間 {{duration}} / 窓 {{window}} / 余裕 {{margin}}{{late}}"),
  timeLate: r("（来不及）", " (too late)", "（間に合わない）"),
  errorBadParams: r("参数不合法：请检查坐标、半径与灾害几何。", "Invalid parameters: check the coordinates, radius and hazard geometry.", "パラメーターが不正です：座標、半径、災害ジオメトリを確認してください。"),
  errorTimeout: r("推演超时：该区域路网候选较多，逐条路由耗时较长。可缩小搜索半径后重试（服务端可能仍在计算，并非不可用）。", "Simulation timed out: many road-network candidates in this area make routing slow. Try a smaller search radius (the server may still be computing; it is not unavailable).", "推演がタイムアウトしました：この範囲には道路網の候補が多く、経路探索に時間がかかります。検索半径を縮めて再試行してください（サーバーは計算中で、利用不可ではありません）。"),
  errorUnreachable: r("推演服务暂不可达，请稍后重试。", "Simulation service temporarily unavailable — please retry later.", "推演サービスに一時的に接続できません。しばらくしてから再試行してください。"),
};

export const P6D_SIM_STORE_TEXT: Record<string, Trio> = {
  thermalInvalidParams: r("参数无效，请检查中心点、半径与日期。", "Invalid parameters: check the center, radius and date.", "パラメーターが無効です：中心点、半径、日付を確認してください。"),
  thermalSourcesUnavailable: r("关键数据源暂不可用（土地利用或气象），无法估算，未使用任何替代数据。", "Key data sources are temporarily unavailable (land use or weather); no estimate was made and no substitute data was used.", "主要なデータソース（土地利用または気象）が一時的に利用できません。推定できず、代替データも使用していません。"),
  thermalTimeout: r("请求超时：外部数据源较慢，请稍后重试。", "Request timed out: an external data source is slow — please retry later.", "リクエストがタイムアウトしました：外部データソースが遅いので、しばらくしてから再試行してください。"),
  thermalRequestFailed: r("请求失败，请稍后重试。", "Request failed — please retry later.", "リクエストに失敗しました。しばらくしてから再試行してください。"),
  thermalPickCenter: r("请先在地图上选取分析中心点。", "Select the analysis center on the map first.", "まず地図上で解析の中心点を選択してください。"),
  thermalDrawArea: r("请先在地图上框选分析范围。", "Select the analysis area on the map first.", "まず地図上で解析範囲を選択してください。"),
  swDonkiUnavailable: r("DONKI 暂不可用；不代表这段时间没有事件", "DONKI temporarily unavailable; this does not mean there were no events", "DONKI は一時的に利用できません。この期間にイベントがなかったことを意味しません"),
  swSolarWindFallback: r("未取到实测太阳风，螺旋线用 400 km/s 典型值", "No measured solar wind available; spiral uses a typical 400 km/s value", "実測の太陽風が取得できないため、螺旋線は典型的な 400 km/s を使用"),
  swScalesUnavailable: r("NOAA 空间天气等级暂不可用", "NOAA space weather scales temporarily unavailable", "NOAA の宇宙天気尺度は一時的に利用できません"),
};
