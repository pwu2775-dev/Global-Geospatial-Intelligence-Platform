/** Cesium 场景外观与相机约束：星表星空、极冠、缩放范围。由 CesiumWorkspace 在创建 Viewer 后调用。 */

import { notchesFromWheel, smoothStep, ZOOM_PER_NOTCH } from "../../utils/cesium/wheelZoom";
import { cursorRotation } from "../../utils/cesium/cursorRotation";
import { dblClickZoomLn, isClick, keyAction } from "../../utils/cesium/mapControls";
import { closeContextMenu, openContextMenu } from "../../utils/contextMenuBus";
import { readCesiumView } from "./cesiumCamera";
import { boundedForward } from "../../utils/cesium/zoomBounds";
import {
  BillboardCollection, CameraEventType, Cartesian2, Cartesian3, Cartographic, Color, HeadingPitchRange, ImageryLayer, KeyboardEventModifier, Math as CMath,
  Matrix3, Matrix4, PointPrimitiveCollection, Rectangle, ScreenSpaceEventHandler, ScreenSpaceEventType, SingleTileImageryProvider,
  TileMapServiceImageryProvider, Transforms, buildModuleUrl, type Viewer,
} from "cesium";
import type { CesiumImagerySpec } from "../../utils/cesium/imagery";
import { CATALOG_URL, countUpToMag, decodeCatalog, directionOf, glowGrid, starStyle } from "../../utils/cesium/starCatalog";

/**
 * 星空（对标 NASA「Eyes on the Solar System」，不用任何星空图片）：
 *  - 点：真实星表（HYG，约 10 万颗）里不暗于 7.5 等的约 2.6 万颗，按视星等定大小/亮度、按色指数定颜色，画成点图元，永远锐利；
 *  - 银河：用星表自身的密度算出一张 96×48 的弥散光网格，每格放一个程序生成的柔光点（canvas 径向渐变，不是图片素材）。
 * 之前用 HDRI 贴图做天空盒，6000 像素宽的全景图在高分屏上被放大约 2 倍，星星必然发糊。
 * 默认天空盒（低分辨率图片）和月亮（背光时是纯黑圆盘）关掉。
 * 坐标系：星表是 J2000 赤道系；点集合的模型矩阵用 TEME→地固旋转并平移到相机位置（无视差、永远在无穷远）。
 */
const STAR_MAX_MAG = 7.5;
/** 星点放在以相机为中心的这个半径上：远在地球之后（最远缩放 2.5e7 m），又在默认远裁剪面 5e8 m 之内 */
const STAR_RADIUS = 4e8;
/** 相机低于此高度隐藏星空：此时多半看到大气蓝天，点图元却不会被大气盖住（会"白天见星"） */
const STAR_MIN_HEIGHT = 120e3;
const GLOW_W = 96;
const GLOW_H = 48;

/** 程序生成的柔光点（白色，中心不透明、边缘渐隐），用作银河弥散光的单元。 */
function softDotCanvas(size = 128): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export function installStarfield(viewer: Viewer): () => void {
  const scene = viewer.scene;
  if (scene.moon) scene.moon.show = false;
  if (scene.skyBox) scene.skyBox.show = false;
  scene.backgroundColor = Color.BLACK;

  const stars = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const glow = scene.primitives.add(new BillboardCollection({ scene })) as BillboardCollection;
  let alive = true;

  fetch(CATALOG_URL)
    .then((r) => { if (!r.ok) throw new Error(`星表 ${r.status}`); return r.arrayBuffer(); })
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
      const grid = glowGrid(cat, GLOW_W, GLOW_H);
      const dot = softDotCanvas();
      for (let y = 0; y < GLOW_H; y++) {
        for (let x = 0; x < GLOW_W; x++) {
          const v = grid[y * GLOW_W + x];
          // 去掉低密度底噪（否则整个天空都是规则的灰点阵），只保留银河带本身
          const w = Math.max(0, (v - 0.18) / 0.82);
          if (w < 0.02) continue;
          const [dx, dy, dz] = directionOf(((x + 0.5) / GLOW_W) * 2 * Math.PI, Math.PI / 2 - ((y + 0.5) / GLOW_H) * Math.PI);
          const bb = glow.add({
            position: new Cartesian3(dx * STAR_RADIUS, dy * STAR_RADIUS, dz * STAR_RADIUS),
            scale: 2.6,                       // 每格约 3.75°，柔光点明显大于格子，相邻重叠成连续的带而不是点阵
            color: new Color(0.80, 0.84, 1.0, 0.20 * w ** 1.1),
          });
          bb.setImage("ggip-glow", dot);
        }
      }
      scene.requestRender();
    })
    .catch((e) => console.warn("星表加载失败，三维星空为空:", e));

  const rot = new Matrix3();
  const m = new Matrix4();
  const follow = () => {
    const cam = scene.camera;
    const r = Transforms.computeTemeToPseudoFixedMatrix(viewer.clock.currentTime, rot) ?? Matrix3.IDENTITY;
    Matrix4.fromRotationTranslation(r, cam.positionWC, m);
    stars.modelMatrix = m;
    glow.modelMatrix = m;
    const up = (cam.positionCartographic?.height ?? Infinity) > STAR_MIN_HEIGHT;
    stars.show = up;
    glow.show = up;
  };
  const remove = scene.preRender.addEventListener(follow);
  return () => {
    alive = false;
    remove();
    if (!viewer.isDestroyed()) { scene.primitives.remove(stars); scene.primitives.remove(glow); }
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
  const wheel = installWheelZoom(viewer);
  const controls = installMapControls(viewer, wheel.zoomBy);
  return () => { controls(); wheel.dispose(); };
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
interface WheelZoom { dispose: () => void; zoomBy: (lnFactor: number, anchor: Cartesian2 | null) => void }
function installWheelZoom(viewer: Viewer): WheelZoom {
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
    const rotation = cursorRotation(now, target);
    if (!rotation) return;
    const { axis, angle } = rotation;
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
    const carto = cam.positionCartographic;
    const ground = (carto && scene.globe.getHeight(carto)) ?? 0;
    const allowed = boundedForward(cam.positionWC, cam.directionWC, forward, ground + MIN_HEIGHT, MAX_HEIGHT, ellipsoid);
    cam.moveForward(allowed);
    if (Math.abs(allowed - forward) > 1e-6) remaining = 0;
    keepUnderCursor();
    scene.requestRender();
    if (Math.abs(remaining) > 1e-4) raf = requestAnimationFrame(frame);
  };

  /** 累加缩放：lnFactor 为对数视距倍率（正 = 拉远），anchor 为锚定的屏幕位置（null = 只沿视线缩放）。 */
  const zoomBy = (lnFactor: number, anchor: Cartesian2 | null) => {
    if (anchor) { cursor = anchor; target = pickEll(anchor); } else { target = null; }
    remaining += lnFactor;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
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
      if (raf) cancelAnimationFrame(raf);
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
function installMapControls(viewer: Viewer, zoomBy: WheelZoom["zoomBy"]): () => void {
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
  const animate = (frame: (dtMs: number) => boolean) => {
    let last = performance.now();
    const tick = (t: number) => {
      if (viewer.isDestroyed()) return;
      const more = frame(t - last);
      last = t;
      scene.requestRender();
      if (more) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  /** 平移：把"画面中心偏移 (dx,dy) 像素处的地点"转到画面中心（方向键按屏幕方向，不受方位影响）。 */
  const pan = (dx: number, dy: number) => {
    const c = center();
    const from = pickEll(new Cartesian2(c.x + dx, c.y + dy)), to = pickEll(c);
    if (!from || !to) return;
    const rot = cursorRotation(to, from);
    if (!rot) return;
    let remaining = rot.angle;
    animate((dt) => {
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
  const reorient = (dBearing: number, dPitch: number) => {
    if (!orient.running) {
      const v0 = readCesiumView(viewer);
      if (!v0) return;
      orient.target = Cartesian3.fromDegrees(v0.lon, v0.lat, 0);
      orient.range = v0.range;
      orient.heading = orient.toHeading = v0.heading;
      orient.pitch = orient.toPitch = v0.pitch;
    }
    orient.toHeading += CMath.toRadians(dBearing);
    orient.toPitch = Math.max(CMath.toRadians(-90), Math.min(CMath.toRadians(-5), orient.toPitch + CMath.toRadians(dPitch)));
    if (orient.running) return;
    orient.running = true;
    animate((dt) => {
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
    const hit = pickEll(new Cartesian2(e.clientX - r.left, e.clientY - r.top));
    if (!hit) return;   // 点在球体外的太空里：不弹菜单（与二维一致）
    const g = Cartographic.fromCartesian(hit);
    openContextMenu({ screenX: e.clientX, screenY: e.clientY, lon: CMath.toDegrees(g.longitude), lat: CMath.toDegrees(g.latitude), engine: "cesium" });
  };
  const onContextMenu = (e: Event) => e.preventDefault();
  canvas.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mouseup", onMouseUp);
  canvas.addEventListener("contextmenu", onContextMenu);
  const removeMoveStart = scene.camera.moveStart.addEventListener(closeContextMenu);

  return () => {
    handler.destroy();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("mousedown", onMouseDown);
    window.removeEventListener("mouseup", onMouseUp);
    canvas.removeEventListener("contextmenu", onContextMenu);
    removeMoveStart();
  };
}
