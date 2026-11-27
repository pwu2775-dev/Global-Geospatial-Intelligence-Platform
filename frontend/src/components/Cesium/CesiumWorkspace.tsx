import SolarHost from "../Space/SolarHost";
import { enterSolarSystem } from "../Space/EnterSolarSystemButton";
import LocalReceiversWindow from "../Receivers/LocalReceiversWindow";
import LaunchAnalyticsHost from "../Space/LaunchAnalyticsHost";
import AstroHost from "../Space/AstroHost";
/** Cesium 三维工作区（原型）：与 MapWorkspace 互斥，由 App 按 engineStore 懒加载。 */

import "./cesiumBase"; // 必须先于 cesium：设置 CESIUM_BASE_URL
import { useEffect, useRef, useState } from "react";
import {
  Cartesian2, Cartesian3, Cartographic, ClockStep, DirectionalLight, HeadingPitchRange, ImageryLayer, Math as CMath, Matrix4,
  ScreenSpaceEventHandler, ScreenSpaceEventType, SunLight, UrlTemplateImageryProvider, Viewer,
} from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import "./cesium-overrides.css";
import ErrorBoundary from "../common/ErrorBoundary";
import Header from "../Layout/Header";
import DetailPanel from "../Layout/DetailPanel";
import StatusBar from "../Layout/StatusBar";
import { CesiumContext } from "./CesiumContext";
import { readCesiumView } from "./cesiumCamera";
import { configureCamera, installAtmosphere, installLook, installPolarFill, installStarfield, installSurfaceDetail } from "./cesiumScene";
import CesiumTerrainLayer from "./CesiumTerrainLayer";
import CesiumOverlayLayers from "./CesiumOverlayLayers";
import CesiumGraticule from "./CesiumGraticule";
import CesiumBordersLayer from "./CesiumBordersLayer";
import CesiumPointLayers from "./CesiumPointLayers";
import CesiumShipsLayer from "./CesiumShipsLayer";
import { staleBaseLayers, type BaseStackRecord } from "../../utils/cesium/baseStack";
import CesiumTiles3DLayer from "./CesiumTiles3DLayer";
import CesiumAircraftLayer from "./CesiumAircraftLayer";
import CesiumSatellitesLayer from "./CesiumSatellitesLayer";
import CesiumControls from "./CesiumControls";
import CesiumNavigation from "./CesiumNavigation";
import { installGestureFeedback } from "./cesiumGestures";
import type { CameraNavigation } from "./cesiumScene";
import CesiumCloudLayer from "./CesiumCloudLayer";
import MapContextMenu from "../MapView/MapContextMenu";
import { useEngineStore } from "../../store/engineStore";
import { flightActive } from '../../store/flightStore';
import FlightSimulator from './flight/FlightSimulator';
import AtmosphereQA from './AtmosphereQA';
import { useMapStore } from "../../store/mapStore";
import { cesiumImageryFor, DEFAULT_CESIUM_BASEMAP, nearImageryAlpha } from "../../utils/cesium/imagery";
import { lightDirection } from "../../utils/cesium/look";
import { installCjkFontSync } from "../../utils/fonts";
import { cesiumToMaplibre, cesiumViewport, maplibreToCesium, type MapLibreView } from "../../utils/cesium/cameraState";
import { useCatalog } from "../../i18n/catalog";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

declare global {
  interface Window { __ggipCesium?: Viewer | null }
}

/** 主底图 + 叠加层（卫星底图近景叠 Esri），自下而上排列。 */
function makeBaseLayers(basemapId: string): ImageryLayer[] {
  const spec = cesiumImageryFor(basemapId);
  const main = new ImageryLayer(new UrlTemplateImageryProvider({
    url: spec.url,
    subdomains: spec.subdomains,
    maximumLevel: spec.maximumLevel,
    credit: spec.attribution,
  }));
  const overlays = (spec.overlays ?? []).map((o) => new ImageryLayer(new UrlTemplateImageryProvider({
    url: o.url, maximumLevel: o.maximumLevel, credit: o.attribution,
  }), { alpha: 0, show: false }));
  return [main, ...overlays];
}

/** 切回二维：读当前 Cesium 视角 -> 写回 mapStore -> 切引擎。 */
function backToMaplibre(viewer: Viewer | null) {
  if (viewer && !viewer.isDestroyed()) {
    const v = readCesiumView(viewer);
    if (v) {
      const c = viewer.scene.canvas;
      const m = cesiumToMaplibre(v, { width: c.clientWidth, height: c.clientHeight });
      // 字段名要换成 mapStore 的 longitude/latitude——直接传 MapLibreView（lon/lat）时 TS 不做多余属性检查，
      // 经纬度会静默丢失，只有 zoom/bearing/pitch 生效
      useMapStore.getState().setViewport({
        longitude: m.lon, latitude: m.lat, zoom: m.zoom, bearing: m.bearing, pitch: m.pitch,
      });
    }
  }
  useEngineStore.getState().setEngine("maplibre");
}

export default function CesiumWorkspace() {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [navigation, setNavigation] = useState<CameraNavigation | null>(null);
  // 左侧「图层与底图」面板由右上工具条开合，记住上次状态；本地接收机设置窗口也从工具条打开
  const [layersOpen, setLayersOpenState] = useState(() => { try { return localStorage.getItem("ggip-cesium-layers") !== "closed"; } catch { return true; } });
  const setLayersOpen = (v: boolean) => { setLayersOpenState(v); try { localStorage.setItem("ggip-cesium-layers", v ? "open" : "closed"); } catch { /* 隐私模式 */ } };
  const [receiversOpen, setReceiversOpen] = useState(false);
  /** 当前底图图层栈（主底图 + 叠加层）及其所属 viewer，切换底图时整套替换（viewer 重建后旧栈作废，见 baseStack） */
  const stackRef = useRef<BaseStackRecord<ImageryLayer> | null>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const activeBasemapId = useMapStore((s) => s.cesiumBasemapId ?? DEFAULT_CESIUM_BASEMAP);
  const realisticLighting = useMapStore((s) => s.cesiumRealisticLighting);
  const edgeShadow = useMapStore((s) => s.cesiumEdgeShadow);

  // 创建 / 销毁 Viewer
  useEffect(() => {
    if (!container) return;
    const ms = useMapStore.getState();
    const initialBasemap = ms.cesiumBasemapId ?? DEFAULT_CESIUM_BASEMAP;
    const view: MapLibreView = useEngineStore.getState().cameraHandoff ?? {
      lon: ms.longitude, lat: ms.latitude, zoom: ms.zoom, bearing: ms.bearing, pitch: ms.pitch,
    };

    // 完全不依赖 Cesium ion：显式底图、地形用默认椭球、关掉所有会访问 ion 的控件
    const v = new Viewer(container, {
      baseLayer: makeBaseLayers(initialBasemap)[0],
      baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
      navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false,
      infoBox: false, selectionIndicator: false,
      shouldAnimate: true,
      requestRenderMode: true,
      // 静止视角每 30 秒更新太阳/星空，不因时间推进强制每帧重绘。
      maximumRenderTimeChange: 30,
    });
    // 使用系统当前时间；从后台恢复时直接追上现实时间，不累积计时偏差。
    v.clock.clockStep = ClockStep.SYSTEM_CLOCK;
    // DPR 不超过 2
    const dpr = window.devicePixelRatio || 1;
    v.useBrowserRecommendedResolution = false;
    v.resolutionScale = Math.min(dpr, 2) / dpr;

    // 初始视角：MapLibre 视角 -> Cesium lookAt，随后解除锁定让用户自由操作
    const canvas = v.scene.canvas;
    const c = maplibreToCesium(view, { width: canvas.clientWidth, height: canvas.clientHeight });
    v.camera.lookAt(Cartesian3.fromDegrees(c.lon, c.lat, 0), new HeadingPitchRange(c.heading, c.pitch, c.range));
    v.camera.lookAtTransform(Matrix4.IDENTITY);

    // 光标坐标 -> Header 的光标读数
    const handler = new ScreenSpaceEventHandler(canvas);
    handler.setInputAction((e: { endPosition: Cartesian2 }) => {
      const p = v.camera.pickEllipsoid(e.endPosition, v.scene.globe.ellipsoid);
      if (!p) { useMapStore.getState().setCursor(null); return; }
      const g = Cartographic.fromCartesian(p);
      useMapStore.getState().setCursor([CMath.toDegrees(g.longitude), CMath.toDegrees(g.latitude)]);
    }, ScreenSpaceEventType.MOUSE_MOVE);

    const cameraNavigation = configureCamera(v);
    setNavigation(cameraNavigation);
    const removeGestures = installGestureFeedback(v);
    const removeSky = installStarfield(v);
    const removeAtmosphere = installAtmosphere(v);
    const removeSurfaceDetail = installSurfaceDetail(v);

    // 相机状态写回 mapStore：顶栏"中心"、底栏缩放/视高/方位都读它（二维由 MapView 写，三维要自己写）。
    // 移动中按帧节流写中心与视高；停下（moveEnd）再写一次完整视角——也就是切回二维时的视角。
    let syncFrame: number | null = null;
    let lastFlightSync = 0;
    const syncView = () => {
      syncFrame = null;
      if (v.isDestroyed()) return;
      if (flightActive()) {
        const now = performance.now();
        if (now - lastFlightSync < 250) return;
        lastFlightSync = now;
      }
      const cv = readCesiumView(v);
      if (cv) {
        useMapStore.getState().setViewport(cesiumViewport(cv, { width: canvas.clientWidth, height: canvas.clientHeight }));
      }
      const h = v.camera.positionCartographic?.height;
      if (h !== undefined && Number.isFinite(h)) useMapStore.getState().setCameraAltitude(h);
    };
    v.camera.percentageChanged = 0.01;
    const removeChanged = v.camera.changed.addEventListener(() => {
      if (syncFrame === null) syncFrame = requestAnimationFrame(syncView);
    });
    const removeMoveEnd = v.camera.moveEnd.addEventListener(syncView);
    syncView();

    window.__ggipCesium = v;
    setViewer(v);
    const stopFontSync = installCjkFontSync(v);   // 标签中文字形与网页字体一致（utils/fonts.ts）
    return () => {
      stopFontSync();
      setViewer(null); // Provider 先置 null，图层组件先卸载资源
      setNavigation(null);
      removeChanged();
      removeMoveEnd();
      if (syncFrame !== null) cancelAnimationFrame(syncFrame);
      removeAtmosphere();
      removeSurfaceDetail();
      removeSky();
      cameraNavigation.dispose();
      removeGestures();
      handler.destroy();
      window.__ggipCesium = null;
      if (!v.isDestroyed()) v.destroy();
    };
  }, [container]);

  // 底图切换：替换最底层
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const layers = viewer.imageryLayers;
    // 上一套底图（主 + 叠加）整套移除；首次进入时底图是 Viewer 创建时放进去的第 0 层
    const old = staleBaseLayers(stackRef.current, viewer, layers.length > 0 ? [layers.get(0)] : []);
    const stack = makeBaseLayers(activeBasemapId);
    stack.forEach((l, i) => layers.add(l, i));
    stackRef.current = { owner: viewer, layers: stack };
    for (const o of old) if (!o.isDestroyed()) layers.remove(o, true);
    viewer.scene.requestRender();
    const spec = cesiumImageryFor(activeBasemapId);
    viewer.scene.globe.showGroundAtmosphere = spec.groundAtmosphere ?? false;
    // 两极（影像覆盖不到）：垫全球影像或纯色极冠，随底图；卫星底图再套远景观感（调色 + 左上打光）
    const disposePolar = installPolarFill(viewer, spec);
    const disposeLook = spec.groundAtmosphere ? installLook(viewer, stack) : null;
    const updateFade = () => {
      const height = viewer.camera.positionCartographic.height;
      spec.overlays?.forEach((overlay, index) => {
        const layer = stack[index + 1];
        const alpha = nearImageryAlpha(height, overlay.fade);
        layer.alpha = alpha;
        layer.show = alpha > 0;
      });
    };
    updateFade();
    const removeFade = viewer.scene.preRender.addEventListener(updateFade);
    return () => { removeFade(); disposeLook?.(); disposePolar(); };
  }, [viewer, activeBasemapId]);

  // 太阳方向由 Cesium 依据 SYSTEM_CLOCK 的现实时间计算；所有底图统一使用真实昼夜。
  // 保持近地光照，避免缩放到地表时夜侧突然变回白昼。
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const { scene } = viewer;
    const { globe } = scene;
    const previous = {
      light: scene.light,
      enabled: globe.enableLighting,
      out: globe.lightingFadeOutDistance,
      in: globe.lightingFadeInDistance,
      atmosphere: globe.dynamicAtmosphereLighting,
      fromSun: globe.dynamicAtmosphereLightingFromSun,
    };
    const displayLight = new DirectionalLight({ direction: new Cartesian3(0, 0, -1) });
    // 云层始终需要展示光源；阴影开关只控制地表，不能让云层误跟随真实夜侧。
    scene.light = realisticLighting ? new SunLight() : displayLight;
    globe.enableLighting = realisticLighting || (edgeShadow && !!cesiumImageryFor(activeBasemapId).groundAtmosphere);
    globe.lightingFadeOutDistance = realisticLighting ? 0 : previous.out;
    globe.lightingFadeInDistance = realisticLighting ? 1 : previous.in;
    // 旧展示模式同样需要大气随光源变暗，否则亮蓝色大气会冲淡地球暗边。
    globe.dynamicAtmosphereLighting = true;
    globe.dynamicAtmosphereLightingFromSun = realisticLighting;
    const updateDisplayLight = () => {
      if (realisticLighting) return;
      const c = scene.camera;
      const d = lightDirection([c.directionWC.x, c.directionWC.y, c.directionWC.z], [c.rightWC.x, c.rightWC.y, c.rightWC.z], [c.upWC.x, c.upWC.y, c.upWC.z]);
      displayLight.direction = Cartesian3.fromElements(d[0], d[1], d[2], displayLight.direction);
    };
    updateDisplayLight();
    const removeLightUpdate = scene.preRender.addEventListener(updateDisplayLight);
    scene.requestRender();
    return () => {
      removeLightUpdate();
      if (viewer.isDestroyed()) return;
      scene.light = previous.light;
      globe.enableLighting = previous.enabled;
      globe.lightingFadeOutDistance = previous.out;
      globe.lightingFadeInDistance = previous.in;
      globe.dynamicAtmosphereLighting = previous.atmosphere;
      globe.dynamicAtmosphereLightingFromSun = previous.fromSun;
    };
  }, [viewer, realisticLighting, edgeShadow, activeBasemapId]);

  // 收敛原生太阳光晕，关闭额外 bloom，避免发绿的光团与夸张六角星芒。
  const cesiumSun = useMapStore((s) => s.cesiumSun);
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    if (viewer.scene.sun) {
      viewer.scene.sun.show = cesiumSun;
      viewer.scene.sun.glowFactor = 0.15;
    }
    viewer.scene.sunBloom = false;
    viewer.scene.requestRender();
  }, [viewer, cesiumSun]);

  return (
    <CesiumContext.Provider value={viewer}>
      <div style={{ width: "calc(100 * var(--zvw))", height: "calc(100 * var(--zvh))", overflow: "hidden", position: "relative", background: "var(--bg-0)" }}>
        <Header />
        <SolarHost />
        <LaunchAnalyticsHost />
        <AstroHost />
        <div ref={setContainer} style={{ position: "absolute", inset: 0 }} />

        <ErrorBoundary variant="layers" label={tx("wsLayersError")}>
          <>
            <CesiumTerrainLayer />
            <CesiumOverlayLayers />
            <CesiumGraticule />
            <CesiumBordersLayer />
            <CesiumPointLayers />
            <CesiumShipsLayer />
            <CesiumTiles3DLayer />
            <CesiumAircraftLayer />
            <CesiumSatellitesLayer />
            <CesiumCloudLayer />
          </>
        </ErrorBoundary>

        {/* 左上角工作区切换条：位置、尺寸与太阳系工作区的「太阳系 / 月球表面 / 火星表面」切换条一致（left 16, top 68） */}
        <div className="cesium-mode-switch" role="group" aria-label={tx("wsWorkspaceAria")}>
          <button type="button" onClick={() => backToMaplibre(viewer)} title={tx("wsBackTo2dTitle")}>{tx("ws2d")}</button>
          <button type="button" aria-pressed="true" className="is-on">{tx("ws3d")}</button>
          {/* 从地球视角拉远到太阳系：进入后直接聚焦地球 */}
          <button type="button" onClick={() => enterSolarSystem(399)} title={tx("wsSolarTitle")}>{tx("wsSolar")}</button>
        </div>
        {layersOpen && <CesiumControls onClose={() => setLayersOpen(false)} />}
        <CesiumNavigation navigation={navigation} layersOpen={layersOpen} onLayers={() => setLayersOpen(!layersOpen)} onReceivers={() => setReceiversOpen(true)} />
        {receiversOpen && <LocalReceiversWindow onClose={() => setReceiversOpen(false)} />}
        <FlightSimulator navigation={navigation} showEntry={false} />
        {import.meta.env.DEV && new URLSearchParams(window.location.search).has('atmosphereQA') && <AtmosphereQA />}
        <MapContextMenu />
        <DetailPanel />
        <StatusBar />
      </div>
    </CesiumContext.Provider>
  );
}
