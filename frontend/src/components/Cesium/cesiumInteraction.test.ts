// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Cartesian2, Cartesian3, Cartographic, Event as CesiumEvent, SceneTransforms, type Viewer } from "cesium";
import { configureCamera } from "./cesiumScene";
import { installGestureFeedback } from "./cesiumGestures";
import { subscribeContextMenu } from "../../utils/contextMenuBus";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });
function setup() {
  const host = document.createElement("div"), canvas = document.createElement("canvas");
  host.append(canvas); document.body.append(host);
  canvas.setPointerCapture = vi.fn();
  canvas.releasePointerCapture = vi.fn();
  Object.defineProperties(canvas, {clientWidth:{value:800},clientHeight:{value:600}});
  let id = 0, time = performance.now();
  const queue = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (cb:FrameRequestCallback) => { queue.set(++id,cb); return id; });
  vi.stubGlobal("cancelAnimationFrame", (n:number) => queue.delete(n));
  const tick = () => { time+=16; const work=[...queue.values()];queue.clear();work.forEach(cb=>cb(time)); };
  const camera = {
    positionWC:Cartesian3.fromDegrees(0,0,100_000),directionWC:new Cartesian3(-1,0,0),upWC:Cartesian3.UNIT_Z,
    get positionCartographic() { return Cartographic.fromCartesian(this.positionWC); },
    pickEllipsoid:vi.fn(()=>Cartesian3.fromDegrees(0,0,0)),getPickRay:vi.fn(()=>({})),
    moveForward:vi.fn((value:number)=>{ camera.positionWC.x-=value; }),rotate:vi.fn(),
    lookAt:vi.fn(),lookAtTransform:vi.fn(),cancelFlight:vi.fn(),moveStart:new CesiumEvent(),
  };
  const scene = {canvas,camera,globe:{ellipsoid:undefined,getHeight:()=>0,pick:()=>Cartesian3.fromDegrees(0,0,0)},
    requestRender:vi.fn(),postRender:new CesiumEvent(),verticalExaggeration:1,verticalExaggerationRelativeHeight:0,
    screenSpaceCameraController:{enableInputs:true,inertiaSpin:.9,inertiaTranslate:.9,inertiaZoom:.8,minimumCollisionTerrainHeight:15000}};
  const viewer = {scene,camera,isDestroyed:()=>false,cesiumWidget:{screenSpaceEventHandler:{removeInputAction:vi.fn()}}} as unknown as Viewer;
  return {canvas,camera,scene,viewer,queue,tick,host};
}
describe("真实事件接线与动画接管",()=>{
  it('飞行独占期间滚轮、原键盘与鼠标不抢相机，恢复后导航可用', () => {
    const { viewer, canvas, scene, queue } = setup();
    const navigation = configureCamera(viewer);
    navigation.setSuspended?.(true);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    window.dispatchEvent(new Event('blur'));
    expect(scene.screenSpaceCameraController.enableInputs).toBe(false);
    expect(queue.size).toBe(0);
    navigation.setSuspended?.(false);
    expect(scene.screenSpaceCameraController.enableInputs).toBe(true);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
    expect(queue.size).toBeGreaterThan(0);
    navigation.dispose();
  });
  it("滚轮动画被鼠标按下立即取消，之后不再写相机，并恢复原生拖动",()=>{
    const {viewer,canvas,camera,scene,tick,queue}=setup();
    const navigation=configureCamera(viewer);
    canvas.dispatchEvent(new WheelEvent("wheel",{deltaY:-100,clientX:400,clientY:300}));
    expect(scene.screenSpaceCameraController.enableInputs).toBe(false);
    tick();
    expect(camera.moveForward).toHaveBeenCalledTimes(1);
    canvas.dispatchEvent(new MouseEvent("pointerdown",{button:0}));
    expect(scene.screenSpaceCameraController.enableInputs).toBe(true);
    expect(queue.size).toBe(0);
    tick();
    expect(camera.moveForward).toHaveBeenCalledTimes(1);
    navigation.dispose();
  });
  it("键盘转向后滚轮接管，旧转向回调停止",()=>{
    const {viewer,canvas,camera,tick}=setup();
    const navigation=configureCamera(viewer);
    canvas.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp",shiftKey:true}));
    tick();
    expect(camera.lookAt).toHaveBeenCalledTimes(1);
    canvas.dispatchEvent(new WheelEvent("wheel",{deltaY:-100,clientX:400,clientY:300}));
    tick();
    expect(camera.lookAt).toHaveBeenCalledTimes(1);
    navigation.dispose();
    tick();
    expect(camera.lookAt).toHaveBeenCalledTimes(1);
  });
  it("中键显示地表支点与握紧抓手，窗口外松开也清理，卸载不留 DOM",()=>{
    const {viewer,canvas,host}=setup();
    vi.spyOn(SceneTransforms,"worldToWindowCoordinates").mockReturnValue(new Cartesian2(400,300));
    const remove=installGestureFeedback(viewer);
    const marker=host.querySelector<HTMLElement>(".cesium-orbit-pivot")!;
    canvas.dispatchEvent(new MouseEvent("pointermove",{clientX:400,clientY:300}));
    expect(canvas.dataset.earthHover).toBe("true");
    canvas.dispatchEvent(new MouseEvent("pointerdown",{button:1,clientX:500,clientY:400}));
    expect(marker.hidden).toBe(false);
    expect(marker.style.transform).toBe("translate(400px, 300px)");
    expect(canvas.dataset.dragging).toBe("true");
    window.dispatchEvent(new MouseEvent("pointerup",{button:1}));
    expect(marker.hidden).toBe(true);
    expect(canvas.dataset.dragging).toBeUndefined();
    remove();
    expect(host.querySelector(".cesium-orbit-pivot")).toBeNull();
  });
  it("只发 Pointer 事件也能右键打开菜单，拖动不误弹菜单",()=>{
    const {viewer,canvas}=setup();
    const navigation=configureCamera(viewer), opened=vi.fn();
    const unsubscribe=subscribeContextMenu(opened,()=>{});
    canvas.dispatchEvent(new MouseEvent("pointerdown",{button:2,clientX:400,clientY:300}));
    window.dispatchEvent(new MouseEvent("pointerup",{button:2,clientX:400,clientY:300}));
    expect(opened).toHaveBeenCalledTimes(1);
    canvas.dispatchEvent(new MouseEvent("pointerdown",{button:2,clientX:400,clientY:300}));
    window.dispatchEvent(new MouseEvent("pointerup",{button:2,clientX:420,clientY:320}));
    expect(opened).toHaveBeenCalledTimes(1);
    unsubscribe();navigation.dispose();
  });
  it("1.5倍地形的15–22.5km区间，圆环采用原生实际使用的光标地形支点",()=>{
    const {viewer,canvas,camera,scene}=setup();
    camera.positionWC=Cartesian3.fromDegrees(0,0,18_000);
    scene.verticalExaggeration=1.5;
    vi.spyOn(SceneTransforms,"worldToWindowCoordinates").mockReturnValue(new Cartesian2(500,400));
    const remove=installGestureFeedback(viewer);
    canvas.dispatchEvent(new MouseEvent("pointerdown",{button:1,clientX:500,clientY:400}));
    expect(camera.getPickRay).toHaveBeenCalledWith(new Cartesian2(500,400));
    remove();
  });
});
