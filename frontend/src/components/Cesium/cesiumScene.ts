/** Cesium 场景外观与相机约束：银河天空盒、极冠、缩放范围。由 CesiumWorkspace 在创建 Viewer 后调用。 */

import { notchesFromWheel, smoothStep, ZOOM_PER_NOTCH } from "../../utils/cesium/wheelZoom";
import {
  CameraEventType, Cartesian2, Cartesian3, Color, ImageryLayer, Matrix3, Matrix4, PointPrimitiveCollection, Rectangle, SingleTileImageryProvider,
  SkyBox, TileMapServiceImageryProvider, Transforms, buildModuleUrl, type Viewer,
} from "cesium";
import type { CesiumImagerySpec } from "../../utils/cesium/imagery";

/**
 * 天空盒换成高分辨率银河全景：Cesium 默认天空盒贴图分辨率低，在高分屏上被放大成一团团模糊的斑。
 * 面图由 frontend/scripts/hdri_to_cubemap.py 从等距柱状 HDRI（Starfield.hdr，6000x3000）转出，
 * 每面 2048px，放在 public/skybox/starfield/。天空盒画在大气层之后，低空蓝天会自然盖住它。
 */
const SKY = "/skybox/starfield";
export function installSkyBox(viewer: Viewer): () => void {
  const scene = viewer.scene;
  // 月亮默认只受太阳照明（onlySunLighting），背光时就是天上一个纯黑的圆盘；谷歌地球的地球视图也不画月亮
  if (scene.moon) scene.moon.show = false;
  const old = scene.skyBox;
  scene.skyBox = new SkyBox({
    sources: {
      positiveX: `${SKY}/px.jpg`, negativeX: `${SKY}/nx.jpg`,
      positiveY: `${SKY}/py.jpg`, negativeY: `${SKY}/ny.jpg`,
      positiveZ: `${SKY}/pz.jpg`, negativeZ: `${SKY}/nz.jpg`,
    },
  });
  // 贴图异步加载，完成后 requestRenderMode 下需要再画一帧
  const timer = setTimeout(() => { if (!viewer.isDestroyed()) scene.requestRender(); }, 1500);
  if (old && !old.isDestroyed()) old.destroy();
  const removeStars = installStarPoints(viewer);
  return () => { clearTimeout(timer); removeStars(); };
}

/** 星点放在以相机为中心的这个半径上：远在地球之后（最远缩放 2.5e7 m），又在默认远裁剪面 5e8 m 之内 */
const STAR_RADIUS = 4e8;
/** 相机低于此高度隐藏星点：此时多半看到大气蓝天，天空盒会被大气盖住，点图元却不会（会"白天见星"） */
const STAR_MIN_HEIGHT = 120e3;

/**
 * 锐利的点状星星：天空盒贴图分辨率有限（约 16.7px/度，屏幕约 33px/度），星星直接放在贴图里会被放大成斑，
 * 所以脚本把星星从全景图里检测出来（stars.json：[经度, 纬度, 相对亮度, r, g, b]），这里画成点图元，
 * 贴图只保留银河弥散光——天文馆软件和谷歌地球都是"点状星 + 淡银河"的做法。
 * 坐标系与天空盒一致：天空盒在 TEME 系采样（SkyBoxVS: czm_temeToPseudoFixed），星点集合的模型矩阵也用
 * TEME→地固旋转，并平移到相机位置（无视差、永远在无穷远）。
 */
function installStarPoints(viewer: Viewer): () => void {
  const scene = viewer.scene;
  const stars = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  let alive = true;
  fetch(`${SKY}/stars.json`).then((r) => r.json()).then((list: number[][]) => {
    if (!alive || viewer.isDestroyed()) return;
    const d = Math.PI / 180;
    for (const [lon, lat, f, r, g, b] of list) {
      const cl = Math.cos(lat * d);
      const s = Math.sqrt(f);
      stars.add({
        position: new Cartesian3(cl * Math.cos(lon * d) * STAR_RADIUS, cl * Math.sin(lon * d) * STAR_RADIUS, Math.sin(lat * d) * STAR_RADIUS),
        pixelSize: 1 + 2.2 * s,
        // 颜色向白色收一点：检测到的颜色是单像素的，饱和度偏高
        color: new Color(0.45 + 0.55 * r, 0.45 + 0.55 * g, 0.45 + 0.55 * b, Math.min(1, 0.3 + 1.1 * s)),
      });
    }
    scene.requestRender();
  }).catch((e) => console.warn("stars.json:", e));

  const rot = new Matrix3();
  const m = new Matrix4();
  const follow = () => {
    const cam = scene.camera;
    const r = Transforms.computeTemeToPseudoFixedMatrix(viewer.clock.currentTime, rot) ?? Matrix3.IDENTITY;
    stars.modelMatrix = Matrix4.fromRotationTranslation(r, cam.positionWC, m);
    stars.show = (cam.positionCartographic?.height ?? Infinity) > STAR_MIN_HEIGHT;
  };
  const remove = scene.preRender.addEventListener(follow);
  return () => {
    alive = false;
    remove();
    if (!viewer.isDestroyed()) scene.primitives.remove(stars);
  };
}

/**
 * 极冠：栅格影像只到 ±85.05°（Web Mercator），两极用纯色补齐，颜色随底图。返回清理函数。
 * 做成**影像图层**而不是贴地图元：影像会经过和底图相同的光照/地面大气着色，颜色才对得上；
 * 先前用不受光照的纯色贴地图元，远看地表被大气提亮，极冠就成了一块突兀的黑盘。
 */
export function installPolarFill(viewer: Viewer, spec: CesiumImagerySpec): () => void {
  return spec.underlay ? installPolarUnderlay(viewer, spec.underlay) : installPolarCaps(viewer, spec.poles);
}

/**
 * 在底图下面垫一层 Cesium 自带的 Natural Earth II（EPSG:4326、覆盖到 ±90°、本地文件不走网络），
 * 两极显示真实海洋/冰盖而不是纯色；按底图调色（深色底图去色压暗）。底图其余区域盖在它上面。
 */
function installPolarUnderlay(viewer: Viewer, tone: NonNullable<CesiumImagerySpec["underlay"]>): () => void {
  const layer = ImageryLayer.fromProviderAsync(TileMapServiceImageryProvider.fromUrl(buildModuleUrl("Assets/Textures/NaturalEarthII")), {});
  layer.brightness = tone.brightness;
  layer.contrast = tone.contrast;
  layer.saturation = tone.saturation;
  viewer.imageryLayers.add(layer);
  viewer.imageryLayers.lowerToBottom(layer);
  viewer.scene.requestRender();
  return () => {
    if (viewer.isDestroyed()) return;
    viewer.imageryLayers.remove(layer, true);
    viewer.scene.requestRender();
  };
}

function installPolarCaps(viewer: Viewer, poles: { north: string; south: string }): () => void {
  // 起点比 85.0511° 略低一点点，与影像边缘重叠，避免露出一条缝
  const EDGE = 85.04;
  const solid = (css: string) => {
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    const g = c.getContext("2d")!;
    g.fillStyle = css;
    g.fillRect(0, 0, 4, 4);
    return c.toDataURL("image/png");
  };
  const cap = (south: number, north: number, css: string) => viewer.imageryLayers.addImageryProvider(
    new SingleTileImageryProvider({ url: solid(css), tileWidth: 4, tileHeight: 4, rectangle: Rectangle.fromDegrees(-180, south, 180, north) }),
  );
  const layers = [cap(EDGE, 90, poles.north), cap(-90, -EDGE, poles.south)];
  viewer.scene.requestRender();
  return () => {
    if (viewer.isDestroyed()) return;
    for (const l of layers) viewer.imageryLayers.remove(l, true);
    viewer.scene.requestRender();
  };
}

/**
 * 相机约束：操作方式沿用 Cesium 默认，与二维一致——左键拖动平移、右键拖动/滚轮缩放（朝光标）、
 * 中键拖动倾斜和旋转；Shift+左键环视。这里只补上距离范围：
 * 最远 2.5 万 km（整个地球满屏略有余量），否则滚轮一直缩小会飞到太空深处、只剩太阳和星星；
 * 最近 30 m，配合碰撞检测不钻进地形和建筑。
 */
export function configureCamera(viewer: Viewer): () => void {
  const c = viewer.scene.screenSpaceCameraController;
  c.minimumZoomDistance = MIN_HEIGHT;
  c.maximumZoomDistance = MAX_HEIGHT;
  c.enableCollisionDetection = true;
  // 滚轮缩放改由 installWheelZoom 接管（右键拖动、双指捏合仍用 Cesium 自带）
  c.zoomEventTypes = [CameraEventType.RIGHT_DRAG, CameraEventType.PINCH];
  return installWheelZoom(viewer);
}

const MIN_HEIGHT = 30;
const MAX_HEIGHT = 2.5e7;

/**
 * 谷歌地球式滚轮缩放（实测行为见 utils/cesium/wheelZoom）：每格视距 ×0.87、平滑动画、光标下的地点不动，
 * 并且**相对地表的视角不变**（俯视时一直俯视）。每帧两步：
 *  1. 沿视线方向推近/拉远（朝向不变），推进量按到画面中心地表点的距离算；
 *  2. 让相机绕地心转一个角度，把缩放前光标下的地点转回光标下——绕地心转动不改变相机相对地表的姿态。
 * 先前的做法是相机沿"相机→光标地点"的直线移动：光标不在画面中心时相机会绕地球侧移，而朝向在世界系里
 * 不变，于是越滚越斜、地平线歪掉（用户实测"交互癫了"）。
 */
function installWheelZoom(viewer: Viewer): () => void {
  const scene = viewer.scene;
  const canvas = scene.canvas;
  const ellipsoid = scene.globe.ellipsoid;
  let remaining = 0;               // 剩余的对数缩放量（ln 倍率，正 = 拉远）
  let target: Cartesian3 | null = null;   // 光标下的地表点（椭球面）
  let cursor = new Cartesian2();
  let raf = 0;
  let last = 0;

  const pickEll = (pos: Cartesian2) => scene.camera.pickEllipsoid(pos, ellipsoid) ?? null;

  /** 绕地心转动相机，使屏幕位置 cursor 下的地表点回到 target。 */
  const keepUnderCursor = () => {
    if (!target) return;
    const now = pickEll(cursor);
    if (!now) return;
    const a = Cartesian3.normalize(now, new Cartesian3());
    const b = Cartesian3.normalize(target, new Cartesian3());
    const angle = Math.acos(Math.min(1, Math.max(-1, Cartesian3.dot(a, b))));
    if (angle < 1e-10) return;
    const axis = Cartesian3.normalize(Cartesian3.cross(a, b, new Cartesian3()), new Cartesian3());
    const cam = scene.camera;
    // Camera.rotate 转的是相机（等效于地球反向转），所以取负角；浏览器实测确认方向（正角时 40/40 次转反）。
    // 保留结果校验兜底：万一转反就转回来
    cam.rotate(axis, -angle);
    const check = pickEll(cursor);
    if (check && Cartesian3.distance(check, target) > Cartesian3.distance(now, target)) cam.rotate(axis, 2 * angle);
  };

  const frame = (t: number) => {
    raf = 0;
    if (viewer.isDestroyed()) return;
    const step = smoothStep(remaining, t - last);
    last = t;
    remaining -= step;
    const cam = scene.camera;
    const center = pickEll(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const d = center ? Cartesian3.distance(cam.positionWC, center) : (cam.positionCartographic?.height ?? 0);
    const forward = d * (1 - Math.exp(step));   // 正 = 推近
    cam.moveForward(forward);
    const carto = cam.positionCartographic;
    const ground = (carto && scene.globe.getHeight(carto)) ?? 0;
    if (carto && ((forward > 0 && carto.height - ground < MIN_HEIGHT) || (forward < 0 && carto.height > MAX_HEIGHT))) {
      cam.moveBackward(forward);   // 越界：撤回这一步并停止
      remaining = 0;
    } else {
      keepUnderCursor();
    }
    scene.requestRender();
    if (Math.abs(remaining) > 1e-4) raf = requestAnimationFrame(frame);
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const n = notchesFromWheel(e.deltaY, e.deltaMode);
    if (n === 0) return;
    const r = canvas.getBoundingClientRect();
    cursor = new Cartesian2(e.clientX - r.left, e.clientY - r.top);
    // 光标在太空里（拾取不到地表）时 target 为 null：只沿视线缩放
    target = pickEll(cursor);
    remaining += -n * Math.log(ZOOM_PER_NOTCH);   // n>0 拉远：ln(1/0.87)>0
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  };
  canvas.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    canvas.removeEventListener("wheel", onWheel);
    if (raf) cancelAnimationFrame(raf);
  };
}
