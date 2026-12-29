/**
 * 高分辨率卫星影像拼接——纯计算部分：经纬度选区 → 瓦片网格坐标 → 精确裁切范围，
 * 以及瓦片抓取/画布拼接/裁切/编码的执行逻辑。
 *
 * 设计要点：不在选区周围"就近取整到整片瓦片"就完事——那样导出的图像会比用户
 * 实际拖出的选区大一圈（多出半片瓦片的边距）。这里的做法是：按完整瓦片网格
 * 拼出一张"偏大"的画布，再按选区在这张画布里的精确像素位置二次裁切，
 * 保证导出图像严格对应用户框选的范围。
 */

import { fill, textOf } from "../i18n/catalog";
import { currentLanguage } from "../i18n/store";
import { P6D_MOSAIC_TEXT } from "../i18n/catalogs/p6dMosaic";
import { MOSAIC_SOURCE_NOTE, MOSAIC_SOURCE_TEXT, SATELLITE_MOSAIC_TEXT } from "../i18n/catalogs/satelliteMosaicUi";

const TILE_SIZE = 256;

const tx = (id: string, v?: Record<string, string | number>): string => {
  const s = textOf(currentLanguage(), P6D_MOSAIC_TEXT[id], "p6dMosaic", id);
  return v ? fill(s, v) : s;
};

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

/**
 * 单个文件/单张画布的安全尺寸上限——8192 是跨主流浏览器都安全支持的画布尺寸。
 * 选区在某信源最大缩放级别下需要的画布超过这个尺寸时，不再是"拒绝导出"，
 * 而是自动按瓦片网格切成多块（每块仍 ≤ 该尺寸），多块时打包成一个 ZIP。
 */
export const CHUNK_DIM = 8192;

/** 单次导出允许抓取的瓦片总数上限——防止选区过大时任务多到实质上跑不完。 */
export const MAX_TILE_COUNT = 50_000;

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

/** 选区瓦片总数是否超过单次导出的安全上限（与"要不要分块"是两回事——见 splitPlanIntoChunks）。 */
export function planExceedsLimit(plan: MosaicPlan, maxTileCount = MAX_TILE_COUNT): boolean {
  return plan.tileCount > maxTileCount;
}

export interface ChunkedMosaicPlan extends MosaicPlan {
  chunkRow: number;
  chunkCol: number;
}

/**
 * 把一个（可能超过单文件安全尺寸的）选区计划，按瓦片网格切成多块，每块
 * 都是一个独立、完整的 MosaicPlan（尺寸 ≤ chunkDim），可以直接复用
 * stitchMosaic/cropMosaicCanvas 逐块处理——不需要为"分块"这件事单独写一套
 * 拼接逻辑。切分只发生在整片瓦片的边界上（同一片瓦片不会被两个分块重复
 * 抓取），只有落在整个选区四条外边缘的分块才需要按原始选区做像素级裁切，
 * 内部分块彼此之间正好是整片瓦片拼接，天然无缝。
 *
 * chunks.length === 1 时其内容与直接对整个 plan 走单块导出完全等价
 * （crop 范围与原 plan 一致），调用方可以据此决定是否需要打包 ZIP。
 */
export function splitPlanIntoChunks(plan: MosaicPlan, chunkDim: number, tileSize = TILE_SIZE): ChunkedMosaicPlan[] {
  const tilesPerChunk = Math.max(1, Math.floor(chunkDim / tileSize));
  const chunkColsN = Math.ceil(plan.cols / tilesPerChunk);
  const chunkRowsN = Math.ceil(plan.rows / tilesPerChunk);
  const chunks: ChunkedMosaicPlan[] = [];

  for (let cr = 0; cr < chunkRowsN; cr++) {
    for (let cc = 0; cc < chunkColsN; cc++) {
      const tileColStart = plan.colStart + cc * tilesPerChunk;
      const tileRowStart = plan.rowStart + cr * tilesPerChunk;
      const cols = Math.min(tilesPerChunk, plan.colStart + plan.cols - tileColStart);
      const rows = Math.min(tilesPerChunk, plan.rowStart + plan.rows - tileRowStart);
      const fullWidthPx = cols * tileSize;
      const fullHeightPx = rows * tileSize;

      const cropX = cc === 0 ? plan.cropX : 0;
      const cropRight = cc === chunkColsN - 1 ? plan.fullWidthPx - (plan.cropX + plan.cropWidth) : 0;
      const cropY = cr === 0 ? plan.cropY : 0;
      const cropBottom = cr === chunkRowsN - 1 ? plan.fullHeightPx - (plan.cropY + plan.cropHeight) : 0;

      chunks.push({
        zoom: plan.zoom,
        colStart: tileColStart, rowStart: tileRowStart, cols, rows,
        tileCount: cols * rows,
        fullWidthPx, fullHeightPx,
        cropX, cropY,
        cropWidth: Math.max(1, fullWidthPx - cropX - cropRight),
        cropHeight: Math.max(1, fullHeightPx - cropY - cropBottom),
        chunkRow: cr, chunkCol: cc,
      });
    }
  }
  return chunks;
}

/**
 * 某个分块在"整个选区裁切后坐标系"里的像素偏移（左上角）。用于把各分块
 * 按正确位置摆进一张缩略总览图，或者生成 HTML 拼图查看器时确定网格顺序。
 * 因为裁切只发生在四条外边缘，同一列的所有分块宽度相同、同一行的所有
 * 分块高度相同（与具体是哪一行/列无关），所以这个偏移量只由分块自己的
 * colStart/rowStart 与裁切量决定，不需要遍历其它分块。
 */
export function computeChunkOffset(
  plan: MosaicPlan, chunk: ChunkedMosaicPlan, tileSize = TILE_SIZE,
): { x: number; y: number } {
  return {
    x: (chunk.colStart - plan.colStart) * tileSize + chunk.cropX - plan.cropX,
    y: (chunk.rowStart - plan.rowStart) * tileSize + chunk.cropY - plan.cropY,
  };
}

/**
 * 任意经纬度点在"整个选区裁切后坐标系"里的像素位置（0,0 = 最终导出图像的
 * 左上角）。多边形圈选模式下，用它把顶点经纬度换算成像素坐标，再逐分块减去
 * `computeChunkOffset` 得到该分块局部坐标系里的顶点位置，用于按形状裁切
 * （矩形选区不需要这一步——矩形本身就是裁切范围，形状与裁切框完全重合）。
 */
export function projectLonLatToSelectionPixel(
  plan: MosaicPlan, lon: number, lat: number, tileSize = TILE_SIZE,
): { x: number; y: number } {
  const xFrac = lonToTileX(lon, plan.zoom);
  const yFrac = latToTileY(clampLat(lat), plan.zoom);
  return {
    x: (xFrac - plan.colStart) * tileSize - plan.cropX,
    y: (yFrac - plan.rowStart) * tileSize - plan.cropY,
  };
}

// ── 信源定义 ─────────────────────────────────────────────────────────────────

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface MosaicSource {
  id: string;
  label: string;
  /** 英文信源名称（与界面语言无关，写入 EXIF 等 ASCII 元数据用）。 */
  englishLabel: string;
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
    englishLabel: "Esri Satellite Imagery",
    maxzoom: 19,
    tileSize: TILE_SIZE,
    resNote: "全球 · 多日期镶嵌 · 各地原始分辨率不同，自动降至可用级别，免密钥",
    attribution: "© Esri",
    buildUrl: (z, x, y) =>
      `${API}/map/mosaic-tile/esri/${z}/${x}/${y}`,
  },
  {
    id: "esri-wayback",
    label: "Esri 历史影像（Wayback）",
    englishLabel: "Esri Historical Imagery (Wayback)",
    maxzoom: 19,
    tileSize: TILE_SIZE,
    resNote: "全球 · 历史发布批次 · 部分区域可达亚米级，免密钥；可独立选择发布批次，不改变底图",
    attribution: "Esri, Maxar, Earthstar Geographics (Wayback)",
    buildUrl: (z, x, y, waybackRelease) =>
      `${API}/map/mosaic-tile/wayback/${z}/${x}/${y}?release=${waybackRelease ?? WAYBACK_FALLBACK_RELEASE}`,
  },
  {
    id: "bing-satellite",
    label: "Bing 卫星影像",
    englishLabel: "Bing Satellite Imagery",
    maxzoom: 19,
    tileSize: TILE_SIZE,
    resNote: "全球 · 多日期镶嵌 · 需在「密钥」面板配置 Bing Maps 密钥",
    attribution: "© Microsoft / Bing Maps",
    buildUrl: (z, x, y) => `${API}/map/tile/bing/${z}/${x}/${y}.jpg`,
  },
  {
    id: "eox-s2cloudless",
    label: "Sentinel-2 无云合成",
    englishLabel: "Sentinel-2 Cloudless Composite",
    maxzoom: 15,
    tileSize: TILE_SIZE,
    resNote: "全球 · 年度合成 · 赤道约 4.8m/像素（非高清，免密钥全球兜底）",
    attribution: "© EOX IT Services GmbH · Sentinel-2 cloudless",
    buildUrl: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/${z}/${y}/${x}.jpg`,
  },
  {
    id: "gsi-photo",
    label: "日本 GSI 航空写真",
    englishLabel: "GSI Japan Aerial Photographs",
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

export function localizedMosaicSource(source: MosaicSource, lang = currentLanguage()): MosaicSource {
  return {
    ...source,
    label: textOf(lang, MOSAIC_SOURCE_TEXT[source.id], "satelliteMosaic", source.id, source.label),
    resNote: textOf(lang, MOSAIC_SOURCE_NOTE[source.id], "satelliteMosaic", source.id, source.resNote),
  };
}

/**
 * 分块导出时，除了各分块的独立图像文件，额外生成一个静态 HTML 查看器一并
 * 打包进 ZIP——双击用浏览器打开就能看到无缝拼接的完整高分辨率大图（浏览器
 * 原生缩放/拖动平移查看细节），不需要用户自己在图像软件里手动对齐拼接。
 * 用 CSS Grid 按各分块的精确像素尺寸摆位：因为裁切只发生在四条外边缘，
 * 同一列所有分块宽度相同、同一行所有分块高度相同，网格轨道尺寸可以只从
 * 任意一行/一列的分块取值，天然无缝、不需要在浏览器里做任何缩放换算。
 *
 * 查看器里的可见文案由调用方通过 text 传入（组件在渲染期取三语）；本文件不
 * 引用 i18n，只保留一份中文默认值给无语言的调用方与既有测试。
 */

/** HTML 查看器里的可见文案（三语由调用方按当前语言传入）。 */
export interface MosaicViewerText {
  /** <html lang>，用于独立页面的字体与断行 */
  lang?: string;
  /** 页面标题 */
  title: string;
  /** 顶部信息条：信源、缩放、分块数 */
  heading: (ctx: { sourceLabel: string; zoom: number; chunkCount: number }) => string;
  /** 分块图片的 alt，行列号从 1 开始 */
  chunkAlt: (row: number, col: number) => string;
}

export function defaultMosaicViewerText(lang = currentLanguage()): MosaicViewerText {
  const t = (id: string, v?: Record<string, string | number>): string => {
    const s = textOf(lang, SATELLITE_MOSAIC_TEXT[id], "satelliteMosaic", id);
    return v ? fill(s, v) : s;
  };
  return {
    lang,
    title: t("viewerTitle"),
    heading: ({ sourceLabel, zoom, chunkCount }) => t("viewerHeading", { source: sourceLabel, zoom, count: chunkCount }),
    chunkAlt: (row, col) => t("viewerChunkAlt", { row, col }),
  };
}

export function buildMosaicViewerHtml(opts: {
  chunks: ChunkedMosaicPlan[];
  sourceLabel: string;
  zoom: number;
  fileNameFor: (chunk: ChunkedMosaicPlan) => string;
  /** 可选本地化文案；不传时用中文默认（本文件不引用 i18n，纯数据默认值）。 */
  text?: MosaicViewerText;
}): string {
  const { chunks, sourceLabel, zoom, fileNameFor } = opts;
  const text: MosaicViewerText = opts.text ?? defaultMosaicViewerText();
  const lang = text.lang ?? currentLanguage();
  const chunkColsN = Math.max(...chunks.map((c) => c.chunkCol)) + 1;
  const chunkRowsN = Math.max(...chunks.map((c) => c.chunkRow)) + 1;
  const colWidths: number[] = [];
  const rowHeights: number[] = [];
  for (let cc = 0; cc < chunkColsN; cc++) colWidths[cc] = chunks.find((c) => c.chunkCol === cc)!.cropWidth;
  for (let cr = 0; cr < chunkRowsN; cr++) rowHeights[cr] = chunks.find((c) => c.chunkRow === cr)!.cropHeight;

  const sorted = [...chunks].sort((a, b) => a.chunkRow - b.chunkRow || a.chunkCol - b.chunkCol);
  const imgs = sorted.map((c) => `    <img src="${fileNameFor(c)}" alt="${text.chunkAlt(c.chunkRow + 1, c.chunkCol + 1)}">`).join("\n");

  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<title>${text.title}</title>
<style>
  body { margin: 0; background: #111; color: #ccc; font: 12px "Segoe UI", sans-serif; }
  .info { padding: 8px 14px; background: #000; border-bottom: 1px solid #333; position: sticky; top: 0; }
  .grid {
    display: grid;
    grid-template-columns: ${colWidths.map((w) => `${w}px`).join(" ")};
    grid-template-rows: ${rowHeights.map((h) => `${h}px`).join(" ")};
  }
  .grid img { display: block; width: 100%; height: 100%; }
</style></head>
<body>
  <div class="info">${text.heading({ sourceLabel, zoom, chunkCount: chunks.length })}</div>
  <div class="grid">
${imgs}
  </div>
</body></html>
`;
}

// ── 抓取 / 拼接 / 裁切 / 编码（依赖浏览器 DOM，纯计算函数之外的部分）────────────

function wrapCol(col: number, zoom: number): number {
  const n = 2 ** zoom;
  return ((col % n) + n) % n;
}

export class MissingMosaicTileError extends Error {
  constructor() { super(tx("missingTile")); this.name = 'MissingMosaicTileError'; }
}
async function loadTileImage(url: string, signal: AbortSignal, retries = 2): Promise<HTMLImageElement | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const c = new AbortController(), abort = () => c.abort();
    signal.addEventListener('abort', abort, { once: true }); const timer = setTimeout(abort, 20000);
    let objectUrl: string | null = null;
    try {
      const response = await fetch(url, { signal: c.signal });
      if (response.status === 404 || response.status === 204) throw new MissingMosaicTileError();
      if (!response.ok) throw Error(tx("tileHttp", { status: response.status }));
      objectUrl = URL.createObjectURL(await response.blob());
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const cancelled = () => { el.src = ''; reject(new DOMException('aborted', 'AbortError')); };
        c.signal.addEventListener('abort', cancelled, { once: true });
        el.onload = () => { c.signal.removeEventListener('abort', cancelled); resolve(el); };
        el.onerror = () => { c.signal.removeEventListener('abort', cancelled); reject(Error(tx("tileDecode"))); };
        if (c.signal.aborted) { cancelled(); return; }
        el.src = objectUrl!;
      });
      return img;
    } catch (error) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      if (error instanceof MissingMosaicTileError) throw error;
      if (attempt < retries) await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
    } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); if (objectUrl) URL.revokeObjectURL(objectUrl); }
  }
  return null;
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  let idx = 0, stopped = false;
  async function next(): Promise<void> {
    while (idx < items.length) {
      if (signal.aborted || stopped) return;
      const item = items[idx++];
      try { await worker(item); } catch (error) { stopped = true; throw error; }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) || 1 }, next));
  const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failure) throw failure.reason;
}

export function canvasToBlob(canvas: HTMLCanvasElement, format: "png" | "jpeg", quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error(tx("canvasBlocked")))),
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
  if (!img) {
    const hint = source.id === "esri-wayback" ? tx("waybackHint") : source.id === "bing-satellite" ? tx("bingHint") : "";
    return { ok: false, reason: tx("tileRequestFailed", { source: localizedMosaicSource(source).label, hint }) };
  }
  const canvas = document.createElement("canvas");
  canvas.width = source.tileSize;
  canvas.height = source.tileSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, reason: tx("canvasUnsupported") };
  ctx.drawImage(img, 0, 0);
  try {
    await canvasToBlob(canvas, "png");
  } catch {
    return { ok: false, reason: tx("canvasExportForbidden") };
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
  if (!ctx) throw new Error(tx("canvasUnsupported"));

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
        throw new Error(tx("tilesMissingInSelection", { zoom: plan.zoom }));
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
  if (!ctx) throw new Error(tx("canvasUnsupported"));
  ctx.drawImage(full, -plan.cropX, -plan.cropY);
  return out;
}

/**
 * 按多边形形状裁切画布（就地修改）——只有多边形圈选模式才需要，矩形选区
 * 本身就是裁切范围，不必再套一层形状裁切。`localPolygonPx` 必须是已经换算
 * 到「这张画布自己」局部坐标系的顶点（分块导出时每块各自减去自己的
 * `computeChunkOffset`）。用 `destination-in` 合成模式实现：多边形之外的
 * 像素被清空。PNG 格式下清空即透明；JPEG 没有 alpha 通道，浏览器编码时会把
 * 透明区域按其内部实现填充为纯色底（通常是黑色），这是浏览器行为不是本函数
 * 决定的，调用方需要在 UI 上提示这一点。
 */
export function maskCanvasToPolygon(canvas: HTMLCanvasElement, localPolygonPx: { x: number; y: number }[]): void {
  if (localPolygonPx.length < 3) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.beginPath();
  ctx.moveTo(localPolygonPx[0].x, localPolygonPx[0].y);
  for (let i = 1; i < localPolygonPx.length; i++) ctx.lineTo(localPolygonPx[i].x, localPolygonPx[i].y);
  ctx.closePath();
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.restore();
}
