/**
 * 月球/火星表面经纬网。折线按当前天体椭球采样。
 * 贴地时 Cesium 只接受大地线或恒向线，纬线用恒向线才不会被拉成大圆。
 * 数字只画在朝向相机的那一面，避免背面标记透出球体。
 */
import { ArcType, CallbackProperty, Cartesian2, Cartesian3, Color, Ellipsoid, HeightReference, HorizontalOrigin, LabelStyle, VerticalOrigin, type Viewer } from "cesium";
import { ui } from "../../utils/fonts";

export const GRATICULE_STEPS = [30, 15, 10, 5, 1] as const;

export function graticuleLines(stepDeg: number): { kind: "parallel" | "meridian"; value: number }[] {
  const step = GRATICULE_STEPS.includes(stepDeg as (typeof GRATICULE_STEPS)[number]) ? stepDeg : 15;
  const lines: { kind: "parallel" | "meridian"; value: number }[] = [];
  for (let lat = -90 + step; lat < 90; lat += step) lines.push({ kind: "parallel", value: lat });
  for (let lon = -180; lon < 180; lon += step) lines.push({ kind: "meridian", value: lon });
  return lines;
}

function sample(ellipsoid: Ellipsoid, kind: "parallel" | "meridian", value: number, step: number): Cartesian3[] {
  const count = kind === "parallel" ? Math.max(48, Math.round(360 / step)) : Math.max(24, Math.round(180 / step));
  const points: Cartesian3[] = [];
  for (let i = 0; i <= count; i++) {
    const t = kind === "parallel" ? -180 + (360 * i) / count : -90 + (180 * i) / count;
    const lon = kind === "parallel" ? t : value;
    const lat = kind === "parallel" ? value : t;
    points.push(Cartesian3.fromDegrees(lon, lat, 0, ellipsoid));
  }
  return points;
}

function tag(deg: number, pos: string, neg: string): string {
  if (Math.abs(deg) < 1e-6) return `0°`;
  return `${Math.abs(deg)}°${deg > 0 ? pos : neg}`;
}

const normalScratch = new Cartesian3();
const toCameraScratch = new Cartesian3();
const eyeOffsetScratch = new Cartesian3(0, 0, -2);

/** 锚点在椭球表面时，是否位于相机能看到的那一面。 */
export function labelFacesCamera(ellipsoid: Ellipsoid, camera: Cartesian3, anchor: Cartesian3): boolean {
  const normal = ellipsoid.geodeticSurfaceNormal(anchor, normalScratch);
  Cartesian3.subtract(camera, anchor, toCameraScratch);
  return Cartesian3.dot(normal, toCameraScratch) > 0;
}

function labelLift(cameraHeight: number): Cartesian3 {
  eyeOffsetScratch.z = -Math.min(4000, Math.max(2, cameraHeight * 0.0015));
  return eyeOffsetScratch;
}

/** 在当前球体上画经纬线。返回拆除函数。
 * idPrefix 让地球 Cesium 与太阳系表面模式即使同时挂载也不互相删除实体。
 * 地球工作区开了 requestRenderMode，增加/移除实体后必须显式请求重绘。 */
export function installSurfaceGraticule(viewer: Viewer, stepDeg: number, idPrefix = "graticule"): () => void {
  const ellipsoid = viewer.scene.globe.ellipsoid;
  const lines = graticuleLines(stepDeg);
  const ids: string[] = [];
  lines.forEach((line, index) => {
    const id = `${idPrefix}-${index}`;
    ids.push(id);
    const labelStep = stepDeg >= 10 ? stepDeg : 30;
    const labeled = Math.abs(line.value) % labelStep < 1e-6;
    const anchor = labeled
      ? Cartesian3.fromDegrees(line.kind === "parallel" ? 0 : line.value, line.kind === "parallel" ? line.value : 0, 0, ellipsoid)
      : undefined;
    viewer.entities.add({
      id,
      position: anchor,
      polyline: {
        positions: sample(ellipsoid, line.kind, line.value, stepDeg),
        arcType: ArcType.RHUMB,
        clampToGround: true,
        width: 1,
        material: Color.WHITE.withAlpha(0.55),
      },
      label: labeled && anchor ? {
        text: line.kind === "parallel" ? tag(line.value, "N", "S") : tag(line.value, "E", "W"),
        font: ui("11px"),
        fillColor: Color.WHITE,
        outlineColor: Color.BLACK,
        outlineWidth: 2,
        style: LabelStyle.FILL_AND_OUTLINE,
        show: new CallbackProperty(() => labelFacesCamera(ellipsoid, viewer.camera.positionWC, anchor), false),
        horizontalOrigin: HorizontalOrigin.LEFT,
        verticalOrigin: VerticalOrigin.CENTER,
        pixelOffset: new Cartesian2(6, 0),
        eyeOffset: new CallbackProperty(() => labelLift(viewer.camera.positionCartographic.height), false),
        heightReference: HeightReference.CLAMP_TO_GROUND,
      } : undefined,
    });
  });
  // requestRenderMode 下新增实体不会自动重绘（地球 Cesium 工作区即为此模式）。
  viewer.scene.requestRender();
  return () => {
    if (viewer.isDestroyed()) return;
    for (const id of ids) {
      const entity = viewer.entities.getById(id);
      if (entity) viewer.entities.remove(entity);
    }
    viewer.scene.requestRender();
  };
}
