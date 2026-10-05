/**
 * 极冠补丁：Web Mercator 瓦片金字塔只到 ±85.0511°，三维地球上两极各有一个半径约 5.5° 的洞（露出底色，
 * 看起来是一个"圈"）。
 *
 * MapLibre 球面模式有个机制：与墨卡托边界接触的**填充面**，会被自动延伸到极点（`_fillPoles`）；
 * 栅格瓦片没有这个待遇。所以补一个"从略微越过边界一直到极点"的填充面，让它自动盖满极冠。
 * 它放在底图最底层（Background 之上），有真实数据的地方被瓦片盖住，只有洞里能看到它。
 *
 * 局限：这只是**盖住洞**，不是真数据——极冠里没有任何地形/影像细节；
 * MapLibre 把相机中心纬度钳制在 ±85.0511°，所以也无法把相机移到极点正上方。
 */

import type { LayerSpecification } from "maplibre-gl";

export const MERCATOR_EDGE_LAT = 85.0511;
/**
 * 越过边界的量：必须 >0（否则整个面落在世界之外，被切片阶段丢掉）；
 * 还要盖住晕渲在 DEM 世界边缘画出的那圈假阴影（实测 0.03° 盖不住、0.08° 盖得住，宽度随缩放变化，取 0.12° 留余量）；
 * 又不能太大——它会用平色盖住这一圈带内的真实数据（0.12°≈13km，落在南极冰盖/北冰洋上，几乎无细节）。
 */
export const CAP_OVERLAP_DEG = 0.12;

// 找不到底图图层时的回退色：暗色底图里冰川/水体的近似色
export const FALLBACK_ICE = "hsl(204, 66%, 25%)";
export const FALLBACK_WATER = "hsl(217, 36%, 14%)";

const band = (south: number, north: number, pole: "north" | "south"): GeoJSON.Feature<GeoJSON.Polygon> => ({
  type: "Feature",
  properties: { pole },
  geometry: { type: "Polygon", coordinates: [[[-180, south], [180, south], [180, north], [-180, north], [-180, south]]] },
});

export function polarCapFeatures(): GeoJSON.Feature<GeoJSON.Polygon>[] {
  const edge = MERCATOR_EDGE_LAT - CAP_OVERLAP_DEG;
  return [band(edge, 90, "north"), band(-90, -edge, "south")];
}

/**
 * 极冠面应插在哪个图层之前（返回 undefined = 放到最上面）。
 * 规则：紧跟 Background 之后；若有晕渲/分层设色图层，则盖在其中最上面那个之上。
 * 原因：晕渲在 DEM 世界边缘缺少相邻瓦片，会在极冠边缘画出一圈假的黑色陡崖阴影（你看到的"圈"的另一半），
 * 极冠面要盖住它；但又不能盖到更上面的东西（时区、网格、标注……）。
 */
export function capInsertBefore(layers: Array<Pick<LayerSpecification, "id" | "type">>, capId: string): string | undefined {
  const rest = layers.filter((l) => l.id !== capId);
  let anchor = rest.findIndex((l) => l.type === "background");
  rest.forEach((l, i) => { if (l.type === "hillshade" || l.type === "color-relief") anchor = Math.max(anchor, i); });
  return rest[anchor + 1]?.id;
}

/** 取当前底图 Glacier / Water 图层的纯色：南极是冰盖、北极是海洋；表达式（缩放插值等）取不到就回退。 */
export function capColors(layers: LayerSpecification[]): { south: string; north: string } {
  const plain = (name: string, fallback: string) => {
    const l = layers.find((x) => x.type === "fill" && x.id.toLowerCase() === name);
    const c = l && (l as { paint?: Record<string, unknown> }).paint?.["fill-color"];
    return typeof c === "string" ? c : fallback;
  };
  return { south: plain("glacier", FALLBACK_ICE), north: plain("water", FALLBACK_WATER) };
}
