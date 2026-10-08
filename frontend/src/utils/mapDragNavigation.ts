/** Custom right/middle drags use one atomic camera update per animation frame. */
type CameraTarget = { zoom?: number; bearing?: number; pitch?: number };
interface MapCamera {
  getCanvas(): HTMLCanvasElement;
  getZoom(): number;
  getBearing(): number;
  getPitch(): number;
  getMinZoom(): number;
  getMaxZoom(): number;
  getMaxPitch(): number;
  jumpTo(target: CameraTarget): unknown;
  stop(): unknown;
}
interface Scheduler { request(fn: () => void): number; cancel(id: number): void }

export function installMapDragNavigation(
  map: MapCamera,
  inTool: () => boolean,
  onActive: (active: boolean) => void,
  scheduler: Scheduler = { request: fn => requestAnimationFrame(fn), cancel: id => cancelAnimationFrame(id) },
): () => void {
  const canvas = map.getCanvas();
  let drag: "zoom" | "orbit" | null = null;
  let x = 0, y = 0;
  let target: CameraTarget = {};
  let pending = false;
  let frame: number | null = null;
  const flush = () => {
    frame = null;
    if (!drag || !pending) return;
    pending = false;
    map.jumpTo(target);
  };
  const end = (commit: boolean) => {
    if (frame !== null) scheduler.cancel(frame);
    frame = null;
    if (!drag) return;
    if (commit) flush();
    drag = null;
    pending = false;
    canvas.style.cursor = "";
    onActive(false);
  };
  const down = (e: MouseEvent) => {
    const mode = e.button === 1 ? "orbit" : e.button === 2 && !inTool() ? "zoom" : null;
    if (!mode) return;
    end(true);
    map.stop();
    drag = mode;
    x = e.clientX; y = e.clientY;
    target = mode === "zoom" ? { zoom: map.getZoom() } : { bearing: map.getBearing(), pitch: map.getPitch() };
    canvas.style.cursor = mode === "zoom" ? "ns-resize" : "move";
    onActive(true);
    e.preventDefault();
  };
  const move = (e: MouseEvent) => {
    if (!drag) return;
    const dx = e.clientX - x, dy = e.clientY - y;
    x = e.clientX; y = e.clientY;
    if (dx === 0 && dy === 0) return;
    if (drag === "zoom") {
      target.zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), target.zoom! - dy * 0.011));
    } else {
      target.bearing! += dx * 0.4;
      target.pitch = Math.max(0, Math.min(map.getMaxPitch(), target.pitch! - dy * 0.4));
    }
    pending = true;
    if (frame === null) frame = scheduler.request(flush);
  };
  const up = () => end(true);
  const hidden = () => { if (document.hidden) end(true); };
  const context = (e: Event) => e.preventDefault();
  canvas.addEventListener("mousedown", down);
  canvas.addEventListener("contextmenu", context);
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
  window.addEventListener("blur", up);
  document.addEventListener("visibilitychange", hidden);
  return () => {
    end(false);
    canvas.removeEventListener("mousedown", down);
    canvas.removeEventListener("contextmenu", context);
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    window.removeEventListener("blur", up);
    document.removeEventListener("visibilitychange", hidden);
  };
}
