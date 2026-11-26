/**
 * 核打击推演的纯展示逻辑：数值格式化与效应配色。
 * 不 import 任何地图/网络模块，可独立单测；NuclearBlastLayer 与 NuclearPanel 共用。
 */

import { fill, textOf } from "../i18n/catalog";
import { P6D_SIM_EFFECT_TEXT } from "../i18n/catalogs/p6dSim";
import { P6D_SIM_FORMAT_TEXT } from "../i18n/catalogs/p6dSimFormat";
import type { Language } from "../i18n/types";

const tr = (lang: Language, id: string, values?: Record<string, string | number>): string => {
  const s = textOf(lang, P6D_SIM_EFFECT_TEXT[id], "p6dSim", id);
  return values ? fill(s, values) : s;
};

const trf = (lang: Language, id: string, values?: Record<string, string | number>): string => {
  const s = textOf(lang, P6D_SIM_FORMAT_TEXT[id], "p6dSimFormat", id);
  return values ? fill(s, values) : s;
};

export function effectLabel(kind: string, lang: Language = "zh-CN"): string {
  return textOf(lang, P6D_SIM_EFFECT_TEXT[kind], "p6dSim", kind, EFFECT_LABEL[kind as EffectKind] ?? kind);
}

/** 效应大类——与后端 feature.properties.effect 一一对应。 */
export type EffectKind =
  | "fallout" | "thermal" | "overpressure" | "radiation"
  | "fireball" | "crater" | "ground-zero";

export const EFFECT_ORDER: EffectKind[] = [
  "fallout", "thermal", "overpressure", "radiation", "fireball", "crater",
];

export const EFFECT_LABEL: Record<EffectKind, string> = {
  fallout: "放射性沉降",
  thermal: "热辐射烧伤",
  overpressure: "冲击波超压",
  radiation: "早期核辐射",
  fireball: "火球",
  crater: "弹坑",
  "ground-zero": "爆心",
};

/** 各效应的代表色（图例与图层描边共用）。军工冷色调，越致命越偏白热。 */
export const EFFECT_COLOR: Record<EffectKind, string> = {
  fallout: "#a06cff",
  thermal: "#ff8c2b",
  overpressure: "#ff3b30",
  radiation: "#3ddc84",
  fireball: "#ffe066",
  crater: "#8a8a8a",
  "ground-zero": "#ffffff",
};

const EARTH_RADIUS_M = 6_371_008.8;

type Position3D = [number, number, number];

export interface CloudDimensions {
  cloud_base_m: number;
  cloud_top_m: number;
  cap_radius_m: number;
  stem_radius_m: number;
}

export interface CloudSegment {
  from: Position3D;
  to: Position3D;
  /** "trajectory" 为小行星进入轨迹弧（AsteroidCloud3DLayer 复用本线框结构） */
  kind: "stem-center" | "stem-side" | "cap-ring" | "cap-rib" | "height-tick" | "trajectory";
}

export interface CloudWireframe {
  segments: CloudSegment[];
  topPoint: Position3D | null;
}

function normLon(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

/** 球面大圆目的点；水平云冠尺寸必须按真实米数偏移，不能直接加减经纬度。 */
function destinationPoint(lat: number, lon: number, bearingDeg: number, distanceM: number): [number, number] {
  const br = bearingDeg * Math.PI / 180;
  const p1 = lat * Math.PI / 180;
  const l1 = lon * Math.PI / 180;
  const a = distanceM / EARTH_RADIUS_M;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(a) + Math.cos(p1) * Math.sin(a) * Math.cos(br));
  const l2 = l1 + Math.atan2(
    Math.sin(br) * Math.sin(a) * Math.cos(p1),
    Math.cos(a) - Math.sin(p1) * Math.sin(p2),
  );
  return [normLon(l2 * 180 / Math.PI), p2 * 180 / Math.PI];
}

function unwrapRing(ring: number[][]): number[][] {
  if (!ring.length) return [];
  const out = [[ring[0][0], ring[0][1]]];
  for (let i = 1; i < ring.length; i++) {
    let lon = ring[i][0];
    const prev = out[i - 1][0];
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    out.push([lon, ring[i][1]]);
  }
  return out;
}

function polygonRing(feature: GeoJSON.Feature): number[][] | null {
  if (feature.geometry.type !== "Polygon") return null;
  const ring = feature.geometry.coordinates[0];
  if (!ring?.length) return null;
  const valid = ring.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  return valid.length >= 3 ? valid : null;
}

/** 圆形圈取东北象限边界点；跨 180° 经线时先连续化经度再评分。 */
function northEastAnchor(ring: number[][]): [number, number] {
  const unwrapped = unwrapRing(ring);
  const last = unwrapped[unwrapped.length - 1];
  const body = unwrapped.length > 1 && unwrapped[0][0] === last[0] && unwrapped[0][1] === last[1]
    ? unwrapped.slice(0, -1) : unwrapped;
  const cx = body.reduce((s, p) => s + p[0], 0) / body.length;
  const cy = body.reduce((s, p) => s + p[1], 0) / body.length;
  // 同时奖励向东与向北，优先选二者都为正的象限；经度用纬度余弦修正。
  const cosLat = Math.max(Math.cos(cy * Math.PI / 180), 0.05);
  let best = body[0]; let score = -Infinity;
  for (const p of body) {
    const east = (p[0] - cx) * cosLat;
    const north = p[1] - cy;
    const s = east + north + (east >= 0 && north >= 0 ? 1_000 : 0);
    if (s > score) { score = s; best = p; }
  }
  return [normLon(best[0]), best[1]];
}

function falloutAnchor(ring: number[][]): [number, number] {
  const unwrapped = unwrapRing(ring);
  const origin = unwrapped[0];
  let best = unwrapped[0]; let d2 = -1;
  for (const p of unwrapped) {
    const dx = (p[0] - origin[0]) * Math.cos(origin[1] * Math.PI / 180);
    const dy = p[1] - origin[1];
    const candidate = dx * dx + dy * dy;
    if (candidate > d2) { d2 = candidate; best = p; }
  }
  return [normLon(best[0]), best[1]];
}

function labelSpec(
  effect: string,
  props: Record<string, any>,
  lang: Language,
): { label: string; priority: number; minZoom: number } | null {
  if (effect === "overpressure") {
    const psi = Number(props.psi); const radius = Number(props.radius_km);
    const critical = psi === 20 || psi === 5 || psi === 1;
    const damage = psi === 20 ? tr(lang, "damageTotal") : psi === 5 ? tr(lang, "damageSevere") : "";
    return {
      label: tr(lang, "labelOverpressure", { psi, damage, distance: formatDistance(radius) }),
      priority: critical ? 90 + psi : 40 + psi, minZoom: critical ? 7 : 10,
    };
  }
  if (effect === "thermal") {
    const degree = Number(props.degree); const radius = Number(props.radius_km);
    const name = ["", tr(lang, "burn1"), tr(lang, "burn2"), tr(lang, "burn3")][degree];
    if (!name) return null;
    const critical = degree === 3 || degree === 1;
    return {
      label: tr(lang, "labelThermal", { degree: name, distance: formatDistance(radius) }),
      priority: critical ? 75 + degree : 35, minZoom: critical ? 7 : 10,
    };
  }
  if (effect === "radiation") {
    const rem = Number(props.rem); const critical = rem === 500;
    return {
      label: tr(lang, "labelRadiation", { rem, distance: formatDistance(Number(props.radius_km)) }),
      priority: critical ? 80 : 30, minZoom: critical ? 7 : 10,
    };
  }
  if (effect === "fireball") return {
    label: tr(lang, "labelFireball", { distance: formatDistance(Number(props.radius_km)) }),
    priority: 100, minZoom: 11,
  };
  if (effect === "crater") return {
    label: tr(lang, "labelCrater", { distance: formatDistance(Number(props.radius_km)) }),
    priority: 98, minZoom: 11,
  };
  if (effect === "fallout") {
    const dose = Number(props.dose_rate); const critical = dose === 1000 || dose === 100 || dose === 10;
    return {
      label: tr(lang, "labelFallout", {
        dose,
        downwind: tr(lang, "downwind"),
        distance: formatDistance(Number(props.length_km)),
      }),
      priority: critical ? 70 + Math.log10(dose) : 25, minZoom: critical ? 7 : 10,
    };
  }
  // 小行星撞击推演的两个专属环（与核爆环共用同一套标签/配色机制）
  if (effect === "ejecta") {
    const t = Number(props.thickness_m);
    return {
      label: tr(lang, "labelEjecta", {
        amount: t >= 1 ? t : t * 100,
        unit: t >= 1 ? "m" : "cm",
        distance: formatDistance(Number(props.radius_km)),
      }),
      priority: t >= 10 ? 72 : 30, minZoom: t >= 10 ? 7 : 10,
    };
  }
  if (effect === "tsunami") {
    const a = Number(props.amplitude_m);
    return {
      label: tr(lang, "labelTsunami", { amplitude: a, distance: formatDistance(Number(props.radius_km)) }),
      priority: a >= 5 ? 71 : 29, minZoom: a >= 5 ? 7 : 10,
    };
  }
  if (effect === "dust") {
    const c = Number(props.concentration_mg_m3);
    return {
      label: tr(lang, "labelDust", {
        concentration: c,
        downwind: tr(lang, "downwind"),
        distance: formatDistance(Number(props.length_km)),
      }),
      priority: c >= 4 ? 73 : c >= 2 ? 45 : 28, minZoom: c >= 2 ? 7 : 10,
    };
  }
  return null;
}

/**
 * 把效应面要素转成原生 MapLibre symbol 所需的地理点；第二参数是“范围文字”总开关。
 * 原始 feature 顺序不参与优先级，碰撞时由 priority / symbol-sort-key 决定谁先保留。
 */
export function buildEffectLabels(
  fc: GeoJSON.FeatureCollection | null | undefined,
  enabled = true,
  lang: Language = "zh-CN",
): GeoJSON.FeatureCollection {
  if (!enabled || !fc) return { type: "FeatureCollection", features: [] };
  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  for (const feature of fc.features) {
    const props = (feature.properties ?? {}) as Record<string, any>;
    const effect = String(props.effect ?? "");
    const spec = labelSpec(effect, props, lang);
    const ring = polygonRing(feature);
    if (!spec || !ring) continue;
    const coordinates = effect === "fallout" ? falloutAnchor(ring) : northEastAnchor(ring);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates },
      properties: {
        ...props, label: spec.label, priority: spec.priority,
        sort_key: 1_000 - spec.priority, min_zoom: spec.minZoom,
        color: EFFECT_COLOR[effect as EffectKind] ?? "#ffffff",
      },
    });
  }
  return { type: "FeatureCollection", features };
}

function cloudPoint(lat: number, lon: number, bearing: number, radiusM: number, elevationM: number): Position3D {
  const [plon, plat] = destinationPoint(lat, lon, bearing, radiusM);
  return [plon, plat, elevationM];
}

/** 构建真实米制爆云线框；输出是独立线段，WebGL 可直接用 gl.LINES 绘制。 */
export function buildCloudWireframe(
  lat: number, lon: number, groundElevationM: number,
  cloud: CloudDimensions | null | undefined,
  ringSteps = 32,
): CloudWireframe {
  const empty: CloudWireframe = { segments: [], topPoint: null };
  if (!cloud || ![lat, lon, groundElevationM, cloud.cloud_base_m, cloud.cloud_top_m,
    cloud.cap_radius_m, cloud.stem_radius_m].every(Number.isFinite)) return empty;
  if (cloud.cloud_base_m <= 0 || cloud.cloud_top_m <= cloud.cloud_base_m
    || cloud.stem_radius_m <= 0 || cloud.cap_radius_m <= cloud.stem_radius_m) return empty;

  const ground = Math.max(groundElevationM, 0);
  const base = ground + cloud.cloud_base_m;
  const top = ground + cloud.cloud_top_m;
  const span = top - base;
  const center: [number, number] = [normLon(lon), lat];
  const segments: CloudSegment[] = [{
    from: [center[0], center[1], ground], to: [center[0], center[1], base], kind: "stem-center",
  }];

  // 两侧菌柄：从近爆心的窄根部向云底外张。
  for (const bearing of [90, 270]) {
    segments.push({
      from: cloudPoint(lat, lon, bearing, cloud.stem_radius_m * 0.25, ground),
      to: cloudPoint(lat, lon, bearing, cloud.stem_radius_m, base),
      kind: "stem-side",
    });
  }

  const rings = [
    { elevation: base + span * 0.28, radius: cloud.cap_radius_m },
    { elevation: top - span * 0.12, radius: cloud.cap_radius_m * 0.72 },
  ];
  const steps = Math.max(8, Math.round(ringSteps));
  for (const ring of rings) {
    const pts = Array.from({ length: steps }, (_, i) => cloudPoint(lat, lon, 360 * i / steps, ring.radius, ring.elevation));
    for (let i = 0; i < steps; i++) {
      segments.push({ from: pts[i], to: pts[(i + 1) % steps], kind: "cap-ring" });
    }
  }
  // 八条稀疏肋线把两道云冠环连起来，表达体积但不做实体填充。
  for (let i = 0; i < 8; i++) {
    const bearing = i * 45;
    segments.push({
      from: cloudPoint(lat, lon, bearing, rings[0].radius, rings[0].elevation),
      to: cloudPoint(lat, lon, bearing, rings[1].radius, rings[1].elevation),
      kind: "cap-rib",
    });
  }
  // 云底与云顶仅保留两端刻度。
  const tickRadius = Math.max(cloud.stem_radius_m * 1.35, cloud.cap_radius_m * 0.12);
  for (const elevation of [base, top]) {
    segments.push({
      from: cloudPoint(lat, lon, 270, tickRadius, elevation),
      to: cloudPoint(lat, lon, 90, tickRadius, elevation),
      kind: "height-tick",
    });
  }
  return { segments, topPoint: [center[0], center[1], top] };
}

/**
 * 导出 JSON 的文件名：坐标/当量/起爆方式一眼可辨，方便积累多次推演结果后靠文件名
 * 区分，而不必逐个打开才知道是哪次。用 S/W 而不是负号——负号在文件名里容易被
 * 误读成分隔符；冒号等 Windows 非法字符一律不出现，isoTimestamp 里的冒号/点号
 * 统一替换成短横线。
 */
export function buildExportFilename(
  lat: number, lon: number, yieldKt: number, burst: string, isoTimestamp: string,
  lang: Language = "zh-CN",
): string {
  const latPart = `${Math.abs(lat).toFixed(4)}${lat >= 0 ? "N" : "S"}`;
  const lonPart = `${Math.abs(lon).toFixed(4)}${lon >= 0 ? "E" : "W"}`;
  const yieldPart = yieldKt >= 1000 ? `${Math.round(yieldKt / 1000)}Mt` : `${yieldKt}kt`;
  const stamp = isoTimestamp.replace(/[-:]/g, "").replace(/\.\d+Z?$/, "").replace("T", "-");
  return `${tr(lang, "exportFilenamePrefix")}_${latPart}_${lonPart}_${yieldPart}_${burst}_${stamp}.json`;
}

/**
 * 当量格式化：kt 与 Mt 自动切换。
 * 1000 kt 起用 Mt——核武语境里 "1200 kt" 远不如 "1.2 Mt" 直观。
 */
export function formatYield(kt: number): string {
  if (!Number.isFinite(kt) || kt <= 0) return "—";
  if (kt >= 1000) {
    const mt = kt / 1000;
    return `${mt >= 10 ? mt.toFixed(0) : mt.toFixed(mt >= 1 ? 1 : 2)} Mt`;
  }
  if (kt >= 1) return `${Number.isInteger(kt) ? kt : kt.toFixed(1)} kt`;
  return `${kt.toFixed(2)} kt`;
}

/**
 * 人数格式化：按中文习惯用万/亿，避免 "1234567 人" 这种读不出量级的数字。
 * 伤亡数字必须一眼能读出量级——这正是这类推演最需要传达的信息。
 */
export function formatPeople(n: number, lang: Language = "zh-CN"): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  const v = Math.round(n);
  if (v >= 1e8) return trf(lang, "people100M", { n: (v / 1e8).toFixed(2) });
  if (v >= 1e4) return trf(lang, "people10K", { n: (v / 1e4).toFixed(v >= 1e6 ? 0 : 1) });
  return v.toLocaleString(lang);
}

/** 距离格式化：小于 1 km 用米，避免 "0.017 km" 这种没有分辨力的写法。 */
/** 放射性沉降剂量率随时间衰减的经验法则（Way-Wigner "7:10 法则"，t^-1.2）。
 *  后端只算了 H+1 参考剂量率（fallout 环的几何范围本身不随时间变化——
 *  这是模型的简化，环代表的是"H+1 时刻超过某阈值的区域"，不重新按时间
 *  反解范围），进度条纯前端按这个公式重算标签数值，不需要新的网络请求。
 *  hours 钳制到至少 1 分钟，避免 t→0 时公式发散到无穷大。 */
export function falloutDoseRateAtHour(doseRateAtH1: number, hours: number): number {
  const t = Math.max(hours, 1 / 60);
  return doseRateAtH1 * Math.pow(t, -1.2);
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "—";
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(2) : km.toFixed(1)} km`;
}

/** 方位角 → 当前语言的八方位（用于把下风向说成"东南"而不是 "135°"）。 */
export function bearingToCompass(deg: number, lang: Language = "zh-CN"): string {
  if (!Number.isFinite(deg)) return "—";
  const ids = [
    "compassN", "compassNE", "compassE", "compassSE",
    "compassS", "compassSW", "compassW", "compassNW",
  ];
  const id = ids[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  return textOf(lang, P6D_SIM_FORMAT_TEXT[id], "p6dSimFormat", id);
}

/**
 * 按效应大类过滤要素集合——供图层按用户勾选的分类增量显示。
 * 保持原有顺序（后端已按由外向内排好，内圈要盖在外圈之上）。
 */
export function filterByEffects(
  fc: GeoJSON.FeatureCollection | null | undefined,
  visible: ReadonlySet<string>,
): GeoJSON.FeatureCollection {
  const features = (fc?.features ?? []).filter((f) => {
    const effect = (f.properties as { effect?: string } | null)?.effect;
    return effect === "ground-zero" || (!!effect && visible.has(effect));
  });
  return { type: "FeatureCollection", features };
}
