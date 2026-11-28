/**
 * 波浪场动画 —— 与风场/海流共用 ParticleFieldLayer。
 * 数据：/weather/marine-grid（含 wave_u/wave_v 传播方向单位向量、wave_height 有效浪高）。
 * 粒子沿波浪传播方向匀速漂移，按有效浪高着色（平静深蓝 → 大浪青白）。
 */

import { bilinearSampler, speedRatio } from "../../utils/particleSim";
import { WAVE_MAX_M, WAVE_RAMP, rampColor } from "../../utils/flowScales";
import ParticleFieldLayer, { type ParticleLayerSpec } from "./ParticleFieldLayer";

export const SPEC: ParticleLayerSpec = {
  layerId: "weather-waves",
  endpoint: "/weather/marine-grid",
  label: "waves",
  zIndex: 4,
  max: 2400,
  budgetMs: 5,
  trailLen: 10,
  trailEvery: 3,
  lifeFrames: 240,
  speedBase: 0.0007,      // 波向是单位向量，匀速漂移
  spanCap: 70,
  maxSegFr: 0.18,
  // 场强取浪高（不是 hypot(u,v)）：用于着色，也用来过滤"无浪"的陆地
  sample: bilinearSampler("wave_u", "wave_v", "wave_height"),
  ratioOf: (h) => speedRatio(h, WAVE_MAX_M, 0.75),
  minMag: 0.05,
  avoidLand: true,
  colorOf: (r) => rampColor(WAVE_RAMP, r),
  alphaOf: (r, seg) => (0.14 + 0.7 * seg) * (0.45 + 0.55 * r),
  widthOf: (seg, r) => (0.6 + 1.2 * seg) * (0.8 + 0.4 * r),
};

export default function WaveCanvas() {
  return <ParticleFieldLayer spec={SPEC} />;
}
