/**
 * 风场粒子动画 — earth.nullschool / windy 风格，3D 完全贴地。
 * 渲染/时间步长/降频/自适应粒子数见 ParticleFieldLayer 与 utils/particleSim。
 * 数据：/weather/grid（Open-Meteo，wind_u/wind_v 单位 km/h）。
 */

import { useMapStore } from "../../store/mapStore";
import { bilinearSampler, speedRatio } from "../../utils/particleSim";
import { WIND_MAX_KMH, WIND_RAMP, rampColor } from "../../utils/flowScales";
import ParticleFieldLayer, { type ParticleLayerSpec } from "./ParticleFieldLayer";

export const SPEC: ParticleLayerSpec = {
  layerId: "weather-wind",
  endpoint: "/weather/grid",
  label: "wind field",
  zIndex: 5,
  max: 4800,              // 自适应预算会按实测耗时往下调，慢机器不会因此变卡
  budgetMs: 5,
  trailLen: 10,
  trailEvery: 3,          // 10 个点 × 每 3 步 = 约 0.5 秒的彗尾
  lifeFrames: 200,        // 约 3.3 秒
  // 90 km/h 约 6 秒横穿视野、20 km/h 约 25 秒；旧值是它的 4 倍且随刷新率变快
  speedBase: 0.000032,
  spanCap: 70,            // 世界视角下钳制，防止粒子每步位移巨大 → 横扫全图长线
  maxSegFr: 0.18,         // 单段最大屏幕长度（占画布宽比例），超过则跳过（防跨日界线长线）
  sample: bilinearSampler("wind_u", "wind_v"),
  ratioOf: (m) => speedRatio(m, WIND_MAX_KMH, 0.8),
  minMag: 0.3,
  colorOf: (r) => rampColor(WIND_RAMP, r),
  // 越快越亮、越粗：强风区一眼可辨，静风区淡而细
  alphaOf: (r, seg) => (0.2 + 0.8 * seg) * (0.6 + 0.4 * r),
  widthOf: (seg, r) => (0.5 + 1.0 * seg) * (0.75 + 0.6 * r),
  // 图例读实时范围（与 WeatherHeatmap 共用同一个 store 字段）
  onGrid: (d) => { if (d.ranges) useMapStore.getState().setWeatherRanges(d.ranges as Record<string, [number, number]>); },
};

export default function WindCanvas() {
  return <ParticleFieldLayer spec={SPEC} />;
}
