/** 相机中心的 HYG 点状恒星背景；方向为 J2000 赤道系。 */
import { Cartesian3, Color, Matrix4, PointPrimitiveCollection, type Viewer } from "cesium";
import { skyRadius } from "./solarSky";
import { CATALOG_URL, countUpToMag, decodeCatalog, directionOf, starStyle } from "../../utils/cesium/starCatalog";
import { textOf, fill } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


/** radius：天球半径。太阳系全景用 skyRadius（盖过所有轨道）；月球 / 火星表面模式的远裁剪面只有 5e8 米，必须用旧的 8 倍相机距离。 */
export function installSolarStarfield(viewer: Viewer, onError: () => void, cameraDistance: () => number = () => Cartesian3.magnitude(viewer.camera.positionWC), radiusOf: (distance: number) => number = skyRadius): () => void {
  const scene = viewer.scene;
  if (scene.skyBox) scene.skyBox.show = false;
  scene.backgroundColor = Color.BLACK;
  const stars = scene.primitives.add(new PointPrimitiveCollection());
  // PointPrimitiveCollection 在 3D 模式下不会仅因 modelMatrix 改变而刷新包围球。
  // 不透明度为零的哨兵点通过公开位置接口触发包围球更新，避免相机移动后整片恒星被裁剪。
  const boundsSentinel = stars.add({position: Cartesian3.ZERO, pixelSize: 1, color: Color.TRANSPARENT});
  let boundsTick = false;
  const controller = new AbortController();
  let alive = true;
  fetch(CATALOG_URL, {signal: controller.signal}).then(response => {
    if (!response.ok) throw new Error(fill(textOf(currentLanguage(), P6C_SOLAR_DATA.solarStarfieldHttp, "p6cSolarData", "solarStarfieldHttp"), { status: String(response.status) }));
    return response.arrayBuffer();
  }).then(buffer => {
    if (!alive || viewer.isDestroyed()) return;
    const catalog = decodeCatalog(buffer);
    for (let i = 0, n = countUpToMag(catalog, 8.5); i < n; i++) {
      const [x,y,z] = directionOf(catalog.ra[i], catalog.dec[i]);
      const style = starStyle(catalog.mag[i], catalog.ci[i]);
      const position = new Cartesian3(x, y, z);
      // 明星轻微点光晕仍由点图元绘制，背景不使用天空纹理。
      if (catalog.mag[i] < 2) stars.add({position, pixelSize: style.size * 2.4, color: new Color(...style.rgb, 0.10)});
      stars.add({position, pixelSize: style.size, color: new Color(...style.rgb, style.alpha)});
    }
    scene.requestRender();
  }).catch(() => { if (alive && !controller.signal.aborted) onError(); });
  const matrix = new Matrix4();
  let lastX = NaN, lastY = NaN, lastZ = NaN, lastRadius = NaN;
  const remove = scene.preRender.addEventListener(() => {
    const radius = radiusOf(cameraDistance());
    const camera = scene.camera.positionWC;
    if (camera.x === lastX && camera.y === lastY && camera.z === lastZ && radius === lastRadius) return;
    lastX = camera.x; lastY = camera.y; lastZ = camera.z; lastRadius = radius;
    Matrix4.fromUniformScale(radius, matrix);
    Matrix4.setTranslation(matrix, scene.camera.positionWC, matrix);
    stars.modelMatrix = matrix;
    boundsTick = !boundsTick;
    boundsSentinel.position = new Cartesian3(boundsTick ? 1e-9 : 0, 0, 0);
  });
  return () => { alive = false; controller.abort(); remove(); if (!viewer.isDestroyed()) scene.primitives.remove(stars); };
}
