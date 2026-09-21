/**
 * 城市热环境分析——共享数据契约（后端输入 / 前端模型输出 / 情景参数）。
 * 设计见 docs/urban-thermal-analysis-design.md。
 *
 * 约定（全模块一致，改动前必须同步所有使用方）：
 *  - 格网行优先：idx = row * cols + col；row 0 = 最北，col 0 = 最西。
 *  - 风：u = 向东分量，v = 向北分量（m/s）。
 *  - 温度：°C；上升气流：cm/s（>0 上升）。
 *  - 每小时数组长度恒为 24（本地时间 0..23）。
 */

export const HOURS = 24;

export type SourceState = "ok" | "unavailable";
export type SourceKey = "landcover" | "osm" | "weather" | "sst" | "dem" | "coast";
export type ClassKey = "impervious" | "tree" | "grass_crop" | "bare" | "water";
export const CLASS_KEYS: ClassKey[] = ["impervious", "tree", "grass_crop", "bare", "water"];

export interface ThermalGrid {
  cols: number;
  rows: number;
  cell_m: number;
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
  /** [lon, lat] */
  center: [number, number];
}

/** 逐格因子，每项长度 cols*rows。比例类取值 0..1。 */
export interface ThermalFactors {
  impervious: number[];
  tree: number[];
  grass_crop: number[];
  bare: number[];
  water_sea: number[];
  water_lake: number[];
  water_river: number[];
  road_density: number[];
  industrial: number[];
  pop_index: number[];
  /** 到最近「大水体」的距离（km） */
  dist_water_km: number[];
  /** 指向最近大水体的方位（0=北，顺时针，度） */
  bearing_to_water_deg: number[];
  /** 0=无, 1=海, 2=湖 */
  water_kind_nearest: number[];
  /** 0/1：邻接宽河（≥100 m）的格 */
  river_corridor: number[];
  elev_m: number[];
}

export interface ThermalMeteo {
  /** 24 个本地时间 ISO 字符串 */
  time: string[];
  utc_offset_s: number;
  mode: "forecast" | "archive";
  temperature_2m: number[];
  humidity: number[];
  /** m/s */
  wind_speed: number[];
  /** 风的来向（气象惯例，度） */
  wind_dir: number[];
  /** W/m² */
  shortwave: number[];
  /** 0..1 */
  cloud: number[];
  /** 海温（°C，24 项）；无海或缺失为 null */
  sst: number[] | null;
  air_mean_24h: number;
  air_mean_72h: number;
}

/** 分析范围类型：circle = 中心点 + 半径（外接正方形格网）；rect/polygon = 用户手动选区。 */
export type AreaKind = "circle" | "rect" | "polygon";

/** 用户选定的手动分析范围。ring 为 [lng, lat] 环（rect 为 4 角，polygon 为顶点，均不必闭合）。 */
export interface AnalysisArea {
  kind: "rect" | "polygon";
  /** [west, south, east, north]；polygon 取其顶点包围盒 */
  bbox: [number, number, number, number];
  ring: [number, number][];
}

export interface ThermalInputs {
  grid: ThermalGrid;
  factors: ThermalFactors;
  meteo: ThermalMeteo;
  sources: Record<SourceKey, SourceState>;
  notes: string[];
  /**
   * 分析区域掩膜（长度 rows*cols，1 = 格心在用户选区内，0 = 在包围盒内但选区外）。
   * **不由后端返回**，由前端在 load() 后按多边形算出并附加；缺省（undefined）表示全部在内。
   * 语义：掩膜外的格不参与任何域统计（异常量中心化均值、平均海拔、类面积与类均值、
   * 热岛对比分组、最热/最冷格、环流指数），但物理场仍在整个包围盒上计算（梯度可看到相邻格），
   * 结果数组保持全长；图层不绘制掩膜外的格。
   */
  mask?: Uint8Array;
}

/** 假设情景参数；DEFAULT_SCENARIO 即基线（不改变任何输入）。 */
export interface ScenarioParams {
  /** −0.5..+0.5：每格 impervious 比例按该比例转给 tree（负值反向） */
  green_delta: number;
  /** −0.2..+0.2：硬化地表反照率变化 */
  albedo_delta: number;
  /** 0..2：人为热倍数 */
  anthro_mult: number;
  /** 0.25..3：风速倍数 */
  wind_mult: number;
  /** 0..2：水面比例倍数 */
  water_mult: number;
  /** −3..+3 °C：海温偏移 */
  sst_delta: number;
}

export const DEFAULT_SCENARIO: ScenarioParams = {
  green_delta: 0,
  albedo_delta: 0,
  anthro_mult: 1,
  wind_mult: 1,
  water_mult: 1,
  sst_delta: 0,
};

export interface CellExtreme { hour: number; cell: number; temp: number }

export interface ThermalResult {
  cols: number;
  rows: number;
  nCells: number;
  /** 区域平均气温（= Open-Meteo 真实值，24 项） */
  ta: number[];
  /** 24 × nCells 绝对温度 T = ta + anom */
  temp: Float32Array[];
  /** 24 × nCells 相对区域均值的异常量 T'（每小时逐格均值为 0） */
  anom: Float32Array[];
  /** 总风 = 环境风 + 局地环流 */
  windU: Float32Array[];
  windV: Float32Array[];
  /** 仅局地环流分量（温度梯度风 + 海陆风 + 坡风） */
  localU: Float32Array[];
  localV: Float32Array[];
  /** cm/s，>0 上升 */
  updraft: Float32Array[];
  /**
   * 因子贡献分解：各分量均已减去其域内均值，因此
   * surface + water + anthro + terrain === anom（逐格逐小时，浮点误差内）。
   */
  contrib: {
    surface: Float32Array[];
    water: Float32Array[];
    anthro: Float32Array[];
    terrain: Float32Array[];
  };
  /** 热岛强度（高硬化格均值 − 低硬化格均值）；任一类不存在则为 null */
  uhi: (number | null)[];
  circulation: {
    /** 局地环流风速域内均值（m/s） */
    meanSpeed: number[];
    /** 域内最大上升速度（cm/s） */
    maxUpdraft: number[];
  };
  /** 各地表类的 T' 面积加权均值；域内该类比例总和为 0 时该小时为 null */
  classMean: Record<ClassKey, (number | null)[]>;
  summary: {
    uhiPeak: number | null;
    uhiPeakHour: number | null;
    hottest: CellExtreme;
    coolest: CellExtreme;
    /** 区域均值日较差 max(ta) − min(ta) */
    taRange: number;
    circulationPeakHour: number;
  };
}

/** 分配一份全零、形状正确的结果（模型未就绪时的占位；模型实现也可复用它做分配）。 */
export function emptyResult(inputs: ThermalInputs): ThermalResult {
  const { cols, rows } = inputs.grid;
  const n = cols * rows;
  const arr = () => Array.from({ length: HOURS }, () => new Float32Array(n));
  const nulls = () => Array.from({ length: HOURS }, () => null as number | null);
  const zeroExtreme: CellExtreme = { hour: 0, cell: 0, temp: 0 };
  return {
    cols, rows, nCells: n,
    ta: inputs.meteo.temperature_2m.slice(0, HOURS),
    temp: arr(), anom: arr(),
    windU: arr(), windV: arr(), localU: arr(), localV: arr(),
    updraft: arr(),
    contrib: { surface: arr(), water: arr(), anthro: arr(), terrain: arr() },
    uhi: nulls(),
    circulation: { meanSpeed: Array(HOURS).fill(0), maxUpdraft: Array(HOURS).fill(0) },
    classMean: {
      impervious: nulls(), tree: nulls(), grass_crop: nulls(), bare: nulls(), water: nulls(),
    },
    summary: {
      uhiPeak: null, uhiPeakHour: null,
      hottest: { ...zeroExtreme }, coolest: { ...zeroExtreme },
      taRange: 0, circulationPeakHour: 0,
    },
  };
}
