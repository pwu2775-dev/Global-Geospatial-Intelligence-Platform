import { Cartesian2, Cartesian3, SceneTransforms, type Viewer } from "cesium";

/** 抓手与中键旋转支点。支点跟随地表投影，不随光标移动。 */
export function installGestureFeedback(viewer: Viewer): () => void {
  const { scene, camera } = viewer;
  const canvas = scene.canvas;
  const marker = document.createElement("div");
  marker.className = "cesium-orbit-pivot";
  marker.setAttribute("aria-hidden", "true");
  marker.hidden = true;
  canvas.parentElement?.append(marker);
  let pivot: Cartesian3 | undefined;
  const point = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return new Cartesian2(event.clientX - rect.left, event.clientY - rect.top);
  };
  const hover = (event: MouseEvent) => {
    canvas.dataset.earthHover = String(!!camera.pickEllipsoid(point(event), scene.globe.ellipsoid));
  };
  const down = (event: MouseEvent) => {
    canvas.dataset.dragging = "true";
    if (event.button !== 1) return;
    // Cesium 的高空中键围绕画面中心的椭球交点旋转；近地改用按下处的地形/建筑。
    const controller = scene.screenSpaceCameraController;
    const relative = scene.verticalExaggerationRelativeHeight;
    const threshold = relative + (controller.minimumCollisionTerrainHeight - relative) * scene.verticalExaggeration;
    const high = camera.positionCartographic.height > threshold;
    const pos = high ? new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2) : point(event);
    const ray = camera.getPickRay(pos);
    pivot = high ? camera.pickEllipsoid(pos, scene.globe.ellipsoid) :
      (scene.pickPositionSupported ? scene.pickPosition(pos) : undefined) ?? (ray ? scene.globe.pick(ray, scene) : undefined) ??
      camera.pickEllipsoid(pos, scene.globe.ellipsoid);
    if (pivot) pivot = Cartesian3.clone(pivot);
    render();
  };
  const clear = () => {
    delete canvas.dataset.dragging;
    pivot = undefined;
    marker.hidden = true;
  };
  const render = () => {
    if (!pivot) return;
    const pos = SceneTransforms.worldToWindowCoordinates(scene, pivot);
    marker.hidden = !pos || pos.x < 0 || pos.y < 0 || pos.x > canvas.clientWidth || pos.y > canvas.clientHeight;
    if (pos) marker.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  };
  const leave = () => { canvas.dataset.earthHover = "false"; };
  const visibility = () => { if (document.hidden) clear(); };
  const remove = scene.postRender.addEventListener(render);
  // Cesium 会 preventDefault(pointerdown)，浏览器因此不再派发兼容 mousedown/mouseup。
  canvas.addEventListener("pointermove", hover);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointerleave", leave);
  window.addEventListener("pointerup", clear);
  window.addEventListener("pointercancel", clear);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    remove(); clear(); marker.remove();
    delete canvas.dataset.earthHover;
    canvas.removeEventListener("pointermove", hover);
    canvas.removeEventListener("pointerdown", down);
    canvas.removeEventListener("pointerleave", leave);
    window.removeEventListener("pointerup", clear);
    window.removeEventListener("pointercancel", clear);
    window.removeEventListener("blur", clear);
    document.removeEventListener("visibilitychange", visibility);
  };
}
