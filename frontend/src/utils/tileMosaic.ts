/**
 * 高分辨率卫星影像拼接——纯计算部分：经纬度选区 → 瓦片网格坐标 → 精确裁切范围，
 * 以及瓦片抓取/画布拼接/裁切/编码的执行逻辑。
 *
 * 设计要点：不在选区周围"就近取整到整片瓦片"就完事——那样导出的图像会比用户
 * 实际拖出的选区大一圈（多出半片瓦片的边距）。这里的做法是：按完整瓦片网格
 * 拼出一张"偏大"的画布，再按选区在这张画布里的精确像素位置二次裁切，
 * 保证导出图像严格对应用户框选的范围。
 */

const TILE_SIZE = 256;

export interface MosaicBBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** 经度 → 该缩放级别下的小数瓦片列坐标（Web墨卡托）。 */
export function lonToTileX(lon: number, z: number): number {
  return ((lon + 180) / 360) * 2 ** z;
}

/** 纬度 → 该缩放级别下的小数瓦片行坐标（Web墨卡托）。 */
export function latToTileY(lat: number, z: number): number {
  const latRad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * 2 ** z;
}

const MERCATOR_LAT_LIMIT = 85.05112878;
function clampLat(lat: number): number {
  return Math.max(-MERCATOR_LAT_LIMIT, Math.min(MERCATOR_LAT_LIMIT, lat));
}

export interface MosaicPlan {
  zoom: number;
  colStart: number;
  rowStart: number;
  cols: number;
  rows: number;
  tileCount: number;
  /** 按完整瓦片网格拼出的画布尺寸（裁切前）。 */
  fullWidthPx: number;
  fullHeightPx: number;
  /** 选区在上述画布里的精确像素位置与尺寸（裁切用）。 */
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
}

/** 单边输出像素上限——8192 是跨主流浏览器都安全支持的画布尺寸。 */
export const MAX_OUTPUT_DIM = 8192;

export function computeMosaicPlan(bbox: MosaicBBox, zoom: number, tileSize = TILE_SIZE): MosaicPlan {
  const north = clampLat(Math.max(bbox.south, bbox.north));
  const south = clampLat(Math.min(bbox.south, bbox.north));
  const west = Math.min(bbox.west, bbox.east);
  const east = Math.max(bbox.west, bbox.east);

  const xMinF = lonToTileX(west, zoom);
  const xMaxF = lonToTileX(east, zoom);
  const yMinF = latToTileY(north, zoom); // 纬度越高 → y 越小
  const yMaxF = latToTileY(south, zoom);

  const colStart = Math.floor(xMinF);
  const colEnd = Math.max(colStart + 1, Math.ceil(xMaxF));
  const rowStart = Math.floor(yMinF);
  const rowEnd = Math.max(rowStart + 1, Math.ceil(yMaxF));

  const cols = colEnd - colStart;
  const rows = rowEnd - rowStart;

  return {
    zoom,
    colStart,
    rowStart,
    cols,
    rows,
    tileCount: cols * rows,
    fullWidthPx: cols * tileSize,
    fullHeightPx: rows * tileSize,
    cropX: Math.round((xMinF - colStart) * tileSize),
    cropY: Math.round((yMinF - rowStart) * tileSize),
    cropWidth: Math.max(1, Math.round((xMaxF - xMinF) * tileSize)),
    cropHeight: Math.max(1, Math.round((yMaxF - yMinF) * tileSize)),
  };
}

export function planExceedsLimit(plan: MosaicPlan, maxDim = MAX_OUTPUT_DIM): boolean {
  return plan.fullWidthPx > maxDim || plan.fullHeightPx > maxDim;
}

// ── 信源定义 ─────────────────────────────────────────────────────────────────

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface MosaicSource {
  id: string;
  label: string;
  maxzoom: number;
  tileSize: number;
  resNote: string;
  attribution: string;
  /** waybackRelease 仅 esri-wayback 使用，其余信源忽略该参数。 */
  buildUrl: (z: number, x: number, y: number, waybackRelease?: number | null) => string;
}

export const WAYBACK_FALLBACK_RELEASE = 26334;

export const MOSAIC_SOURCES: MosaicSource[] = [
  {
    id: "esri-satellite",
    label: "Esri 卫星影像",
    maxzoom: 19,
    tileSize: TILE_SIZE,
    resNote: "全球 · 多日期镶嵌 · 赤道约 0.3m/像素，免密钥",
    attribution: "© Esri",
    buildUrl: (z, x, y) =>
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  },
  {
    id: "esri-wayback",
    label: "Esri 历史影像（Wayback）",
    maxzoom: 19,
    tileSize: TILE_SIZE,
    resNote: "全球 · 历史发布批次 · 部分区域可达亚米级，免密钥；沿用底图当前选中的批次",
    attribution: "Esri, Maxar, Earthstar Geographics (Wayback)",
    buildUrl: (z, x, y, waybackRelease) =>
      `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${waybackRelease ?? WAYBACK_FALLBACK_RELEASE}/${z}/${y}/${x}`,
  },
  {
    id: "bing-satellite",
    label: "Bing 卫星影像",
    maxzoom: 19,
    tileSize: TILE_SIZE,
    resNote: "全球 · 多日期镶嵌 · 需在「密钥」面板配置 Bing Maps 密钥",
    attribution: "© Microsoft / Bing Maps",
    buildUrl: (z, x, y) => `${API}/map/tile/bing/${z}/${x}/${y}.jpg`,
  },
  {
    id: "eox-s2cloudless",
    label: "Sentinel-2 无云合成",
    maxzoom: 15,
    tileSize: TILE_SIZE,
    resNote: "全球 · 年度合成 · 赤道约 4.8m/像素（非高清，免密钥全球兜底）",
    attribution: "© EOX IT Services GmbH · Sentinel-2 cloudless",
    buildUrl: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/${z}/${y}/${x}.jpg`,
  },
  {
    id: "gsi-photo",
    label: "日本 GSI 航空写真",
    maxzoom: 18,
    tileSize: TILE_SIZE,
    resNote: "仅日本区域 · 赤道约 0.6m/像素，免密钥",
    attribution: "© 国土地理院 (GSI Japan)",
    buildUrl: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`,
  },
];

export function getMosaicSource(id: string): MosaicSource {
  return MOSAIC_SOURCES.find((s) => s.id === id) ?? MOSAIC_SOURCES[0];
}

// ── 抓取 / 拼接 / 裁切 / 编码（依赖浏览器 DOM，纯计算函数之外的部分）────────────

function wrapCol(col: number, zoom: number): number {
  const n = 2 ** zoom;
  return ((col % n) + n) % n;
}

async function loadTileImage(url: string, signal: AbortSignal, retries = 2): Promise<HTMLImageElement | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("瓦片加载失败"));
        el.src = url;
      });
      return img;
    } catch {
      if (attempt < retries) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  return null;
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  let idx = 0;
  async function next(): Promise<void> {
    while (idx < items.length) {
      if (signal.aborted) return;
      const item = items[idx++];
      await worker(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) || 1 }, next));
}

export function canvasToBlob(canvas: HTMLCanvasElement, format: "png" | "jpeg", quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("导出失败：浏览器跨域安全策略拒绝了该画布"))),
        format === "png" ? "image/png" : "image/jpeg",
        format === "jpeg" ? quality : undefined,
      );
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/** 抓取该信源单张瓦片并试探性导出，提前发现 CORS/密钥问题，避免抓完几百片瓦片才在最后一步失败。 */
export async function probeMosaicSource(
  source: MosaicSource,
  plan: MosaicPlan,
  waybackRelease: number | null | undefined,
  signal: AbortSignal,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const col = wrapCol(plan.colStart + Math.floor(plan.cols / 2), plan.zoom);
  const row = plan.rowStart + Math.floor(plan.rows / 2);
  const url = source.buildUrl(plan.zoom, col, row, waybackRelease);
  const img = await loadTileImage(url, signal, 1);
  if (!img) return { ok: false, reason: "瓦片请求失败——信源不可达，或该信源需要先在「密钥」面板配置密钥" };
  const canvas = document.createElement("canvas");
  canvas.width = source.tileSize;
  canvas.height = source.tileSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, reason: "浏览器不支持画布导出" };
  ctx.drawImage(img, 0, 0);
  try {
    await canvasToBlob(canvas, "png");
  } catch {
    return { ok: false, reason: "该信源的瓦片不允许导出到本地文件（浏览器跨域安全策略），请更换信源" };
  }
  return { ok: true };
}

export interface StitchProgress {
  done: number;
  total: number;
  failed: number;
}

/** 按网格抓取全部瓦片并拼接为一张完整画布（尚未按选区裁切）。 */
export async function stitchMosaic(
  plan: MosaicPlan,
  source: MosaicSource,
  waybackRelease: number | null | undefined,
  onProgress: (p: StitchProgress) => void,
  signal: AbortSignal,
): Promise<{ canvas: HTMLCanvasElement; failed: number }> {
  const canvas = document.createElement("canvas");
  canvas.width = plan.fullWidthPx;
  canvas.height = plan.fullHeightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持画布导出");

  const jobs: { col: number; row: number }[] = [];
  for (let r = 0; r < plan.rows; r++) {
    for (let c = 0; c < plan.cols; c++) jobs.push({ col: plan.colStart + c, row: plan.rowStart + r });
  }

  let done = 0;
  let failed = 0;
  await runPool(
    jobs,
    8,
    async ({ col, row }) => {
      if (signal.aborted) return;
      const x = wrapCol(col, plan.zoom);
      const url = source.buildUrl(plan.zoom, x, row, waybackRelease);
      const img = await loadTileImage(url, signal);
      if (signal.aborted) return;
      const dx = (col - plan.colStart) * source.tileSize;
      const dy = (row - plan.rowStart) * source.tileSize;
      if (img) {
        ctx.drawImage(img, dx, dy, source.tileSize, source.tileSize);
      } else {
        failed++;
        ctx.fillStyle = "#1a1a1a";
        ctx.fillRect(dx, dy, source.tileSize, source.tileSize);
      }
      done++;
      onProgress({ done, total: jobs.length, failed });
    },
    signal,
  );

  if (signal.aborted) throw new DOMException("aborted", "AbortError");
  return { canvas, failed };
}

/** 按 plan 记录的精确像素范围二次裁切，让导出图像严格对应用户框选的地理范围。 */
export function cropMosaicCanvas(full: HTMLCanvasElement, plan: MosaicPlan): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = plan.cropWidth;
  out.height = plan.cropHeight;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持画布导出");
  ctx.drawImage(full, -plan.cropX, -plan.cropY);
  return out;
}
