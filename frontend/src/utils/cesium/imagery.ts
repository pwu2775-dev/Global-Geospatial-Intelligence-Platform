/**
 * Cesium 独立底图映射：mapStore.cesiumBasemapId -> 栅格瓦片 URL 模板与参数（纯函数，便于测试）。
 * 只覆盖能直接以 {z}/{x}/{y} 栅格瓦片访问的底图；矢量样式底图（MapLibre style.json）
 * 在 Cesium 里用对应的栅格底图近似（见 SPECS 上方注释），未知 id 一律回退 carto-dark 的近似。
 */

export interface CesiumImagerySpec {
  /** 实际采用的底图 id（未知 id 回退后的值） */
  id: string;
  url: string;
  /** 子域名（URL 含 {s} 时使用） */
  subdomains?: string[];
  maximumLevel: number;
  attribution: string;
  /** 极冠（|纬度|>85.05°，栅格瓦片覆盖不到）的填充色，CSS 颜色（没有 underlay 时使用） */
  poles: { north: string; south: string };
  /**
   * 极区垫底影像的调色：在底图下面垫一层 Cesium 自带、覆盖到两极的 Natural Earth II（EPSG:4326，本地文件），
   * 两极显示真实的海洋/冰盖明暗，而不是一块纯色（谷歌地球的两极也是完整影像）。
   * 只给能用调色逼近的底图配；浅色系需要把明暗反过来，调色做不到，仍用 poles 纯色。
   */
  underlay?: { brightness: number; contrast: number; saturation: number };
  /**
   * 是否开启 Cesium 地面大气（远看地表蒙一层蓝白色散射光）。只适合自然色的卫星影像；
   * 深色/浅色这类制图风格底图开了会被整体提亮发白（实测深色底图远看成了灰蓝色），所以默认关。
   */
  groundAtmosphere?: boolean;
  /**
   * 叠在主底图之上的额外影像层，按相机高度淡入（近景才用）。
   * 卫星底图用它实现"远中景 Sentinel-2 无云镶嵌、近景换更锐利的 Esri 影像"。
   */
  overlays?: { url: string; maximumLevel: number; fade: { fullHeight: number; hiddenHeight: number }; attribution: string }[];
}

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
// 缺失细节应返回 404；Cesium 将失败的影像替换为有效祖先瓦片。
// 默认 HTTP 200 灰色占位图会被当作正常纹理，阻止这一回退。
const ESRI_SAT = `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
const ESRI_CANVAS_ATTR = "Esri, HERE, Garmin, © OpenStreetMap contributors";

// 矢量底图在三维里的栅格近似：不用 CARTO 栅格瓦片——basemaps.cartocdn.com 的 dark_all/light_all/voyager
// 实测（2026-10-06）对任何层级都只返回一张印着 "API KEY REQUIRED" 的占位图（各层级字节数完全相同）。
// 改用免密钥的 Esri Canvas 深/浅灰底图与 World Street Map；Canvas 只到 z16，再深是占位图。
// 极冠颜色：栅格底图同样是 Web Mercator，只到 ±85.05°，两极露出地球底色。颜色取自各底图 z2 瓦片
// 最北/最南一行的众数色（2026-10-06 实测）：北极是海、南极是冰盖，所以两极分开配色。
const SAT_POLES = { north: "#1f6473", south: "#f5f8ff" };
// 卫星底图：EOX「Sentinel-2 cloudless 2024」（10 m 全球无云镶嵌，色调统一无接缝，远中景观感远好于 Esri 的拼接影像）
// 作主底图，400→150 km 间渐入 Esri World Imagery（城区约 1 m，更锐利），远景不请求近景层。
// EOX 2024 为 CC BY-NC-SA 4.0，需保留官方署名；许可见 https://eox.at/2025/03/sentinel-2-cloudless-2024/ 。
const S2_CLOUDLESS = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg";
const S2_ATTR = "Sentinel-2 cloudless — https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)";
const SAT_HYBRID = {
  url: S2_CLOUDLESS, maximumLevel: 14, attribution: `${S2_ATTR}; © Esri`,
  overlays: [{ url: ESRI_SAT, maximumLevel: 19, fade: { fullHeight: 150_000, hiddenHeight: 400_000 }, attribution: "© Esri" }],
};
const SAT_UNDERLAY = { brightness: 1, contrast: 1, saturation: 1 };
const SPECS: Record<string, Omit<CesiumImagerySpec, "id">> = {
  "carto-dark": {
    url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    maximumLevel: 16, attribution: ESRI_CANVAS_ATTR, poles: { north: "#232227", south: "#3f3f41" },
    // 去色压暗，让极区垫底影像与周围深色海面/冰盖接近。数值是在真实浏览器里（地面大气关闭）对着两极逐步调出来的\r
    // （按 Natural Earth 原色估算的值实测偏亮，不可靠）；极区边缘仍能看出一圈影像纹理，与谷歌地球两极显示真实地貌相近。\r
    underlay: { brightness: 0.26, contrast: 0.9, saturation: 0 },
  },
  "carto-positron": {
    url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    maximumLevel: 16, attribution: ESRI_CANVAS_ATTR, poles: { north: "#d0cfd4", south: "#eaeaea" },
  },
  "carto-voyager": {
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    maximumLevel: 19, attribution: ESRI_CANVAS_ATTR, poles: { north: "#bbe6f7", south: "#ffffff" },
  },
  "esri-satellite": { ...SAT_HYBRID, poles: SAT_POLES, underlay: SAT_UNDERLAY, groundAtmosphere: true },
  "satellite-global-hd": { ...SAT_HYBRID, poles: SAT_POLES, underlay: SAT_UNDERLAY, groundAtmosphere: true },
  // MapTiler 卫星需密钥且是矢量混合样式，三维原型统一用免密钥的 Esri 影像
  "maptiler-satellite": { ...SAT_HYBRID, poles: SAT_POLES, underlay: SAT_UNDERLAY, groundAtmosphere: true },
  "osm-standard": {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    // OSM 标准样式的海色 / 冰川色（样式规范值）
    maximumLevel: 19, attribution: "© OpenStreetMap contributors", poles: { north: "#aad3df", south: "#ddecec" },
  },
};

// 三维地球默认用免密钥的「EOX Sentinel-2 cloudless 2024 + Esri World Imagery」卫星混合底图（真实地表观感）；
// 用户在三维底图下拉里改过后按 cesiumBasemapId 记住选择。
export const DEFAULT_CESIUM_BASEMAP = "esri-satellite";

export function cesiumImageryFor(activeBasemapId: string): CesiumImagerySpec {
  const id = SPECS[activeBasemapId] ? activeBasemapId : DEFAULT_CESIUM_BASEMAP;
  return { id, ...SPECS[id] };
}

/** 近景影像在对数高度上 smoothstep 淡入，两端斜率为零。 */
export function nearImageryAlpha(height: number, fade: { fullHeight: number; hiddenHeight: number }): number {
  if (!Number.isFinite(height) || height >= fade.hiddenHeight) return 0;
  if (height <= fade.fullHeight) return 1;
  const t = Math.log(fade.hiddenHeight / height) / Math.log(fade.hiddenHeight / fade.fullHeight);
  return t * t * (3 - 2 * t);
}
