/** Map state management with Zustand (persisted to localStorage). */

import { create } from "zustand";
import { isOverlayableBasemap } from "../utils/basemapTiles";
import { persist } from "zustand/middleware";
import type { Basemap, MapLayer } from "../types";
import { defaultBasemapId } from "../utils/basemapTone";
import { hasAnyMaptilerKey } from "../utils/maptilerKeys";

export type MeasureMode = "off" | "distance" | "area" | "crowd" | "route" | "profile";
export type QueryMode = "off" | "rect" | "radius" | "polygon";

const WEATHER_MODE_IDS = new Set([
  "weather-temperature",
  "weather-precipitation",
  "weather-clouds",
  "weather-pressure",
]);

/**
 * 互斥图层：整幅着色的栅格底色叠在一起会互相遮盖、颜色混成一团，开一个自动关掉另一批。
 * 只登记"新图层 → 与之冲突的既有图层"，既有图层彼此之间的组合规则保持不变
 * （如地表覆盖与 NDVI 仍可同开）。关系对称：反过来开那些图层也会关掉新图层。
 * 不互斥（互补）的：地形阴影、三维地形、等高线、天气覆盖之外的点线要素图层。
 */
export const LAYER_CONFLICTS: Record<string, string[]> = {
  "terrain-hypsometric": ["osint-landcover", "osint-landcover-10m", "osint-ndvi", "osint-satellite", "weather-geosat"],
};

export function conflictsOf(id: string): string[] {
  const out = new Set<string>(LAYER_CONFLICTS[id] ?? []);
  for (const [a, list] of Object.entries(LAYER_CONFLICTS)) if (list.includes(id)) out.add(a);
  return [...out];
}

/** 只保留最后开启的天气模式与互斥图层里最后开启的一个，其余保持原有顺序。 */
export function normalizeActiveLayers(ids: Iterable<string>): string[] {
  const ordered = Array.from(ids);
  let lastWeather: string | null = null;
  for (const id of ordered) {
    if (WEATHER_MODE_IDS.has(id)) lastWeather = id;
  }
  const result: string[] = [];
  for (const id of ordered) {
    if (WEATHER_MODE_IDS.has(id) && id !== lastWeather) continue;
    const clash = new Set(conflictsOf(id));
    for (let i = result.length - 1; i >= 0; i--) if (clash.has(result[i])) result.splice(i, 1);
    result.push(id);
  }
  return result;
}

interface MapState {
  // Viewport
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;

  // Basemap
  activeBasemapId: string;
  historicalMapYear: number;

  // 多底图叠加：栅格类底图可任意张叠在底层之上（数组序 = 自下而上）；
  // 矢量样式类底图只能作底层。basemapOpacity 按底图 id 记不透明度（底层栅格与叠加层通用）。
  basemapOverlays: string[];
  basemapOpacity: Record<string, number>;
  /** 三维底图独立保存；旧设置首次进入 Cesium 时从二维底图初始化。 */
  cesiumBasemapId: string | null;
  basemaps: Basemap[];

  // Map projection: 平面墨卡托 / 三维地球
  projection: "mercator" | "globe";

  // 三维视效开关（仅球面投影生效；外观面板可切换）
  globeAtmosphere: boolean;   // 大气辉光（球缘蓝色渐晕 + 近地平线雾）
  globeStarfield: boolean;    // 星空（自定义 WebGL 点层，随视角旋转）
  globeAdvancedFx: boolean;   // 高级视觉效果（更密星空+银河带+闪烁、更细腻大气渐变、晨昏线渐变过渡带）
  terminatorNightFade: boolean;   // 晨昏线夜影随缩放淡化
  terminatorFadeStrength: number; // 夜影随缩放淡化的最小强度 (0-1)，0=完全淡出，1=不淡化

  // Layers
  activeLayerIds: Set<string>;
  availableLayers: MapLayer[];

  // Loading
  loading: boolean;

  // Measurement tool mode
  measureMode: MeasureMode;

  // Spatial query mode (rectangle / radius / polygon selection)
  queryMode: QueryMode;

  // 右键菜单"查询附近要素"：一次性、固定半径的点查询请求（SpatialQuery 消费后
  // 自行清空）。跟交互式的 queryMode 拖拽选区是两条不同路径——这里不需要用户
  // 再拖一次，右键点哪就查哪。
  pointQueryRequest: { lon: number; lat: number } | null;

  // Per-layer opacity (display settings)
  layerOpacity: Record<string, number>;

  // Selected satellite categories (multi-select) for the satellites layer
  satGroups: string[];

  // 坐标网格（经纬网/GZD/MGRS）的样式与行为自定义：外观每格独立，经纬网另有
  // 间距模式与标注格式，MGRS 另有网格级别模式。默认值与 GraticuleLayer 的
  // 内置基准一致；改动持久化，实时生效（重建对应网格）。
  gridStyles: GridStyles;

  // 航天器显示/选中效果样式
  satStyle: "bracket" | "dot" | "cross";
  satSelStyle: "bracket" | "ring" | "crosshair";

  // 航天器星下点竖直连线：显示开关 + 是否在线上标注高度
  satShowStems: boolean;
  satShowStemDistance: boolean;

  // 航空器（三维地球，真实气压高度）：竖直连线开关 + 是否在线上标注高度
  acShowStems: boolean;
  acShowStemAlt: boolean;

  // 立体路网细节（缩放≥16 生效）：车道线 / 人行横道
  roadLaneLines: boolean;
  roadCrosswalks: boolean;

  // 三维 Cesium 工作区视效：远景云层（拉近渐隐）、太阳天体显示
  cesiumClouds: boolean;
  cesiumSun: boolean;
  cesiumRealisticLighting: boolean;
  cesiumNightLights: boolean;
  cesiumEdgeShadow: boolean;
  /** 地球 Cesium 工作区表面经纬网：与太阳系月球/火星表面模式同款，开关与间距都持久化。 */
  cesiumGraticule: boolean;
  cesiumGraticuleStep: number;
  cesiumCloudStatus: "idle" | "loading" | "ready" | "error";

  // 右下角比例尺开关
  showScaleBar: boolean;

  // 启用更大缩放等级——默认上限已对齐各栅格源真实可用的最深分辨率（Esri 系
  // z19，超过这一级服务端只返回占位空白图），开启后进一步放宽到 z22，
  // 允许在没有更细瓦片时继续数字放大（清晰度会下降，用户明确要更贴近观察时用）。
  maxZoomExtended: boolean;

  // Imperative fly target (MapView watches this to animate the camera)
  flyTarget: { lat: number; lon: number; zoom: number; nonce: number } | null;

  // Live cursor position (lon,lat) under the mouse, and camera eye altitude (m)
  cursor: [number, number] | null;
  cameraAltitude: number;

  // 天气热力图当前实际使用的色阶范围（后端按当前视口数据动态归一化，
  // 不是固定量纲）。图例读这个而不是写死的数字，否则图例会撒谎。
  weatherRanges: Record<string, [number, number]> | null;

  // 地点搜索选中的结果——飞过去/拉伸镜头之后地图上如果什么都不画，
  // 用户在一堆同名地名标签里根本认不出真正命中的是哪个点。
  searchMarker: { lat: number; lon: number; label: string } | null;

  // 历史卫星影像（Esri Wayback）当前选中的发布批次号；null 表示还没加载到发布列表，
  // 用最新一批做兜底渲染。不持久化——每次进来都从最新历史影像开始看。
  waybackReleaseNum: number | null;

  // 历史影像"确切拍摄日期"网格开关——Wayback 的发布日期只是"这一批瓦片打包发布的
  // 日期"，同一批里不同区域实际拍摄时间可能差好几年（老区域没更新，沿用旧底片）。
  // 开了之后按屏幕格子逐格查询 Esri 影像元数据服务，标出这一片视野里各处真实拍摄日期。
  showWaybackDates: boolean;

  // Actions
  setViewport: (viewport: Partial<Pick<MapState, "longitude" | "latitude" | "zoom" | "bearing" | "pitch">>) => void;
  setBasemaps: (basemaps: Basemap[]) => void;
  setActiveBasemap: (id: string) => void;
  setHistoricalMapYear: (year: number) => void;
  toggleBasemapOverlay: (id: string) => void;
  setBasemapOpacity: (id: string, v: number) => void;
  setCesiumBasemap: (id: string) => void;
  setProjection: (p: "mercator" | "globe") => void;
  setGlobeAtmosphere: (v: boolean) => void;
  setGlobeStarfield: (v: boolean) => void;
  setGridStyle: (key: GridKey, patch: Partial<GridStyleCfg> & Partial<GridExtraCfg>) => void;
  resetGridStyles: () => void;
  setGlobeAdvancedFx: (v: boolean) => void;
  setTerminatorNightFade: (v: boolean) => void;
  setTerminatorFadeStrength: (v: number) => void;
  setAvailableLayers: (layers: MapLayer[]) => void;
  toggleLayer: (id: string) => void;
  setActiveLayers: (ids: string[]) => void;
  setLoading: (loading: boolean) => void;
  setMeasureMode: (m: MeasureMode) => void;
  setQueryMode: (m: QueryMode) => void;
  setPointQueryRequest: (r: { lon: number; lat: number } | null) => void;
  setLayerOpacity: (id: string, v: number) => void;
  setSatGroups: (g: string[]) => void;
  setSatStyle: (s: "bracket" | "dot" | "cross") => void;
  setSatSelStyle: (s: "bracket" | "ring" | "crosshair") => void;
  setSatShowStems: (v: boolean) => void;
  setSatShowStemDistance: (v: boolean) => void;
  setAcShowStems: (v: boolean) => void;
  setAcShowStemAlt: (v: boolean) => void;
  setRoadLaneLines: (v: boolean) => void;
  setRoadCrosswalks: (v: boolean) => void;
  setShowScaleBar: (v: boolean) => void;
  setCesiumClouds: (v: boolean) => void;
  setCesiumSun: (v: boolean) => void;
  setCesiumRealisticLighting: (v: boolean) => void;
  setCesiumNightLights: (v: boolean) => void;
  setCesiumEdgeShadow: (v: boolean) => void;
  setCesiumGraticule: (v: boolean) => void;
  setCesiumGraticuleStep: (v: number) => void;
  setCesiumCloudStatus: (v: "idle" | "loading" | "ready" | "error") => void;
  setMaxZoomExtended: (v: boolean) => void;
  setCursor: (c: [number, number] | null) => void;
  setCameraAltitude: (m: number) => void;
  setWeatherRanges: (r: Record<string, [number, number]> | null) => void;
  setSearchMarker: (m: { lat: number; lon: number; label: string } | null) => void;
  setWaybackReleaseNum: (n: number | null) => void;
  setShowWaybackDates: (v: boolean) => void;
  flyTo: (lat: number, lon: number, zoom?: number) => void;
}

export type GridKey = "geo" | "utm" | "mgrs";

/** 三种网格共用的外观配置。 */
export interface GridStyleCfg {
  lineColor: string;
  lineWidth: number;      // px
  lineOpacity: number;    // 0–1
  labelVisible: boolean;
  labelColor: string;
  labelSize: number;      // px
  labelOpacity: number;   // 0–1
}

/** 经纬网/MGRS 各自额外的行为配置（挂在同一对象上，按需使用）。 */
export interface GridExtraCfg {
  /** 经纬网间距：auto=随缩放自适应；数字=固定度数（30 … 0.05） */
  geoSpacing: "auto" | number;
  /** 经纬网标注格式：dm=度分（默认） dec=十进制度 dms=度分秒 */
  geoLabelFormat: "dm" | "dec" | "dms";
  /** MGRS 网格级别：auto=随缩放（100km→10km→1km）；数字=固定米数 */
  mgrsLevel: "auto" | 100000 | 10000 | 1000;
}

export type GridStyles = Record<GridKey, GridStyleCfg & Partial<GridExtraCfg>>;

export const DEFAULT_GRID_STYLES: GridStyles = {
  geo: {
    lineColor: "#6f9bc2", lineWidth: 0.8, lineOpacity: 0.55,
    labelVisible: true, labelColor: "#bcd6ec", labelSize: 10, labelOpacity: 0.9,
    geoSpacing: "auto", geoLabelFormat: "dm",
  },
  utm: {
    lineColor: "#cc9933", lineWidth: 1.0, lineOpacity: 0.6,
    labelVisible: true, labelColor: "#e0b050", labelSize: 10, labelOpacity: 0.78,
  },
  mgrs: {
    lineColor: "#6f9a72", lineWidth: 0.75, lineOpacity: 0.5,
    labelVisible: true, labelColor: "#a8d4ac", labelSize: 10, labelOpacity: 0.72,
    mgrsLevel: "auto",
  },
};

export const useMapStore = create<MapState>()(persist((set, get) => ({
  // Default viewport: Asia-Pacific overview
  longitude: 110.0,
  latitude: 25.0,
  zoom: 4,
  bearing: 0,
  pitch: 0,

  // 没有 MapTiler 密钥时默认 Protomaps Dark（桌面版安装包不内置密钥，首次运行即走这里）
  activeBasemapId: defaultBasemapId(hasAnyMaptilerKey()),
  historicalMapYear: 1900,
  basemapOverlays: [],
  basemapOpacity: {},
  cesiumBasemapId: null,
  basemaps: [],
  projection: "mercator",
  globeAtmosphere: true,
  globeStarfield: true,
  gridStyles: DEFAULT_GRID_STYLES,
  globeAdvancedFx: false,

  activeLayerIds: new Set(["aircraft", "terrain-hillshade"]),
  availableLayers: [],

  loading: false,
  measureMode: "off",
  queryMode: "off",
  pointQueryRequest: null,
  layerOpacity: {},
  satGroups: ["stations", "gnss"],
  satStyle: "bracket",
  satSelStyle: "bracket",
  // 默认关闭：老版本因坐标计算错误几乎不可见，用户未曾注意到这条线；改为默认关闭，可按需开启
  satShowStems: false,
  satShowStemDistance: false,
  // 真实比例下客机 ~12km 相对地球半径仅 0.0019，全球视角看不出悬浮；
  // 竖直连线是判读高度的主要手段，故默认开启（与卫星那条默认关闭的取舍不同）。
  acShowStems: true,
  acShowStemAlt: false,
  roadLaneLines: true,
  roadCrosswalks: true,
  cesiumClouds: true,
  cesiumSun: true,
  cesiumRealisticLighting: true,
  cesiumNightLights: true,
  cesiumEdgeShadow: true,
  cesiumGraticule: false,
  cesiumGraticuleStep: 15,
  cesiumCloudStatus: "idle",
  terminatorNightFade: false,
  terminatorFadeStrength: 0.0,
  showScaleBar: true,
  maxZoomExtended: false,
  flyTarget: null,
  cursor: null,
  cameraAltitude: 0,
  weatherRanges: null,
  searchMarker: null,
  waybackReleaseNum: null,
  showWaybackDates: false,

  setViewport: (viewport) => set(viewport),

  setCursor: (cursor) => set({ cursor }),
  setCameraAltitude: (cameraAltitude) => set({ cameraAltitude }),
  setWeatherRanges: (weatherRanges) => set({ weatherRanges }),
  setSearchMarker: (searchMarker) => set({ searchMarker }),
  setWaybackReleaseNum: (waybackReleaseNum) => set({ waybackReleaseNum }),
  setShowWaybackDates: (showWaybackDates) => set({ showWaybackDates }),

  setMeasureMode: (measureMode) => set({ measureMode, queryMode: "off" }),

  setQueryMode: (queryMode) => set({ queryMode, measureMode: "off" }),
  setPointQueryRequest: (pointQueryRequest) => set({ pointQueryRequest }),

  setLayerOpacity: (id, v) =>
    set((s) => ({ layerOpacity: { ...s.layerOpacity, [id]: v } })),

  setSatGroups: (satGroups) => set({ satGroups }),

  setSatStyle: (satStyle) => set({ satStyle }),
  setSatSelStyle: (satSelStyle) => set({ satSelStyle }),
  setSatShowStems: (satShowStems) => set({ satShowStems }),
  setSatShowStemDistance: (satShowStemDistance) => set({ satShowStemDistance }),
  setAcShowStems: (acShowStems) => set({ acShowStems }),
  setAcShowStemAlt: (acShowStemAlt) => set({ acShowStemAlt }),
  setRoadLaneLines: (roadLaneLines) => set({ roadLaneLines }),
  setRoadCrosswalks: (roadCrosswalks) => set({ roadCrosswalks }),
  setShowScaleBar: (showScaleBar) => set({ showScaleBar }),
  setCesiumClouds: (cesiumClouds) => set({ cesiumClouds }),
  setCesiumSun: (cesiumSun) => set({ cesiumSun }),
  setCesiumRealisticLighting: (cesiumRealisticLighting) => set({ cesiumRealisticLighting }),
  setCesiumNightLights: (cesiumNightLights) => set({ cesiumNightLights }),
  setCesiumEdgeShadow: (cesiumEdgeShadow) => set({ cesiumEdgeShadow }),
  setCesiumGraticule: (cesiumGraticule) => set({ cesiumGraticule }),
  setCesiumGraticuleStep: (step) => set({ cesiumGraticuleStep: step }),
  setCesiumCloudStatus: (cesiumCloudStatus) => set({ cesiumCloudStatus }),
  setMaxZoomExtended: (maxZoomExtended) => set({ maxZoomExtended }),
  setTerminatorNightFade: (v: boolean) => set({ terminatorNightFade: v }),
  setTerminatorFadeStrength: (v: number) => set({ terminatorFadeStrength: Math.max(0, Math.min(1, v)) }),
  
  setBasemaps: (basemaps) => set({ basemaps }),

  setActiveBasemap: (id) => set((st) => ({
    activeBasemapId: id,
    // 同一张图不能既当底层又当叠加层
    basemapOverlays: st.basemapOverlays.filter((o) => o !== id),
  })),
  setHistoricalMapYear: (year) => {
    if (Number.isInteger(year) && year >= 1 && year <= 9999) set({ historicalMapYear: year });
  },

  toggleBasemapOverlay: (id) => set((st) => {
    if (id === st.activeBasemapId) return st;              // 底层不可叠加自身
    if (!isOverlayableBasemap(id)) return st;              // 矢量样式类仅作底层
    const has = st.basemapOverlays.includes(id);
    const basemapOverlays = has ? st.basemapOverlays.filter((o) => o !== id) : [...st.basemapOverlays, id];
    const basemapOpacity = has
      ? Object.fromEntries(Object.entries(st.basemapOpacity).filter(([k]) => k !== id))
      : st.basemapOpacity;
    return { basemapOverlays, basemapOpacity };
  }),

  setBasemapOpacity: (id, v) => set((st) => ({
    basemapOpacity: { ...st.basemapOpacity, [id]: Math.min(1, Math.max(0, v)) },
  })),
  setCesiumBasemap: (id) => set({ cesiumBasemapId: id }),

  setProjection: (projection) => set({ projection }),

  setGlobeAtmosphere: (globeAtmosphere) => set({ globeAtmosphere }),
  setGlobeStarfield: (globeStarfield) => set({ globeStarfield }),

  setGridStyle: (key, patch) => set((st) => ({
    gridStyles: { ...st.gridStyles, [key]: { ...st.gridStyles[key], ...patch } },
  })),
  resetGridStyles: () => set({ gridStyles: DEFAULT_GRID_STYLES }),
  setGlobeAdvancedFx: (globeAdvancedFx) => set({ globeAdvancedFx }),

  setAvailableLayers: (layers) => set({ availableLayers: layers }),

  toggleLayer: (id) => {
    const current = new Set(get().activeLayerIds);
    if (current.has(id)) {
      current.delete(id);
    } else {
      if (WEATHER_MODE_IDS.has(id)) {
        for (const weatherId of WEATHER_MODE_IDS) current.delete(weatherId);
      }
      for (const other of conflictsOf(id)) current.delete(other);
      current.add(id);
    }
    set({ activeLayerIds: current });
  },

  setActiveLayers: (ids) => set({ activeLayerIds: new Set(normalizeActiveLayers(ids)) }),

  setLoading: (loading) => set({ loading }),

  flyTo: (lat, lon, zoom = 10) => {
    set((s) => ({ flyTarget: { lat, lon, zoom, nonce: (s.flyTarget?.nonce ?? 0) + 1 } }));
  },
}), {
  name: "ggip-map-settings",
  version: 1,
  // 只持久化用户设置（图层开关/底图/透明度/视角），不持久化运行时数据
  partialize: (s) => ({
    longitude: s.longitude, latitude: s.latitude, zoom: s.zoom,
    bearing: s.bearing, pitch: s.pitch,
    activeBasemapId: s.activeBasemapId,
    historicalMapYear: s.historicalMapYear,
    basemapOverlays: s.basemapOverlays,
    basemapOpacity: s.basemapOpacity,
    cesiumBasemapId: s.cesiumBasemapId,
    projection: s.projection,
    globeAtmosphere: s.globeAtmosphere,
    gridStyles: s.gridStyles,
    globeStarfield: s.globeStarfield,
    globeAdvancedFx: s.globeAdvancedFx,
    layerOpacity: s.layerOpacity,
    satGroups: s.satGroups,
    satStyle: s.satStyle,
    satSelStyle: s.satSelStyle,
    satShowStems: s.satShowStems,
    satShowStemDistance: s.satShowStemDistance,
    acShowStems: s.acShowStems,
    acShowStemAlt: s.acShowStemAlt,
    roadLaneLines: s.roadLaneLines,
    roadCrosswalks: s.roadCrosswalks,
    showScaleBar: s.showScaleBar,
    cesiumClouds: s.cesiumClouds,
    cesiumSun: s.cesiumSun,
    cesiumRealisticLighting: s.cesiumRealisticLighting,
    cesiumNightLights: s.cesiumNightLights,
    cesiumEdgeShadow: s.cesiumEdgeShadow,
    cesiumGraticule: s.cesiumGraticule,
    cesiumGraticuleStep: s.cesiumGraticuleStep,
    maxZoomExtended: s.maxZoomExtended,
    terminatorNightFade: s.terminatorNightFade,
    terminatorFadeStrength: s.terminatorFadeStrength,
    _layers: Array.from(s.activeLayerIds),
  }) as any,
  // Set 无法直接 JSON 化：恢复时由数组重建
  merge: (persisted, current) => {
    const p = (persisted ?? {}) as any;
    return {
      ...current,
      ...p,
      activeLayerIds: new Set<string>(normalizeActiveLayers(
        Array.isArray(p._layers) ? p._layers : Array.from(current.activeLayerIds)
      )),
    };
  },
}));
