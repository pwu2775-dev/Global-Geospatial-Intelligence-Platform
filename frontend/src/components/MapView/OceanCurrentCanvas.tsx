/**
 * 海流粒子流场动画 —— 与风场共用 ParticleFieldLayer（地理坐标轨迹 + 每帧重投影，贴地/贴球）。
 * 数据：/weather/marine-grid（Open-Meteo Marine 海流，wind_u/wind_v 复用为海流东/北向分量，
 * 单位 km/h；陆地为零向量，不绘制）。
 */

import { bilinearSampler, speedRatio } from "../../utils/particleSim";
import { OCEAN_MAX_KMH, OCEAN_RAMP, rampColor } from "../../utils/flowScales";
import ParticleFieldLayer, { type ParticleLayerSpec } from "./ParticleFieldLayer";

export const SPEC: ParticleLayerSpec = {
  layerId: "weather-ocean-current",
  endpoint: "/weather/marine-grid",
  label: "ocean current",
  zIndex: 4,
  max: 3200,              // 自适应预算会按实测耗时往下调，慢机器不会因此变卡
  budgetMs: 5,
  trailLen: 10,
  trailEvery: 3,
  lifeFrames: 220,
  speedBase: 0.00019,     // 2 m/s 约 12 秒横穿视野；海流本就慢，不能和风同速
  spanCap: 70,
  maxSegFr: 0.18,
  sample: bilinearSampler("wind_u", "wind_v"),
  // 海流多数在 0.5 m/s 以下，gamma 取小一点把低速段拉开
  ratioOf: (m) => speedRatio(m, OCEAN_MAX_KMH, 0.6),
  minMag: 0.04,           // 陆地零向量、近零流速不画
  avoidLand: true,        // 144 点网格太粗，近岸插值会在陆地上算出流速；用 0.25° 陆地掩膜挡住
  colorOf: (r) => rampColor(OCEAN_RAMP, r),
  alphaOf: (r, seg) => (0.22 + 0.78 * seg) * (0.7 + 0.3 * r),
  widthOf: (seg, r) => (0.55 + 0.9 * seg) * (0.8 + 0.6 * r),
};

export default function OceanCurrentCanvas() {
  return <ParticleFieldLayer spec={SPEC} />;
}
