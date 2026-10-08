/** 滚轮、键盘与导航按钮共用一条动画通道，鼠标按下可以立即接管。 */
export type MotionKind = "zoom" | "pan" | "orient";
export function createCameraMotion(
  request: (cb: FrameRequestCallback) => number = requestAnimationFrame,
  cancelFrame: (id: number) => void = cancelAnimationFrame,
  now: () => number = () => performance.now(),
  onFinish: () => void = () => {},
) {
  let raf = 0, generation = 0;
  let kind: MotionKind | null = null;
  const cancel = () => {
    generation++;
    if (raf) cancelFrame(raf);
    raf = 0;
    kind = null;
    onFinish();
  };
  return {
    cancel,
    running: (name: MotionKind) => kind === name,
    start(name: MotionKind, frame: (dtMs: number) => boolean) {
      cancel();
      kind = name;
      const token = generation;
      let last = now();
      const tick = (time: number) => {
        if (token !== generation) return;
        raf = 0;
        const dt = Math.max(0, Math.min(50, time - last));
        last = time;
        let more = false;
        try { more = frame(dt); }
        finally {
          if (token === generation) {
            if (more) raf = request(tick);
            else { kind = null; onFinish(); }
          }
        }
      };
      raf = request(tick);
    },
  };
}
export type CameraMotion = ReturnType<typeof createCameraMotion>;

interface InputController { enableInputs: boolean; inertiaSpin: number; inertiaTranslate: number; inertiaZoom: number }
/** 只使用 Cesium 公共属性。1 表示不执行惯性；0 仍会有短暂惯性。 */
export function createInputLease(controller: InputController) {
  const original = {enableInputs:controller.enableInputs,inertiaSpin:controller.inertiaSpin,
    inertiaTranslate:controller.inertiaTranslate,inertiaZoom:controller.inertiaZoom};
  return {
    custom() {
      controller.enableInputs = false;
      controller.inertiaSpin = controller.inertiaTranslate = controller.inertiaZoom = 1;
    },
    release() { controller.enableInputs = original.enableInputs; },
    native() { Object.assign(controller, original); },
  };
}
