import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/**
 * 「能源」面板两块子页的三语目录。
 *
 *  · WORLD_ENERGY_SECTION_UI     —— 全球能源结构（年度）：EIA / OWID / World Bank 三个独立口径。
 *  · RENEWABLE_RESOURCE_SECTION_UI —— 可再生资源点位评估：NASA POWER / Global Solar Atlas。
 *
 * 只收界面文案、表头、空态与错误提示；后端返回的燃料名、口径说明（note）、
 * 时段（period）、单位（MTOE / TWh / quadrillion Btu）按**数据**原样渲染，
 * 不进目录表，也不参与翻译。
 *
 * 术语取行业标准译名：一次能源 primary energy / 一次エネルギー、
 * 水平面总辐照 GHI、直接法向辐照 DNI、散射辐照 DHI、光伏发电量 PV output。
 */
export const WORLD_ENERGY_SECTION_UI: Record<string, Trio> = {
  sectionTitle: r("全球能源结构（年度）", "Global energy mix (annual)", "世界のエネルギー構成（年次）"),
  sectionNote: r("EIA · OWID · World Bank", "EIA · OWID · World Bank", "EIA · OWID · 世界銀行"),
  eiaSourceHeading: r(
    "EIA 国际能源统计 · 需 EIA 密钥 · 年度",
    "EIA International Energy Statistics · EIA key required · annual",
    "EIA 国際エネルギー統計 · EIA キー要 · 年次",
  ),
  owidSourceHeading: r(
    "OWID 全球能源 · 免密钥 · 年度 · CC BY 4.0",
    "OWID Global Energy · no key required · annual · CC BY 4.0",
    "OWID 世界エネルギー · キー不要 · 年次 · CC BY 4.0",
  ),
  wbSourceHeading: r(
    "World Bank 可补充指标 · 免密钥",
    "World Bank supplementary indicators · no key required",
    "世界銀行 補足指標 · キー不要",
  ),
  licenseFootnote: r(
    "来源与许可：EIA 国际能源统计（美国联邦政府公开统计）· Our World in Data 全球能源（CC BY 4.0）· World Bank Open Data。三者为不同口径的独立统计，年度与单位各不相同，请勿跨来源直接相减或换算。",
    "Sources and licences: EIA International Energy Statistics (public U.S. federal statistics) · Our World in Data Global Energy (CC BY 4.0) · World Bank Open Data. The three are independent statistics on different bases with different reference years and units; do not subtract or convert across sources.",
    "出典とライセンス：EIA 国際エネルギー統計（アメリカ連邦政府の公開統計）・Our World in Data 世界エネルギー（CC BY 4.0）・World Bank Open Data。三者は基準の異なる独立統計であり、対象年と単位も異なるため、出典をまたいだ直接の差し引きや換算は行わないでください。",
  ),

  // ── EIA 国际能源统计 ──
  eiaCountryAria: r("EIA 国家", "EIA country", "EIA の国"),
  activityProduction: r("生产", "Production", "生産"),
  activityConsumption: r("消费", "Consumption", "消費"),
  loading: r("加载中…", "Loading…", "読み込み中…"),
  dataUnavailable: r("数据不可用", "Data unavailable", "データを利用できません"),
  worldEnergyRequestFailed: r(
    "全球能源结构请求失败，请稍后重试",
    "Failed to load the global energy mix; please retry later.",
    "世界のエネルギー構成の取得に失敗しました。しばらくしてから再試行してください。",
  ),
  eiaFetchFailed: r(
    "EIA 国际能源取数失败：{{error}}",
    "EIA International Energy Statistics fetch failed: {{error}}",
    "EIA 国際エネルギーの取得に失敗：{{error}}",
  ),
  recentYear: r("最近年份：", "Latest year: ", "最新年："),
  primaryEnergySeriesTitle: r(
    "一次能源总量序列（{{unit}}）",
    "Total primary energy series ({{unit}})",
    "一次エネルギー総量の時系列（{{unit}}）",
  ),
  primaryEnergyLabel: r("一次能源总量", "Total primary energy", "一次エネルギー総量"),
  frequencyAnnual: r("年度", "Annual", "年次"),

  // ── OWID 全球能源 ──
  owidCountryAria: r("OWID 国家", "OWID country", "OWID の国"),
  owidListUnavailable: r(
    "OWID 国家清单不可用：{{error}}",
    "OWID country list unavailable: {{error}}",
    "OWID の国一覧を利用できません：{{error}}",
  ),
  owidUpstreamUnavailable: r(
    "OWID 上游/本地数据不可用",
    "OWID upstream or local data unavailable",
    "OWID の上流またはローカルデータを利用できません",
  ),
  owidSeriesRequestFailed: r(
    "OWID 序列请求失败，请稍后重试",
    "OWID series request failed; please retry later.",
    "OWID 時系列の取得に失敗しました。しばらくしてから再試行してください。",
  ),
  owidCompareRequestFailed: r(
    "OWID 对比请求失败，请稍后重试",
    "OWID comparison request failed; please retry later.",
    "OWID 比較の取得に失敗しました。しばらくしてから再試行してください。",
  ),
  owidNoRecord: r(
    "该 ISO 在 OWID 数据集中无记录。",
    "No record for this ISO in the OWID dataset.",
    "この ISO は OWID データセットに記録がありません。",
  ),
  colYear: r("年份", "Year", "年"),
  colPrimaryEnergy: r("一次能源消费 (TWh)", "Primary energy consumption (TWh)", "一次エネルギー消費（TWh）"),
  colRenewableShare: r("可再生占比", "Renewable share", "再生可能エネルギー比率"),
  noYearlyRecords: r(
    "该区间内暂无逐年记录。",
    "No yearly records in this range.",
    "この期間に年次記録はありません。",
  ),
  compareTitle: r("跨国对比", "Cross-country comparison", "国別比較"),
  compareYearAria: r("对比年份", "Comparison year", "比較する年"),
  noCompareRecords: r(
    "该年份无对比记录。",
    "No comparison records for that year.",
    "その年の比較記録はありません。",
  ),
  compareNoValueNote: r(
    "该年无值的国家显示 —（不回退到相邻年份）。",
    "Countries without a value for that year show — (no fallback to adjacent years).",
    "その年に値のない国は — と表示されます（隣接年へのフォールバックはしません）。",
  ),

  // ── World Bank 可补充指标 ──
  wbIndicatorRenewableElectricity: r(
    "可再生发电占比",
    "Renewable electricity share",
    "再生可能エネルギー発電比率",
  ),
  wbIndicatorEnergyPerCapita: r("人均能源使用", "Energy use per capita", "一人当たりエネルギー使用量"),
  wbIndicatorRenewablesFinalEnergy: r(
    "可再生占最终能源消费",
    "Renewables in final energy consumption",
    "最終エネルギー消費に占める再生可能エネルギー比率",
  ),
  wbRequestFailed: r(
    "World Bank 请求失败，请稍后重试",
    "World Bank request failed; please retry later.",
    "World Bank の取得に失敗しました。しばらくしてから再試行してください。",
  ),
  wbNoRecords: r(
    "该指标暂无可用记录。",
    "No records available for this indicator.",
    "この指標に利用可能な記録はありません。",
  ),
  wbMeta: r(
    "{{name}}（单位：{{unit}}，各行为最近可得年份）",
    "{{name}} (unit: {{unit}}; each row is the latest available year)",
    "{{name}}（単位：{{unit}}、各行は最新の入手可能年）",
  ),
};

export const RENEWABLE_RESOURCE_SECTION_UI: Record<string, Trio> = {
  sectionTitle: r("可再生资源（点位评估）", "Renewable resources (site assessment)", "再生可能資源（地点評価）"),
  sectionNote: r("NASA POWER · Global Solar Atlas", "NASA POWER · Global Solar Atlas", "NASA POWER · Global Solar Atlas"),
  latitude: r("纬度", "Latitude", "緯度"),
  longitude: r("经度", "Longitude", "経度"),
  query: r("查询", "Query", "照会"),
  querying: r("查询中…", "Querying…", "照会中…"),
  invalidLatLon: r(
    "请填写有效的纬度与经度（数字）。",
    "Enter a valid latitude and longitude (numbers).",
    "有効な緯度と経度（数値）を入力してください。",
  ),
  latLonRange: r(
    "纬度需在 -90..90、经度需在 -180..180 之间。",
    "Latitude must be within -90..90 and longitude within -180..180.",
    "緯度は -90〜90、経度は -180〜180 の範囲で指定してください。",
  ),
  serviceUnavailable: r(
    "可再生资源服务不可用",
    "Renewable resource service unavailable",
    "再生可能資源サービスを利用できません",
  ),
  bothSourcesUnavailable: r(
    "NASA POWER 与 Global Solar Atlas 均不可用",
    "Neither NASA POWER nor Global Solar Atlas is available",
    "NASA POWER と Global Solar Atlas のいずれも利用できません",
  ),
  powerError: r("NASA POWER：{{error}}", "NASA POWER: {{error}}", "NASA POWER：{{error}}"),
  solarAtlasError: r(
    "Global Solar Atlas：{{error}}",
    "Global Solar Atlas: {{error}}",
    "Global Solar Atlas：{{error}}",
  ),
  noNumbersPolicy: r(
    "两个信源都取不到数时不渲染任何数值，避免被读成「该地资源为 0」。",
    "When neither source returns data, no values are rendered, so the site is not misread as having zero resource.",
    "どちらの情報源も値を返さない場合、数値は一切表示しません（「この地点の資源は 0」と誤読されないため）。",
  ),
  nasaHeading: r(
    "NASA POWER · 20 年气候态（2001–2020）",
    "NASA POWER · 20-year climatology (2001–2020)",
    "NASA POWER · 20 年平均の気候値（2001–2020）",
  ),
  solarHeading: r(
    "Global Solar Atlas · Solargis 长期平均",
    "Global Solar Atlas · Solargis long-term average",
    "Global Solar Atlas · Solargis の長期平均",
  ),
  nasaUnavailable: r(
    "NASA POWER 不可用：{{error}}",
    "NASA POWER unavailable: {{error}}",
    "NASA POWER を利用できません：{{error}}",
  ),
  solarUnavailable: r(
    "Global Solar Atlas 不可用：{{error}}",
    "Global Solar Atlas unavailable: {{error}}",
    "Global Solar Atlas を利用できません：{{error}}",
  ),
  upstreamNoData: r("上游未返回数据", "Upstream returned no data", "上流からデータが返されていません"),
  modelValueFootnote: r(
    "NASA POWER（MERRA-2 等再分析）与 Global Solar Atlas（Solargis 模型）给出的都是模型/再分析推算值，不是现场实测，也不代表某一年的具体天气。",
    "Values from NASA POWER (MERRA-2 and other reanalyses) and Global Solar Atlas (the Solargis model) are modelled or reanalysis-derived estimates, not on-site measurements, and do not describe the weather of any particular year.",
    "NASA POWER（MERRA-2 などの再解析）と Global Solar Atlas（Solargis モデル）が示す値は、いずれもモデル・再解析による推定値であり、現地での実測値ではなく、特定の年の実際の天候を表すものでもありません。",
  ),
  siteElevation: r("站点海拔", "Site elevation", "地点の標高"),
  climatePeriod: r("气候态时段：{{period}}", "Climatology period: {{period}}", "気候値の期間：{{period}}"),
  validPeriod: r("有效期：{{period}}", "Valid period: {{period}}", "有効期間：{{period}}"),
  updated: r("更新：{{updated}}", "Updated: {{updated}}", "更新：{{updated}}"),
  sourceTag: r("来源：{{sources}}", "Source: {{sources}}", "出典：{{sources}}"),

  // NASA POWER 字段（后端未给 label 时的兜底译名，键名后缀与 API 参数一致）
  nasaField_ALLSKY_SFC_SW_DWN: r("水平面总辐照", "Global horizontal irradiance", "水平面全天日射量"),
  nasaField_ALLSKY_SFC_SW_DNI: r("直接法向辐照", "Direct normal irradiance", "法線面直達日射量"),
  nasaField_ALLSKY_SFC_SW_DIFF: r("散射辐照", "Diffuse horizontal irradiance", "水平面散乱日射量"),
  nasaField_CLRSKY_SFC_SW_DWN: r("晴空辐照", "Clear-sky horizontal irradiance", "快晴時の水平面日射量"),
  nasaField_WS10M: r("10 米风速", "Wind speed at 10 m", "地上10mの風速"),
  nasaField_WS50M: r("50 米风速", "Wind speed at 50 m", "地上50mの風速"),
  nasaField_WD50M: r("50 米风向", "Wind direction at 50 m", "地上50mの風向"),
  nasaField_T2M: r("2 米气温", "Air temperature at 2 m", "地上2mの気温"),

  // Global Solar Atlas 字段
  solarField_PVOUT_csi: r("光伏发电量(晶体硅)", "PV output (crystalline silicon)", "太陽光発電量（結晶シリコン）"),
  solarField_GHI: r("水平面总辐照", "Global horizontal irradiance", "水平面全天日射量"),
  solarField_DNI: r("直接法向辐照", "Direct normal irradiance", "法線面直達日射量"),
  solarField_DIF: r("散射辐照", "Diffuse horizontal irradiance", "水平面散乱日射量"),
  solarField_GTI_opta: r("最佳倾角面辐照", "Irradiance on the optimal-tilt plane", "最適傾斜面の日射量"),
  solarField_OPTA: r("最佳倾角", "Optimal tilt angle", "最適傾斜角"),
  solarField_TEMP: r("年均气温", "Annual mean temperature", "年平均気温"),
  solarField_ELE: r("海拔", "Elevation", "標高"),
};

/**
 * NASA POWER 请求字段（键即 API 参数，标签走 `nasaField_<键>`；后端返回 label 时以数据为准）。
 * 顺序即界面顺序；放在这里是为了让目录与字段清单一起演进，测试可逐键校验。
 */
export const NASA_POWER_FIELD_IDS = [
  "ALLSKY_SFC_SW_DWN",
  "ALLSKY_SFC_SW_DNI",
  "ALLSKY_SFC_SW_DIFF",
  "CLRSKY_SFC_SW_DWN",
  "WS10M",
  "WS50M",
  "WD50M",
  "T2M",
] as const;

/** Global Solar Atlas 字段（标签走 `solarField_<键>`），顺序即界面顺序。 */
export const SOLAR_ATLAS_FIELD_IDS = [
  "PVOUT_csi",
  "GHI",
  "DNI",
  "DIF",
  "GTI_opta",
  "OPTA",
  "TEMP",
  "ELE",
] as const;
