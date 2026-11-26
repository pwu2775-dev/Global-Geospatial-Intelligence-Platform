/**
 * 航天器完整任务航线：发射 → 当前 → 计划预测（JPL Horizons，后端 `/spacecraft/{id}/route` 均匀步长采样）。
 * 以「当前模拟时刻」为界：已飞过的部分画实线，之后的预测画虚线；时间轴播放 / 跳转后自动重新分段。
 * 折线用「相对锚点的小数值 + modelMatrix 平移」绘制：航天器在几十到上百 AU 外时，场景坐标约 1e10，
 * 直接用世界坐标会按 float32 取整，贴近时线会偏离航天器。
 */
import { Cartesian2, Cartesian3, Color, HorizontalOrigin, LabelStyle, Material, Matrix4, PolylineCollection, VerticalOrigin, type Viewer } from "cesium";
import { ui } from "../../utils/fonts";
import { textOf, fill } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


export interface MissionRoute { id: number; t0_ms: number; step_ms: number; launch: string; points_au: number[][] }

export interface RouteOptions {
  scale: number;
  simNow: () => number;
  /** 航天器当前（显示）位置，场景单位。 */
  positionOf: () => Cartesian3 | undefined;
}

const toVec = (p: number[], scale: number) => new Cartesian3(p[0] * scale, p[1] * scale, p[2] * scale);

export function drawMissionRoute(viewer: Viewer, route: MissionRoute, options: RouteOptions): { dispose: () => void; endDate: string } {
  const pts = route.points_au.map(p => toVec(p, options.scale));
  const endMs = route.t0_ms + route.step_ms * (pts.length - 1);
  const endDate = new Date(endMs).toISOString().slice(0, 10);
  let collection: PolylineCollection | null = null;
  let builtIndex = -1e9;
  let builtAnchor: Cartesian3 | null = null;

  const indexNow = () => Math.max(0, Math.min(pts.length - 1, Math.floor((options.simNow() - route.t0_ms) / route.step_ms)));

  const rebuild = (idx: number) => {
    const here = options.positionOf() ?? pts[idx];
    const anchor = Cartesian3.clone(here);
    const rel = (p: Cartesian3) => Cartesian3.subtract(p, anchor, new Cartesian3());
    if (collection) viewer.scene.primitives.remove(collection);
    collection = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
    const past = [...pts.slice(0, idx + 1).map(rel), rel(here)];
    const future = [rel(here), ...pts.slice(idx + 1).map(rel)];
    if (past.length > 1) collection.add({ positions: past, width: 1.8, material: Material.fromType("Color", { color: Color.fromCssColorString("#67e8f9").withAlpha(0.8) }) });
    if (future.length > 1) collection.add({ positions: future, width: 1.4, material: Material.fromType("PolylineDash", { color: Color.WHITE.withAlpha(0.55), dashLength: 18 }) });
    collection.modelMatrix = Matrix4.fromTranslation(anchor, collection.modelMatrix);
    builtIndex = idx;
    builtAnchor = anchor;
  };

  // 发射点与预测终点标注
  const launch = viewer.entities.add({
    id: "route-launch", position: pts[0], point: { pixelSize: 6, color: Color.fromCssColorString("#ffd166"), outlineColor: Color.BLACK, outlineWidth: 1 },
    label: { text: fill(textOf(currentLanguage(), P6C_SOLAR_DATA.solarRouteLaunch, "p6cSolarData", "solarRouteLaunch"), { date: route.launch }), font: ui("12px"), fillColor: Color.fromCssColorString("#ffd166"), outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, -10), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER },
  });
  const end = viewer.entities.add({
    id: "route-end", position: pts[pts.length - 1], point: { pixelSize: 5, color: Color.WHITE.withAlpha(0.8), outlineColor: Color.BLACK, outlineWidth: 1 },
    label: { text: fill(textOf(currentLanguage(), P6C_SOLAR_DATA.solarRouteForecast, "p6cSolarData", "solarRouteForecast"), { date: endDate }), font: ui("12px"), fillColor: Color.WHITE.withAlpha(0.85), outlineColor: Color.BLACK, outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cartesian2(10, 10), horizontalOrigin: HorizontalOrigin.LEFT, verticalOrigin: VerticalOrigin.CENTER },
  });

  const onFrame = () => {
    if (viewer.isDestroyed()) return;
    const idx = indexNow();
    // 分段点移动超过 3 个采样、或锚点与航天器显示位置相差过大（跳时后）才重建，平时不做任何事。
    const here = options.positionOf();
    const drifted = builtAnchor && here ? Cartesian3.distance(here, builtAnchor) > Math.max(1e5, Cartesian3.distance(pts[Math.min(pts.length - 1, builtIndex + 1)], pts[Math.max(0, builtIndex)]) * 6) : false;
    if (collection === null || Math.abs(idx - builtIndex) > 3 || drifted) rebuild(idx);
  };
  const remove = viewer.scene.preRender.addEventListener(onFrame);
  return {
    endDate,
    dispose() {
      remove();
      if (viewer.isDestroyed()) return;
      if (collection) viewer.scene.primitives.remove(collection);
      viewer.entities.remove(launch); viewer.entities.remove(end);
    },
  };
}
