/** Cesium 场景外观与相机约束：星表星空、极冠、缩放范围。由 CesiumWorkspace 在创建 Viewer 后调用。 */

import { accumulateZoom, notchesFromWheel, smoothStep, ZOOM_PER_NOTCH } from "../../utils/cesium/wheelZoom";
import { createCameraMotion, createInputLease, type CameraMotion } from "../../utils/cesium/cameraMotion";
import { zoomReference } from "../../utils/cesium/zoomReference";
import { targetOrientation } from "../../utils/cesium/targetOrientation";
import { cursorRotation } from "../../utils/cesium/cursorRotation";
import { dblClickZoomLn, isClick, keyAction } from "../../utils/cesium/mapControls";
import { closeContextMenu, openContextMenu } from "../../utils/contextMenuBus";
import { readCesiumView } from "./cesiumCamera";
import { boundedForward } from "../../utils/cesium/zoomBounds";
import {
  CameraEventType, Cartesian2, Cartesian3, Cartographic, Color, HeadingPitchRange, ImageryLayer, KeyboardEventModifier, Math as CMath,
  Matrix3, Matrix4, PointPrimitiveCollection, Rectangle, ScreenSpaceEventHandler, ScreenSpaceEventType, SingleTileImageryProvider,
  TileMapServiceImageryProvider, Transforms, buildModuleUrl, type Viewer,
} from "cesium";
import type { CesiumImagerySpec } from "../../utils/cesium/imagery";
import { gradeFor } from "../../utils/cesium/look";
import { sseForHeight } from "../../utils/cesium/surfaceDetail";
import { nearAtmosphereFor as atmosphereFor } from "../../utils/cesium/atmosphere";
import { installScatteringQuality } from '../../utils/cesium/sceneAtmosphere';
import { CATALOG_URL, countUpToMag, decodeCatalog, directionOf, starStyle } from "../../utils/cesium/starCatalog";
import { useLayerStatusStore } from "../../store/layerStatusStore";

/**
 * 星空：用 HYG 星表中不暗于 7.5 等的恒星绘制点图元，按星等设置大小和透明度，按色指数设置颜色。
 * 星表坐标采用 J2000 赤道系；点集合经 TEME→地固旋转并跟随相机位置。
 * 相机高度低于 STAR_MIN_HEIGHT 时隐藏星点；关闭默认天空盒和月亮，背景设为黑色。
 */
const STAR_MAX_MAG = 7.5;
/** 星点放在以相机为中心的这个半径上：远在地球之后（最远缩放 2.5e7 m），又在默认远裁剪面 5e8 m 之内 */
const STAR_RADIUS = 4e8;
/** 相机低于此高度隐藏星空：此时多半看到大气蓝天，点图元却不会被大气盖住（会"白天见星"） */
const STAR_MIN_HEIGHT = 120e3;
export function installStarfield(viewer: Viewer): () => void {
  const scene = viewer.scene;
  if (scene.moon) scene.moon.show = false;
  if (scene.skyBox) scene.skyBox.show = false;
  scene.backgroundColor = Color.BLACK;

  const stars = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  let alive = true;

  // 星表失败原本只在 console 唁嚷一句、三维星空静默为空。这里接入 layerStatusStore：
  // 状态栏的「信源异常」会给出可见提示（"cesium-starfield" 不是图层面板图层，
  // 只出现在状态栏汇总与诊断文案里，见 mapDiagnostics.starfieldLoadFailed）。
  useLayerStatusStore.getState().markLoading("cesium-starfield");
  fetch(CATALOG_URL)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
    .then((buf) => {
      if (!alive || viewer.isDestroyed()) return;
      const cat = decodeCatalog(buf);
      const n = countUpToMag(cat, STAR_MAX_MAG);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = directionOf(cat.ra[i], cat.dec[i]);
        const s = starStyle(cat.mag[i], cat.ci[i]);
        stars.add({
          position: new Cartesian3(x * STAR_RADIUS, y * STAR_RADIUS, z * STAR_RADIUS),
          pixelSize: s.size,
          color: new Color(s.rgb[0], s.rgb[1], s.rgb[2], s.alpha),
        });
      }
      useLayerStatusStore.getState().markOk("cesium-starfield");
      scene.requestRender();
    })
    .catch((e) => {
      if (!alive) return;
      useLayerStatusStore.getState().markError("cesium-starfield", e instanceof Error ? e.message : String(e), "starfieldLoadFailed");
      console.warn("Star catalog failed to load; the 3D sky is empty:", e);
    });

  const rot = new Matrix3();
  const m = new Matrix4();
  const follow = () => {
    const cam = scene.camera;
    const r = Transforms.computeTemeToPseudoFixedMatrix(viewer.clock.currentTime, rot) ?? Matrix3.IDENTITY;
    Matrix4.fromRotationTranslation(r, cam.positionWC, m);
    stars.modelMatrix = m;
    const up = (cam.positionCartographic?.height ?? Infinity) > STAR_MIN_HEIGHT;
    stars.show = up;
  };
  const remove = scene.preRender.addEventListener(follow);
  return () => {
    alive = false;
    remove();
    // 离开三维工作区就撤掉状态条目，别让残留的 error 跑到二维地图的状态栏
    useLayerStatusStore.getState().clear("cesium-starfield");
    if (!viewer.isDestroyed()) scene.primitives.remove(stars);
  };
}

/** Apply height-dependent sky and ground scattering; restore the pre-install values on disposal. */
export function installAtmosphere(viewer: Viewer): () => void {
  const scene = viewer.scene;
  const sky = scene.skyAtmosphere;
  const ground = scene.globe;
  if (!sky) return () => {};
  const removeQuality = installScatteringQuality(viewer);

  const beforeSky = {
    atmosphereLightIntensity: sky.atmosphereLightIntensity,
    atmosphereRayleighCoefficient: sky.atmosphereRayleighCoefficient,
    atmosphereRayleighScaleHeight: sky.atmosphereRayleighScaleHeight,
    saturationShift: sky.saturationShift,
    brightnessShift: sky.brightnessShift,
  };
  const beforeGround = {
    atmosphereLightIntensity: ground.atmosphereLightIntensity,
    atmosphereRayleighCoefficient: ground.atmosphereRayleighCoefficient,
    atmosphereRayleighScaleHeight: ground.atmosphereRayleighScaleHeight,
    atmosphereSaturationShift: ground.atmosphereSaturationShift,
    atmosphereBrightnessShift: ground.atmosphereBrightnessShift,
    atmosphereHueShift: ground.atmosphereHueShift,
  };

  const setRayleigh = (target: typeof sky | typeof ground, [x, y, z]: [number, number, number]) => {
    const current = target.atmosphereRayleighCoefficient;
    if (current.x !== x || current.y !== y || current.z !== z) target.atmosphereRayleighCoefficient = new Cartesian3(x, y, z);
  };

  const update = () => {
    const { sky: nextSky, ground: nextGround } = atmosphereFor(scene.camera.positionCartographic?.height ?? NaN);
    if (sky.atmosphereLightIntensity !== nextSky.atmosphereLightIntensity) sky.atmosphereLightIntensity = nextSky.atmosphereLightIntensity;
    setRayleigh(sky, nextSky.atmosphereRayleighCoefficient);
    if (sky.atmosphereRayleighScaleHeight !== nextSky.atmosphereRayleighScaleHeight) sky.atmosphereRayleighScaleHeight = nextSky.atmosphereRayleighScaleHeight;
    if (sky.saturationShift !== nextSky.saturationShift) sky.saturationShift = nextSky.saturationShift;
    if (sky.brightnessShift !== nextSky.brightnessShift) sky.brightnessShift = nextSky.brightnessShift;
    if (ground.atmosphereLightIntensity !== nextGround.atmosphereLightIntensity) ground.atmosphereLightIntensity = nextGround.atmosphereLightIntensity;
    setRayleigh(ground, nextGround.atmosphereRayleighCoefficient);
    if (ground.atmosphereRayleighScaleHeight !== nextGround.atmosphereRayleighScaleHeight) ground.atmosphereRayleighScaleHeight = nextGround.atmosphereRayleighScaleHeight;
    if (ground.atmosphereSaturationShift !== nextGround.atmosphereSaturationShift) ground.atmosphereSaturationShift = nextGround.atmosphereSaturationShift;
    if (ground.atmosphereBrightnessShift !== nextGround.atmosphereBrightnessShift) ground.atmosphereBrightnessShift = nextGround.atmosphereBrightnessShift;
    if (ground.atmosphereHueShift !== nextGround.atmosphereHueShift) ground.atmosphereHueShift = nextGround.atmosphereHueShift;
  };
  const remove = scene.preRender.addEventListener(update);
  update();
  return () => {
    remove();
    removeQuality();
    if (viewer.isDestroyed()) return;
    Object.assign(sky, beforeSky);
    Object.assign(ground, beforeGround);
    scene.requestRender();
  };
}

/**
 * 地表细节：按相机高度调 globe.maximumScreenSpaceError（见 utils/cesium/surfaceDetail），
 * 远景用更高层级的瓦片，去掉低层级放大造成的颗粒感。只在值变化时写；清理时还原安装前的值。
 */
export function installSurfaceDetail(viewer: Viewer): () => void {
  const globe = viewer.scene.globe;
  const original = globe.maximumScreenSpaceError;
  const remove = viewer.scene.preRender.addEventListener(() => {
    const sse = sseForHeight(viewer.scene.camera.positionCartographic?.height ?? NaN);
    if (Math.abs(globe.maximumScreenSpaceError - sse) > 1e-6) globe.maximumScreenSpaceError = sse;
  });
  return () => {
    remove();
    if (!viewer.isDestroyed()) { viewer.scene.globe.maximumScreenSpaceError = original; viewer.scene.requestRender(); }
  };
}

/**
 * 按相机高度给卫星底图调色；太阳与昼夜光照由现实模式独立管理。
 * 返回清理函数：还原调色。
 */
export function installLook(viewer: Viewer, layers: ImageryLayer[]): () => void {
  const scene = viewer.scene;
  const remove = scene.preRender.addEventListener(() => {
    const cam = scene.camera;
    const g = gradeFor(cam.positionCartographic?.height ?? 0);
    for (const base of layers) { base.hue = g.hue; base.saturation = g.saturation; base.brightness = g.brightness; base.gamma = g.gamma; base.contrast = g.contrast; }
  });
  scene.requestRender();
  return () => {
    remove();
    if (viewer.isDestroyed()) return;
    for (const base of layers) if (!base.isDestroyed()) { base.hue = 0; base.saturation = 1; base.brightness = 1; base.gamma = 1; base.contrast = 1; }
    scene.requestRender();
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
export interface CameraNavigation {
  setSuspended?: (suspended: boolean) => void;
  dispose: () => void;
  zoom: (levels: number) => void;
  orient: (north: boolean, top: boolean) => void;
}
/** 行星表面复用同一套手势时，只改高度上限并关掉地球地图右键菜单。 */
export interface CameraSetup {
  minHeight?: number;
  maxHeight?: number;
  contextMenu?: boolean;
}
export function configureCamera(viewer: Viewer, setup: CameraSetup = {}): CameraNavigation {
  const minHeight = setup.minHeight ?? MIN_HEIGHT;
  const maxHeight = setup.maxHeight ?? MAX_HEIGHT;
  const contextMenu = setup.contextMenu !== false;
  const c = viewer.scene.screenSpaceCameraController;
  c.minimumZoomDistance = minHeight;
  c.maximumZoomDistance = maxHeight;
  c.enableCollisionDetection = true;
  // 滚轮缩放改由 installWheelZoom 接管（右键拖动、双指捏合仍用 Cesium 自带）
  c.zoomEventTypes = [CameraEventType.RIGHT_DRAG, CameraEventType.PINCH];
  const lease = createInputLease(c);
  const motion = createCameraMotion(requestAnimationFrame, cancelAnimationFrame, () => performance.now(), lease.release);
  const prepare = () => { viewer.camera.cancelFlight(); lease.custom(); };
  let wheel = installWheelZoom(viewer, motion, prepare, minHeight, maxHeight);
  let controls = installMapControls(viewer, wheel.zoomBy, motion, prepare, contextMenu);
  let suspended = false, disposed = false;
  const takeover = () => { if (!suspended) { motion.cancel(); lease.native(); } };
  const blur = () => { if (!suspended) motion.cancel(); };
  const hidden = () => { if (document.hidden && !suspended) motion.cancel(); };
  const canvas = viewer.scene.canvas;
  canvas.addEventListener("pointerdown", takeover);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", hidden);
  return {
    setSuspended: (value) => {
      if (disposed || viewer.isDestroyed() || value === suspended) return;
      if (value) {
        motion.cancel(); wheel.dispose(); controls.dispose(); lease.custom(); suspended = true;
      } else {
        lease.native(); wheel = installWheelZoom(viewer, motion, prepare, minHeight, maxHeight);
        controls = installMapControls(viewer, wheel.zoomBy, motion, prepare, contextMenu); suspended = false;
      }
    },
    zoom: (levels) => { if (!suspended && !disposed) wheel.zoomBy(-levels * Math.LN2, new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2)); },
    orient: (north, top) => { if (!suspended && !disposed) controls.orient(north, top); },
    dispose: () => {
      canvas.removeEventListener("pointerdown", takeover);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hidden);
      if (disposed) return;
      disposed = true; motion.cancel(); lease.native();
      if (!suspended) { controls.dispose(); wheel.dispose(); }
    },
  };
}

const MIN_HEIGHT = 30;
const MAX_HEIGHT = 2.5e7;

/**
 * 谷歌地球式滚轮缩放（实测行为见 utils/cesium/wheelZoom）：每格视距 ×0.8、平滑动画、光标下的地点不动，
 * 并且**相对地表的视角不变**（俯视时一直俯视）。每帧两步：
 *  1. 沿视线方向推近/拉远（朝向不变），推进量按到画面中心地表点的距离算；
 *  2. 让相机绕地心转一个角度，把缩放前光标下的地点转回光标下——绕地心转动不改变相机相对地表的姿态。
 * 先前的做法是相机沿"相机→光标地点"的直线移动：光标不在画面中心时相机会绕地球侧移，而朝向在世界系里
 * 不变，于是越滚越斜、地平线歪掉（用户实测"交互癫了"）。
 */
interface WheelZoom { dispose: () => void; zoomBy: (lnFactor: number, anchor: Cartesian2 | null) => void }
function installWheelZoom(viewer: Viewer, motion: CameraMotion, prepare: () => void, minHeight = MIN_HEIGHT, maxHeight = MAX_HEIGHT): WheelZoom {
  const scene = viewer.scene;
  const canvas = scene.canvas;
  const ellipsoid = scene.globe.ellipsoid;
  let remaining = 0;               // 剩余的对数缩放量（ln 倍率，正 = 拉远）
  let target: Cartesian3 | null = null;   // 光标下的地表点（椭球面）
  let cursor = new Cartesian2();
  let referenceEllipsoid = ellipsoid;

  /** 绕地心转动相机，使屏幕位置 cursor 下的地表点回到 target。 */
  const keepUnderCursor = () => {
    if (!target) return;
    const now = scene.camera.pickEllipsoid(cursor, referenceEllipsoid);
    if (!now) return;
    const rotation = cursorRotation(now, target);
    if (!rotation) return;
    const { axis, angle } = rotation;
    const cam = scene.camera;
    // Camera.rotate 转的是相机（等效于地球反向转），所以取负角；浏览器实测确认方向（正角时 40/40 次转反）。
    // 保留结果校验兜底：万一转反就转回来
    cam.rotate(axis, -angle);
    const check = scene.camera.pickEllipsoid(cursor, referenceEllipsoid);
    if (check && Cartesian3.distance(check, target) > Cartesian3.distance(now, target)) cam.rotate(axis, 2 * angle);
  };

  const frame = (dt: number) => {
    if (viewer.isDestroyed()) return false;
    const step = smoothStep(remaining, dt);
    remaining -= step;
    const cam = scene.camera;
    const center = cam.pickEllipsoid(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2), referenceEllipsoid);
    const d = center ? Cartesian3.distance(cam.positionWC, center) : (cam.positionCartographic?.height ?? 0);
    const forward = d * (1 - Math.exp(step));   // 正 = 推近
    const carto = cam.positionCartographic;
    const ground = (carto && scene.globe.getHeight(carto)) ?? 0;
    const allowed = boundedForward(cam.positionWC, cam.directionWC, forward, ground + minHeight, maxHeight, ellipsoid);
    cam.moveForward(allowed);
    if (Math.abs(allowed - forward) > 1e-6) remaining = 0;
    keepUnderCursor();
    scene.requestRender();
    return Math.abs(remaining) > 1e-4;
  };

  /** 累加缩放：lnFactor 为对数视距倍率（正 = 拉远），anchor 为锚定的屏幕位置（null = 只沿视线缩放）。 */
  const zoomBy = (lnFactor: number, anchor: Cartesian2 | null) => {
    if (!Number.isFinite(lnFactor) || lnFactor === 0) return;
    const running = motion.running("zoom");
    if (!running) remaining = 0;
    if (anchor) {
      if (!running || Cartesian2.distance(cursor, anchor) > 2) {
        cursor = Cartesian2.clone(anchor);
        const reference = zoomReference(scene, anchor);
        target = reference.target;
        referenceEllipsoid = reference.ellipsoid;
      }
    } else { target = null; referenceEllipsoid = ellipsoid; }
    remaining = accumulateZoom(remaining, lnFactor);
    if (!running) { motion.start("zoom", frame); prepare(); }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const n = notchesFromWheel(e.deltaY, e.deltaMode);
    if (n === 0) return;
    const r = canvas.getBoundingClientRect();
    // 光标在太空里（拾取不到地表）时 target 为 null：只沿视线缩放
    zoomBy(-n * Math.log(ZOOM_PER_NOTCH), new Cartesian2(e.clientX - r.left, e.clientY - r.top));   // n>0 拉远
  };
  canvas.addEventListener("wheel", onWheel, { passive: false });
  return {
    zoomBy,
    dispose: () => {
      canvas.removeEventListener("wheel", onWheel);
      if (motion.running("zoom")) motion.cancel();
    },
  };
}

/**
 * 与二维 MapLibre「三维地球模式」对齐的其余交互（纯计算见 utils/cesium/mapControls）：
 *  - 双击放大一级、Shift+双击缩小一级（以光标处为锚点）；
 *  - 键盘（画布获得焦点时）：方向键平移 100 px，Shift+左右旋转 15°、Shift+上下调俯仰 10°，+/- 缩放；
 *  - 右键点击（几乎没动）弹出与二维同一个右键菜单，右键拖动仍是缩放（二维一致）。
 * 先前双击在 Cesium 里没有任何反应。
 */
function installMapControls(viewer: Viewer, zoomBy: WheelZoom["zoomBy"], motion: CameraMotion, prepare: () => void, contextMenu = true) {
  const scene = viewer.scene;
  const canvas = scene.canvas;
  const ellipsoid = scene.globe.ellipsoid;
  const pickEll = (pos: Cartesian2) => scene.camera.pickEllipsoid(pos, ellipsoid) ?? null;
  const center = () => new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);

  // 双击：先拿掉 Viewer 默认的"双击跟踪实体"，再注册我们的
  viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  const handler = new ScreenSpaceEventHandler(canvas);
  handler.setInputAction((e: { position: Cartesian2 }) => zoomBy(dblClickZoomLn(false), e.position), ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  handler.setInputAction((e: { position: Cartesian2 }) => zoomBy(dblClickZoomLn(true), e.position), ScreenSpaceEventType.LEFT_DOUBLE_CLICK, KeyboardEventModifier.SHIFT);

  // 平滑动画：每帧取走剩余量的一部分
  const animate = (kind: "pan" | "orient", frame: (dtMs: number) => boolean) => {
    motion.start(kind, (dt) => {
      if (viewer.isDestroyed()) return false;
      const more = frame(dt);
      scene.requestRender();
      return more;
    });
    prepare();
  };

  /** 平移：把"画面中心偏移 (dx,dy) 像素处的地点"转到画面中心（方向键按屏幕方向，不受方位影响）。 */
  const pan = (dx: number, dy: number) => {
    const c = center();
    const from = pickEll(new Cartesian2(c.x + dx, c.y + dy)), to = pickEll(c);
    if (!from || !to) return;
    const rot = cursorRotation(to, from);
    if (!rot) return;
    let remaining = rot.angle;
    animate("pan", (dt) => {
      const step = smoothStep(remaining, dt, 90);
      remaining -= step;
      scene.camera.rotate(rot.axis, -step);   // 与滚轮锚定同一约定：Camera.rotate 转相机，取负角
      return remaining > 1e-6;
    });
  };

  /**
   * 绕画面中心地点改方位/俯仰（角度，度）。快速连按时目标累加（不是各自从当前读数起算，否则两段动画互相覆盖，
   * 实测先右 15° 再左 15° 会停在 +13.67° 而不是回到原位）：动画进行中沿用同一个目标点与最终角度，
   * 每帧向最终角度指数趋近。
   */
  const orient: { running: boolean; target: Cartesian3; range: number; heading: number; pitch: number; toHeading: number; toPitch: number } =
    { running: false, target: new Cartesian3(), range: 0, heading: 0, pitch: 0, toHeading: 0, toPitch: 0 };
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__ggipOrient = orient;   // 调试句柄（仅开发）
  const reorient = (dBearing: number, dPitch: number, north = false, top = false) => {
    const running = motion.running("orient");
    if (!running) {
      const v0 = readCesiumView(viewer);
      if (!v0) return;
      orient.target = zoomReference(scene, center()).target ?? Cartesian3.fromDegrees(v0.lon, v0.lat, 0,ellipsoid);
      orient.range = Cartesian3.distance(scene.camera.positionWC, orient.target);
      const attitude = targetOrientation(orient.target, scene.camera.directionWC, scene.camera.upWC,ellipsoid);
      orient.heading = orient.toHeading = attitude.heading;
      orient.pitch = orient.toPitch = attitude.pitch;
    }
    orient.toHeading += CMath.toRadians(dBearing);
    orient.toPitch = Math.max(CMath.toRadians(-90), Math.min(CMath.toRadians(-5), orient.toPitch + CMath.toRadians(dPitch)));
    if (north) orient.toHeading = orient.heading + CMath.negativePiToPi(-orient.heading);
    if (top) orient.toPitch = -CMath.PI_OVER_TWO;
    if (running) return;
    orient.running = true;
    animate("orient", (dt) => {
      const f = 1 - Math.exp(-dt / 70);
      orient.heading += (orient.toHeading - orient.heading) * f;
      orient.pitch += (orient.toPitch - orient.pitch) * f;
      const done = Math.abs(orient.toHeading - orient.heading) < 1e-4 && Math.abs(orient.toPitch - orient.pitch) < 1e-4;
      if (done) { orient.heading = orient.toHeading; orient.pitch = orient.toPitch; orient.running = false; }
      scene.camera.lookAt(orient.target, new HeadingPitchRange(orient.heading, orient.pitch, orient.range));
      scene.camera.lookAtTransform(Matrix4.IDENTITY);
      return !done;
    });
  };

  if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
  const onPointerDown = () => canvas.focus({ preventScroll: true });
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const a = keyAction(e.key, e.shiftKey);
    if (!a) return;
    e.preventDefault();
    if (a.type === "pan") pan(a.dx, a.dy);
    else if (a.type === "bearing") reorient(a.deg, 0);
    else if (a.type === "pitch") reorient(0, a.deg);
    else zoomBy(-a.levels * Math.LN2, center());
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("keydown", onKeyDown);

  // 右键：点击 = 菜单；拖动 = 缩放（Cesium 自带，不拦截）
  let rightDown: { x: number; y: number; t: number } | null = null;
  const onMouseDown = (e: MouseEvent) => {
    closeContextMenu();
    rightDown = e.button === 2 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button !== 2 || !rightDown) return;
    const d = rightDown; rightDown = null;
    if (!isClick(e.clientX - d.x, e.clientY - d.y, performance.now() - d.t)) return;
    const r = canvas.getBoundingClientRect();
    if (!contextMenu) return;
    const hit = pickEll(new Cartesian2(e.clientX - r.left, e.clientY - r.top));
    if (!hit) return;   // 点在球体外的太空里：不弹菜单（与二维一致）
    const g = Cartographic.fromCartesian(hit,ellipsoid);
    openContextMenu({ screenX: e.clientX, screenY: e.clientY, lon: CMath.toDegrees(g.longitude), lat: CMath.toDegrees(g.latitude), engine: "cesium" });
  };
  const onContextMenu = (e: Event) => e.preventDefault();
  canvas.addEventListener("pointerdown", onMouseDown);
  window.addEventListener("pointerup", onMouseUp);
  canvas.addEventListener("contextmenu", onContextMenu);
  const removeMoveStart = scene.camera.moveStart.addEventListener(closeContextMenu);

  return { orient: (north: boolean, top: boolean) => reorient(0, 0, north, top), dispose: () => {
    handler.destroy();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("pointerdown", onMouseDown);
    window.removeEventListener("pointerup", onMouseUp);
    canvas.removeEventListener("contextmenu", onContextMenu);
    removeMoveStart();
  } };
}
