/** 地球 Cesium 的贴地经纬网：折线用 GroundPolylinePrimitive（与国界层同款，
 * 真正贴合地形；实体 polyline + clampToGround 在带地形的地球工作区会被地表吞掉）。
 * 标签沿用太阳系表面模式的规则：只画朝向相机的一面，随相机高度微调抬升。 */
import {
  ArcType, CallbackProperty, Cartesian2, Cartesian3, Color, ColorGeometryInstanceAttribute,
  Ellipsoid, GeometryInstance, GroundPolylineGeometry, GroundPolylinePrimitive, HeightReference,
  HorizontalOrigin, LabelStyle, PolylineColorAppearance, VerticalOrigin, type Viewer,
} from "cesium";
import { graticuleLines, labelFacesCamera } from "../SolarSystem/solarGraticule";

function tag(deg: number, pos: string, neg: string): string {
  if (Math.abs(deg) < 1e-6) return "0°";
  return `${Math.abs(deg)}°${deg > 0 ? pos : neg}`;
}

function sample(ellipsoid: Ellipsoid, kind: "parallel" | "meridian", value: number, step: number): Cartesian3[] {
  const count = kind === "parallel" ? Math.max(48, Math.round(360 / step)) : Math.max(24, Math.round(180 / step));
  const points: Cartesian3[] = [];
  for (let i = 0; i <= count; i++) {
    const t = kind === "parallel" ? -180 + (360 * i) / count : -90 + (180 * i) / count;
    points.push(Cartesian3.fromDegrees(kind === "parallel" ? t : value, kind === "parallel" ? value : t, 0, ellipsoid));
  }
  return points;
}

/** 安装贴地经纬网，返回拆除函数。requestRenderMode 下下一帧才提交图元，故连请求两次重绘。 */
export function installCesiumGraticule(viewer: Viewer, stepDeg: number): () => void {
  const ellipsoid = viewer.scene.globe.ellipsoid;
  const lines = graticuleLines(stepDeg);
  const color = ColorGeometryInstanceAttribute.fromColor(Color.WHITE.withAlpha(0.55));
  const instances = lines.map(line => new GeometryInstance({
    geometry: new GroundPolylineGeometry({
      positions: sample(ellipsoid, line.kind, line.value, stepDeg),
      // granularity 留默认（9999）：贴地线由地形瓦片细分层插值，手动设小值会让几何量爆炸、图元长期 not ready
      width: 1, arcType: ArcType.RHUMB,
    }),
    attributes: { color },
  }));
  const primitive = viewer.scene.groundPrimitives.add(new GroundPolylinePrimitive({
    geometryInstances: instances,
    appearance: new PolylineColorAppearance({ translucent: true }),
    // 贴地线几何在异步队列里可能长期 not ready（SwiftShader/后台标签页）；35 条线同步建足够快
    asynchronous: false,
  })) as GroundPolylinePrimitive;

  const ids: string[] = [];
  const labelStep = stepDeg >= 10 ? stepDeg : 30;
  lines.forEach((line, index) => {
    if (Math.abs(line.value) % labelStep >= 1e-6) return;
    const lat = line.kind === "parallel" ? line.value : 0;
    const lon = line.kind === "parallel" ? 0 : line.value;
    const anchor = Cartesian3.fromDegrees(lon, lat, 1000, ellipsoid);
    const id = `cesium-graticule-label-${index}`;
    ids.push(id);
    viewer.entities.add({
      id,
      position: anchor,
      label: {
        text: line.kind === "parallel" ? tag(line.value, "N", "S") : tag(line.value, "E", "W"),
        font: "11px sans-serif",
        fillColor: Color.WHITE,
        outlineColor: Color.BLACK,
        outlineWidth: 2,
        style: LabelStyle.FILL_AND_OUTLINE,
        show: new CallbackProperty(() => !viewer.isDestroyed() && labelFacesCamera(ellipsoid, viewer.camera.positionWC, anchor), false),
        horizontalOrigin: HorizontalOrigin.LEFT,
        verticalOrigin: VerticalOrigin.CENTER,
        pixelOffset: new Cartesian2(6, 0),
        heightReference: HeightReference.NONE,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  });
  const render = () => { if (!viewer.isDestroyed()) viewer.scene.requestRender(); };
  render();
  requestAnimationFrame(render);
  return () => {
    if (viewer.isDestroyed()) return;
    viewer.scene.groundPrimitives.remove(primitive);
    for (const id of ids) {
      const entity = viewer.entities.getById(id);
      if (entity) viewer.entities.remove(entity);
    }
    render();
    requestAnimationFrame(render);
  };
}
