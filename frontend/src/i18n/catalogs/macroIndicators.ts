import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MACRO_INDICATOR_TEXT: Record<string, { label: Trio; unit: Trio; description: Trio }> = {
  gdp: { label: r("经济规模 · GDP", "GDP", "国内総生産（GDP）"), unit: r("美元", "USD", "米ドル"), description: r("现价美元，年度统计", "Current US dollars, annual data.", "名目米ドルの年次データ。") },
  gdp_per_capita: { label: r("人均 GDP", "GDP per capita", "一人当たり GDP"), unit: r("USD/人", "USD/person", "米ドル／人"), description: r("现价美元，世界银行直接发布", "World Bank, in current US dollars.", "世界銀行が公表する名目米ドルの値。") },
  growth: { label: r("GDP 增速", "GDP growth", "GDP 成長率"), unit: r("%", "%", "%"), description: r("年度实际增长率", "Annual real growth rate.", "年次実質成長率。") },
  population: { label: r("人口规模", "Population", "人口"), unit: r("人", "people", "人"), description: r("年度人口统计", "Annual population counts.", "年次人口統計。") },
  birth_rate: { label: r("粗出生率", "Crude birth rate", "粗出生率"), unit: r("‰", "‰", "‰"), description: r("每年每千名人口的活产数", "Annual live births per 1,000 people.", "人口 1,000 人当たりの年間出生数。") },
  death_rate: { label: r("粗死亡率", "Crude death rate", "粗死亡率"), unit: r("‰", "‰", "‰"), description: r("每年每千名人口的死亡数", "Annual deaths per 1,000 people.", "人口 1,000 人当たりの年間死亡数。") },
  births: { label: r("年度出生人数（估算）", "Estimated annual births", "年間出生数（推計）"), unit: r("人", "people", "人"), description: r("同年粗出生率 × 年中人口 ÷ 1000", "Crude birth rate × midyear population ÷ 1,000 in the same year.", "同年の粗出生率 × 年央人口 ÷ 1,000。") },
  deaths: { label: r("年度死亡人数（估算）", "Estimated annual deaths", "年間死亡数（推計）"), unit: r("人", "people", "人"), description: r("同年粗死亡率 × 年中人口 ÷ 1000", "Crude death rate × midyear population ÷ 1,000 in the same year.", "同年の粗死亡率 × 年央人口 ÷ 1,000。") },
  air_passengers: { label: r("航空载客量", "Air passengers carried", "航空旅客数"), unit: r("人次", "passengers", "人"), description: r("按注册承运人归属", "Assigned to the country of carrier registration.", "航空会社の登録国別に集計。") },
  air_departures: { label: r("航空起飞次数", "Air carrier departures", "航空便の出発回数"), unit: r("架次", "departures", "回"), description: r("按注册承运人归属", "Assigned to the country of carrier registration.", "航空会社の登録国別に集計。") },
  air_freight: { label: r("航空货运周转量", "Air freight volume", "航空貨物輸送量"), unit: r("百万吨公里", "million tonne-km", "百万トンキロ"), description: r("货物重量乘运输距离", "Cargo weight multiplied by distance traveled.", "貨物の重量と輸送距離の積。") },
  rail_freight: { label: r("铁路货运周转量", "Rail freight volume", "鉄道貨物輸送量"), unit: r("百万吨公里", "million tonne-km", "百万トンキロ"), description: r("国家年度统计；全球总量暂不提供", "Annual national data. Global totals are unavailable.", "国別の年次統計。世界合計はありません。") },
  rail_passengers: { label: r("铁路客运周转量", "Rail passenger volume", "鉄道旅客輸送量"), unit: r("百万人公里", "million passenger-km", "百万人キロ"), description: r("客运周转量，不是人数；需选择国家", "Passenger-kilometers. Select a country to see data.", "旅客キロ。表示するには国を選択してください。") },
  rail_length: { label: r("铁路线路长度", "Rail route length", "鉄道路線延長"), unit: r("公里", "km", "km"), description: r("运营线路长度；需选择国家", "Length of operating routes. Select a country to see data.", "営業路線の延長。表示するには国を選択してください。") },
  container_teu: { label: r("集装箱港口运输量", "Port container traffic", "港湾コンテナ取扱量"), unit: r("TEU", "TEU", "TEU"), description: r("箱量，不是货物重量", "Container volume expressed in TEU.", "TEU で表したコンテナ取扱量。") },
  renewables: { label: r("可再生电力占比", "Renewables share of electricity", "再生可能電力の比率"), unit: r("%", "%", "%"), description: r("包括水电，非全部低碳电力", "Includes hydroelectricity. Covers renewable sources.", "水力発電を含む再生可能電源の割合。") },
  life_expectancy: { label: r("出生时预期寿命", "Life expectancy at birth", "出生時平均余命"), unit: r("岁", "years", "歳"), description: r("官方直接序列", "Official published series.", "公表された公式統計。") },
  water_basic: { label: r("至少基本饮用水服务人口占比", "Population with at least basic drinking water services", "基本的な飲料水サービスを利用できる人口比率"), unit: r("%", "%", "%"), description: r("官方直接序列", "Official published series.", "公表された公式統計。") },
  sanitation_basic: { label: r("至少基本环境卫生服务人口占比", "Population with at least basic sanitation services", "基本的な衛生サービスを利用できる人口比率"), unit: r("%", "%", "%"), description: r("官方直接序列", "Official published series.", "公表された公式統計。") },
  poverty_3usd: { label: r("贫困发生率（日均 $3.00，2021 PPP）", "Poverty rate ($3.00/day, 2021 PPP)", "貧困率（1 日 3.00 米ドル、2021 年 PPP）"), unit: r("%", "%", "%"), description: r("2021 PPP、每天 3.00 美元；基于住户调查，年份不连续", "Household surveys using the 2021 PPP threshold. Coverage years vary.", "2021 年 PPP の基準を用いた家計調査。対象年は異なります。") },
  gini: { label: r("基尼系数", "Gini index", "ジニ係数"), unit: r("指数(0–100)", "index (0–100)", "指数（0～100）"), description: r("基于住户调查；异年最新值不当同年排名", "Household survey estimates. Compare values from the same year.", "家計調査に基づく推計。同年の値を比較してください。") },
  primary_completion: { label: r("初等教育完成率", "Primary education completion rate", "初等教育修了率"), unit: r("%", "%", "%"), description: r("官方直接序列，不是在校率", "Official completion figures.", "初等教育の修了に関する公式統計。") },
};
