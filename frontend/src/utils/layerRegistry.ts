/**
 * MapLibre source id → GGIP 逻辑图层 id 的解析。
 *
 * MapLibre 的 error / sourcedata 事件只带 sourceId，而图层面板上的开关用的是
 * 逻辑图层 id（如 "conflict-frontlines"）。要把加载失败标到对应的开关上，
 * 需要在两者之间建立映射。
 *
 * 项目里三类批量图层已有可逆的命名约定，无需逐个登记：
 *   OsintRasterLayers  `${layerId}-rsrc`
 *   FeatureLayers      `${layerId}-fsrc`
 *   RouteNetworkLayer  `${layerId}-src`
 * 其余各组件自定义的 source 常量在下表显式登记。
 */

/** 后缀约定：命中即可直接还原逻辑图层 id。 */
const SUFFIXES = ["-rsrc", "-fsrc", "-src"];

/** 自定义 source id → 逻辑图层 id。 */
const EXPLICIT: Record<string, string> = {
  // 实时数据
  "ggip-aircraft": "aircraft",
  "ggip-ships": "ships",
  // 冲突态势
  "ggip-frontline-src": "conflict-frontlines",
  "ggip-conflict-src": "conflict-zones",
  "ggip-acled": "conflict-events",
  // 人道 / 疫情
  "ggip-reliefweb": "osint-humanitarian",
  "ggip-who": "osint-outbreaks",
  "ggip-disaster": "osint-disaster-extents",
  "ggip-sentinel2-scenes": "osint-sentinel2-scenes",
  "ggip-cbers4a-scenes": "osint-cbers4a-scenes",
  "ggip-vantor-events": "osint-vantor-events",
  "ggip-traffic-flow": "road-congestion",
  "ggip-traffic-incidents": "road-incidents",
  "ggip-traffic-signals": "road-signals",
  // 交通 / 共享单车
  "transport-bikeshare-networks-src": "transport-bikeshare",
  "transport-bikeshare-stations-src": "transport-bikeshare",
  // 军事
  "ggip-mil-ac": "mil-aircraft",
  // 航天
  "ggip-sats": "space-satellites",
  "ggip-sat-orbit": "space-satellites",
  // 基础设施
  "ggip-ap-src-major": "infrastructure-airports",
  "ggip-ap-src-full": "infrastructure-airports",
  "ggip-aero-src": "infrastructure-airports",
  "ggip-airspace-src": "infrastructure-airspace",
  "ggip-navaid-src": "infrastructure-navaids",
  "ggip-waypoint-src": "infrastructure-waypoints",
  "ggip-port-src": "infrastructure-ports",
  "bld-src": "infrastructure-buildings",
  // 行政区划
  "ggip-admin0-src": "admin-countries",
  "ggip-admin1-src": "admin-provinces",
  "ggip-disputed-src": "admin-disputed",
  // 能源 / 管网
  "ggip-oim-power": "energy-grid-lines",
  // 气象
  "ggip-cyclones": "weather-cyclones",
  "ggip-wxalert-src": "weather-alerts",
  "tide-src": "weather-tides",
  "ggip-weather-heatmap": "weather-temperature",
  // OSINT
  "ggip-quakes": "osint-quakes",
  "ggip-ooni-countries-src": "osint-ooni",
  "ggip-adiz-act-src": "osint-taiwan-adiz",
  "ggip-rainpath-src": "terrain-rainpath",
  "ggip-geosat-src-0": "weather-geosat",
  "ggip-lightning-aged-src": "weather-lightning",
  "ggip-hfabs-src": "space-hf-absorption",
  "ggip-hfabs-rx-src": "space-hf-absorption",
  "ggip-aurorakp-src": "space-aurora-kp",
  "ggip-lightning-recent-src": "weather-lightning",
  "ggip-hypso-dem": "terrain-hypsometric",
  "ggip-adiz-ref-src": "osint-taiwan-adiz",
  // 航运 / 广电
  "ggip-chokepoint-src": "routes-chokepoints",
  "broadcast-radio-src": "broadcast-radio",
  "broadcast-hfsdr-src": "broadcast-hfsdr",
  // 地形
  "ggip-dem": "terrain-3d",
  "ggip-hs-dem": "terrain-hillshade",
  "ggip-contours": "terrain-contours",
  // 环境
  "ggip-terminator": "env-terminator",
};

/**
 * 这些 source 由用户交互直接驱动（测量、框选、轨迹、Overpass 查询结果），
 * 不对应图层面板上的任何开关，加载状态无处可标 —— 直接忽略。
 */
const IGNORED = new Set([
  "ggip-measure", "ggip-sel", "ggip-track",
  "ggip-query-heat", "ggip-query-shape",
  "ggip-overpass-src",
]);

/**
 * 解析 source id 对应的逻辑图层 id。
 * 返回 null 表示：该 source 不该在图层面板上体现状态（底图、字形、用户交互图层等）。
 */
export function layerIdForSource(sourceId: string | undefined): string | null {
  if (!sourceId || IGNORED.has(sourceId)) return null;
  if (EXPLICIT[sourceId]) return EXPLICIT[sourceId];
  for (const suf of SUFFIXES) {
    if (sourceId.endsWith(suf)) {
      const id = sourceId.slice(0, -suf.length);
      // 逻辑图层 id 一律带分组前缀（osint- / energy- / routes- …），
      // 以此排除底图等恰好同后缀的无关 source。
      if (id.includes("-")) return id;
    }
  }
  return null;
}

/**
 * 后端端点 → 依赖它的逻辑图层。
 *
 * 一个端点可能被多个图层共用（如 /weather/marine-grid 同时供海流与波浪），
 * 因此返回数组：失败时这些图层都该标红，不能只归给其中一个。
 * 空数组表示该端点只服务于侧栏面板，与图层开关无关。
 */
const ENDPOINT_LAYERS: Record<string, string[]> = {
  "/osint/earthquakes": ["osint-quakes"],
  "/osint/mil-aircraft": ["mil-aircraft"],
  "/osint/cyclones": ["weather-cyclones"],
  "/osint/ooni/countries": ["osint-ooni"],
  "/osint/taiwan-adiz/activity": ["osint-taiwan-adiz"],
  "/weather/geosat/latest": ["weather-geosat"],
  "/weather/lightning/strikes": ["weather-lightning"],
  "/space/solar-system/heliosphere/xray": ["space-hf-absorption"],
  "/space/solar-system/heliosphere/conditions": [],
  "/space/solar-system/heliosphere/events": [],
  "/space/solar-system/heliosphere/scales": [],
  "/weather/lightning/stats": [],
  "/aviation/lightning-impact": [],
  "/osint/taiwan-adiz/reference": ["osint-taiwan-adiz"],
  "/osint/taiwan-adiz/meta": ["osint-taiwan-adiz"],
  "/osint/buildings": ["infrastructure-buildings"],
  "/osint/roads3d": ["infrastructure-roads-3d"],
  "/osint/radar": ["osint-radar"],
  "/space/satellites": ["space-satellites"],
  "/space/launches": ["space-launch-events"],
  "/humanitarian/acled": ["conflict-events"],
  "/humanitarian/reliefweb": ["osint-humanitarian"],
  "/humanitarian/who": ["osint-outbreaks"],
  "/humanitarian/osm-disaster": ["osint-disaster-extents"],
  "/humanitarian/sentinel2-scenes": ["osint-sentinel2-scenes"],
  "/humanitarian/cbers4a-scenes": ["osint-cbers4a-scenes"],
  "/humanitarian/vantor-events": ["osint-vantor-events"],
  "/transport/ports/activity": ["transport-ports"],
  "/transport/transit/vehicles": ["transit-nl"],
  "/transport/trains/finland": ["trains-fi"],
  "/transport/road/tms": ["road-tms"],
  "/map/traffic-incidents": ["road-incidents"],
  "/transport/ports/disruptions": ["transport-disruptions"],
  "/transport/bikeshare/networks": ["transport-bikeshare"],
  "/transport/bikeshare/stations": ["transport-bikeshare"],
  "/osint/eonet": ["osint-eonet"],
  "/osint/disputed-boundaries": ["admin-disputed"],
  "/osint/accidents/aviation": ["osint-air-accidents"],
  "/osint/accidents/maritime": ["osint-marine-casualties"],
  "/aviation/metar/global": ["weather-aviation-metar"],
  "/aviation/sigmets": ["weather-aviation-sigmet"],
  "/osint/firms": ["osint-firms"],
  "/recon/ipintel": ["osint-recon"],
  "/recon/ssl": ["osint-recon"],
  "/recon/dns": ["osint-recon"],
  "/recon/whois": ["osint-recon"],
  "/hf/receivers": ["broadcast-hfsdr"],
  "/broadcast/radio/top": ["broadcast-radio"],
  "/places/infrastructure/all": ["infrastructure-ports"],
  "/places/navaids.geojson": ["infrastructure-navaids"],
  "/places/waypoints.geojson": ["infrastructure-waypoints"],
  "/weather/tide-stations": ["weather-tides"],
  "/weather/tide": ["weather-tides"],
  "/power/us/regions": ["energy-live-power"],
  // 共用端点：一次失败牵连多个图层
  "/weather/marine-grid": ["weather-ocean-current", "weather-waves"],
  "/weather/grid": [
    "weather-wind", "weather-temperature", "weather-precipitation", "weather-clouds", "weather-pressure",
  ],
};

/** 解析请求 URL 对应的逻辑图层（可能多个；面板专用端点返回空数组）。 */
/** 图层 id → 它依赖的后端端点路径（ENDPOINT_LAYERS 的反查；演示版据此判断快照里有没有该图层的数据）。 */
export function layerEndpointMap(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [ep, ids] of Object.entries(ENDPOINT_LAYERS)) for (const id of ids) (out[id] ??= []).push(ep);
  return out;
}

export function endpointToLayerIds(url: string | undefined): string[] {
  if (!url) return [];
  // 去掉查询串与 baseURL 前缀，只按路径匹配
  const path = url.split("?")[0].replace(/\/+$/, "");
  for (const [ep, ids] of Object.entries(ENDPOINT_LAYERS)) {
    if (path === ep || path.endsWith(ep)) return ids;
  }
  return [];
}
