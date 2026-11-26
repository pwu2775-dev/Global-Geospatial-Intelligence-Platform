/**
 * 全球电网图层（PowerGridLayer）弹窗三语目录：zh-CN 基准 + en + ja。
 *
 * 弹窗是拼进 sharedPopup 的 HTML 字符串，点击时才取值，因此在组件渲染期用
 * useCatalog(POWER_GRID_TEXT, "powerGridLayer") 得到 tx，点击处理器读 ref 里的最新值；
 * 模块顶层不执行任何翻译调用。数值走 Intl（formatNumber），单位符号保留 kV / Hz / MW。
 * 图层名（输电/变电站/电厂）走 id → 译名映射（i18n/layerNames + LAYER_ZH），不在这里重复。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const POWER_GRID_TEXT: Record<string, Trio> = {
  // ── 数据来源注记（MapLibre attribution，随语言取词）──
  attribution: r(
    "电力数据 © OpenStreetMap 贡献者 (ODbL) · 渲染 OpenInfraMap (CC-BY)",
    "Power data © OpenStreetMap contributors (ODbL) · rendered by OpenInfraMap (CC-BY)",
    "電力データ © OpenStreetMap 貢献者 (ODbL) · 描画 OpenInfraMap (CC-BY)",
  ),

  // ── 弹窗标题兜底 ──
  powerFacility: r("电力设施", "Power facility", "電力施設"),
  unnamed: r("未命名", "Unnamed", "名称なし"),

  // ── 字段名 ──
  rowFacility: r("设施", "Facility", "施設"),
  voltage: r("电压", "Voltage", "電圧"),
  frequency: r("频率", "Frequency", "周波数"),
  hvdc: r("直流(HVDC)", "DC (HVDC)", "直流（HVDC）"),
  ref: r("编号", "Ref", "ID"),
  type: r("类型", "Type", "種類"),
  fuelType: r("燃料/类型", "Fuel / type", "燃料・種類"),
  capacity: r("装机容量", "Installed capacity", "設備容量"),

  // ── 单位（数值由 Intl 格式化后插值）──
  kilovoltUnit: r("{{v}} kV", "{{v}} kV", "{{v}} kV"),
  hertzUnit: r("{{v}} Hz", "{{v}} Hz", "{{v}} Hz"),
  megawattUnit: r("{{v}} MW", "{{v}} MW", "{{v}} MW"),

  // ── 燃料取值 ──
  fuelCoal: r("燃煤", "Coal", "石炭"),
  fuelGas: r("燃气", "Gas", "ガス"),
  fuelOil: r("燃油", "Oil", "石油"),
  fuelDiesel: r("柴油", "Diesel", "ディーゼル"),
  fuelNuclear: r("核能", "Nuclear", "原子力"),
  fuelHydro: r("水力", "Hydro", "水力"),
  fuelSolar: r("光伏", "Solar", "太陽光"),
  fuelWind: r("风力", "Wind", "風力"),
  fuelBiomass: r("生物质", "Biomass", "バイオマス"),
  fuelWaste: r("垃圾发电", "Waste-to-energy", "廃棄物発電"),
  fuelGeothermal: r("地热", "Geothermal", "地熱"),
  fuelBattery: r("储能电池", "Battery storage", "蓄電池"),
  fuelTidal: r("潮汐", "Tidal", "潮汐"),
  fuelWave: r("波浪", "Wave", "波力"),
};

/** 瓦片里的 source 取值 → 目录键。未收录的取值原样显示（后端原始数据）。 */
export const POWER_FUEL_KEY: Record<string, string> = {
  coal: "fuelCoal",
  gas: "fuelGas",
  oil: "fuelOil",
  diesel: "fuelDiesel",
  nuclear: "fuelNuclear",
  hydro: "fuelHydro",
  solar: "fuelSolar",
  wind: "fuelWind",
  biomass: "fuelBiomass",
  waste: "fuelWaste",
  geothermal: "fuelGeothermal",
  battery: "fuelBattery",
  tidal: "fuelTidal",
  wave: "fuelWave",
};

/** 弹窗标题对应的图层 id：名称走 id → 译名映射（zh 取 LAYER_ZH）。 */
export const POWER_TITLE_LAYER = {
  line: "energy-grid-lines",
  substation: "energy-grid-substations",
  plant: "energy-grid-plants",
} as const;
