/**
 * 底图深浅相关的小规则，集中在这里：
 *  - 哪些底图是浅色的（地形阴影要换配色，否则深色晕渲会把浅色地面整片刷暗）；
 *  - 没有 MapTiler 密钥时默认用哪张底图。
 *
 * 不引入 protomaps.ts（它带 maplibre / pmtiles），mapStore 初始化时也要用到这里。
 */

/** 浅色底图（含 CARTO 兜底与 MapTiler 同 id 的浅色款）。卫星影像按深色处理。 */
const LIGHT_BASEMAPS = new Set([
  "protomaps-light",
  "carto-positron",
  "carto-positron-raster",
  "carto-voyager",
  "maptiler-terrain",
  "gsi-pale",
]);

export function isLightBasemap(id: string | null | undefined): boolean {
  return !!id && LIGHT_BASEMAPS.has(id);
}

/**
 * 默认底图。有 MapTiler 密钥：MapTiler Streets v2 Dark（id 沿用 carto-dark）。
 * 没有密钥：Protomaps Dark——每日构建的 OSM 数据，比 CARTO 免费底图更新快，也不需要账号。
 */
export function defaultBasemapId(hasMaptilerKey: boolean): string {
  return hasMaptilerKey ? "carto-dark" : "protomaps-dark";
}

export interface HillshadePaint {
  "hillshade-shadow-color": string;
  "hillshade-highlight-color": string;
  "hillshade-accent-color": string;
  "hillshade-exaggeration": number;
}

/**
 * 2D 晕渲配色。深色底图沿用原有的冷灰蓝高光 + 近黑强调色；
 * 浅色底图用 MapLibre 默认的白高光 / 暖褐阴影，强度调低，只给地形层次不压暗地面。
 */
export function hillshadePaint(light: boolean): HillshadePaint {
  return light
    ? { "hillshade-shadow-color": "#473b24", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#5c5340", "hillshade-exaggeration": 0.35 }
    : { "hillshade-shadow-color": "#000000", "hillshade-highlight-color": "#516274", "hillshade-accent-color": "#0d161f", "hillshade-exaggeration": 0.5 };
}

/** 3D 地形自带的阴影层（与 2D 晕渲互斥显示），深色沿用原值。 */
export function terrainHillshadePaint(light: boolean): Omit<HillshadePaint, "hillshade-accent-color"> {
  return light
    ? { "hillshade-shadow-color": "#473b24", "hillshade-highlight-color": "#ffffff", "hillshade-exaggeration": 0.4 }
    : { "hillshade-shadow-color": "#000000", "hillshade-highlight-color": "#5a6b7d", "hillshade-exaggeration": 0.55 };
}
