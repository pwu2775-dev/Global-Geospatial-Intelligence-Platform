import { textOf, type Trio } from "../catalog";
import { currentLanguage } from "../store";
import type { Language } from "../types";
import { countryName } from "./countryNames";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MACRO_NOTE: Record<string, Trio> = {
  snapshotOk: r("年度数据；各指标发布时间可能不同。", "Annual data; publication timing may differ by indicator.", "年次データです。指標により公表時期が異なります。"),
  snapshotMissing: r("世界银行暂无该期间数据；缺失不代表零。", "The World Bank has no data for that period; missing does not mean zero.", "指定期間の世界銀行データがありません。欠損はゼロを意味しません。"),
  snapshotFailed: r("世界银行请求失败或超时，请稍后重试。", "The World Bank request failed or timed out. Please try again later.", "世界銀行へのリクエストが失敗するかタイムアウトしました。しばらくしてから再試行してください。"),
  compareExact: r("仅比较指定年份，不用其他年份填补缺失；全球为来源汇总值。", "Comparing only the specified year; missing values are not filled from other years. World values are source-provided aggregates.", "指定された年のみを比較し、他の年で欠損を補いません。世界値は提供元の集計値です。"),
  compareCommon: r("使用所有所选经济体都有有效数据的最新共同年份；全球为来源汇总值。", "Using the latest common year with valid data for every selected economy; world values are source-provided aggregates.", "すべての選択経済で有効なデータがある最新の共通年を使用。世界値は提供元の集計値です。"),
  compareNoCommon: r("所选经济体没有共同的有效报告年份；不展示跨年份排名。", "The selected economies have no common reporting year with valid data; cross-year rankings are not shown.", "選択された経済に有効なデータを持つ共通の報告年がありません。年をまたぐ順位は表示しません。"),
  compareFailed: r("部分经济体请求失败或暂无有效数据，无法确定共同报告期；不展示跨年份排名。", "Some economies failed to respond or have no valid data, so a common reporting period cannot be determined; cross-year rankings are not shown.", "一部の経済で取得失敗または有効なデータがないため、共通の報告期を特定できません。年をまたぐ順位は表示しません。"),
};

export const MACRO_DESCRIPTION: Record<string, Trio> = {
  gdp: r("国内生产总值，现价美元；未作通胀调整。", "Gross domestic product in current US dollars; not adjusted for inflation.", "国内総生産、名目米ドル。インフレ調整はしていません。"),
  gdp_per_capita: r("世界银行直接发布的人均 GDP，现价美元；不是工资或居民可支配收入。", "World Bank GDP per capita in current US dollars; not wages or household disposable income.", "世界銀行が直接公表する一人当たり GDP、名目米ドル。賃金や世帯の可処分所得ではありません。"),
  growth: r("按不变价计算的年度 GDP 增长率。", "Annual GDP growth rate at constant prices.", "不変価格で計算した年次の GDP 成長率。"),
  population: r("年中总人口估计。", "Mid-year total population estimate.", "年中の総人口推計。"),
  birth_rate: r("每年每千名人口的活产数；不是总和生育率。", "Live births per 1,000 people per year; not the total fertility rate.", "年間 1,000 人あたりの出生数。合計特殊出生率ではありません。"),
  death_rate: r("每年每千名人口的死亡数；不是年龄标准化死亡率。", "Deaths per 1,000 people per year; not the age-standardized death rate.", "年間 1,000 人あたりの死亡数。年齢標準化死亡率ではありません。"),
  births: r("估算：同年粗出生率 × 年中人口 ÷ 1000；不是直接登记人数。", "Estimated as crude birth rate × mid-year population ÷ 1,000; not directly registered births.", "粗出生率 × 年中人口 ÷ 1,000 による推計値。直接登録された出生数ではありません。"),
  deaths: r("估算：同年粗死亡率 × 年中人口 ÷ 1000；不是直接登记人数。", "Estimated as crude death rate × mid-year population ÷ 1,000; not directly registered deaths.", "粗死亡率 × 年中人口 ÷ 1,000 による推計値。直接登録された死亡数ではありません。"),
  air_passengers: r("注册于该经济体的航空公司承运旅客人次，并非机场客流。", "Passengers carried by airlines registered in the economy; not airport passenger traffic.", "当該経済に登録された航空会社が運んだ旅客数。空港の旅客数ではありません。"),
  air_departures: r("注册于该经济体的承运人起飞次数，不是境内机场航班数。", "Departures by carriers registered in the economy; not flights from domestic airports.", "当該経済に登録された輸送者の出発回数。国内空港の発着便数ではありません。"),
  air_freight: r("货物重量乘运输距离，不是货物吨数。", "Freight weight multiplied by distance transported; not freight tonnage.", "貨物重量に輸送距離を乗じた値。貨物トン数ではありません。"),
  rail_freight: r("铁路货物重量乘运输距离；国家年度统计有滞后。全球聚合不是可靠总量，需选择国家。", "Rail freight weight multiplied by distance; national annual statistics lag. The global aggregate is not a reliable total; select countries instead.", "鉄道貨物重量に輸送距離を乗じた値。国別年次統計には遅れがあります。世界集計は信頼できる合計ではないため、国を選択してください。"),
  rail_passengers: r("铁路旅客人数乘运输距离，不是客运人次；全球总量暂不提供，需选择国家。", "Rail passengers multiplied by distance; not passenger trips. No global total is provided; select countries instead.", "鉄道旅客数に輸送距離を乗じた値。旅客数そのものではありません。世界合計は現在提供していないため、国を選択してください。"),
  rail_length: r("运营铁路线路长度，不是多线轨道长度之和；全球总量暂不提供，需选择国家。", "Length of operating rail routes, not the sum of multiple tracks; no global total is provided, so select countries.", "営業中の鉄道路線延長。複数の軌道延長の合計ではありません。世界合計は現在提供していないため、国を選択してください。"),
  road_length: r("公路网总长度；各国口径与统计时点不一，缺失不代表零。全球总量暂不提供，需选择国家。", "Total road-network length; definitions and reference years vary by country, and missing values are not zero. No global total is provided; select countries instead.", "道路網の総延長。各国で定義と統計時点が異なり、欠損はゼロを意味しません。世界合計は現在提供していないため、国を選択してください。"),
  road_paved_pct: r("铺装路面占公路总里程的比例；报告期各国不同步，缺失不代表零。", "Share of the road network that is paved; reporting years vary by country, and missing values are not zero.", "道路総延長に占める舗装路の割合。報告年は国により異なり、欠損はゼロを意味しません。"),
  road_freight: r("公路货物重量乘运输距离，不是货物吨数；国家年度统计有滞后，需选择国家。", "Road freight weight multiplied by distance; not freight tonnage. National annual statistics lag; select countries instead.", "道路貨物重量に輸送距離を乗じた値。貨物トン数ではありません。国別年次統計には遅れがあるため、国を選択してください。"),
  road_density: r("每百平方公里国土面积的公路里程，衡量路网疏密；领土面积口径以 WDI 为准。", "Road length per 100 km² of land area, indicating network density; land-area definitions follow the WDI.", "国土面積 100 km² あたりの道路延長。路網の密度を示す指標です。領土面積の定義は WDI に準拠します。"),
  container_teu: r("港口集装箱吞吐量，标准二十英尺箱单位。", "Port container throughput in twenty-foot equivalent units.", "港湾のコンテナ取扱量。20 フィート標準コンテナ換算です。"),
  renewables: r("可再生能源发电量占总发电量的比例。", "Share of total electricity generation from renewable sources.", "総発電量に占める再生可能エネルギー由来の発電量の割合。"),
  poverty_3usd: r("世界银行贫困线口径为 2021 PPP、每天 3.00 美元；基于住户调查，覆盖年份不连续，缺失不代表零。", "World Bank poverty line: 2021 PPP, US$3.00 per day; based on household surveys, with non-contiguous coverage. Missing values are not zero.", "世界銀行の貧困線は 2021 PPP、1 日 3.00 米ドル。世帯調査に基づき、対象年は連続していません。欠損はゼロを意味しません。"),
  gini: r("基于住户调查；异年最新值不可当同年排名。指数 0–100，数值越大越不平等，覆盖年份不连续。", "Based on household surveys; latest values from different years must not be compared as same-year rankings. Index 0–100, higher means greater inequality; coverage years are non-contiguous.", "世帯調査に基づきます。異なる年の最新値を同年順位として比較してはいけません。指数は 0～100 で、高いほど不平等度が大きくなります。対象年は連続していません。"),
  life_expectancy: r("出生时预期寿命，官方直接序列。", "Life expectancy at birth, direct official series.", "出生時の平均余命、公式の直接系列。"),
  water_basic: r("至少享有基本饮用水服务的人口占比，官方直接序列。", "Share of the population with at least basic drinking-water services, direct official series.", "少なくとも基本的な飲料水サービスを利用できる人口の割合。公式の直接系列。"),
  sanitation_basic: r("至少享有基本环境卫生服务的人口占比，官方直接序列。", "Share of the population with at least basic sanitation services, direct official series.", "少なくとも基本的な衛生サービスを利用できる人口の割合。公式の直接系列。"),
  primary_completion: r("初等教育完成率，官方直接序列；不是在校率或升学率。", "Primary education completion rate, direct official series; not an enrollment or progression rate.", "初等教育修了率、公式の直接系列。在学率や進学率ではありません。"),
  edu_exp_pct: r("公共教育经常性与资本支出占 GDP 比例（UIS）；多数国家 1–2 年一报，缺失不代表零。", "Public education recurrent and capital expenditure as a share of GDP (UIS); most countries report every 1–2 years, and missing values are not zero.", "公共教育の経常支出と資本支出の GDP 比（UIS）。多くの国は 1～2 年ごとに報告し、欠損はゼロを意味しません。"),
  literacy_adult: r("15 岁以上人口识字比例；基于自报调查与普查，年份稀疏，缺失不代表零。", "Literacy rate among people aged 15 and over; based on self-reported surveys and censuses, with sparse years. Missing values are not zero.", "15 歳以上の人口の識字率。自己申告調査と国勢調査に基づき、対象年はまばらです。欠損はゼロを意味しません。"),
  enroll_primary: r("小学在读总人数（含超龄）除以官方学龄人口；可超 100%。", "Total primary-school enrollment, including over-age students, divided by the official school-age population; may exceed 100%.", "小学校の在学者総数（年齢超過者を含む）を公式の学齢人口で除した値。100% を超える場合があります。"),
  enroll_secondary: r("中学毛入学率，含超龄在读；可超 100%。", "Gross secondary-school enrollment ratio, including over-age students; may exceed 100%.", "中等学校の総就学率。年齢超過者を含み、100% を超える場合があります。"),
  enroll_tertiary: r("高等教育在读人数除以对应学龄组人口；可超 100%。", "Tertiary enrollment divided by the corresponding school-age group population; may exceed 100%.", "高等教育の在学者数を該当する学齢人口で除した値。100% を超える場合があります。"),
  pupil_teacher: r("小学在校生除以任课教师数；方向：越低越好，不代表教学质量本身。", "Primary-school students per teacher; lower is better, but this does not by itself indicate teaching quality.", "小学校の児童数を担任教員数で除した値。低いほど良いとされますが、教育の質そのものを示すものではありません。"),
  out_of_school_primary: r("未入学或中途辍学的小学学龄儿童占比；方向：越低越好。", "Share of primary-school-age children who are out of school or have dropped out; lower is better.", "初等教育の学齢児童のうち、未就学または中途退学の割合。低いほど良いとされます。"),
  secondary_completion: r("初中教育最后一年龄组的完成率；调查与行政口径混合。", "Completion rate for the final age group of lower-secondary education; mixes survey and administrative definitions.", "中等教育の最終年齢層の修了率。調査と行政記録の定義が混在しています。"),
  physicians: r("每千名人口的医生数；多数国家 1–4 年一报，缺失不代表零。", "Physicians per 1,000 people; most countries report every 1–4 years, and missing values are not zero.", "1,000 人あたりの医師数。多くの国は 1～4 年ごとに報告し、欠損はゼロを意味しません。"),
  nurses_midwives: r("每千名人口的护理与助产人员数；报告期各国不同步。", "Nursing and midwifery personnel per 1,000 people; reporting years vary by country.", "1,000 人あたりの看護師・助産師数。報告年は国により異なります。"),
  hospital_beds: r("每千人口医院床位数；覆盖年份不连续，缺失不是零。", "Hospital beds per 1,000 people; coverage years are non-contiguous, and missing does not mean zero.", "1,000 人あたりの病院床数。対象年は連続しておらず、欠損はゼロを意味しません。"),
  health_exp_pct: r("公共与私人卫生支出合计占 GDP 比例（现价）。", "Combined public and private health expenditure as a share of GDP (current prices).", "公共・民間の医療支出合計の GDP 比（名目価格）。"),
  health_exp_pc: r("人均卫生总支出，现价美元；未作购买力平价调整。", "Total health expenditure per capita in current US dollars; not adjusted for purchasing power parity.", "一人当たり医療総支出、名目米ドル。購買力平価調整はしていません。"),
  oop_exp_pct: r("居民直接自付的卫生支出占比；数值越高通常代表保障越弱（方向：越低越好）。", "Share of health expenditure paid directly out of pocket; higher values usually indicate weaker protection (lower is better).", "世帯が直接負担する医療支出の割合。高いほど保障が弱いことを通常示します（低いほど良い）。"),
  uhc_index: r("WHO 服务覆盖综合指数，0–100；越高越好。", "WHO universal health coverage service coverage index, 0–100; higher is better.", "WHO のサービスカバレッジ総合指数、0～100。高いほど良いとされます。"),
  immun_dpt: r("12–23 月龄儿童接种三剂百白破疫苗的比例。", "Share of children aged 12–23 months who received three doses of the diphtheria, tetanus and pertussis vaccine.", "12～23 か月の児童がジフテリア・破傷風・百日咳ワクチンを 3 回接種した割合。"),
  immun_measles: r("12–23 月龄儿童接种至少一剂含麻疹成分疫苗的比例。", "Share of children aged 12–23 months who received at least one dose of a measles-containing vaccine.", "12～23 か月の児童が麻疹含有ワクチンを少なくとも 1 回接種した割合。"),
  child_mortality: r("每千名活产儿中五岁前死亡的概率（SH.DYN.MORT）；方向：越低越好。SH.DTH.MORT 是死亡人数，不是率。", "Probability of dying before age five per 1,000 live births (SH.DYN.MORT); lower is better. SH.DTH.MORT is a death count, not a rate.", "1,000 出生あたりの 5 歳未満死亡確率（SH.DYN.MORT）。低いほど良いとされます。SH.DTH.MORT は死亡人数であり、率ではありません。"),
  internet_users: r("过去 12 个月内使用过互联网的人口比例（ITU 口径，经 WDI 转发）。", "Share of the population that used the internet within the past 12 months (ITU definition, republished in the WDI).", "過去 12 か月以内にインターネットを利用した人口の割合（ITU 定義、WDI 経由）。"),
  mobile_subs: r("每百人移动蜂窝签约数；多卡用户可使数值超过 100。", "Mobile cellular subscriptions per 100 people; multiple SIM cards can push the value above 100.", "100 人あたりの移動通信契約数。複数 SIM により 100 を超える場合があります。"),
  broadband: r("每百人固定宽带签约数（ITU 口径）。", "Fixed broadband subscriptions per 100 people (ITU definition).", "100 人あたりの固定ブロードバンド契約数（ITU 定義）。"),
  rnd_pct: r("研究与试验发展经费占 GDP 比例；多数国家 1–2 年一报，缺失不代表零。", "Research and experimental development expenditure as a share of GDP; most countries report every 1–2 years, and missing values are not zero.", "研究開発費の GDP 比。多くの国は 1～2 年ごとに報告し、欠損はゼロを意味しません。"),
  patents: r("本国居民向本国/境外专利机构提交的申请量；受理口径，不是授权量。", "Patent applications filed by residents with domestic or foreign patent offices; applications received, not grants.", "自国居住者が国内・国外の特許庁に提出した出願件数。受理件数であり、特許件数ではありません。"),
  hightech_export: r("高科技制造业产品出口额，现价美元；行业清单按 WDI 定义。", "Exports of high-technology manufacturing products in current US dollars; industry list follows the WDI definition.", "ハイテク製造業製品の輸出額、名目米ドル。業種一覧は WDI の定義に準拠します。"),
  ict_imports: r("信息与通信技术货物进口占总货物进口的比例。", "Information and communications technology goods imports as a share of total goods imports.", "情報通信技術財の輸入が総輸入に占める割合。"),
  ict_exports: r("信息与通信技术货物出口占总货物出口的比例。", "Information and communications technology goods exports as a share of total goods exports.", "情報通信技術財の輸出が総輸出に占める割合。"),
};

export function macroNote(
  lang: Language = currentLanguage(),
  id?: string,
  fallback = "",
): string {
  if (!id) return fallback;
  return textOf(lang, MACRO_NOTE[id], "p7Macro", id, fallback);
}

export function macroDescription(
  lang: Language = currentLanguage(),
  id?: string,
  fallback = "",
): string {
  if (!id) return fallback;
  return textOf(lang, MACRO_DESCRIPTION[id], "p7Macro", id, fallback);
}

export interface MacroMetricTarget {
  note?: string | null;
  note_id?: string;
  description?: string | null;
  description_id?: string;
}

export interface MacroCompareTarget extends MacroMetricTarget {
  rows?: (MacroMetricTarget & Record<string, unknown>)[];
}

export interface MacroCatalogItemTarget {
  id?: string;
  description?: string | null;
  description_id?: string;
}

function localizeMetric<T extends MacroMetricTarget>(item: T, lang: Language): T {
  let note = item.note;
  if (item.note_id) {
    const noteZh = macroNote("zh-CN", item.note_id, "");
    const descZh = item.description_id ? macroDescription("zh-CN", item.description_id, "") : "";
    const expectedZh = descZh ? `${noteZh} ${descZh}` : noteZh;
    note = item.note === expectedZh && descZh
      ? `${macroNote(lang, item.note_id, noteZh)} ${macroDescription(lang, item.description_id!, descZh)}`
      : macroNote(lang, item.note_id, item.note ?? "");
  }
  const description = item.description_id && item.description !== undefined
    ? macroDescription(lang, item.description_id, item.description ?? "")
    : item.description;
  return { ...item, note, description } as T;
}

export function localizeMacroSnapshot<T extends { metrics: Record<string, MacroMetricTarget> }>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...data,
    metrics: Object.fromEntries(
      Object.entries(data.metrics).map(([id, metric]) => [id, localizeMetric(metric, lang)]),
    ),
  } as T;
}

export function localizeMacroCompare<T extends MacroCompareTarget>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...localizeMetric(data, lang),
    rows: data.rows?.map((row) => {
      const r = localizeMetric(row, lang) as typeof row & { code?: string; name?: string };
      return lang !== "zh-CN" && typeof r.code === "string" && typeof r.name === "string"
        ? { ...r, name: countryName(r.code, lang) ?? r.name } : r;
    }),
  } as T;
}

export function localizeMacroSeries<T extends MacroMetricTarget>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return localizeMetric(data, lang);
}

export function localizeMacroCatalog<T extends { indicators: MacroCatalogItemTarget[] }>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...data,
    indicators: data.indicators.map((indicator) => ({
      ...indicator,
      description: indicator.description_id || indicator.id
        ? macroDescription(lang, indicator.description_id || indicator.id!, indicator.description ?? undefined)
        : indicator.description,
    })),
  } as T;
}
