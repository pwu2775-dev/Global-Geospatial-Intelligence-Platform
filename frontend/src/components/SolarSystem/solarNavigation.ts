/** 太阳系自由相机：围绕一个明确的锚点旋转和缩放。
 *  不用 Camera.setView 的方向参数——那会把朝向换算成地球椭球的航向/俯仰，
 *  相机贴着行星时换算会退化，第一下拖拽就把视线甩回日心轨道。 */
import { Cartesian3, Matrix4, type Viewer } from "cesium";

/** 绝对下限约 1.5 m：航天器近景需要贴到模型几米外；行星仍由 setClearance 按半径限位。 */
const MIN_DISTANCE = 0.001;
const DEFAULT_CLEARANCE = 2_000;
/** 约 40 万 AU：能看完整个奥尔特云与比邻星（场景 1 AU = 1e8）。 */
const MAX_DISTANCE = 40_000_000_000_000;
const DRAG_PX = 4;
const GLIDE_MAX = 0.05;
const clampAngle = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export function clampedZoomDistance(distance: number, delta: number, floor = DEFAULT_CLEARANCE): number {
  return Math.min(MAX_DISTANCE, Math.max(Math.max(MIN_DISTANCE, floor), distance * Math.exp(Math.max(-2, Math.min(2, delta)))));
}

/** 像素输入连续映射，保留触控板精度；line/page 单位转换后再限制单次跳幅。 */
export function wheelZoomDelta(deltaY: number, deltaMode = 0): number {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 800 : deltaY;
  if (!Number.isFinite(pixels) || pixels === 0) return 0;
  return Math.max(-0.32, Math.min(0.32, pixels * 0.0016));
}

/** 方位走球面短弧，距离走对数曲线，AU 到行星近景不在最后一帧突然跳近。 */
export function flightOffset(from: Cartesian3, to: Cartesian3, progress: number): Cartesian3 {
  const t = Math.min(1, Math.max(0, progress));
  const r0 = Math.max(1e-6, Cartesian3.magnitude(from)), r1 = Math.max(1e-6, Cartesian3.magnitude(to));
  const a = Cartesian3.normalize(from, new Cartesian3()), b = Cartesian3.normalize(to, new Cartesian3());
  const dot = Math.min(1, Math.max(-1, Cartesian3.dot(a,b)));
  const angle = Math.acos(dot);
  let direction: Cartesian3;
  if (dot > 0.9995) direction = Cartesian3.normalize(Cartesian3.lerp(a,b,t,new Cartesian3()),new Cartesian3());
  else {
    let tangent = Cartesian3.subtract(b,Cartesian3.multiplyByScalar(a,dot,new Cartesian3()),new Cartesian3());
    if (Cartesian3.magnitudeSquared(tangent) < 1e-12) tangent = Cartesian3.cross(a,Cartesian3.mostOrthogonalAxis(a,new Cartesian3()),tangent);
    Cartesian3.normalize(tangent,tangent);
    direction = Cartesian3.add(Cartesian3.multiplyByScalar(a,Math.cos(angle*t),new Cartesian3()),Cartesian3.multiplyByScalar(tangent,Math.sin(angle*t),tangent),new Cartesian3());
  }
  return Cartesian3.multiplyByScalar(direction,Math.exp(Math.log(r0)*(1-t)+Math.log(r1)*t),direction);
}

export function installSolarNavigation(viewer: Viewer) {
  const camera = viewer.camera;
  const canvas = viewer.scene.canvas;
  let target = Cartesian3.clone(Cartesian3.ZERO);
  let locked = false;
  let minDistance = DEFAULT_CLEARANCE;
  let pointer: {id:number; x:number; y:number; button:number; moved:boolean} | null = null;
  let dragged = false;
  let disposed = false;
  let glide = 0;
  let glideToken = 0;
  let glideYaw = 0;
  let glidePitch = 0;
  let zoomLeft = 0;
  let zoomRaf = 0;
  let approachRaf = 0;
  let approachToken = 0;
  let approachFrom: Cartesian3 | null = null;
  let approachTo: Cartesian3 | null = null;
  let approachT0 = 0;
  const previousTabIndex = canvas.getAttribute("tabindex");
  const previousTouchAction = canvas.style.touchAction;
  canvas.tabIndex = 0;
  canvas.style.touchAction = "none";
  const previousInputs = viewer.scene.screenSpaceCameraController.enableInputs;
  viewer.scene.screenSpaceCameraController.enableInputs = false;
  canvas.style.cursor = "grab";

  const stopGlide = () => { glideToken += 1; if (glide) { cancelAnimationFrame(glide); glide = 0; } };
  const stopApproach = () => {
    approachToken += 1;
    if (approachRaf) { cancelAnimationFrame(approachRaf); approachRaf = 0; }
    approachFrom = null;
    approachTo = null;
  };
  const aim = (destination: Cartesian3) => {
    const offset = Cartesian3.subtract(destination, target, new Cartesian3());
    if (Cartesian3.magnitudeSquared(offset) < 1e-12) return;
    if (typeof camera.lookAtTransform === "function") {
      camera.lookAtTransform(Matrix4.fromTranslation(target, new Matrix4()), offset);
      return;
    }
    const direction = Cartesian3.normalize(Cartesian3.subtract(target, destination, new Cartesian3()), new Cartesian3());
    camera.setView({destination, orientation:{direction, up:Cartesian3.clone(Cartesian3.UNIT_Z)}});
  };
  const zoom = (delta: number) => {
    if (disposed || viewer.isDestroyed()) return;
    stopGlide();
    stopApproach();
    camera.cancelFlight();
    const offset = Cartesian3.subtract(camera.positionWC, target, new Cartesian3());
    const distance = Cartesian3.magnitude(offset);
    if (!Number.isFinite(distance) || distance < 1e-6) return;
    const next = Math.min(MAX_DISTANCE, Math.max(minDistance, distance * Math.exp(Math.max(-1.2, Math.min(1.2, delta)))));
    Cartesian3.multiplyByScalar(offset, next / distance, offset);
    aim(Cartesian3.add(target, offset, new Cartesian3()));
  };
  const spin = (yaw: number, pitch: number) => {
    if (disposed || viewer.isDestroyed()) return;
    const offset = Cartesian3.subtract(camera.positionWC, target, new Cartesian3());
    const distance = Cartesian3.magnitude(offset);
    if (!Number.isFinite(distance) || distance < 1e-6) return;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const yawed = new Cartesian3(offset.x * c - offset.y * s, offset.x * s + offset.y * c, offset.z);
    let axis = Cartesian3.cross(Cartesian3.UNIT_Z, yawed, new Cartesian3());
    if (Cartesian3.magnitudeSquared(axis) < 1e-12) axis = Cartesian3.clone(Cartesian3.UNIT_X);
    Cartesian3.normalize(axis, axis);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const dot = Cartesian3.dot(axis, yawed);
    const cross = Cartesian3.cross(axis, yawed, new Cartesian3());
    const pitched = new Cartesian3(
      yawed.x * cp + cross.x * sp + axis.x * dot * (1 - cp),
      yawed.y * cp + cross.y * sp + axis.y * dot * (1 - cp),
      yawed.z * cp + cross.z * sp + axis.z * dot * (1 - cp),
    );
    const result = Math.abs(pitched.z / distance) < 0.999 ? pitched : yawed;
    aim(Cartesian3.add(target, result, new Cartesian3()));
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    canvas.focus({preventScroll:true});
    stopGlide();
    glideYaw = 0; glidePitch = 0;
    zoomLeft = 0;
    dragged = false;
    if (event.button === 1) event.preventDefault();
    pointer = {id:event.pointerId, x:event.clientX, y:event.clientY, button:event.button, moved:false};
    canvas.style.cursor = "grabbing";
    try { canvas.setPointerCapture(event.pointerId); } catch { /* capture unavailable */ }
  };
  const move = (event: PointerEvent) => {
    if (!pointer || pointer.id !== event.pointerId || disposed || viewer.isDestroyed()) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.moved) {
      if (dx * dx + dy * dy < DRAG_PX * DRAG_PX) return;
      pointer.moved = true;
      dragged = true;
      stopApproach();
      camera.cancelFlight();
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!dx && !dy) return;
    const offset = Cartesian3.subtract(camera.positionWC, target, new Cartesian3());
    const distance = Cartesian3.magnitude(offset);
    const height = Math.max(1, canvas.clientHeight);
    const pan = !locked && (pointer.button !== 0 || event.shiftKey);
    if (pan) {
      const scale = distance / height * 0.28;
      const horizontal = Cartesian3.multiplyByScalar(camera.rightWC, -dx * scale, new Cartesian3());
      const vertical = Cartesian3.multiplyByScalar(camera.upWC, dy * scale, new Cartesian3());
      const shift = Cartesian3.add(horizontal, vertical, new Cartesian3());
      Cartesian3.add(target, shift, target);
      aim(Cartesian3.add(camera.positionWC, shift, new Cartesian3()));
      return;
    }
    // 灵敏度按画布高度归一：整屏高度的拖动约转 2.4 弧度，大屏（高分辨率录屏 / 4K）不会因为像素多而一甩转好几圈；
    // 单个事件的转角再夹到 0.5 弧度，快速甩动时指针事件偶尔一次跳几百像素也不会瞬间转飞。
    const perPx = Math.min(0.004, 2.4 / height);
    const yaw = clampAngle(-dx * perPx, 0.5);
    const pitch = clampAngle(-dy * perPx, 0.5);
    // 惯性初速另设上限（每帧约 3°）：之前直接继承最后一次事件的 45%，一次大位移就变成每帧转几十度的「发癫」。
    glideYaw = clampAngle(yaw, GLIDE_MAX / 0.45);
    glidePitch = clampAngle(pitch, GLIDE_MAX / 0.45);
    spin(yaw, pitch);
  };
  const up = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return;
    const glideOn = event.type === "pointerup" && pointer.moved && !event.shiftKey && (pointer.button === 0 || locked);
    pointer = null;
    canvas.style.cursor = "grab";
    if (!glideOn || Math.hypot(glideYaw, glidePitch) < 0.002) return;
    glideYaw *= 0.45;
    glidePitch *= 0.45;
    const token = glideToken;
    let last = performance.now();
    const step = (now: number) => {
      if (token !== glideToken) return;
      const frames = Math.min(6, Math.max(1, (now - last) / 16));
      last = now;
      const decay = 0.82 ** frames;
      glideYaw *= decay;
      glidePitch *= decay;
      if (disposed || viewer.isDestroyed() || Math.hypot(glideYaw, glidePitch) < 0.0006) { glide = 0; return; }
      spin(glideYaw, glidePitch);
      if (token !== glideToken) return;
      glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };
  const pumpZoom = () => {
    zoomRaf = 0;
    if (disposed || viewer.isDestroyed()) { zoomLeft = 0; return; }
    const step = zoomLeft * 0.35;
    zoomLeft -= step;
    if (Math.abs(step) > 0.0008) zoom(step);
    if (Math.abs(zoomLeft) > 0.001) zoomRaf = requestAnimationFrame(pumpZoom);
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    stopGlide();
    const raw = wheelZoomDelta(event.deltaY, event.deltaMode);
    zoomLeft = Math.max(-0.7, Math.min(0.7, zoomLeft + raw));
    if (!zoomRaf) zoomRaf = requestAnimationFrame(pumpZoom);
  };
  const context = (event: Event) => event.preventDefault();
  const onKey = (event: KeyboardEvent) => {
    if (disposed || viewer.isDestroyed()) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const amount = event.shiftKey ? 0.1 : 0.045;
    if (event.key === "ArrowLeft") spin(amount, 0);
    else if (event.key === "ArrowRight") spin(-amount, 0);
    else if (event.key === "ArrowUp") spin(0, amount);
    else if (event.key === "ArrowDown") spin(0, -amount);
    else if (event.key === "+" || event.key === "=") zoom(-0.16);
    else if (event.key === "-" || event.key === "_") zoom(0.16);
    else return;
    stopGlide();
    event.preventDefault();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, {passive:false});
  canvas.addEventListener("contextmenu", context);
  canvas.addEventListener("keydown", onKey);
  canvas.addEventListener("lostpointercapture", up);
  return {
    setAnchor(value: Cartesian3, lock = false) {
      target = Cartesian3.clone(value);
      locked = lock;
    },
    release() { locked = false; },
    /** 锚点跟着天体走时，相机保持相对位置，避免星历一更新就把目标留在轨道上。 */
    nudge(delta: Cartesian3) {
      if (Cartesian3.magnitudeSquared(delta) === 0) return;
      Cartesian3.add(target, delta, target);
      if (approachFrom && approachTo) {
        Cartesian3.add(approachFrom, delta, approachFrom);
        Cartesian3.add(approachTo, delta, approachTo);
        return;
      }
      aim(Cartesian3.add(camera.positionWC, delta, new Cartesian3()));
    },
    /** 只平移相机，锚点不动。用于未锁定时跟着天体滑动。 */
    slide(delta: Cartesian3) {
      if (Cartesian3.magnitudeSquared(delta) === 0) return;
      aim(Cartesian3.add(camera.positionWC, delta, new Cartesian3()));
    },
    setClearance(value: number) { minDistance = Math.max(MIN_DISTANCE, value); },
    place(destination: Cartesian3) { aim(Cartesian3.clone(destination)); },
    approach(destination: Cartesian3) {
      if (disposed || viewer.isDestroyed()) return;
      stopGlide();
      stopApproach();
      camera.cancelFlight();
      zoomLeft = 0;
      const token = approachToken;
      approachFrom = Cartesian3.clone(camera.positionWC);
      approachTo = Cartesian3.clone(destination);
      approachT0 = performance.now();
      const step = (now: number) => {
        if (token !== approachToken || !approachFrom || !approachTo || disposed || viewer.isDestroyed()) return;
        const u = Math.min(1, (now - approachT0) / 1200);
        const k = u*u*(3-2*u);
        const from = Cartesian3.subtract(approachFrom,target,new Cartesian3());
        const to = Cartesian3.subtract(approachTo,target,new Cartesian3());
        const offset = flightOffset(from,to,k);
        const length = Cartesian3.magnitude(offset);
        if (length < minDistance) Cartesian3.multiplyByScalar(offset,minDistance/length,offset);
        aim(Cartesian3.add(target,offset,new Cartesian3()));
        if (u < 1) approachRaf = requestAnimationFrame(step);
        else { approachRaf = 0; approachFrom = null; approachTo = null; }
      };
      approachRaf = requestAnimationFrame(step);
    },
    /** 自动环绕：用户没有在拖拽、惯性滑行或飞行时，每帧绕锚点转一个小角度。 */
    drift(yaw: number) { if (!pointer && !approachRaf && !glide && !zoomRaf) spin(yaw, 0); },
    distance() { return Cartesian3.distance(camera.positionWC, target); },
    takeDrag() { const value = dragged; dragged = false; return value; },
    interrupt() {
      stopGlide();
      stopApproach();
      zoomLeft = 0;
      if (zoomRaf) { cancelAnimationFrame(zoomRaf); zoomRaf = 0; }
      if (!viewer.isDestroyed()) camera.cancelFlight();
    },
    zoom,
    dispose() {
      disposed = true; pointer = null;
      stopGlide();
      stopApproach();
      if (zoomRaf) cancelAnimationFrame(zoomRaf);
      canvas.style.cursor = "";
      canvas.style.touchAction = previousTouchAction;
      if (previousTabIndex === null) canvas.removeAttribute("tabindex"); else canvas.setAttribute("tabindex", previousTabIndex);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("contextmenu", context);
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("lostpointercapture", up);
      if (!viewer.isDestroyed()) {
        if (typeof camera.lookAtTransform === "function") camera.lookAtTransform(Matrix4.IDENTITY);
        viewer.scene.screenSpaceCameraController.enableInputs = previousInputs;
      }
    },
  };
}
