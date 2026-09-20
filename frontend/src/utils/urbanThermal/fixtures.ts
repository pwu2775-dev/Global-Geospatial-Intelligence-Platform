/**
 * 合成输入夹具：供模型测试、图表/图层开发与单测使用（不含任何真实数据，勿用于产品界面）。
 * 布局（cols×rows，默认 12×12，row 0 = 北）：中心高硬化城区、东北角公园、西侧丘陵、
 * 一条南北向河（col = 8）。默认无海。
 */

import { HOURS, type ThermalInputs } from "./types";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function makeSyntheticInputs(cols = 12, rows = 12): ThermalInputs {
  const n = cols * rows;
  const z = () => new Array<number>(n).fill(0);
  const f = {
    impervious: z(), tree: z(), grass_crop: z(), bare: z(),
    water_sea: z(), water_lake: z(), water_river: z(),
    road_density: z(), industrial: z(), pop_index: z(),
    dist_water_km: z(), bearing_to_water_deg: z(), water_kind_nearest: z(),
    river_corridor: z(), elev_m: z(),
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x = (c + 0.5) / cols;
      const y = (r + 0.5) / rows;
      const dc = Math.hypot(x - 0.5, y - 0.5);
      const park = x > 0.7 && y < 0.3;
      const river = c === 8;
      const imp = park ? 0.05 : clamp(1.05 - dc / 0.6, 0.08, 0.95);
      const riv = river ? 0.3 : 0;
      const tree = park ? 0.8 : clamp((1 - imp) * 0.5, 0, 0.5);
      f.water_river[i] = riv;
      f.impervious[i] = Math.min(imp, 1 - riv);
      f.tree[i] = Math.min(tree, 1 - riv - f.impervious[i]);
      f.grass_crop[i] = Math.max(0, 1 - riv - f.impervious[i] - f.tree[i]);
      f.road_density[i] = clamp(f.impervious[i], 0, 1) * 0.8;
      f.industrial[i] = x < 0.35 && y > 0.6 ? 0.5 : 0;
      f.pop_index[i] = f.impervious[i];
      f.river_corridor[i] = river ? 1 : 0;
      f.elev_m[i] = 30 + 60 * Math.max(0, 0.3 - x);
    }
  }
  const time = Array.from({ length: HOURS }, (_, h) => `2026-07-15T${String(h).padStart(2, "0")}:00`);
  const sw = (h: number) => Math.max(0, 850 * Math.sin((Math.PI * (h - 6)) / 12));
  const ta = (h: number) => 24 + 6 * Math.sin((Math.PI * (h - 9)) / 12);
  return {
    grid: { cols, rows, cell_m: 500, bbox: [116.3, 39.85, 116.5, 39.97], center: [116.4, 39.91] },
    factors: f,
    meteo: {
      time, utc_offset_s: 28800, mode: "archive",
      temperature_2m: Array.from({ length: HOURS }, (_, h) => ta(h)),
      humidity: new Array(HOURS).fill(60),
      wind_speed: new Array(HOURS).fill(2),
      wind_dir: new Array(HOURS).fill(90),
      shortwave: Array.from({ length: HOURS }, (_, h) => sw(h)),
      cloud: new Array(HOURS).fill(0.2),
      sst: null,
      air_mean_24h: 24,
      air_mean_72h: 24,
    },
    sources: { landcover: "ok", osm: "ok", weather: "ok", sst: "unavailable", dem: "ok", coast: "unavailable" },
    notes: ["合成夹具数据，仅用于开发与测试"],
  };
}
