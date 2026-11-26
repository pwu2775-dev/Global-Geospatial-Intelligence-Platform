/**
 * OpenInfraMap 扩展基础设施图层（InfraExtraLayers：油气管道 / 通信网络 / 供水管网）
 * 弹窗三语目录：zh-CN 基准 + en + ja。
 *
 * 弹窗在点击时才拼装，因此取词发生在渲染期：组件 useCatalog 拿 tx，点击处理器读 ref；
 * 模块顶层零翻译调用。OSM 原始属性值（name / operator / 未收录的取值）一律原样显示。
 * 类别按被点中的图层 id 映射到目录键（PICK_CAT → INFRA_CAT_KEY）。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const INFRA_EXTRA_TEXT: Record<string, Trio> = {
  // ── 类别（按可点击图层 id）──
  catPetroPipe: r("油气管道", "Oil & gas pipelines", "石油・ガスパイプライン"),
  catPetroWell: r("油井/油气设施", "Oil wells / hydrocarbon facilities", "油井・石油ガス施設"),
  catTelLine: r("通信线路", "Telecom lines", "通信回線"),
  catTelFacility: r("通信设施/数据中心", "Telecom facilities / data centres", "通信施設・データセンター"),
  catWaterLine: r("供水/排水管网", "Water supply / sewer networks", "給水・排水網"),
  catWaterReservoir: r("水库/水塘设施", "Reservoirs / ponds", "貯水池・池施設"),

  /** 类别缺失时的兜底（不会出现空标题）。 */
  infraFacility: r("基础设施", "Infrastructure", "インフラ施設"),

  // ── 字段名 ──
  rowCategory: r("类别", "Category", "種別"),
  rowOperator: r("运营方", "Operator", "運営者"),
  rowNameEn: r("名称(英文)", "Name (English)", "名称（英語）"),
  rowLocation: r("敷设方式", "Placement", "敷設方式"),
  rowSubstance: r("介质", "Substance", "物質"),
  rowType: r("类型", "Type", "種類"),
  rowUsage: r("用途", "Usage", "用途"),
  rowDiameter: r("口径", "Diameter", "口径"),

  // ── 敷设方式取值 ──
  locUnderground: r("地下", "Underground", "地下"),
  locUnderwater: r("水下", "Underwater", "水中"),
  locAboveGround: r("地面", "Above ground", "地上"),

  // ── 介质取值 ──
  subWater: r("水", "Water", "水"),
  subGas: r("燃气", "Gas", "ガス"),
  subOil: r("石油", "Oil", "石油"),
  subPetroleum: r("石油", "Petroleum", "石油"),
  subSewage: r("污水", "Sewage", "下水"),
  subHotWater: r("热水", "Hot water", "温水"),
  subSteam: r("蒸汽", "Steam", "蒸気"),

  // ── 类型取值 ──
  typeReservoir: r("水库/水塘", "Reservoir / pond", "貯水池・池"),
  typeExchange: r("电话交换局", "Telephone exchange", "電話交換局"),
  typePipeline: r("管道", "Pipeline", "管路"),
  typeTank: r("储罐", "Storage tank", "貯蔵タンク"),
  typeManhole: r("检修井", "Manhole", "マンホール"),
  typeValve: r("阀门", "Valve", "バルブ"),
  typeWell: r("井", "Well", "井戸"),

  // ── 用途取值 ──
  useTransmission: r("输送干线", "Transmission trunk", "基幹ライン"),
  useDistribution: r("配送网", "Distribution network", "配送網"),
  useSupply: r("供水", "Water supply", "給水"),
  useDischarge: r("排放", "Discharge", "放流"),
  useAbstraction: r("取水", "Abstraction", "取水"),

  // ── 空态与单位 ──
  emptyNote: r(
    "OSM 中该要素未标注更多属性（仅位置与类别）。",
    "This OSM feature carries no further attributes (position and category only).",
    "この OSM 地物には追加属性がありません（位置と種別のみ）。",
  ),
  millimeterUnit: r("{{v}} mm", "{{v}} mm", "{{v}} mm"),
};

/** 可点击图层 id → 类别目录键（原 PICK_CAT）。 */
export const INFRA_CAT_KEY: Record<string, string> = {
  "oim-petro-pipe": "catPetroPipe",
  "oim-petro-well": "catPetroWell",
  "oim-tel-line": "catTelLine",
  "oim-tel-dc": "catTelFacility",
  "oim-water-line": "catWaterLine",
  "oim-water-pt": "catWaterReservoir",
};

/** OSM location 取值 → 目录键（原 LOC_ZH）。未收录的取值原样显示。 */
export const INFRA_LOC_KEY: Record<string, string> = {
  underground: "locUnderground",
  underwater: "locUnderwater",
  above_ground: "locAboveGround",
};

/** OSM substance 取值 → 目录键（原 SUB_ZH）。 */
export const INFRA_SUB_KEY: Record<string, string> = {
  water: "subWater",
  gas: "subGas",
  oil: "subOil",
  petroleum: "subPetroleum",
  sewage: "subSewage",
  hot_water: "subHotWater",
  steam: "subSteam",
};

/** OSM type 取值 → 目录键（原 TYPE_ZH）。 */
export const INFRA_TYPE_KEY: Record<string, string> = {
  reservoir: "typeReservoir",
  exchange: "typeExchange",
  pipeline: "typePipeline",
  tank: "typeTank",
  manhole: "typeManhole",
  valve: "typeValve",
  well: "typeWell",
};

/** OSM usage 取值 → 目录键（原 USE_ZH）。 */
export const INFRA_USE_KEY: Record<string, string> = {
  transmission: "useTransmission",
  distribution: "useDistribution",
  supply: "useSupply",
  discharge: "useDischarge",
  abstraction: "useAbstraction",
};
