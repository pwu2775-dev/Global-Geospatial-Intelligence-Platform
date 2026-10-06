/**
 * Cesium 工作区与二维 MapLibre「三维地球模式」对齐的交互（纯计算部分）：
 *  - 双击放大一级、Shift+双击缩小一级（MapLibre doubleClickZoom 默认行为）；
 *  - 键盘：方向键平移 100 像素；Shift+左右旋转方位 15°，Shift+上下调俯仰 10°；+/= 放大、- 缩小，Shift 两级（MapLibre keyboard 默认行为）；
 *  - 右键：按下到抬起几乎没动 = 点击（弹右键菜单），否则是右键拖动缩放（与二维一致）。
 */

/** 双击缩放的对数视距倍率：一级 = 视距 ×0.5（zoom 加 1，米/像素减半）。放大为负。 */
export function dblClickZoomLn(shift: boolean): number {
  return shift ? Math.log(2) : Math.log(0.5);
}

export type KeyAction =
  | { type: "pan"; dx: number; dy: number }
  | { type: "bearing"; deg: number }
  | { type: "pitch"; deg: number }
  | { type: "zoom"; levels: number };

const PAN_PX = 100;
const BEARING_STEP = 15;
const PITCH_STEP = 10;

export function keyAction(key: string, shift: boolean): KeyAction | null {
  switch (key) {
    case "ArrowLeft": return shift ? { type: "bearing", deg: -BEARING_STEP } : { type: "pan", dx: -PAN_PX, dy: 0 };
    case "ArrowRight": return shift ? { type: "bearing", deg: BEARING_STEP } : { type: "pan", dx: PAN_PX, dy: 0 };
    case "ArrowUp": return shift ? { type: "pitch", deg: PITCH_STEP } : { type: "pan", dx: 0, dy: -PAN_PX };
    case "ArrowDown": return shift ? { type: "pitch", deg: -PITCH_STEP } : { type: "pan", dx: 0, dy: PAN_PX };
    case "=": case "+": return { type: "zoom", levels: shift ? 2 : 1 };
    case "-": case "_": return { type: "zoom", levels: shift ? -2 : -1 };
    default: return null;
  }
}

export const CLICK_MAX_MOVE_PX = 4;
export const CLICK_MAX_MS = 300;

/** 按键按下到抬起的位移与时间都很小才算"点击"。 */
export function isClick(dx: number, dy: number, ms: number): boolean {
  return Math.hypot(dx, dy) <= CLICK_MAX_MOVE_PX && ms <= CLICK_MAX_MS;
}
