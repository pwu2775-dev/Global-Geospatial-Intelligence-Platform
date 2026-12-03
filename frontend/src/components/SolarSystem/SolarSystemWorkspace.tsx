import "../Cesium/cesiumBase";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArcType, CallbackProperty, Cartesian2, Cartesian3, CallbackPositionProperty, Cartographic, Color, ColorBlendMode, Ellipsoid, EllipsoidGeometry, GeographicTilingScheme, HorizontalOrigin, LabelStyle, Math as CMath, Matrix3, Matrix4, NearFarScalar, PolylineColorAppearance, PolylineDashMaterialProperty, PolylineCollection, PolylineGeometry, Primitive, GeometryInstance, Material, MaterialAppearance, Quaternion, SceneTransforms, ScreenSpaceEventHandler, ScreenSpaceEventType, VerticalOrigin, Viewer, WebMapTileServiceImageryProvider } from "cesium";
import apiClient from "../../api/client";
import { useEngineStore } from "../../store/engineStore";
import { useMapStore } from "../../store/mapStore";
import { buildSolarShareUrl, parseSolarShare, writeShareToAddressBar } from "../../utils/solarShare";
import "./solarSystem.css";
import { installSolarStarfield } from "./solarStarfield";
import { installSolarNavigation } from "./solarNavigation";
import { startSolarPolling } from "./solarPolling";
import { SolarMotion } from "./solarMotion";
import { configureCamera, type CameraNavigation } from "../Cesium/cesiumScene";
import { installGestureFeedback } from "../Cesium/cesiumGestures";
import { readCesiumView } from "../Cesium/cesiumCamera";
import { cesiumViewport } from "../../utils/cesium/cameraState";
import { installSurfaceGraticule } from "./solarGraticule";
import { SurfaceFeatureCard, SurfaceLayersPanel, SurfaceMeasureCard } from "./SolarSurfaceLayers";
import { axisInfo } from "./solarAxis";
import { MarsDustChartWindow, MarsDustLegend, MarsDustPanel, MarsDustToggleRow } from "./SolarMarsDustPanel";
import { GravityLegend, GravityPanel, GravityToggleRow } from "./SolarGravityPanel";
import { DEFAULT_GRAVITY, useGravity, type GravityState } from "./useGravity";
import { DEFAULT_DUST, useMarsDust, type MarsDustState } from "./useMarsDust";
import type { DustTarget } from "./MarsDustSeasonChart";
import { DEFAULT_OVERLAY, installSurfaceMeasure, installSurfaceOverlay, loadFeatureNames, type FeatureName, type OverlayState, type PickedFeature, type SurfaceMeasureResult, type SurfaceOverlayControl } from "./solarSurfaceOverlay";
import { useLanguage } from "../../i18n";
import { sitesOf } from "./solarLandingSites";
import { installGlobalPlanets } from "./solarPlanets";
const GLOBAL_PLANET_IDS = new Set([199, 299, 399, 301, 499, 599, 699, 799, 899]);
import { drawMissionRoute, type MissionRoute } from "./solarRoute";
import { ATTITUDE, attitudeQuaternion, satelliteAttitude } from "./solarAttitude";
import { openEarthImpact, openSpacePanel, useSolarLinkStore } from "../../store/solarLinkStore";
import { loadOrbiters, type OrbiterTrack } from "./solarOrbiters";
import { SurfaceEphemeris, SurfaceHeaderReadout, SurfaceStatusBar, type SkyFix, type SurfaceView } from "./SolarSurfaceChrome";
import SolarCatalog from "./SolarCatalog";
import { disposeSolidRenderer } from "./heroScenes";
import SolarDetailCard from "./SolarDetailCard";
import SolarSatCard from "./SolarSatCard";
import { useStoredState } from "./solarPrefs";
import { installOrbitalSats, satsFromEarthApi, satsFromOrbiterApi, type EarthSatApi, type OrbiterApi, type OrbitalSat, type OrbitalSatsControl } from "./solarOrbitalSats";
import { SolarStories, SolarTimeBar, SolarToolRail } from "./SolarHud";
import { SIM_MAX_MS, SIM_MIN_MS, simFromInput, simToInput, useSolarClock } from "./solarClock";
import { installSolarBloom, orbitMarkerUrl, selectedMarkerUrl, sunGlowUrl, type BloomControl } from "./solarVisuals";
import { solarLabelOffset, solarLabelVisible } from "./solarLabels";
import { AXIAL_TILT_DEG, DAY_HOURS, RADIUS_KM, kmToUnits, metersToUnits, craftModelUrl, assetFileUrl, programmaticPlanetTexture, programmaticRingTexture, BODY_TEXTURES, RING_TEXTURES, CRAFT_MODELS } from "./solarTextures";
import { BODY_TERRAIN_EXAGGERATION, createBodyTerrainProvider, loadBodyElevation, sampleElevation } from "./bodyTerrain";
import { createRingGeometry } from "./solarRing";
import { bodyName, eventName, formatAu, formatAuRange, formatDistance, utcMinuteIso, type DistanceUnit } from "./solarFormat";
import type { SolarStory } from "./solarStories";
import type { Approach, Body, CatalogCategory, CatalogEntry, CraftPosition, EventKind, Mode, MoonOrbit, Orbit, Snapshot } from "./solarTypes";
import type { Entity } from "cesium";
import { installSolarSky, type SkyControl } from "./solarSky";
import { elementBodiesFromCatalog, installElementBodies, type ElementBodiesControl } from "./solarElementBodies";
import HelioPanel from "./HelioPanel";
import DynamicsPanel from "./DynamicsPanel";
import { isDemo } from "../../demo";
import { DemoSolarNote, DemoNoDataTag } from "../../demo/DemoUi";
import { installTransferLayer, type TransferControl } from "./solarTransferLayer";
import { useHelio } from "./useHelio";
import { useMagneto } from "./useMagneto";
import { useLagrange } from "./useLagrange";
import { follow as followMatrix, newFollow } from "./solarFollow";
import { LagrangePanel } from "./LagrangePanel";
import { useBelts } from "./useBelts";
import { BeltsPanel } from "./BeltsPanel";
import { HALLEY_ID } from "./halleyMath";
import { conditionsAt } from "../../store/spaceWeatherStore";
import { useSolarStore } from "../../store/solarStore";
import { DEFAULT_LAYERS, SolarLayersPanel, SolarMeasure, SolarSearch, type SolarLayerState, type TargetOption } from "./SolarTools";
import { programmaticRockTexture } from "./solarTextures";
import { AU_KM, type OrbitElements } from "./solarKepler";
import { ConstantProperty, DirectionalLight, DistanceDisplayCondition } from "cesium";
import { ui, installCjkFontSync } from "../../utils/fonts";
import { useCatalog, textOf } from "../../i18n/catalog";
import { SOLAR_WS_TEXT, SOLAR_BODY_TEXT, SURFACE_BODY_TEXT, SURFACE_NOTE_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { BODY_TEXT } from "../../i18n/catalogs/astroTopicUi";

const SURFACE_CLEARANCE_M = 30;
const SCALE = 100_000_000;
const COLORS: Record<number,string> = {199:"#c1b6a7",299:"#edcb85",399:"#58a6ff",301:"#cacaca",499:"#e87551",599:"#d6ba9b",699:"#ead399",799:"#8bd4d7",899:"#6585e2"};
const RADII: Record<number,number> = {199:1.3,299:1.8,399:2,301:0.6,499:1.5,599:5,699:4,799:2.7,899:2.6};
const SURFACE = {
  moon: {radius:1737400, layer:"LRO_WAC_Mosaic_Global_303ppd_v02", url:"https://trek.nasa.gov/tiles/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0/default/default028mm/{TileMatrix}/{TileRow}/{TileCol}.jpg", max:8, tileSize:256, format:"image/jpeg"},
  mars: {radius:3396190, layer:"Mars_Viking_MDIM21_ClrMosaic_global_232m", url:"https://trek.nasa.gov/tiles/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/{TileMatrix}/{TileRow}/{TileCol}.jpg", max:7, tileSize:256, format:"image/jpeg"},
} as const;
const CRAFT_COLOR = "#67e8f9";
const colorOf = (id: number) => id < 0 ? CRAFT_COLOR : (COLORS[id] ?? "#ffffff");
const LABEL_DEPTH = new NearFarScalar(SCALE*0.5, 1, SCALE*120, 0.55);
const LABEL_FADE = new NearFarScalar(SCALE*2, 1, SCALE*120, 0.45);
const isBodyId = (id: string) => /^-?\d+$/.test(id);
const button: React.CSSProperties = {background:"var(--bg-2)",border:"1px solid var(--border-2)",color:"var(--text-1)",padding:"7px 10px",cursor:"pointer",borderRadius:0,fontSize:11};

export default function SolarSystemWorkspace() {
 const language = useLanguage();
 const ws = useCatalog(SOLAR_WS_TEXT, "solarSystemWorkspace");
  const surfaceName = (mode: "moon" | "mars") => textOf(language, SURFACE_BODY_TEXT[mode], "solarSystemWorkspace", `surface:${mode}`, SURFACE_BODY_TEXT[mode]["zh-CN"]);
  const skyName = (mode: "moon" | "mars") => textOf("zh-CN", mode === "moon" ? BODY_TEXT.moon : BODY_TEXT.mars, "astroTopicUi", mode);
 const surfaceNote = (mode: "moon" | "mars") => textOf(language, SURFACE_NOTE_TEXT[mode], "solarSystemWorkspace", `surfaceNote:${mode}`);
 const canvas = useRef<HTMLDivElement>(null);
 const credits = useRef<HTMLSpanElement>(null);
 const view = useRef<Viewer | null>(null);
 const navigation = useRef<ReturnType<typeof installSolarNavigation> | null>(null);
 const surfaceNav = useRef<CameraNavigation | null>(null);
 const bloomCtl = useRef<BloomControl | null>(null);
 const bloomRef = useRef(true);
 const shareRef = useRef(parseSolarShare(window.location.search));
 // 航天面板跳转请求：挂载时取走一次（分享链接优先）。
 const linkRef = useRef(useSolarLinkStore.getState().request);
 useEffect(() => { if (useSolarLinkStore.getState().request) useSolarLinkStore.getState().setRequest(null); }, []);
 // 跳转请求（如「在太阳系中查看来源」）是用户刚做的显式操作，时间优先于地址栏里残留的分享参数
 const clock = useSolarClock(linkRef.current?.epochMs ? { epochMs: linkRef.current.epochMs, rate: linkRef.current.helioEventId ? 3600 : 1 } : { epochMs: shareRef.current?.epochMs, rate: shareRef.current?.rate });
 const { epochRef, epochMs, playing, setPlaying, togglePlay, rate, setRate, seek } = clock;
 const [mode,setMode] = useState<Mode>(shareRef.current?.mode ?? linkRef.current?.mode ?? "space");
 const [query,setQuery] = useState("");
 const [panelOpen,setPanelOpen] = useState(false);
 const [catalogOpen,setCatalogOpen] = useState(false);
 const [storiesCollapsed,setStoriesCollapsed] = useStoredState("storiesCollapsed",false);
 const [chromeHidden,setChromeHidden] = useState(false);
 const [bloom,setBloom] = useStoredState("bloom",true);
 const [units,setUnits] = useStoredState<DistanceUnit>("units","au");
 const [follow,setFollow] = useState(false);
 const [shareHint,setShareHint] = useState("");
 const [layers,setLayers] = useStoredState<SolarLayerState>("layers",DEFAULT_LAYERS);
 // 天体动力学面板（与空间天气面板同一位置，打开时空间天气面板让位）
 const [dynOpen,setDynOpen] = useState(Boolean(linkRef.current?.dynamics));
 const dynInit = useRef(linkRef.current?.dynamics ?? null);
 const transferCtl = useRef<TransferControl|null>(null);
 const pendingTransfer = useRef<{points_au:number[][];label:string}|null>(null);
 useEffect(() => {
  if (!dynOpen || mode!=="space") return;
  let raf = 0, ctl: TransferControl | null = null;
  const attempt = () => {
   const v = view.current;
   if (!v || v.isDestroyed()) { raf = requestAnimationFrame(attempt); return; }
   ctl = installTransferLayer(v, SCALE); transferCtl.current = ctl; ctl.set(pendingTransfer.current);
  };
  attempt();
  return () => { cancelAnimationFrame(raf); ctl?.destroy(); if (transferCtl.current===ctl) transferCtl.current = null; };
 }, [dynOpen, mode]);
 const setTransfer = (t: {points_au:number[][];label:string}|null) => { pendingTransfer.current = t; transferCtl.current?.set(t); };
 // 从地球侧跳来查看某个空间天气事件：打开图层（只改这一次，之后按用户自己的开关存档）
 useEffect(() => { if (linkRef.current?.helioEventId) setLayers(prev=>({...prev,helio:true})); }, []); // eslint-disable-line react-hooks/exhaustive-deps
 const showOrbits = layers.orbits;
 const setShowOrbits = (value:boolean) => setLayers(prev=>({...prev,orbits:value}));
 const [layersOpen,setLayersOpen] = useState(false);
 const [measure,setMeasure] = useState<{a:number;b:number}|null>(null);
 const [autoOrbit,setAutoOrbit] = useState(false);
 const [flood,setFlood] = useStoredState("flood",false);
 const floodRef = useRef(flood); floodRef.current = flood;
 const skyCtl = useRef<SkyControl|null>(null);
 const elemCtl = useRef<ElementBodiesControl|null>(null);
 const satCtl = useRef<OrbitalSatsControl|null>(null);
 const [orbitalSats,setOrbitalSats] = useState<OrbitalSat[]>([]);
 const orbitPrimitive = useRef<Primitive|null>(null);
 const [heavySeq,setHeavySeq] = useState(0);
 const [events,setEvents] = useState<Approach[]|null>(null);
 const [eventError,setEventError] = useState("");
 const [eventBusy,setEventBusy] = useState(false);
 const [eventLocating,setEventLocating] = useState(false);
 const [eventKind,setEventKind] = useState<EventKind|null>(null);
 const [smallBody,setSmallBody] = useState<Body|null>(null);
 const [refresh,setRefresh] = useState(0);
 const [snapshot,setSnapshot] = useState<Snapshot|null>(null);
 const [orbits,setOrbits] = useState<Orbit[]>([]);
 const [moonOrbit,setMoonOrbit] = useState<MoonOrbit|null>(null);
 const [orbitError,setOrbitError] = useState("");
 const [craft,setCraft] = useState<Body[]>([]);
 const craftRef = useRef<Body[]>([]);
 craftRef.current = craft;
 const [route,setRoute] = useState<MissionRoute|null>(null);
 const routeCache = useRef(new Map<number,MissionRoute>());
 const [trailError,setTrailError] = useState("");
 const [craftError,setCraftError] = useState("");
 const [craftLoading,setCraftLoading] = useState(true);
 const [surfaceError,setSurfaceError] = useState("");
 const [renderError,setRenderError] = useState("");
 const [catalog,setCatalog] = useState<CatalogCategory[]|null>(null);
 const [detailId,setDetailId] = useState<string|null>(null);
 const [textures,setTextures] = useState<Set<string>>(new Set());
 // 卫星 / 矮行星的真实全球镶嵌贴图（USGS，随前端发布）：目录 id → 文件名。
 const [moonTextures,setMoonTextures] = useState<Record<string,{file:string;source:string;note:string}>>({});
 const [starError,setStarError] = useState(false);
 const [surfaceCursor,setSurfaceCursor] = useState<[number, number] | null>(null);
 const [surfaceView,setSurfaceView] = useState<SurfaceView | null>(null);
 const [overlay,setOverlay] = useStoredState<OverlayState>("surfaceOverlay",DEFAULT_OVERLAY);
 const [featureNames,setFeatureNames] = useState<FeatureName[]>([]);
 const [picked,setPicked] = useState<PickedFeature|null>(null);
 const [orbiterTracks,setOrbiterTracks] = useState<OrbiterTrack[]>([]);
 const [surfMeasuring,setSurfMeasuring] = useState(false);
 const [surfMeasure,setSurfMeasure] = useState<SurfaceMeasureResult|null>(null);
 const overlayCtl = useRef<SurfaceOverlayControl|null>(null);
 // 火星沙尘专题：图层开关与数据源单独记忆（不并入 overlay，免得旧存档缺字段）
 const [dustState,setDustState] = useStoredState<MarsDustState>("marsDust",DEFAULT_DUST);
 const [dustChart,setDustChart] = useState<DustTarget|null>(null);
 const dustOn: MarsDustState = {...DEFAULT_DUST,...dustState};
 const dust = useMarsDust({ active: mode==="mars" && dustOn.enabled, getViewer: ()=>view.current, ms: clock.epochMs, state: dustOn, resetKey: mode });
 // 重力场专题（月球 / 火星表面）；与火星沙尘都是整幅着色，同时开会互相盖住，所以互斥
 const [gravState,setGravState] = useStoredState<GravityState>("gravity",DEFAULT_GRAVITY);
 const gravOn: GravityState = {...DEFAULT_GRAVITY,...gravState};
 const gravity = useGravity({ active: mode!=="space" && gravOn.enabled, body: mode==="space" ? null : mode, state: gravOn, getViewer: ()=>view.current });
 const toggleGravity = (v: boolean) => { setGravState({...gravOn,enabled:v}); if (v && dustOn.enabled) setDustState({...dustOn,enabled:false}); };
 const toggleDust = (v: boolean) => { setDustState({...dustOn,enabled:v}); if (v && gravOn.enabled) setGravState({...gravOn,enabled:false}); };
 const surfMeasuringRef = useRef(false);
 const [graticule,setGraticule] = useStoredState("graticule",false);
 const [graticuleStep,setGraticuleStep] = useStoredState("graticuleStep",15);
 // 表面模式首屏要等 NASA Trek 影像与高程网格，期间球体是黑的；用瓦片队列长度给出可见的载入状态。
 const [surfaceTiles,setSurfaceTiles] = useState(0);
 const [terrain,setTerrain] = useState<"off" | "loading" | "ready" | "missing">("off");
 const [sky,setSky] = useState<SkyFix | null>(null);
 const [skyError,setSkyError] = useState("");
 const [helio,setHelio] = useState<Body | null>(null);
 const [helioError,setHelioError] = useState("");
 const [observer,setObserver] = useState<{ lat: number; lon: number } | null>(null);
 const [error,setError] = useState("");
 const [selected,setSelected] = useState(shareRef.current?.target ?? (linkRef.current?.mode === "space" ? linkRef.current.target : undefined) ?? 399);
 const selectedRef = useRef(selected); selectedRef.current = selected;
 const languageRef = useRef(language); languageRef.current = language;
 const layersRef = useRef(layers); layersRef.current = layers;
 const [inspecting,setInspecting] = useState(false);
 const anchorRef = useRef(new Cartesian3());
 const lockedIdRef = useRef<number | null>(null);
 const [loading,setLoading] = useState(false);
 const closeupPosRef = useRef<Cartesian3>(new Cartesian3(0,0,0));
 const liveSelectedRef = useRef<() => Cartesian3>(() => closeupPosRef.current);
 const liveSelectedPosition = () => liveSelectedRef.current();
 const closeupSphereRef = useRef<Primitive|null>(null);
 const closeupRingRef = useRef<Primitive|null>(null);
 const motion = useRef<SolarMotion>(null as unknown as SolarMotion);
 if (!motion.current) motion.current = new SolarMotion(() => epochRef.current);
 const snapshotAtRef = useRef(0);
 const craftAtRef = useRef(0);
 const pendingFocus = useRef<number|null>(shareRef.current?.target ?? (linkRef.current?.mode === "space" ? linkRef.current.target ?? null : null));
 const pendingFocusReady = useRef(false);
 const eventRequest = useRef<AbortController|null>(null);
 const locateRequest = useRef<AbortController|null>(null);
 const catalogIndex = useMemo(()=>new Map((catalog ?? []).flatMap(c=>c.items).map(e=>[String(e.id),e] as const)),[catalog]);
 const elementBodies = useMemo(()=>elementBodiesFromCatalog((catalog ?? []).flatMap(c=>c.items)),[catalog]);
 const elementIds = useMemo(()=>new Set(elementBodies.map(b=>String(b.id))),[elementBodies]);
 /** 根数目标（卫星/小天体/彗星）的当前位置，换算成与 DE440 目标一致的 Body 形状。 */
 const elementBody = (id:number): Body|undefined => {
   const c=elemCtl.current, b=c?.body(id), pos=c?.positionOf(id);
   return b && pos ? {id,name:b.name,position_au:[pos.x/SCALE,pos.y/SCALE,pos.z/SCALE],center:"elements"} : undefined;
 };
 /** 行星周围的人造天体（空间站 / 卫星 / 轨道器）换算成 Body 形状，供点击聚焦复用。 */
 const satBody = (id:number): Body|undefined => {
   const c=satCtl.current, s=c?.sat(id), pos=c?.positionOf(id);
   return s && pos ? {id,name:s.name,position_au:[pos.x/SCALE,pos.y/SCALE,pos.z/SCALE],center:"orbital"} : undefined;
 };
 const extraPos = (id:number): Cartesian3|undefined => elemCtl.current?.positionOf(id) ?? satCtl.current?.positionOf(id);
 const findBody = (id:number): Body|undefined => [...(snapshot?.bodies ?? []),...craft,...(smallBody?[smallBody]:[])].find(b=>b.id===id) ?? elementBody(id) ?? satBody(id);
 /** 任意目标的场景坐标；10 = 太阳。 */
 const scenePosition = (id:number): Cartesian3|undefined => id===10 ? Cartesian3.ZERO : motion.current.position(id) ?? extraPos(id);
 const helioObservers = () => {
  const planetIds = [199,299,399,499,599,699,799,899] as const;
  return [...planetIds.map(id=>({id,name:textOf(language, SOLAR_BODY_TEXT[String(id)], "solarSystemWorkspace", `body:` + id),color:COLORS[id]})), ...craftRef.current.filter(c=>c.id!==-100000).map(c=>({id:c.id,name:c.name,color:CRAFT_COLOR}))];
 };
 const spaceWx = useHelio({ fetchOnly: mode==="space" && (!!layers.magneto || !!layers.lagrange), active: mode==="space" && !!layers.helio, parker: layers.parker !== false, getViewer: ()=>view.current, scale: SCALE, epochRef, epochMs,
  positionOf: id=>scenePosition(id), observers: helioObservers });
 const magneto = useMagneto({ active: mode==="space" && !!layers.magneto, getViewer: ()=>view.current, scale: SCALE, epochRef, epochMs,
  earth: ()=>scenePosition(399), windows: spaceWx.windows });
 const [lagSystem,setLagSystem] = useState("sun-earth");
 useLagrange({ active: mode==="space" && !!layers.lagrange, getViewer: ()=>view.current, positionOf: id=>scenePosition(id), system: lagSystem });
 const beltVis = useMemo(() => ({ asteroids: !!layers.asteroidBelt, kuiper: !!layers.kuiperBelt, oort: !!layers.oortCloud, halley: !!layers.halley }), [layers.asteroidBelt, layers.kuiperBelt, layers.oortCloud, layers.halley]);
 const halleyElements = (catalogIndex.get(String(HALLEY_ID))?.elements ?? null) as OrbitElements | null;
 const belts = useBelts({ vis: beltVis, mode, getViewer: ()=>view.current, scale: SCALE, epochRef, halley: halleyElements });
 const beltsOn = beltVis.asteroids || beltVis.kuiper || beltVis.oort || beltVis.halley;
 const beltsLeft = !!layers.lagrange;
 useEffect(() => { const id = linkRef.current?.helioEventId; if (id) spaceWx.setSelected(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
 const jumpTo = (ms:number) => {locateRequest.current?.abort();setEventLocating(false);motion.current.clear();seek(ms); setSmallBody(null); setHeavySeq(n=>n+1); };

 // 播放时按固定现实间隔采样星历（positions 很便宜），不随倍率放大请求频率；
 // 航天器改用 /spacecraft-positions：后端按月预取 Horizons 窗口写盘后本地插值，
 // 播放期间每次采样只需本地插值，不再逐次打 JPL 接口；轨道只在挂载/跳转/模式切换时刷新。
 useEffect(() => {
   if (mode !== "space") return;
   setLoading(true);
   return startSolarPolling(async signal => {
     const atMs = epochRef.current; const at = new Date(atMs).toISOString();
     try {
       const r = await apiClient.get<Snapshot>("/space/solar-system/positions", {params:{at},signal});
       if (!signal.aborted) {if(pendingFocus.current !== null && pendingFocus.current >= 0)pendingFocusReady.current=true;setSnapshot(r.data);setError("");}
     } catch { if(!signal.aborted) setError(ws("ephemerisFailed")); }
     finally {if(!signal.aborted)setLoading(false);}
   }, playing ? 900 : null);
 }, [heavySeq,playing,mode,refresh]);
 useEffect(() => {
   if (mode !== "space") return;
   const at = new Date(epochRef.current).toISOString();
   const c = new AbortController();
   // 不先清空 orbits：时间跳转时先清空会让轨道环闪一下，保留上一时刻结果直到新响应到达。
   // ⚠️ 轨道与航天器必须拆成两个 effect：轨道只在挂载/跳转/模式切换时刷新；
   // 若跟采样链路共用 deps，播放期间每 900ms 重取 /orbits 并整批删建轨道实体，视觉上就是轨道闪烁。
   apiClient.get<{orbits:Orbit[];moon_orbit?:MoonOrbit}>("/space/solar-system/orbits", {params:{at},signal:c.signal,timeout:30000})
    .then(r => {if(!c.signal.aborted){setOrbits(r.data.orbits);setMoonOrbit(r.data.moon_orbit??null);setOrbitError("");}})
    .catch(() => {if(!c.signal.aborted)setOrbitError(ws("orbitUnavailable"));});
   return () => c.abort();
 }, [heavySeq,playing,mode,refresh]);
useEffect(() => {
  if (mode !== "space") return;
  setCraftLoading(true);
  return startSolarPolling(async signal => {
    const atMs = epochRef.current; const at = new Date(atMs).toISOString();
    try {
      const r = await apiClient.get<{spacecraft: CraftPosition[]}>("/space/solar-system/spacecraft-positions", {params:{at},signal,timeout:90000});
      if (!signal.aborted) {craftAtRef.current=atMs;if(pendingFocus.current !== null && pendingFocus.current < 0)pendingFocusReady.current=true;setCraft(r.data.spacecraft.filter(x=>x.available && x.position_au).map(x=>({id:x.id,name:x.name,position_au:x.position_au!,center:"spacecraft"})));setCraftError(r.data.spacecraft.some(x=>!x.available) ? ws("craftPartial") : "");}
    } catch {if(!signal.aborted)setCraftError(ws("craftUpdateFailed"));}
    finally {if(!signal.aborted)setCraftLoading(false);}
  }, playing ? 900 : null);
 }, [heavySeq,playing,mode,refresh]);
 useEffect(() => {
   fetch("/solar/textures/moons/manifest.json").then(r => r.ok ? r.json() : {}).then(setMoonTextures).catch(() => undefined);
 }, []);
 // 目录与贴图清单是静态事实表，挂载时取一次；后端刚重启 / 暂时不可达时会失败，
 // 失败就静默退回「示意纹理 + 空目录」会让用户看到假球，所以带退避重试，到达后各图层自动换成真实数据。
 useEffect(() => {
   const c = new AbortController();
   const retry = <T,>(path:string, onData:(data:T)=>void) => {
     let attempt = 0;
     const run = () => apiClient.get<T>(path, {signal:c.signal, timeout:20000})
       .then(r => {if(!c.signal.aborted) onData(r.data);})
       .catch(() => {if(!c.signal.aborted && attempt < 8) {attempt += 1; window.setTimeout(run, Math.min(15000, 1500 * attempt));}});
     void run();
   };
   retry<{categories: CatalogCategory[]}>("/space/solar-system/catalog", data => setCatalog(data.categories));
   retry<{items:{file:string;present:boolean}[]}>("/space/solar-system/assets", data => setTextures(new Set(data.items.filter(i=>i.present).map(i=>i.file.split("/").pop() ?? ""))));
   return () => c.abort();
 }, []);
 useEffect(() => {
   setTrailError("");
   // 行星周围的人造天体（合成 id ≤ -8000000）没有日心航线，不请求。
   if (mode !== "space" || selected >= 0 || selected === -100000 || selected <= -8_000_000) { setRoute(null); return; }
   const cached = routeCache.current.get(selected);
   if (cached) { setRoute(cached); return; }
   setRoute(null);
   const c = new AbortController();
   apiClient.get<MissionRoute>(`/space/solar-system/spacecraft/${selected}/route`, {signal:c.signal,timeout:90000})
     .then(r => {if (!c.signal.aborted) { routeCache.current.set(selected, r.data); setRoute(r.data); }})
     .catch(() => {if (!c.signal.aborted) setTrailError(ws("routeUnavailable"));});
   return () => c.abort();
 }, [selected,mode]);
 useEffect(() => {
   bloomRef.current = bloom;
   bloomCtl.current?.setEnabled(mode === "space" && bloom);
 }, [bloom, mode]);
 useEffect(() => {
   if (!canvas.current) return;
   const surface = mode === "space" ? null : SURFACE[mode];
   const ellipsoid = surface ? new Ellipsoid(surface.radius,surface.radius,surface.radius) : undefined;
   const v = new Viewer(canvas.current, {baseLayer:false, globe:surface ? undefined : false, ellipsoid, creditContainer:credits.current ?? undefined, skyBox:false, skyAtmosphere:false, animation:false, timeline:false, geocoder:false, homeButton:false, sceneModePicker:false, baseLayerPicker:false, navigationHelpButton:false, fullscreenButton:false, selectionIndicator:false, infoBox:false, msaaSamples:4, contextOptions:{webgl:{antialias:true}}});   view.current=v;
   // Cesium 默认「双击实体 = 相机跟踪该实体」：EntityView 每帧用实体局部坐标系覆盖相机朝向，与本工作区自己的相机控制抢夺，
   // 画面就会每帧转 90° 地抽搐（点到太阳光晕、彗星标记等任何实体都会触发）。关掉双击跟踪，并兜底撤销任何跟踪状态。
   v.cesiumWidget.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
   v.trackedEntityChanged.addEventListener(() => { if (v.trackedEntity) v.trackedEntity = undefined; });
   orbitPrimitive.current=null;
   setRenderError(""); setSurfaceError("");
   lockedIdRef.current=null;
   setInspecting(false); setFollow(false);
   const removeRenderError = v.scene.renderError.addEventListener(() => setRenderError(ws("renderError")));
   v.scene.postProcessStages.fxaa.enabled = true;
   // Cesium 默认日月是地球场景的装饰，不能出现在独立日心坐标系中。
   if(v.scene.sun)v.scene.sun.show=false;
   if(v.scene.moon)v.scene.moon.show=false;
   v.scene.fog.enabled=false;
   v.useBrowserRecommendedResolution=false;
   const updateResolution = () => {
     const dpr = window.devicePixelRatio || 1;
     const pixels = Math.max(1, v.scene.canvas.clientWidth * v.scene.canvas.clientHeight * Math.min(dpr,2) ** 2);
     const extra = Math.max(1, Math.min(1.6, Math.sqrt(6_000_000 / pixels)));
     v.resolutionScale = extra * Math.min(dpr,2) / dpr;
   };
   updateResolution(); window.addEventListener("resize",updateResolution);
   setStarError(false);
   const removeStars = installSolarStarfield(v, () => setStarError(true), () => navigation.current?.distance() ?? Cartesian3.magnitude(v.camera.positionWC), surface ? d => Math.max(10_000_000, Math.min(400_000_000, d * 8)) : undefined);
   bloomCtl.current = installSolarBloom(v, mode === "space" && bloomRef.current);
   // 仅开发环境：给浏览器里的性能测量留个句柄
   if (import.meta.env.DEV) (window as unknown as { __solarViewer?: unknown }).__solarViewer = v;
   // Cesium 标签的中文字形：网页字体分片就绪后重绘一次（见 utils/fonts.ts）
   const stopFontSync = installCjkFontSync(v);
   let nav: ReturnType<typeof installSolarNavigation> | null = null;
   let surfaceDispose: (() => void) | null = null;
   if (mode === "space") {
     setTerrain("off");
     v.camera.frustum.far=1e15;
     // 近裁剪面压到约 15 cm，镜头才能贴到航天器模型几米外；对数深度缓冲兼顾 1e15 的远端（奥尔特云与比邻星在 1e13 量级）。
     v.camera.frustum.near=1e-4;
     // 相机离原点很远（奥尔特云尺度 1e13）时，双精度在该量级的分辨率约 1e-3，固定的 1e-4 近裁剪面会让 Cesium 算视锥面时
     // nearCenter − position 变成零向量（normalize 报 NaN，整个场景停绘）。近裁剪面随相机到原点的距离放大（1e-13 倍，约为双精度分辨率的 450 倍；30 AU 内仍是 1e-4，近景不受影响）。
     v.scene.preRender.addEventListener(() => { const f = v.camera.frustum as { near: number }; f.near = Math.max(1e-4, Cartesian3.magnitude(v.camera.positionWC) * 1e-13); });
     v.scene.backgroundColor=Color.fromCssColorString("#030711");
     nav=installSolarNavigation(v); navigation.current=nav;
     nav.setAnchor(Cartesian3.ZERO, false);
     nav.place(new Cartesian3(0,-SCALE*58,SCALE*14));
     const navigator = nav;
     skyCtl.current = installSolarSky(v, () => navigator.distance());
   } else if (surface && ellipsoid) {
     navigation.current=null;
     v.camera.frustum.far=5e8;
     v.scene.backgroundColor=Color.fromCssColorString("#030711");
     v.scene.globe.baseColor = Color.fromCssColorString(mode === "mars" ? "#8a4b32" : "#2a2a2a");
     v.scene.globe.showGroundAtmosphere = false;
     const imagery = new WebMapTileServiceImageryProvider({url:surface.url,layer:surface.layer,style:"default",format:surface.format,tileMatrixSetID:"default028mm",tileWidth:surface.tileSize,tileHeight:surface.tileSize,tilingScheme:new GeographicTilingScheme({ellipsoid,numberOfLevelZeroTilesX:2,numberOfLevelZeroTilesY:1}),maximumLevel:surface.max,credit:"NASA/JPL Solar System Treks"});
     const removeProgress = v.scene.globe.tileLoadProgressEvent.addEventListener((n: number) => setSurfaceTiles(n));
     const removeImageryError = imagery.errorEvent.addEventListener(() => setSurfaceError(ws("surfaceImageryError")));
     const imageryLayer = v.imageryLayers.addImageryProvider(imagery);
     // 影像精度：屏幕空间误差压低一档，全球视角也加载更细的层级，避免整球发糊。
     v.scene.globe.maximumScreenSpaceError = 1.2;
     if (mode === "mars") {
       // Viking MDIM 彩色镶嵌本身偏灰白、对比低，整球看起来像沾了泥的雪球；拉高饱和度与对比，压一点亮度。
       imageryLayer.saturation = 1.55;
       imageryLayer.contrast = 1.28;
       imageryLayer.brightness = 0.92;
       imageryLayer.gamma = 1.12;
       imageryLayer.hue = -0.02;
     }
     v.camera.setView({destination:Cartesian3.fromDegrees(0,0,surface.radius*2.2,ellipsoid),orientation:{heading:0,pitch:CMath.toRadians(-90),roll:0}});
     const cam = configureCamera(v, { minHeight: 30, maxHeight: surface.radius * 40, contextMenu: false });
     surfaceNav.current = cam;
     const removeGestures = installGestureFeedback(v);
     const canvasEl = v.scene.canvas;
     const cursorHandler = new ScreenSpaceEventHandler(canvasEl);
     cursorHandler.setInputAction((e: { endPosition: Cartesian2 }) => {
       const p = v.camera.pickEllipsoid(e.endPosition, v.scene.globe.ellipsoid);
       if (!p) { setSurfaceCursor(null); return; }
       const g = Cartographic.fromCartesian(p, ellipsoid);
       const lon = CMath.toDegrees(g.longitude);
       const lat = CMath.toDegrees(g.latitude);
       setSurfaceCursor(prev => (prev && Math.abs(prev[0] - lon) < 1e-4 && Math.abs(prev[1] - lat) < 1e-4) ? prev : [lon, lat]);
     }, ScreenSpaceEventType.MOUSE_MOVE);
     let syncFrame: number | null = null;
     const syncView = () => {
       syncFrame = null;
       if (v.isDestroyed()) return;
       const cv = readCesiumView(v);
       if (!cv) return;
       const vp = cesiumViewport(cv, { width: canvasEl.clientWidth, height: canvasEl.clientHeight });
       const altitude = v.camera.positionCartographic?.height ?? 0;
       setSurfaceView({ lon: vp.longitude, lat: vp.latitude, zoom: vp.zoom, bearing: vp.bearing, pitch: vp.pitch, altitude });
     };
     v.camera.percentageChanged = 0.01;
     const removeChanged = v.camera.changed.addEventListener(() => {
       if (syncFrame === null) syncFrame = requestAnimationFrame(syncView);
     });
     const removeMoveEnd = v.camera.moveEnd.addEventListener(syncView);
     syncView();
     let terrainCancelled = false;
     let removeGround: (() => void) | null = null;
     setTerrain("loading");
     loadBodyElevation(mode).then((grid) => {
       if (terrainCancelled || v.isDestroyed()) return;
       v.terrainProvider = createBodyTerrainProvider(grid, ellipsoid);
       v.scene.verticalExaggeration = BODY_TERRAIN_EXAGGERATION;
       v.scene.globe.depthTestAgainstTerrain = true;
       // 相机不得钻到地面以下：Cesium 自带碰撞检测依赖当前已载入的瓦片，高度网格只有 16 点/度，
       // 倾斜相机贴近山体或快速缩放时会漏判。这里每帧取「已渲染地形」与「原始高程网格」较高者，低于净空就抬起相机（朝向不变）。
       const camera = v.camera;
       const clampAboveGround = () => {
         if (v.isDestroyed()) return;
         const carto = Cartographic.fromCartesian(camera.positionWC, ellipsoid);
         if (!carto) return;
         const lon = CMath.toDegrees(carto.longitude), lat = CMath.toDegrees(carto.latitude);
         const ground = Math.max(v.scene.globe.getHeight(carto) ?? -Infinity, sampleElevation(grid, lon, lat) * BODY_TERRAIN_EXAGGERATION);
         const floor = ground + SURFACE_CLEARANCE_M;
         if (carto.height >= floor) return;
         camera.setView({ destination: Cartesian3.fromRadians(carto.longitude, carto.latitude, floor, ellipsoid), orientation: { direction: Cartesian3.clone(camera.directionWC), up: Cartesian3.clone(camera.upWC) } });
       };
       const removeClamp = v.scene.preRender.addEventListener(clampAboveGround);
       removeGround = () => removeClamp();
       v.scene.requestRender();
       setTerrain("ready");
     }).catch(() => { if (!terrainCancelled && !v.isDestroyed()) setTerrain("missing"); });
     surfaceDispose = () => {
       removeImageryError();
       removeProgress();
       setSurfaceTiles(0);
       terrainCancelled = true;
       removeGround?.();
       removeChanged();
       removeMoveEnd();
       if (syncFrame !== null) cancelAnimationFrame(syncFrame);
       if (!cursorHandler.isDestroyed()) cursorHandler.destroy();
       removeGestures();
       cam.dispose();
       surfaceNav.current = null;
       setSurfaceCursor(null);
       setSurfaceView(null);
     };
   }
   return () => {stopFontSync();removeRenderError();window.removeEventListener("resize",updateResolution);surfaceDispose?.();skyCtl.current?.dispose();skyCtl.current=null;nav?.dispose();navigation.current=null;bloomCtl.current?.dispose();bloomCtl.current=null;removeStars();view.current=null;if(!v.isDestroyed())v.destroy();disposeSolidRenderer();};
 }, [mode]);
 useEffect(() => {
   const v = view.current;
   if (!v || v.isDestroyed() || mode === "space" || !graticule) return;
   return installSurfaceGraticule(v, graticuleStep);
 }, [mode, graticule, graticuleStep]);
 // 表面地名数据：切到月球 / 火星时读取一次。
 useEffect(() => {
   if (mode === "space") { setFeatureNames([]); return; }
   const c = new AbortController();
   loadFeatureNames(mode, c.signal).then(rows => { if (!c.signal.aborted) setFeatureNames(rows); }).catch(() => { if (!c.signal.aborted) setFeatureNames([]); });
   return () => c.abort();
 }, [mode]);
 // 轨道器：Horizons 星下点时间窗，约 25 分钟刷新一次（窗口为 ±1 小时）。
 useEffect(() => {
   if (mode === "space") { setOrbiterTracks([]); return; }
   const c = new AbortController();
   const load = () => loadOrbiters(mode, c.signal).then(rows => { if (!c.signal.aborted) setOrbiterTracks(rows); }).catch(() => undefined);
   void load();
   const timer = setInterval(() => void load(), 25 * 60 * 1000);
   return () => { c.abort(); clearInterval(timer); };
 }, [mode]);
 // 地名 / 着陆点叠加层：图层开关变化时重建（约 500 个实体，开销可忽略）。
 useEffect(() => {
   const v = view.current;
   if (!v || v.isDestroyed() || mode === "space") return;
   surfMeasuringRef.current = surfMeasuring;
   const ctl = installSurfaceOverlay(v, v.scene.globe.ellipsoid, { names: featureNames, sites: sitesOf(mode), orbiters: orbiterTracks, spinDegPerDay: mode === "moon" ? 13.17636 : 350.89198226, axis: axisInfo(mode) }, overlay, p => { if (!surfMeasuringRef.current) { setPicked(p); if (p) ctl.focus(p, { fly: false }); else ctl.clearFocus(); } }, language);
   overlayCtl.current = ctl;
   return () => { ctl.dispose(); if (overlayCtl.current === ctl) overlayCtl.current = null; };
 }, [mode, featureNames, orbiterTracks, overlay, surfMeasuring, language]);
 // 航天面板跳转：数据到齐后定位到请求的着陆点 / 轨道器 / 地名（一次性）。
 useEffect(() => {
   const req = linkRef.current;
   if (!req?.focus || mode === "space" || req.mode !== mode) return;
   const f = req.focus;
   let found: PickedFeature | undefined;
   if (f.kind === "site") { const site = sitesOf(mode).find(x => x.id === f.id); if (site) found = { type: "site", site }; }
   else if (f.kind === "orbiter") { const orbiter = orbiterTracks.find(x => x.id === f.id); if (orbiter) found = { type: "orbiter", orbiter }; }
   else { const feature = featureNames.find(x => x.name === f.name); if (feature) found = { type: "name", feature }; }
   if (!found || !overlayCtl.current) return;
   linkRef.current = null;
   setPicked(found);
   overlayCtl.current.focus(found);
 }, [mode, orbiterTracks, featureNames, overlay]);
 useEffect(() => {
   const v = view.current;
   if (!v || v.isDestroyed() || mode === "space" || !surfMeasuring) return;
   return installSurfaceMeasure(v, v.scene.globe.ellipsoid, setSurfMeasure);
 }, [mode, surfMeasuring]);
 useEffect(() => {
   if (mode === "space") return;
   const bodyId = mode === "moon" ? 301 : 499;
   let stop = false;
   const load = () => {
     const at = new Date().toISOString();
     const place = useMapStore.getState();
     apiClient.get<Snapshot>("/space/solar-system/positions", { params: { at } })
       .then(r => {
         if (stop) return;
         setHelio(r.data.bodies.find(b => b.id === bodyId) ?? null);
         setHelioError("");
       })
       .catch(() => { if (!stop) { setHelio(null); setHelioError(ws("helioUnavailable")); } });
     apiClient.get<{ latitude: number; longitude: number; bodies: SkyFix[] }>("/space/astro/planets", { params: { lat: place.latitude, lon: place.longitude } })
       .then(r => {
         if (stop) return;
          setSky(r.data.bodies.find(b => b.name === skyName(mode)) ?? null);
         setObserver({ lat: r.data.latitude, lon: r.data.longitude });
         setSkyError("");
       })
       .catch(() => { if (!stop) { setSky(null); setSkyError(ws("skyUnavailable")); } });
   };
   load();
   const id = window.setInterval(load, 20000);
   return () => { stop = true; window.clearInterval(id); };
 }, [mode]);
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space" || v.entities.getById("sun"))return;
  const glow = sunGlowUrl();
  if (glow) v.entities.add({id:"sun-halo",position:Cartesian3.ZERO,billboard:{image:glow,width:120,height:120,color:Color.WHITE,disableDepthTestDistance:Number.POSITIVE_INFINITY,scaleByDistance:LABEL_DEPTH}});
  v.entities.add({id:"sun",name:ws("legendSun"),position:Cartesian3.ZERO,point:{pixelSize:13,color:Color.fromCssColorString("#fff4d2"),scaleByDistance:LABEL_DEPTH},label:{text:ws("legendSun"),fillColor:Color.WHITE,outlineColor:Color.BLACK,outlineWidth:2,style:LabelStyle.FILL_AND_OUTLINE,pixelOffset:new Cartesian2(0,-40),horizontalOrigin:HorizontalOrigin.CENTER,font:ui("12px"),scaleByDistance:LABEL_DEPTH,translucencyByDistance:LABEL_FADE}});
 }, [mode]);
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space")return;
  // 轨迹点从「一个周期前」排到「此刻」：按顶点渐亮，得到天体身后逐渐隐去的拖尾，而不是一圈等亮的环。
  if (orbitPrimitive.current) { v.scene.primitives.remove(orbitPrimitive.current); orbitPrimitive.current=null; }
  const instances: GeometryInstance[] = [];
  for (const orbit of showOrbits ? orbits : []) {
   const positions = orbit.points_au.map(([x,y,z]) => new Cartesian3(x*SCALE,y*SCALE,z*SCALE));
   if (positions.length < 2) continue;
   const base = Color.fromCssColorString(COLORS[orbit.id]??"#fff");
   const colors = positions.map((_,i)=>base.withAlpha(0.36+0.56*Math.pow(i/(positions.length-1),1.4)));
   instances.push(new GeometryInstance({geometry:new PolylineGeometry({positions,colors,colorsPerVertex:true,width:1.6,arcType:ArcType.NONE,vertexFormat:PolylineColorAppearance.VERTEX_FORMAT})}));
  }
  if (instances.length) {
   orbitPrimitive.current = v.scene.primitives.add(new Primitive({geometryInstances:instances,appearance:new PolylineColorAppearance({translucent:true}),asynchronous:false})) as Primitive;
  }
 }, [orbits,showOrbits,mode]);
 // 月球地心轨道：DE440 逐点采样的一个恒星月，随地球当前位置平移；相机离地球太远时隐藏（全景里只是个点）。
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space" || !moonOrbit || !showOrbits)return;
  const positions=moonOrbit.points_au.map(([x,y,z])=>new Cartesian3(x*SCALE,y*SCALE,z*SCALE));
  if(positions.length<2)return;
  const collection=v.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  collection.add({positions,width:1.4,material:Material.fromType("Color",{color:Color.fromCssColorString(COLORS[301]).withAlpha(0.6)})});
  const fst=newFollow();
  const remove=v.scene.preRender.addEventListener(()=>{
   const earth=motion.current.position(moonOrbit.center);
   collection.show=Boolean(earth)&&Cartesian3.distance(v.camera.positionWC,earth!)<SCALE*0.6;
   // 只在显示时、且地球在屏幕上挪动超过亚像素阈值才改 modelMatrix（改一次就整条重写顶点，见 solarFollow）
   if(earth&&collection.show)followMatrix(v,collection,fst,earth);
  });
  return () => {remove(); if(!v.isDestroyed())v.scene.primitives.remove(collection);};
 }, [moonOrbit,showOrbits,mode]);
 // 每帧开始冻结一次位置混合用的时刻，并让同一帧内所有读取者（实体、轨道线、近景模型、相机跟随）拿到同一份位置。
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed())return;
  // 相机跟随也必须在帧起点做（clock.onTick 在实体更新、场景更新与视锥剔除之前）：
  // 放在 preRender 里，相机在这一帧的剔除 / 视锥已经按旧位置算完后才被挪动，
  // 跟随高速近地卫星（每帧位移远大于相机到模型的距离）时模型会被剔除、一帧有一帧无地闪。
  const onTick=()=>{
   motion.current.freeze();
   satCtl.current?.invalidate();
   const sel=selectedRef.current;
   if(mode==="space" && lockedIdRef.current===sel){
    const current=motion.current.position(sel) ?? extraPos(sel);
    if(current){
     const delta=Cartesian3.subtract(current,anchorRef.current,new Cartesian3());
     navigation.current?.nudge(delta);Cartesian3.clone(current,anchorRef.current);
    }
   }
   satCtl.current?.syncFrame();
  };
  onTick();
  // ⚠️ 实体（含近景模型、卫星标记）是由 CesiumWidget 自己登记在 clock.onTick 上的 _onTick 里更新的（dataSourceDisplay.update）。
  // 事件按登记顺序触发，我们后登记就会排在它后面：实体用的是上一帧的位置与缓存，而相机刚按新位置挪过——
  // 模型和标记永远比相机慢一帧，近地卫星每帧位移几十个单位，相机离模型只有 0.1，模型就被挪到视野之外，一帧有一帧无地闪。
  // 所以先摘下 widget 的监听，登记我们的，再把它加回去，保证帧起点工作先于实体更新。
  const widget=v.cesiumWidget as unknown as object;
  const widgetTick=(Object.getPrototypeOf(widget) as {_onTick?:(clock:unknown)=>void})._onTick;
  if(widgetTick)v.clock.onTick.removeEventListener(widgetTick as never,widget);
  const remove=v.clock.onTick.addEventListener(onTick);
  if(widgetTick)v.clock.onTick.addEventListener(widgetTick as never,widget);
  return () => {remove();};
 }, [mode]);
 // 全景贴图行星：九大天体在任何缩放下都是带真实贴图的球（放大到至少几像素），随太阳方向明暗、地球夜面灯光、大气辉光与土星环。
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space")return;
  const planets=installGlobalPlanets(v,{positionOf:id=>motion.current.position(id),epochMs:()=>epochRef.current,selectedId:()=>selectedRef.current,flood:()=>floodRef.current,textures});
  return () => planets.dispose();
 }, [mode,textures]);
 // 行星周围的人造天体：地球轨道的空间站与卫星（Celestrak TLE）+ 月球 / 火星轨道器（Horizons 惯性系样本）。约 25 分钟刷新一次。
 useEffect(() => {
   if (mode !== "space") { setOrbitalSats([]); return; }
   const c = new AbortController();
   let quick = 0;
   const load = async (): Promise<void> => {
     const [earth, moon, mars] = await Promise.all([
       apiClient.get<{satellites:EarthSatApi[]}>("/space/solar-system/earth-satellites",{signal:c.signal,timeout:60000}).then(r=>r.data.satellites).catch(()=>[] as EarthSatApi[]),
       apiClient.get<{orbiters:OrbiterApi[]}>("/space/solar-system/orbiters/moon",{signal:c.signal,timeout:60000}).then(r=>r.data.orbiters).catch(()=>[] as OrbiterApi[]),
       apiClient.get<{orbiters:OrbiterApi[]}>("/space/solar-system/orbiters/mars",{signal:c.signal,timeout:60000}).then(r=>r.data.orbiters).catch(()=>[] as OrbiterApi[]),
     ]);
     if (c.signal.aborted) return;
     setOrbitalSats([...satsFromEarthApi(earth), ...satsFromOrbiterApi(moon,301,surfaceName("moon")), ...satsFromOrbiterApi(mars,499,surfaceName("mars"))]);
     // 后端刚重启或 Horizons 暂时不通时三路可能为空：几秒后再试，不要等 25 分钟。
     if (!earth.length && quick < 6) { quick += 1; window.setTimeout(() => void load(), 6000); }
   };
   void load();
   const timer = setInterval(() => void load(), 25 * 60 * 1000);
   return () => { c.abort(); clearInterval(timer); };
 }, [mode]);
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space" || !orbitalSats.length)return;
  const control = installOrbitalSats(v, orbitalSats, {epochMs:()=>epochRef.current,parentPosition:id=>motion.current.position(id),selectedMarker:selectedMarkerUrl()});
  satCtl.current = control;
  control.setSelected(selectedRef.current);
  return () => { control.dispose(); if(satCtl.current===control)satCtl.current=null; };
 }, [orbitalSats,mode]);
 useEffect(() => { satCtl.current?.setSelected(selected); satCtl.current?.setVisible(layers.sats !== false || Boolean(satCtl.current?.has(selected))); }, [selected,layers.sats,orbitalSats]);
 // 根数目标层：目录到达后创建一次；位置由 preRender 按连续时钟传播，不参与轮询。
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space" || !elementBodies.length)return;
  const control = installElementBodies(v, elementBodies, {epochMs:()=>epochRef.current,parentPosition:id=>motion.current.position(id),selectedMarker:selectedMarkerUrl()});
  elemCtl.current = control;
  return () => { control.dispose(); if(elemCtl.current===control)elemCtl.current=null; };
 }, [elementBodies,mode]);
 useEffect(() => {
  elemCtl.current?.setLayers({moons:layers.moons,dwarfs:layers.dwarfs,asteroids:layers.asteroids,comets:layers.comets,labels:layers.labels});
  elemCtl.current?.setSelected(selected);
  skyCtl.current?.setConstellations(layers.constellations,layers.constellationNames);
  skyCtl.current?.setMilkyWay(layers.milkyWay);
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space")return;
  for (const entity of v.entities.values) {
   const id=Number(entity.id); if(!Number.isFinite(id) || elemCtl.current?.has(id) || satCtl.current?.has(id))continue;
   if (id<0 && id!==-100000) entity.show = layers.craft || id===selected;
  }
 }, [layers,selected,elementBodies,mode,snapshot,craft]);
 // 测距线：两端每帧取当前位置，随模拟时间与跟随相机一起移动。
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space" || !measure || measure.a===measure.b)return;
  const {a,b}=measure;
  const line=v.entities.add({id:"measure-line",polyline:{arcType:ArcType.NONE,width:1.5,
   positions:new CallbackProperty(()=>{const p=scenePosition(a),q=scenePosition(b);return p&&q?[p,q]:[];},false),
   material:new PolylineDashMaterialProperty({color:Color.fromCssColorString("#ffd27a"),dashLength:14})}});
  return () => { const vv=view.current; if(vv && !vv.isDestroyed()) vv.entities.remove(line); };
 }, [measure,mode]);
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space" || !autoOrbit)return;
  let last=performance.now();
  return v.scene.preRender.addEventListener(()=>{const now=performance.now();const dt=Math.min(0.1,(now-last)/1000);last=now;navigation.current?.drift(dt*0.09);});
 }, [autoOrbit,mode]);
 // 任务轨迹独立成一条链路，避免播放时的轨迹刷新连带重建整批轨道线。
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space")return;
  // 完整任务航线：发射至今实线 + 计划预测虚线，随模拟时刻自动分段。
  if (!route) return;
  const id = route.id;
  const drawn = drawMissionRoute(v, route, {scale:SCALE, simNow:()=>epochRef.current, positionOf:()=>motion.current.position(id)});
  return () => drawn.dispose();
 }, [route,mode]);
 useEffect(() => {
  const v=view.current; if(!v || v.isDestroyed() || mode!=="space")return;
  const bodies = [...(snapshot?.bodies ?? []), ...craft, ...(smallBody ? [smallBody] : [])];
  const ids = new Set(bodies.map(b=>String(b.id)));
  // 根数目标（卫星/小天体）由 solarElementBodies 自己管理生命周期，这里不能当作「已消失的星历目标」清掉。
  for (const entity of [...v.entities.values]) if (isBodyId(String(entity.id)) && !ids.has(entity.id) && !elementIds.has(String(entity.id)) && !satCtl.current?.has(Number(entity.id))) {v.entities.remove(entity);motion.current.remove(Number(entity.id));}
  const plain = orbitMarkerUrl();
  const picked = selectedMarkerUrl();
  const scratchBody = new Cartesian2();
  const scratchSun = new Cartesian2();
  const scratchEarth = new Cartesian2();
  for (const b of bodies) {
   const [x,y,z]=b.position_au;
   const position = new Cartesian3(x*SCALE,y*SCALE,z*SCALE);
   motion.current.update(b.id,position,b.id<0 && b.id!==-100000 ? craftAtRef.current : snapshotAtRef.current || epochRef.current);
   const active = b.id === selected;
   const marker = active ? picked : plain;
   const size = active ? 36 : 26;
   const existing = v.entities.getById(String(b.id));
   if (existing) {
     if (existing.billboard) {(existing.billboard.image as ConstantProperty).setValue(marker);(existing.billboard.width as ConstantProperty).setValue(size);(existing.billboard.height as ConstantProperty).setValue(size);}
     (existing.label?.fillColor as ConstantProperty)?.setValue(Color.fromCssColorString(active ? "#ffffff" : "#e7eef6"));
     (existing.label?.font as ConstantProperty)?.setValue(active ? ui("600 13px") : ui("12px"));
     continue;
   }
   // 内太阳系的航天器（帕克、韦布、贝皮可伦坡…）在全景里会和内行星叠成一团：拉近到约 14 AU 内才显示。
   const nearOnly = b.id < 0 && b.id !== -100000 && Math.hypot(x,y,z) < 6 ? new DistanceDisplayCondition(0,SCALE*14) : undefined;
   // 有模型的航天器：镜头贴到模型附近时把圆圈标记让给模型本身。
   const craftModel = CRAFT_MODELS[b.id];
   const markerRange = craftModel ? new DistanceDisplayCondition(metersToUnits(craftModel.size)*40, nearOnly ? SCALE*14 : Number.MAX_VALUE) : nearOnly;
   const entity: Entity = v.entities.add({id:String(b.id),name:b.name,position:new CallbackPositionProperty(()=>motion.current.position(b.id)??position,false),
    billboard: marker ? {image:marker,width:size,height:size,color:Color.fromCssColorString(colorOf(b.id)),disableDepthTestDistance:Number.POSITIVE_INFINITY,scaleByDistance:LABEL_DEPTH,distanceDisplayCondition:markerRange} : undefined,
    point: marker ? undefined : {pixelSize:(RADII[b.id]??2)*4,color:Color.fromCssColorString(colorOf(b.id))},
    label:{show:new CallbackProperty(() => {
      if (!layersRef.current.labels && b.id !== selectedRef.current) return false;
      const current = entity.position?.getValue(v.clock.currentTime) ?? position;
      const bodyWin = SceneTransforms.worldToWindowCoordinates(v.scene, current, scratchBody);
      const sunWin = SceneTransforms.worldToWindowCoordinates(v.scene, Cartesian3.ZERO, scratchSun);
      const earth = b.id === 301 ? motion.current.position(399) : undefined;
      const earthWin = earth ? SceneTransforms.worldToWindowCoordinates(v.scene, earth, scratchEarth) : undefined;
      return solarLabelVisible(b.id, bodyWin, sunWin, earthWin, b.id === selectedRef.current);
    }, false),text:new CallbackProperty(() => bodyName(b.id, languageRef.current, b.name), false),fillColor:Color.fromCssColorString(active ? "#ffffff" : "#e7eef6"),outlineColor:Color.BLACK,outlineWidth:2,style:LabelStyle.FILL_AND_OUTLINE,pixelOffset:new CallbackProperty(() => {
      const current = entity.position?.getValue(v.clock.currentTime) ?? position;
      const bodyWin = SceneTransforms.worldToWindowCoordinates(v.scene, current, scratchBody);
      const sunWin = SceneTransforms.worldToWindowCoordinates(v.scene, Cartesian3.ZERO, scratchSun);
      const place = bodyWin && sunWin ? solarLabelOffset(b.id, bodyWin.x, bodyWin.y, sunWin.x, sunWin.y) : {x:16,y:-8};
      return new Cartesian2(place.x, place.y);
    }, false),font: active ? ui("600 13px") : ui("12px"),horizontalOrigin:HorizontalOrigin.CENTER,verticalOrigin:VerticalOrigin.CENTER,scaleByDistance:LABEL_DEPTH,translucencyByDistance:LABEL_FADE,disableDepthTestDistance:Number.POSITIVE_INFINITY,distanceDisplayCondition:markerRange}});
  }
 }, [snapshot,craft,smallBody,mode,selected]);
 useEffect(()=>{
   const v=view.current;if(!v||mode!=="space")return;
   const light=new DirectionalLight({direction:Cartesian3.clone(Cartesian3.UNIT_X),intensity:1.7});
   v.scene.light=light;
   // 模型 / 近景球读的位置与相机跟随读的是同一个函数、同一个模拟时刻：实体在 preRender 之前更新，若各读各的缓存，
   // 航天器每帧移动数百米而相机离模型只有几米，模型就会一帧错位后消失，转动视角时一顿一顿。
   liveSelectedRef.current = () => motion.current.position(selected) ?? extraPos(selected) ?? closeupPosRef.current;
   const removeListener = v.scene.preRender.addEventListener(()=>{
     const current=motion.current.position(selected) ?? extraPos(selected);if(!current)return;
     Cartesian3.clone(current,closeupPosRef.current);
     if(Cartesian3.magnitudeSquared(current)>0)light.direction=Cartesian3.normalize(current,new Cartesian3());
   });
   return () => { removeListener(); liveSelectedRef.current = () => closeupPosRef.current; };
 },[mode,selected]);
 // ── P4 近景贴图球：选中行星/月球时在天体位置放真实比例贴图球（轴倾角 + preRender 自转），
 // 真实贴图缺失时用程序化纹理；土星附简化环；选中航天器若用户放置了 glTF 则加载模型。
 // 球与环用 Primitive + Material（实体动态位置路径不支持图片材质，会退化为白色），
 // 位置/自转由 preRender 监听按 ref 连续更新，播放期间不重建。
 useEffect(() => {
   const v = view.current;
   if (!v || v.isDestroyed() || mode !== "space") return;
   const tid = typeof selected === "number" ? selected : NaN;
   const textureDef = BODY_TEXTURES[tid];
   const modelFile = selected < 0 ? CRAFT_MODELS[selected] : undefined;
   const entry = catalogIndex.get(String(tid));
   // 卫星 / 矮行星 / 小行星没有贴图：按目录半径画示意质感的球，彗星（无半径）只保留标记。
   const radiusKm = RADIUS_KM[tid] ?? (entry?.elements && entry.radius_km ? entry.radius_km : undefined);
   // 九大天体由全景着色器（solarPlanets）直接负责，含昼夜与夜灯，不再另放一个光照模型不同的近景球。
   if (!modelFile && (GLOBAL_PLANET_IDS.has(tid) || !radiusKm)) return;
   if (modelFile) {
     // 模型随前端发布；真实尺寸（米）换算到场景单位，不再放大 10 倍或强制最小像素——
     // 远处由圆圈标记表示，镜头贴近（几十米）时才看到模型细节，与 NASA Eyes 一致。
     const unit = metersToUnits(modelFile.scale);
     const attitudeRule = ATTITUDE[selected] ?? (satCtl.current?.has(selected) ? satelliteAttitude(modelFile.file) : undefined);
     const attitudeQ = new Quaternion();
     const entity = v.entities.add({id:"closeup-model", name: selectedBody?.name, position: new CallbackPositionProperty(()=>liveSelectedPosition(),false),
       // 姿态：天线对准地球 / 板面对准太阳等任务规则；未登记的模型保持默认朝向。补光：背光面不再一片死黑。
       orientation: attitudeRule ? new CallbackProperty(() => {
         const craftPos = liveSelectedPosition();
         return attitudeQuaternion(attitudeRule, craftPos, motion.current.position(399), attitudeQ, satCtl.current?.frameOf(selected)) ?? Quaternion.IDENTITY;
       }, false) : undefined,
       model:{uri: craftModelUrl(modelFile), scale: unit, minimumPixelSize: 0, maximumScale: unit*4000, runAnimations:false, color: Color.WHITE, colorBlendMode: ColorBlendMode.MIX, colorBlendAmount: 0.16,
         // ⚠️ 关掉动态环境贴图：模型每移动超过 1 km 它就按当前位置重新生成一张大气环境贴图（并重编着色器）。
         // 近地卫星每秒移动 7.7 km（日心系里还要加上地球公转 30 km/s），等于每帧重算一次，
         // 镜面 / 镜子材质（ISS 的反光板等）每帧反射内容都在变，表现为模型上的白色大块一闪一闪。
         // 太阳系场景里没有「地球大气」这个环境可供它采样，用默认的静态环境光即可。
         environmentMapOptions:{enabled:false}}});
     return () => { const vv=view.current; if(!vv || vv.isDestroyed())return; vv.entities.remove(entity); };
   }
   const r = kmToUnits(radiusKm!);
   const moonTexture = moonTextures[String(tid)];
   const image = textureDef ? (textures.has(textureDef.day) ? assetFileUrl(textureDef.day) : programmaticPlanetTexture(tid))
     : moonTexture ? `/solar/textures/moons/${moonTexture.file}` : programmaticRockTexture(entry?.color ?? "#a8a39c", tid);
   const tiltQ = Quaternion.fromAxisAngle(Cartesian3.UNIT_X, ((AXIAL_TILT_DEG[tid] ?? 0) * Math.PI) / 180);
   const dayMs = (DAY_HOURS[tid] ?? (entry?.type==="moon" && entry.year_days ? entry.year_days*24 : 24)) * 3_600_000;
   const scratchQ = new Quaternion(), scratchM3 = new Matrix3(), scratchM4 = new Matrix4();
   const modelMatrix = () => {
     const spin = Quaternion.fromAxisAngle(Cartesian3.UNIT_Z, ((epochRef.current % dayMs)/dayMs)*Math.PI*2, scratchQ);
     Quaternion.multiply(tiltQ, spin, scratchQ);
     return Matrix4.fromRotationTranslation(Matrix3.fromQuaternion(scratchQ, scratchM3), liveSelectedPosition(), scratchM4);
   };
   const sphereMaterial = image
     ? new Material({fabric:{type:"Image", uniforms:{image}}, translucent:false})
     : new Material({fabric:{type:"Color", uniforms:{color: Color.fromCssColorString(colorOf(tid))}}, translucent:false});
   const sphereAppearance = new MaterialAppearance({material: sphereMaterial, translucent:false, closed:true, flat:flood,
     materialSupport: MaterialAppearance.MaterialSupport.TEXTURED});
   const sphere = new Primitive({geometryInstances:new GeometryInstance({
     geometry:new EllipsoidGeometry({radii:new Cartesian3(r,r,r), vertexFormat:sphereAppearance.vertexFormat})}),
     appearance: sphereAppearance, asynchronous:false, modelMatrix: modelMatrix()});
   v.scene.primitives.add(sphere);
   closeupSphereRef.current = sphere;
   if (tid === 699) {
     const ringFile = RING_TEXTURES[699];
     const ringImage = textures.has(ringFile) ? assetFileUrl(ringFile) : programmaticRingTexture();
     const material = ringImage
       ? new Material({fabric:{type:"Image", uniforms:{image: ringImage}}, translucent:true})
       : new Material({fabric:{type:"Color", uniforms:{color: Color.fromCssColorString("#cdb88a").withAlpha(0.5)}}, translucent:true});
     const appearance = new MaterialAppearance({material, translucent:true, flat:true, closed:false,
       materialSupport: MaterialAppearance.MaterialSupport.TEXTURED, renderState:{cull:{enabled:false}}});
     const ring = new Primitive({geometryInstances:new GeometryInstance({geometry:createRingGeometry(r*1.24, r*2.27)}),
       appearance, asynchronous:false, modelMatrix: modelMatrix()});
     v.scene.primitives.add(ring);
     closeupRingRef.current = ring;
   }
   // 自转 + 位置跟随：每帧按 ref 重算 modelMatrix（位置来自采样链路，角度来自连续时钟）。
   const onPreRender = () => {
     const s = closeupSphereRef.current; if (s) s.modelMatrix = modelMatrix();
     const ring = closeupRingRef.current; if (ring) ring.modelMatrix = modelMatrix();
   };
   v.scene.preRender.addEventListener(onPreRender);
   return () => {
     // viewer 清理可能先行销毁并置空 view.current；此时 primitive 随之销毁，无需重复移除。
     const vv = view.current;
     const sphere = closeupSphereRef.current, ring = closeupRingRef.current;
     closeupSphereRef.current = null; closeupRingRef.current = null;
     if (!vv || vv.isDestroyed()) return;
     vv.scene.preRender.removeEventListener(onPreRender);
     if (sphere) vv.scene.primitives.remove(sphere);
     if (ring) vv.scene.primitives.remove(ring);
   };
 }, [selected,mode,textures,catalogIndex,flood,moonTextures]);
 // 近景可见性：目标不可用时（如星历未到）隐藏球与环，位置由采样链路写入 ref。
 useEffect(() => {
   const all=[...(snapshot?.bodies ?? []), ...craft, ...(smallBody?[smallBody]:[])];
   const b=all.find(x=>x.id===selected);
   if (b) {
     const [x,y,z]=b.position_au;
     const next=new Cartesian3(x*SCALE,y*SCALE,z*SCALE);
     closeupPosRef.current=next;
   }
   const v=view.current;
   if (!v || v.isDestroyed()) return;
   // 根数目标（卫星 / 小天体）不在 DE440 / Horizons 采样里，位置由 elemCtl 每帧传播：有位置同样显示近景球。
   const visible = Boolean(b) || Boolean(extraPos(selected));
   if (closeupSphereRef.current) closeupSphereRef.current.show = visible;
   if (closeupRingRef.current) closeupRingRef.current.show = visible;
 }, [selected,snapshot,craft,smallBody,mode]);
 const focus = (b:Body) => {
  pendingFocus.current=null;
  setSelected(b.id);
  if (b.id !== -100000) setDetailId(String(b.id));
  const v = view.current;
  if (!v || mode !== "space") return;
  const [x,y,z] = b.position_au;
  const target = Cartesian3.clone(motion.current.position(b.id) ?? new Cartesian3(x*SCALE,y*SCALE,z*SCALE));
  const radiusKm = RADIUS_KM[b.id] ?? catalogIndex.get(String(b.id))?.radius_km ?? 0;
  const radius = radiusKm > 0 ? kmToUnits(radiusKm) : 0;
  lockedIdRef.current = b.id;
  Cartesian3.clone(target, anchorRef.current);
  setInspecting(true);
  setFollow(true);
  navigation.current?.setAnchor(target, true);
  const model = CRAFT_MODELS[b.id];
  const modelSize = model ? metersToUnits(model.size) : 0;
  const isSat = Boolean(satCtl.current?.has(b.id));
  navigation.current?.setClearance(radius > 0 ? radius * 1.35 : model ? modelSize * 0.35 : isSat ? 40 : 2_000);
  // 大天体贴近到 3 倍半径；小天体 / 航天器停在约 0.02 AU 外，仍能看见它与邻近目标的关系。
  // 有模型的航天器直接飞到约 2.5 倍外廓处，能看清模型；拉远仍可看到它在太阳系中的位置。
  const destination = model
    ? new Cartesian3(target.x - modelSize*1.6, target.y - modelSize*1.9, target.z + modelSize*0.9)
    : isSat
    ? (() => {
        // 无模型的卫星：相机放在卫星「外侧」（背离母星）并沿切向错开，保证不会落进母星球体里面。
        const parent = motion.current.position(satCtl.current!.sat(b.id)!.parentId) ?? Cartesian3.ZERO;
        const radial = Cartesian3.normalize(Cartesian3.subtract(target, parent, new Cartesian3()), new Cartesian3());
        const side = Cartesian3.normalize(Cartesian3.cross(radial, Cartesian3.UNIT_Z, new Cartesian3()), new Cartesian3());
        return Cartesian3.add(target, Cartesian3.add(Cartesian3.multiplyByScalar(radial, 1200, new Cartesian3()), Cartesian3.multiplyByScalar(side, 1600, new Cartesian3()), new Cartesian3()), new Cartesian3());
      })()
    : radius > 600
    ? new Cartesian3(target.x, target.y - radius*3.2, target.z + radius*2)
    : new Cartesian3(target.x, target.y - Math.max(radius*6,SCALE*0.02), target.z + Math.max(radius*3.5,SCALE*0.012));
  navigation.current?.approach(destination);
 };
 // 目录条目（卫星/矮行星/彗星/任务档案）：打开详情卡；若恰好有实时星历则同时聚焦。
 const selectEntry = (entry:CatalogEntry) => {
   setDetailId(String(entry.id));
   const numeric = typeof entry.id === "number" ? entry.id : null;
   const live = numeric !== null ? findBody(numeric) : undefined;
   if (live) focus(live); else { setPlaying(false); setSmallBody(null); }
 };
 const loadEvents = async (kind: EventKind) => {
  eventRequest.current?.abort();
  const c = new AbortController();eventRequest.current=c;
  setEventKind(kind); setEventBusy(true); setEventError(""); setEvents(null);
  try { const r=await apiClient.get<{items:Approach[]}>("/space/solar-system/close-approaches", {params:{kind},signal:c.signal,timeout:90000}); if(!c.signal.aborted)setEvents(r.data.items); }
  catch {if(!c.signal.aborted)setEventError(ws("eventsUnavailable"));} finally {if(!c.signal.aborted)setEventBusy(false);}
 };
 const locateEvent = async (item:Approach) => {
  if (eventLocating) return;
  setEventLocating(true); setPlaying(false); setEventError(""); setSmallBody(null);
  const c = new AbortController();locateRequest.current?.abort();locateRequest.current=c;
  const at = new Date(epochRef.current).toISOString();
  try { const r=await apiClient.get<{body:Body}>("/space/solar-system/small-body", {params:{designation:item.des,at},signal:c.signal,timeout:90000}); if(c.signal.aborted)return;const b={...r.data.body,id:-100000,name:eventName(item)}; setSmallBody(b); focus(b); }
  catch {if(!c.signal.aborted)setEventError(ws("eventLocateFailed"));}
  finally {if(!c.signal.aborted)setEventLocating(false);}
 };
 useEffect(()=>()=>{eventRequest.current?.abort();locateRequest.current?.abort();},[]);
 useEffect(() => {
   const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (catalogOpen) { setCatalogOpen(false); return; }
    if (layersOpen) { setLayersOpen(false); return; }
    if (measure) { setMeasure(null); return; }
    if (detailId) { setDetailId(null); return; }
    if (chromeHidden) { setChromeHidden(false); return; }
    if (panelOpen) {setPanelOpen(false);return;}
    if (tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") {
      useEngineStore.getState().setEngine("maplibre");
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}, [catalogOpen,chromeHidden,detailId,panelOpen,layersOpen,measure]);
 const resetView = (inner = false) => {
  const v=view.current; if (!v || v.isDestroyed()) return;
  if (mode !== "space") {
    const surface = SURFACE[mode];
    v.camera.cancelFlight();
    v.camera.setView({ destination: Cartesian3.fromDegrees(0, 0, surface.radius * 2.2, v.scene.globe.ellipsoid), orientation: { heading: 0, pitch: CMath.toRadians(-90), roll: 0 } });
    return;
  }
  lockedIdRef.current = null;
  setInspecting(false);
  setFollow(false); setDetailId(null);
  Cartesian3.clone(Cartesian3.ZERO, anchorRef.current);
  navigation.current?.release();
  navigation.current?.setClearance(2_000);
  navigation.current?.setAnchor(Cartesian3.ZERO, false);
  navigation.current?.approach(new Cartesian3(0,-SCALE*(inner?4:58),SCALE*(inner?1:14)));
 };
 /** 以太阳为锚点，保持当前视线方向，把相机拉到 au 远处（奥尔特云 / 柯伊伯带尺度）。 */
 const zoomToScale = (au:number) => {
  const v=view.current; if (!v || v.isDestroyed() || mode!=="space") return;
  lockedIdRef.current = null; setInspecting(false); setFollow(false);
  Cartesian3.clone(Cartesian3.ZERO, anchorRef.current);
  navigation.current?.release(); navigation.current?.setAnchor(Cartesian3.ZERO, false);
  const dir = Cartesian3.normalize(Cartesian3.magnitude(v.camera.positionWC) > 1 ? v.camera.positionWC : new Cartesian3(0,-1,0.25), new Cartesian3());
  navigation.current?.approach(Cartesian3.multiplyByScalar(dir, au*SCALE, new Cartesian3()));
 };
 const zoomScene = (inward:boolean) => {
   const v=view.current; if (!v) return;
   if (mode === "space") navigation.current?.zoom(inward ? -0.3 : 0.3);
   else surfaceNav.current?.zoom(inward ? 1 : -1);
 };
 useEffect(() => {
   const v=view.current; if (!v || mode!=="space") return;
   const handler=new ScreenSpaceEventHandler(v.scene.canvas);
   handler.setInputAction((event:{position:Cartesian2}) => {
     const hit=v.scene.pick(event.position);
     if (navigation.current?.takeDrag()) return;
     const id=Number(hit?.id?.id);
     const body=Number.isFinite(id) ? findBody(id) : undefined;
     if (body) focus(body);
   }, ScreenSpaceEventType.LEFT_CLICK);
   return () => {if(!handler.isDestroyed())handler.destroy();};
 }, [snapshot,craft,smallBody,mode,catalogIndex]);
 const toLive=()=>{ setRate(1); setPlaying(true); jumpTo(Date.now()); };
 const switchMode=(value:Mode)=>{
   if(value===mode)return;
   locateRequest.current?.abort();setEventLocating(false);
   pendingFocus.current=null;setFollow(false);setInspecting(false);setDetailId(null);
   setPicked(null);setSurfMeasuring(false);setSurfMeasure(null);setLayersOpen(false);
   setSmallBody(null);setPanelOpen(false);setMode(value);
 };
 const toggleFollow=()=>{
   if(follow){setFollow(false);lockedIdRef.current=null;navigation.current?.release();return;}
   const body=findBody(selected);
   if(body)focus(body);
 };
 useEffect(()=>{
   if(mode!=="space" || pendingFocus.current===null || !pendingFocusReady.current)return;
   const id=pendingFocus.current;
   const body=findBody(id);
   pendingFocus.current=null;pendingFocusReady.current=false;
   if(body)focus(body);
 },[snapshot,craft,mode]);
 // P5 故事导览：跳转时间 + 可选回放速率 + 聚焦主角（无实时星历时只改选中项与详情卡）。
 const jumpToStory=(story:SolarStory)=>{
   setMode("space");setPanelOpen(false);setSmallBody(null);
   const iso = story.date ? utcMinuteIso(story.date) : null;
   const ms = iso ? Date.parse(iso) : Date.now();
   jumpTo(Number.isFinite(ms) ? ms : Date.now());
   if (story.rate) { setRate(story.rate); setPlaying(true); }
   if (typeof story.target === "number") {pendingFocus.current=story.target;pendingFocusReady.current=false;setSelected(story.target);setDetailId(String(story.target));}
   else toLive();
 };
 const share = async () => {
   const url = buildSolarShareUrl(window.location.href, {epochMs:epochRef.current,rate,mode,target:selected});
   writeShareToAddressBar(url);
   try { await navigator.clipboard.writeText(url); setShareHint(ws("shareHintCopied")); }
   catch { setShareHint(ws("shareHintAddressBar")); }
   window.setTimeout(()=>setShareHint(""), 3000);
 };
 const reloadScene=()=>{writeShareToAddressBar(buildSolarShareUrl(window.location.href,{epochMs:epochRef.current,rate,mode,target:selected}));window.location.reload();};
 const selectedBody = findBody(selected);
 const targetOptions = useMemo<TargetOption[]>(()=>[
   {id:10,name:ws("legendSun"),group:ws("groupStar"),en:"Sun"},
   ...(snapshot?.bodies ?? []).map(b=>({id:b.id,name:bodyName(b.id, language, b.name),group:ws("groupPlanets"),en:catalogIndex.get(String(b.id))?.en})),
   ...elementBodies.map(b=>({id:b.id,name:bodyName(b.id, language, catalogIndex.get(String(b.id))?.name ?? b.name),en:catalogIndex.get(String(b.id))?.en,
     group:b.kind==="moon"?ws("groupMoon"):b.kind==="dwarf"?ws("groupDwarf"):b.kind==="asteroid"?ws("groupAsteroid"):ws("groupComet")})),
   ...craft.map(b=>({id:b.id,name:b.name,group:ws("groupCraft"),en:catalogIndex.get(String(b.id))?.en})),
   ...orbitalSats.map(s=>({id:s.id,name:s.name,en:s.en,group:s.parentId===399?ws("groupEarthOrbit"):ws("groupOrbiter",{name:bodyName(s.parentId, language, s.parentName)})})),
 ],[snapshot,craft,elementBodies,catalogIndex,orbitalSats,ws]);
 const goTo = (id:number) => { if(id===10){resetView(true);return;} const body=findBody(id); if(body)focus(body); };
 const separationKm = () => { if(!measure)return null; const p=scenePosition(measure.a),q=scenePosition(measure.b); return p&&q&&measure.a!==measure.b ? Cartesian3.distance(p,q)/SCALE*AU_KM : null; };
 const openMeasure = () => { setLayersOpen(false); setMeasure(m=>m ? null : {a:399,b:selected!==399 && findBody(selected) ? selected : 499}); };
 /** 详情卡的实时读数：日心距、地心距与光行时。 */
 const liveRange = (id:number) => { const p=scenePosition(id); if(!p)return null; const e=scenePosition(399); return {sunAu:Cartesian3.magnitude(p)/SCALE,earthAu:e && id!==399 ? Cartesian3.distance(p,e)/SCALE : null}; };
 const selectedTexture = BODY_TEXTURES[selected];
 const selectedMoonTexture = moonTextures[String(selected)];
 const visualNote = selectedMoonTexture ? ws("visualNotePrefix", { source: selectedMoonTexture.source, note: selectedMoonTexture.note }) : selectedTexture && !textures.has(selectedTexture.day) ? ws("visualNoteFallback") : undefined;
 // data-* 供浏览器 QA 直接判定数据是否到达（与渲染层问题区分开）。
 return <div className="solar-system-root" onDragStart={e=>e.preventDefault()} data-mode={mode} data-terrain={terrain} data-orbits={orbits.length} data-bodies={(snapshot?.bodies ?? []).length} data-craft={craft.length}>
  <div ref={canvas} className="solar-system-canvas" />
  {inspecting && follow && !chromeHidden && mode==="space" && <div className="solar-anchor" aria-hidden="true" />}
  <div className="solar-credits" aria-label={ws("ariaCredits")}><span ref={credits}/><span>{ws("creditsLine")}</span><a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">{ws("creditTextures")}</a></div>
  {isDemo && !chromeHidden && <DemoSolarNote />}
  {!chromeHidden && <>
   <header className="solar-system-header"><div><strong>GGIP</strong><span>{mode === "space" ? ws("titleSpace") : ws("surfaceTitle", { name: surfaceName(mode) })}</span>{mode === "space" ? <small>{inspecting ? ws("hintInspect") : ws("hintDefault")}</small> : <SurfaceHeaderReadout view={surfaceView} cursor={surfaceCursor} />}</div>{mode==="space" && <SolarSearch options={targetOptions} onPick={goTo} />}<div className="solar-system-actions"><button className="solar-header-btn" aria-pressed={catalogOpen} onClick={()=>setCatalogOpen(!catalogOpen)}>{ws("btnCatalog")}</button><button className="solar-header-btn" onClick={()=>void share()}>{ws("btnShare")}</button><button className="solar-header-btn" onClick={()=>useEngineStore.getState().setEngine("maplibre")}>{ws("btnBackMap")}</button><button className="solar-header-btn" onClick={()=>useEngineStore.getState().setEngine("cesium")}>{ws("btnEarthCesium")}</button></div></header>
   <nav className="solar-mode-switch" aria-label={ws("ariaModeSwitch")}>{([["space","modeSpace"],["moon","modeMoon"],["mars","modeMars"]] as const).map(([id,key])=><button key={id} aria-pressed={mode===id} onClick={()=>switchMode(id)} style={isDemo && id!=="space" ? { opacity: 0.6 } : undefined}>{ws(key)}{isDemo && id!=="space" && <DemoNoDataTag />}</button>)}</nav>
   {mode==="space" && !panelOpen && !detailId && <SolarStories collapsed={storiesCollapsed} onToggle={()=>setStoriesCollapsed(!storiesCollapsed)} onStory={jumpToStory} />}
   {mode==="space" && <div className="solar-view-presets"><button onClick={()=>resetView(true)}>{ws("presetInner")}</button><button onClick={()=>resetView()}>{ws("presetAll")}</button>{inspecting && selectedBody && <span>{follow?ws("following"):ws("browsing")} · {bodyName(selectedBody.id, language, selectedBody.name)}</span>}</div>}
   {panelOpen && <aside className="solar-system-panel" aria-label={ws("ariaPanel")}><div className="solar-section-heading"><strong>{ws("headingTarget")}</strong><button className="solar-header-btn" aria-label={ws("ariaClosePanel")} onClick={()=>setPanelOpen(false)}>✕</button></div>
    <p>{ws("panelIntro")}</p>
    <div className="solar-legend"><span><i style={{background:"#ffd700"}} />{ws("legendSun")}</span><span><i style={{background:"#58a6ff"}} />{ws("legendPlanets")}</span><span><i style={{background:CRAFT_COLOR}} />{ws("legendCraft")}</span><span><i style={{background:"#00ffff"}} />{ws("legendRoute")}</span></div>
    {mode === "space" && <input className="solar-search" aria-label={ws("ariaSearch")} placeholder={ws("phSearch")} value={query} onChange={e=>setQuery(e.target.value)} />}
    <div className="solar-system-actions">{([["space","modeSpace"],["moon","modeMoon"],["mars","modeMars"]] as const).map(([id,key])=><button key={id} style={button} aria-pressed={mode===id} onClick={()=>switchMode(id)}>{ws(key)}</button>)}</div>
    <label className="solar-time-input"><span>{ws("utcLabel")}</span><input type="datetime-local" aria-label={ws("ariaUtc")} value={simToInput(epochMs)} onChange={e=>{const ms=simFromInput(e.target.value);if(ms!==null)jumpTo(ms);}} /></label>
    {mode==="space" ? <>
     <label className="solar-layer-toggle"><span>{ws("showOrbits")}</span><span className="toggle-switch"><input type="checkbox" checked={showOrbits} onChange={e=>setShowOrbits(e.target.checked)} aria-label={ws("showOrbits")}/><span className="toggle-slider"/></span></label>
     {starError && <p role="alert">{ws("starCatalogFailed")}</p>}{orbitError && <p role="alert">{orbitError}</p>}{orbits.some(o=>o.partial) && <p>{ws("orbitTruncated")}</p>}{playing && <p>{ws("playingNote")}</p>}{loading && <p>{ws("computingEphemeris")}</p>}{error && <p role="alert">{error} <button className="solar-inline-retry" onClick={()=>setRefresh(n=>n+1)}>{ws("retry")}</button></p>}
     <div className="solar-section-heading"><strong>{ws("headingPlanets")}</strong><span>{units === "au" ? ws("unitsAu") : ws("unitsKm")}</span></div><div className="solar-system-list">{snapshot?.bodies.filter(b=>bodyName(b.id, language, b.name).toLowerCase().includes(query.trim().toLowerCase()) || b.name.toLowerCase().includes(query.trim().toLowerCase())).map(b=><button key={b.id} style={button} aria-pressed={selected===b.id} onClick={()=>focus(b)}><span>{bodyName(b.id, language, b.name)}</span><small>{b.center === "barycenter" ? ws("barycenter") : ws("bodyCenter")} · {formatDistance(Math.hypot(...b.position_au),units)}</small></button>)}</div>
     <div className="solar-section-heading"><strong>{ws("headingCraft")}</strong><span>Horizons</span></div><p>{ws("craftNote")}</p>{craftError && <p role="alert">{craftError}</p>}{trailError && <p role="alert">{trailError}</p>}{selected < 0 && selected !== -100000 && <p>{ws("routeNote")}</p>}<div className="solar-system-list">{craft.filter(b=>b.name.toLowerCase().includes(query.trim().toLowerCase())).map(b=><button key={b.id} style={button} aria-pressed={selected===b.id} onClick={()=>focus(b)}><span>{b.name}</span><small>{formatDistance(Math.hypot(...b.position_au),units,2)} · {ws("heliocentricShort")}</small></button>)}</div>
     <div className="solar-section-heading"><strong>{ws("headingEvents")}</strong><span>JPL CNEOS</span></div><p>{ws("eventsIntro")}</p><div className="solar-system-actions"><button style={button} aria-pressed={eventKind==="all"} disabled={eventBusy} onClick={()=>void loadEvents("all")}>{ws("btnNeo")}</button><button style={button} aria-pressed={eventKind==="comet"} disabled={eventBusy} onClick={()=>void loadEvents("comet")}>{ws("btnComet")}</button></div>{eventBusy && <p>{ws("queryingJpl")}</p>}{eventLocating && <p>{ws("locating")}</p>}{eventError && <p role="alert">{eventError}</p>}{events && !events.length && <p>{ws("noEvents")}</p>}{events && <div className="solar-system-events">{events.map((item,i)=><button key={`${item.des}-${item.cd}-${i}`} style={button} disabled={eventBusy||eventLocating} onClick={()=>void locateEvent(item)}><strong>{eventName(item, language)}</strong><small>{item.cd} TDB · {formatAu(item.dist)} AU</small><small>{ws("distRange")}{formatAuRange(item.dist_min,item.dist_max,language)}</small></button>)}</div>}
     <p>{ws("validationNote")}</p>
    </> : <><p>{surfaceNote(mode)}{ws("surfaceOpsTail")}{terrain === "loading" ? ws("terrainLoading") : terrain === "ready" ? ws("terrainReady") : terrain === "missing" ? ws("terrainMissing") : ""}</p>{starError && <p role="alert">{ws("starCatalogFailed")}</p>}</>}
   </aside>}
   <SolarToolRail
     surface={mode!=="space"}
     dynamicsOpen={dynOpen} onDynamics={()=>setDynOpen(o=>!o)}
     onCatalog={()=>setCatalogOpen(true)} infoOpen={panelOpen} onInfo={()=>setPanelOpen(!panelOpen)}
     layersOpen={layersOpen} onLayers={()=>{setMeasure(null);setLayersOpen(!layersOpen);}}
     measuring={mode==="space" ? measure!==null : surfMeasuring} onMeasure={mode==="space" ? openMeasure : ()=>{setLayersOpen(false);setPicked(null);setSurfMeasure(null);setSurfMeasuring(m=>!m);}}
     autoOrbit={autoOrbit} onToggleAutoOrbit={()=>setAutoOrbit(!autoOrbit)}
     flood={flood} onToggleFlood={()=>setFlood(!flood)}
     constellations={layers.constellations} onToggleConstellations={()=>setLayers(prev=>({...prev,constellations:!prev.constellations,constellationNames:!prev.constellations}))}
     showOrbits={showOrbits} onToggleOrbits={()=>setShowOrbits(!showOrbits)}
     bloom={bloom} onToggleBloom={()=>setBloom(!bloom)}
     units={units} onToggleUnits={()=>setUnits(units==="au"?"km":"au")}
     follow={follow} onToggleFollow={toggleFollow}
     onHide={()=>setChromeHidden(true)} onReset={()=>resetView()} onZoom={zoomScene}
   />
   {mode!=="space" && layersOpen && <SurfaceLayersPanel body={mode} state={overlay} onChange={setOverlay} names={featureNames} orbiters={orbiterTracks} onOpenPanel={()=>openSpacePanel(mode)} onClose={()=>setLayersOpen(false)} onSelect={p=>{setPicked(p);overlayCtl.current?.focus(p);}} extra={<>{mode==="mars" && <MarsDustToggleRow enabled={dustOn.enabled} onChange={toggleDust} />}<section>{mode!=="mars" && <h4>{ws("topicsHeading")}</h4>}<GravityToggleRow enabled={gravOn.enabled} onChange={toggleGravity} /></section></>} />}
   {mode==="mars" && dustOn.enabled && <MarsDustPanel state={dustOn} onChange={setDustState} dust={dust} cursor={surfaceCursor} onOpenChart={setDustChart} onClose={()=>setDustState({...dustOn,enabled:false})} />}
   {mode==="mars" && dustOn.enabled && <MarsDustLegend dust={dust} />}
   {mode!=="space" && gravOn.enabled && <GravityPanel body={mode} state={gravOn} onChange={setGravState} grid={gravity.grid} status={gravity.status} error={gravity.error}
     cursor={surfaceCursor} names={featureNames} onFocus={f=>{const p={type:"name" as const,feature:f};setPicked(p);overlayCtl.current?.focus(p);}} onClose={()=>toggleGravity(false)} />}
   {mode!=="space" && gravOn.enabled && <GravityLegend grid={gravity.grid} />}
   {mode==="mars" && dustChart && <MarsDustChartWindow target={dustChart} dust={dust} onClose={()=>setDustChart(null)} />}
   {mode!=="space" && picked && !surfMeasuring && <SurfaceFeatureCard picked={picked} body={mode} onOpenPanel={()=>openSpacePanel(mode)} onClose={()=>{setPicked(null);overlayCtl.current?.clearFocus();}} />}
   {mode!=="space" && surfMeasuring && <SurfaceMeasureCard result={surfMeasure} onClose={()=>setSurfMeasuring(false)} />}
   {mode==="space" && dynOpen && !catalogOpen && !chromeHidden && <DynamicsPanel epochMs={epochMs} seek={jumpTo} onTransfer={setTransfer}
     initial={dynInit.current} onClose={()=>setDynOpen(false)} />}
   {mode==="space" && beltsOn && !dynOpen && !catalogOpen && !chromeHidden && !(beltsLeft && (layers.helio || layers.magneto)) && <BeltsPanel belts={belts.data} status={belts.status} error={belts.error}
     voyagerAu={(()=>{const p=scenePosition(-31);return p?Cartesian3.magnitude(p)/SCALE:null;})()} onZoom={zoomToScale} left={beltsLeft} vis={beltVis}
     halley={halleyElements} epochMs={epochMs} earthAu={(()=>{const p=scenePosition(399);return p?[p.x/SCALE,p.y/SCALE,p.z/SCALE] as [number,number,number]:null;})()}
     onJump={(ms)=>{jumpTo(ms);const b=findBody(HALLEY_ID);if(b)setTimeout(()=>focus(b),600);}} onFocusHalley={()=>{const b=findBody(HALLEY_ID);if(b)focus(b);}}
     onClose={()=>setLayers(prev=>({...prev,asteroidBelt:false,kuiperBelt:false,oortCloud:false,halley:false}))} />}
   {mode==="space" && layers.lagrange && !dynOpen && !catalogOpen && !chromeHidden && <LagrangePanel system={lagSystem} onSystem={setLagSystem}
     positionAu={id=>{const p=scenePosition(id);return p?[p.x/SCALE,p.y/SCALE,p.z/SCALE]:undefined;}} windSpeed={conditionsAt(spaceWx.windows,epochMs).speed}
     onSelectCraft={id=>{const b=findBody(id);if(b)focus(b);}} onClose={()=>setLayers(prev=>({...prev,lagrange:false}))} />}
   {mode==="space" && (layers.helio || layers.magneto) && !dynOpen && !catalogOpen && !chromeHidden && <HelioPanel helio={spaceWx} seek={jumpTo}
     helioOn={!!layers.helio} magneto={layers.magneto ? { ...magneto, epochMs } : null}
     positionAu={id=>{const p=scenePosition(id);return p?[p.x/SCALE,p.y/SCALE,p.z/SCALE]:undefined;}} observers={helioObservers()}
     onClose={()=>setLayers(prev=>({...prev,helio:false,magneto:false}))} onEarthImpact={openEarthImpact}
     onOpenSolarAnalysis={()=>{useEngineStore.getState().setEngine("maplibre");useSolarStore.getState().show("events");}} />}
   {mode==="space" && layersOpen && <SolarLayersPanel layers={layers} onChange={setLayers} onClose={()=>setLayersOpen(false)} />}
   {mode==="space" && measure && <SolarMeasure a={measure.a} b={measure.b} options={targetOptions} separationKm={separationKm} onChange={(a,b)=>setMeasure({a,b})} onClose={()=>setMeasure(null)} />}
   {mode !== "space" && (surfaceTiles > 0 || terrain === "loading") && <div className="solar-surface-loading" role="status"><i />{ws("surfaceLoading", { terrain: terrain === "loading" ? ws("surfaceLoadingWithElev") : "", tiles: surfaceTiles > 0 ? ws("surfaceTilesLeft", { n: surfaceTiles }) : "" })}</div>}
   {mode !== "space" && <>
     {!panelOpen && <SurfaceEphemeris bodyName={surfaceName(mode)} helio={helio} helioError={helioError} sky={sky} skyError={skyError} observer={observer} />}
     <SurfaceStatusBar view={surfaceView} terrain={terrain === "loading" ? ws("terrainStatusLabelLoading") : terrain === "ready" ? ws("terrainStatusLabelReady") : terrain === "missing" ? ws("terrainStatusLabelMissing") : ""} graticule={graticule} step={graticuleStep} onGraticule={setGraticule} onStep={setGraticuleStep} onNorth={() => surfaceNav.current?.orient(true, false)} onTop={() => surfaceNav.current?.orient(false, true)} />
   </>}
   {mode==="space" && <SolarTimeBar epochMs={epochMs} playing={playing} rate={rate}
     minMs={SIM_MIN_MS} maxMs={SIM_MAX_MS} shareHint={shareHint}
     onTogglePlay={togglePlay} onRate={setRate} onSeek={jumpTo} onNow={toLive} />}
  </>}
  {!chromeHidden && !catalogOpen && <div className="solar-data-status" aria-label={ws("ariaPanel")}>
   {mode==="space" && <><span className="solar-source-note">DE440 · {snapshot?ws("statusBodies",{n:snapshot.bodies.length}):ws("statusEphemLoading")} · {ws("statusElements",{n:elementBodies.length})} · {craftLoading?ws("statusCraftLoading"):ws("statusCraft",{n:craft.length})} · {ws("statusEph")}</span>
   {inspecting && visualNote && <span>{visualNote}</span>}</>}
    {(renderError||error||surfaceError||eventError||starError||orbitError||craftError||eventLocating) && <div role="status" className="solar-status-notice">{renderError || (mode!=="space"?surfaceError:error) || eventError || (starError?ws("statusNoticeStar"):orbitError||craftError) || ws("statusLocating")}<button onClick={renderError||surfaceError?reloadScene:()=>setRefresh(n=>n+1)}>{ws("retry")}</button></div>}
  </div>}
  {chromeHidden && <button className="solar-ui-restore" onClick={()=>setChromeHidden(false)}>{ws("btnShowUi")}</button>}
  {detailId && !catalogOpen && !chromeHidden && !panelOpen && mode==="space" && satCtl.current?.has(Number(detailId)) && <SolarSatCard sat={satCtl.current.sat(Number(detailId))!} info={()=>satCtl.current?.info(Number(detailId))} units={units} onClose={()=>setDetailId(null)} onFocusParent={()=>{const sat=satCtl.current?.sat(Number(detailId));const parent=sat?findBody(sat.parentId):undefined;if(parent)focus(parent);}} onSurface={(()=>{const sat=satCtl.current?.sat(Number(detailId));return sat?.parentId===301?()=>switchMode("moon"):sat?.parentId===499?()=>switchMode("mars"):undefined;})()} />}
  {detailId && !catalogOpen && !chromeHidden && !panelOpen && mode==="space" && !satCtl.current?.has(Number(detailId)) && <SolarDetailCard bodyId={detailId} onClose={()=>setDetailId(null)} visualNote={visualNote} units={units} liveRange={liveRange} onMeasure={/^-?\d+$/.test(detailId) && detailId!=="399" ? ()=>{setLayersOpen(false);setMeasure({a:399,b:Number(detailId)});} : undefined} onSurface={detailId==="301"?()=>switchMode("moon"):detailId==="499"?()=>switchMode("mars"):undefined} />}
  <SolarCatalog
    open={catalogOpen} onClose={()=>setCatalogOpen(false)}
    query={query} onQuery={setQuery}
    bodies={snapshot?.bodies ?? []} craft={craft} catalog={catalog} events={events}
    eventKind={eventKind} eventBusy={eventBusy || eventLocating} eventError={eventError} mode={mode}
    onFocus={focus} onSelectEntry={selectEntry} onLocate={locateEvent} onLoadEvents={kind=>void loadEvents(kind)}
    onStory={jumpToStory}
    onMode={switchMode}
    locatable={id=>(elemCtl.current?.has(id) || satCtl.current?.has(id)) ?? false}
    onLocateVoyager={id=>{const body=findBody(id);if(body){setCatalogOpen(false);focus(body);}}}
  />
 </div>;
}
