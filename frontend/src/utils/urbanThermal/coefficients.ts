/**
 * 城市热环境模型系数表（设计文档 §五）。
 * 全部为经验取值，未经站点数据校准；后续调参只需改本文件。
 */

export type LandKey = "impervious" | "tree" | "grass_crop" | "bare";

/** (1) 地表类响应：a=日照升温幅度(°C)，tau=热惯性时间常数(h)，e=蒸散冷却(°C)，b=夜间辐射冷却(°C) */
export const SURFACE: Record<LandKey, { a: number; tau: number; e: number; b: number }> = {
  impervious: { a: 9.0, tau: 5.0, e: 0, b: 1.0 },
  tree: { a: 3.0, tau: 2.5, e: 3.0, b: 1.8 },
  grass_crop: { a: 5.0, tau: 2.0, e: 2.0, b: 2.6 },
  bare: { a: 10.0, tau: 3.0, e: 0, b: 2.6 },
};

/** 反照率情景：a_impervious ← a·(1 − albedo_delta/ALBEDO_REF) */
export const ALBEDO_REF = 0.85;

/** (2) 水体与气温温差的耦合系数 */
export const WATER_K = { sea: 0.6, lake: 0.6, river: 0.4 } as const;

/** (3) 人为热权重 */
export const ANTHRO = { road: 1.2, industrial: 1.8, pop: 1.0 } as const;

/** (4) 地形：海拔递减率(°C/m)、夜间冷池强度(°C)与冷池高度尺度(m) */
export const TERRAIN = { lapse: 0.0065, coldPool: 1.5, poolScale: 100 } as const;

/** (5) 合成：κ_eff = KAPPA0·(KAPPA_BASE + KAPPA_VENT·V) */
export const KAPPA = { k0: 0.35, base: 0.4, vent: 0.6 } as const;

/** 通风衰减 V = exp(−u/VENT_U)·(1 − VENT_CLOUD·c)；辐射归一 SW_MAX；夜间指示斜率 NIGHT_SLOPE */
export const VENT_U = 4;
export const VENT_CLOUD = 0.4;
export const SW_MAX = 900;
export const NIGHT_SLOPE = 3;
/** ET = s·(1 − ET_RH·RH/100) */
export const ET_RH = 0.5;

/** (6) 热力环流 */
export const CIRC = {
  /** 温度梯度风：增益 (m/s per °C/km)、上限 (m/s)、环境风衰减尺度 (m/s) */
  thGain: 2.0,
  thMax: 3.0,
  thPblBase: 0.4,
  thPblGain: 0.6,
  windDecay: 6.0,
  /** 海/湖陆风 */
  sbGain: 0.5,
  sbMin: -1.5,
  sbMax: 4.0,
  sbLenSea: 15,
  sbLenLake: 5,
  sbSuppress: 5,
  /** 坡风 */
  slGain: 1.5,
  slRef: 0.1,
  slNight: 0.6,
  /** 上升气流：H_pbl = base + gain·pbl (m) */
  hBase: 200,
  hGain: 1000,
} as const;

/** 热岛判定：高硬化 / 低硬化阈值（用基线不透水比例分类，保证情景间同格可比） */
export const UHI_HIGH = 0.6;
export const UHI_LOW = 0.15;

/**
 * 河岸廊道通风增益（经验取值，未校准，保守）。
 * 注意方向：V = exp(−u/4)(1−0.4c) 是"闷热系数"（静风时 = 1，风越大越小），
 * κ_eff 与人为热都正比于它，所以通风增益 = 降低 V：V_i = V·(1 − CORRIDOR_VENT·river_corridor_i)。
 *
 * 另：夜间河水项使廊道格偏暖是水体热惯性（Tw_river = 24 h 气温均值 > 夜间气温）的物理结果，
 * 不是 bug；白天则偏凉。本增益只作用于 κ_eff 与人为热，不改变水体项。
 */
export const CORRIDOR_VENT = 0.3;
