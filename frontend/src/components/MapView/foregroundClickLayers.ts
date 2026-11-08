/**
 * "前景"可点击图层清单——供大面积底衬图层（FIR 空域、天气预警区多边形）在开自己的
 * 弹窗前检查：这一点是否已命中更具体的要素？命中则让位，不再重复弹出。
 *
 * 背景：AirspaceLayer 的 FIR 面覆盖几乎全部陆地/海域，WeatherAlertsLayer 的预警区
 * 同理覆盖大片区域，二者之下几乎必然叠着其他任意点状/线状要素。此前各图层各自独立
 * `map.on("click", 自己的图层ID, cb)`，MapLibre 对每个都会独立触发——点一个电厂标记，
 * 若它恰好落在某个 FIR 内，AirspaceLayer 的弹窗也会同时弹出，与电厂弹窗重叠。
 * sharedPopup.ts 解决了"画面上不会同时出现两个弹窗框"的问题，但仍可能显示错的那个
 * （谁的 handler 后触发谁就赢）。这里让底衬图层直接不参与竞争：查询点位是否命中本清单
 * 里的任一图层，命中就整个跳过弹窗逻辑。
 *
 * 与 MapInteractions.tsx 里 INTERACTIVE 数组用途相近（后者用于抑制"点空白→天气"），
 * 但故意独立成模块：MapInteractions 已从 WeatherAlertsLayer 引入 WXALERT_FILL，
 * 若反过来让 WeatherAlertsLayer 从 MapInteractions 取用清单会形成循环依赖。
 * 两处的图层 id 字符串多数来自同一份 *_PICK_LAYERS 导出，少数图层（地震/气旋/
 * 海运要冲/军机/卫星）未导出常量、仅以字面量硬编码——此处按 MapInteractions 现有
 * 约定原样复制，这些都是稳定的 MapLibre 图层 id 字符串，不是会频繁变化的实现细节。
 *
 * 刻意不包含的两类：
 *  · WXALERT_FILL / AirspaceLayer 自身的 FILL —— 两个"底衬"图层不该互相避让，
 *    也不该在各自的判断里包含自己。
 *  · 三维自定义 WebGL 图层（ggip-sat3d/ggip-aircraft3d）—— 不是标准矢量图层，
 *    queryRenderedFeatures 查不到，已有各自独立的 satPick/acPick 时间窗机制。
 */

import maplibregl from "maplibre-gl";
import { AC_LAYER } from "./MapView";
import { SHIP_LAYER_MOVING, SHIP_LAYER_STOPPED } from "./ShipLayer";
import { AP_LAYERS } from "./AirportsLayer";
import { PORT_LAYERS } from "./PortsLayer";
import { POWER_PICK_LAYERS } from "./PowerGridLayer";
import { CONFLICT_PICK_LAYERS } from "./ConflictLayer";
import { INFRA_EXTRA_PICK_LAYERS } from "./InfraExtraLayers";
import { OVERPASS_PICK_LAYERS } from "./OverpassLayer";
import { RADIO_PICK_LAYERS } from "./RadioStationLayer";
import { HF_PICK_LAYERS } from "./HFReceiverLayer";
import { HUM_PICK_LAYERS } from "./HumanitarianLayers";
import { TIDE_PICK_LAYERS } from "./TideLayer";
import { ALL_FEATURE_LAYER_IDS } from "./FeatureLayers";
import { TRANSPORT_PICK_LAYERS } from "./TransportLayers";
import { NAV_PICK_LAYERS } from "./NavaidsLayer";
import { WP_PT } from "./WaypointsLayer";

export const FOREGROUND_CLICK_LAYERS: string[] = [
  AC_LAYER, "ggip-mil-ac-layer", SHIP_LAYER_MOVING, SHIP_LAYER_STOPPED, "ggip-sats-layer",
  ...AP_LAYERS, ...PORT_LAYERS, ...POWER_PICK_LAYERS, ...CONFLICT_PICK_LAYERS,
  "ggip-quakes-layer", "ggip-cyc-center", "ggip-cyc-pt", "ggip-chokepoint-dot",
  ...INFRA_EXTRA_PICK_LAYERS, ...OVERPASS_PICK_LAYERS, ...RADIO_PICK_LAYERS,
  ...HF_PICK_LAYERS, ...HUM_PICK_LAYERS, ...TIDE_PICK_LAYERS,
  ...ALL_FEATURE_LAYER_IDS,
  // OSM 灾害标注的线/点要素（面是底衬，在 DisasterLayers 自身的点击处理里让位，
  // 不在此列——字面量复制是为避免 foregroundClickLayers ↔ DisasterLayers 循环依赖）
  "ggip-disaster-line", "ggip-disaster-pt",
  ...TRANSPORT_PICK_LAYERS,
  // 导航台/航点（自带弹窗）与推演快照的航空器/船舶点——命中时底衬面层要让位
  ...NAV_PICK_LAYERS, WP_PT, "ggip-asteroid-aircraft", "ggip-asteroid-ship",
];

/**
 * 该屏幕坐标点是否已命中前景清单里的任一图层要素。
 *
 * 实测（2026-11-08）：这个清单有 65 个可见图层，单次查询 130–320ms；而一次点击会被
 * 空域、天气预警、灾害等多个"底衬"图层各调一次——三次就 500ms 起步，点地图明显卡。
 * 同一次点击里坐标不变、答案必然相同，所以按坐标做短时缓存（相机一动即失效）。
 */
const FOREGROUND_CACHE_TTL_MS = 400;
const foregroundCache = new WeakMap<
  maplibregl.Map,
  { key: string; at: number; value: boolean }
>();

export function hasForegroundFeatureAt(map: maplibregl.Map, point: maplibregl.Point): boolean {
  const key = `${Math.round(point.x)},${Math.round(point.y)}`;
  const now = Date.now();
  const cached = foregroundCache.get(map);
  if (cached && cached.key === key && now - cached.at < FOREGROUND_CACHE_TTL_MS) {
    return cached.value;
  }
  const layers = FOREGROUND_CLICK_LAYERS.filter((id) => map.getLayer(id));
  const value = layers.length ? map.queryRenderedFeatures(point, { layers }).length > 0 : false;
  foregroundCache.set(map, { key, at: now, value });
  return value;
}
