/**
 * 卫星影像拼接导出——地理元数据（可选开启）。
 *
 * 用户勾选"写入地理元数据"后：
 *  - 每张导出的 JPEG/PNG（单张选区，或 ZIP 里的每个分块）都写入位置与来源信息：
 *      JPEG → EXIF APP1（ImageDescription / Software / Copyright / GPS 中心坐标 /
 *             UserComment 内嵌完整 JSON）
 *      PNG  → iTXt 文本块（Title / Software / Creation Time / Source / Attribution /
 *             GeoBounds / GGIP:Mosaic 完整 JSON）
 *  - 分块导出时，ZIP 里额外附带 mosaic-metadata.json，包含选区和每个分块的
 *    四至点、四角经纬度、中心点、瓦片行列范围、近似地面分辨率与信源版权。
 *
 * 全部是纯函数（只依赖 TextEncoder / Uint8Array，不接触 DOM），方便单元测试。
 * 坐标系为 WGS-84（经纬度十进制度），瓦片为 Web 墨卡托 XYZ（Y 向南递增）。
 */

import { crc32 } from "./zipWriter";
import type { ChunkedMosaicPlan, MosaicPlan } from "./tileMosaic";

export const MOSAIC_METADATA_SCHEMA = "ggip.mosaic.metadata/1";
export const MOSAIC_METADATA_SOFTWARE = "GGIP — Global Geospatial Intelligence Platform";
export const MOSAIC_METADATA_FILE = "mosaic-metadata.json";

export interface GeoPoint { lon: number; lat: number }
export interface GeoBounds { west: number; south: number; east: number; north: number }
export interface GeoCorners {
  northwest: GeoPoint;
  northeast: GeoPoint;
  southeast: GeoPoint;
  southwest: GeoPoint;
}

export interface MosaicMetadataSource {
  id: string;
  /** 当前界面语言的信源名称（写入 JSON / PNG） */
  label: string;
  /** 英文信源名称（EXIF 的 ASCII 文本字段用，避免中文被替换掉） */
  englishLabel: string;
  attribution: string;
  waybackRelease?: number | null;
}

export interface MosaicChunkGeoMetadata {
  /** 在 chunks 数组中的序号（从 0 开始） */
  index: number;
  /** ZIP/单张导出里的文件名（调用方传入命名函数） */
  fileName: string;
  chunkRow: number;
  chunkCol: number;
  widthPx: number;
  heightPx: number;
  zoom: number;
  tileRange: { colStart: number; colEnd: number; rowStart: number; rowEnd: number };
  /** 该分块图像四边对应的地理范围（WGS-84 十进制度） */
  bounds: GeoBounds;
  /** 四角经纬度（西北、东北、东南、西南） */
  corners: GeoCorners;
  center: GeoPoint;
  /** 中心纬度处每像素近似地面距离（米） */
  groundResolutionMetersPerPixel: number;
}

export interface MosaicExportMetadata {
  schema: typeof MOSAIC_METADATA_SCHEMA;
  software: string;
  generatedAt: string;
  source: MosaicMetadataSource;
  format: "jpeg" | "png";
  shape: "rect" | "polygon";
  zoom: number;
  requestedZoom: number;
  tileSize: number;
  tileCount: number;
  selectionBounds: GeoBounds;
  selectionCorners: GeoCorners;
  /** 多边形选区顶点 [lon, lat]...；矩形选区为 null */
  selectionPolygon: number[][] | null;
  chunked: boolean;
  chunkRows: number;
  chunkCols: number;
  widthPx: number;
  heightPx: number;
  chunks: MosaicChunkGeoMetadata[];
}

const round8 = (n: number) => Math.round(n * 1e8) / 1e8;

/** 某缩放级别的全局像素坐标（x 向右、y 向下，0..256*2^z）→ 经纬度。 */
export function globalPixelToLonLat(px: number, py: number, zoom: number, tileSize = 256): GeoPoint {
  const world = tileSize * 2 ** zoom;
  const lon = (px / world) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * py) / world;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lon: round8(lon), lat: round8(lat) };
}

/** 由范围生成四角点。 */
export function boundsToCorners(b: GeoBounds): GeoCorners {
  return {
    northwest: { lon: b.west, lat: b.north },
    northeast: { lon: b.east, lat: b.north },
    southeast: { lon: b.east, lat: b.south },
    southwest: { lon: b.west, lat: b.south },
  };
}

/** 计算一个分块（裁切后画布）四边对应的地理范围。 */
export function chunkGeoBounds(chunk: MosaicPlan, tileSize = 256): GeoBounds {
  const z = chunk.zoom;
  const left = chunk.colStart * tileSize + chunk.cropX;
  const top = chunk.rowStart * tileSize + chunk.cropY;
  const right = left + chunk.cropWidth;
  const bottom = top + chunk.cropHeight;
  const nw = globalPixelToLonLat(left, top, z, tileSize);
  const se = globalPixelToLonLat(right, bottom, z, tileSize);
  return { west: nw.lon, north: nw.lat, east: se.lon, south: se.lat };
}

/** 中心纬度处每像素近似地面距离（米），Web 墨卡托 256px 瓦片标准公式。 */
export function groundResolutionMetersPerPixel(lat: number, zoom: number): number {
  return round8((156543.03392804097 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom);
}

export function buildChunkGeoMetadata(
  chunk: ChunkedMosaicPlan,
  index: number,
  fileName: string,
  tileSize = 256,
): MosaicChunkGeoMetadata {
  const bounds = chunkGeoBounds(chunk, tileSize);
  const left = chunk.colStart * tileSize + chunk.cropX;
  const top = chunk.rowStart * tileSize + chunk.cropY;
  const center = globalPixelToLonLat(left + chunk.cropWidth / 2, top + chunk.cropHeight / 2, chunk.zoom, tileSize);
  return {
    index,
    fileName,
    chunkRow: chunk.chunkRow,
    chunkCol: chunk.chunkCol,
    widthPx: chunk.cropWidth,
    heightPx: chunk.cropHeight,
    zoom: chunk.zoom,
    tileRange: {
      colStart: chunk.colStart,
      colEnd: chunk.colStart + chunk.cols - 1,
      rowStart: chunk.rowStart,
      rowEnd: chunk.rowStart + chunk.rows - 1,
    },
    bounds,
    corners: boundsToCorners(bounds),
    center,
    groundResolutionMetersPerPixel: groundResolutionMetersPerPixel(center.lat, chunk.zoom),
  };
}

export function buildMosaicExportMetadata(input: {
  source: MosaicMetadataSource;
  plan: MosaicPlan;
  chunks: ChunkedMosaicPlan[];
  fileNameFor: (chunk: ChunkedMosaicPlan) => string;
  format: "jpeg" | "png";
  shape: "rect" | "polygon";
  polygon: number[][] | null;
  requestedZoom: number;
  generatedAt: string;
  tileSize?: number;
  chunkRows: number;
  chunkCols: number;
}): MosaicExportMetadata {
  const tileSize = input.tileSize ?? 256;
  const selectionBounds = chunkGeoBounds(input.plan, tileSize);
  return {
    schema: MOSAIC_METADATA_SCHEMA,
    software: MOSAIC_METADATA_SOFTWARE,
    generatedAt: input.generatedAt,
    source: input.source,
    format: input.format,
    shape: input.shape,
    zoom: input.plan.zoom,
    requestedZoom: input.requestedZoom,
    tileSize,
    tileCount: input.plan.tileCount,
    selectionBounds,
    selectionCorners: boundsToCorners(selectionBounds),
    selectionPolygon: input.polygon ? input.polygon.map(([lon, lat]) => [lon, lat]) : null,
    chunked: input.chunks.length > 1,
    chunkRows: input.chunkRows,
    chunkCols: input.chunkCols,
    widthPx: input.plan.cropWidth,
    heightPx: input.plan.cropHeight,
    chunks: input.chunks.map((c, i) => buildChunkGeoMetadata(c, i, input.fileNameFor(c), tileSize)),
  };
}

// ── 文本工具 ─────────────────────────────────────────────────────────────────

const fmtCoord = (n: number, digits = 6): string => n.toFixed(digits);

function boundsLine(b: GeoBounds): string {
  return `W=${fmtCoord(b.west)} S=${fmtCoord(b.south)} E=${fmtCoord(b.east)} N=${fmtCoord(b.north)}`;
}

/** JSON 里所有非 ASCII 字符转成 \uXXXX，得到纯 ASCII 文本（EXIF ASCII 字段安全）。 */
export function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** EXIF 的 ASCII 文本字段不能存非 ASCII 字符：© 换成 (c)，其余不可打印字符替换掉。 */
function exifAscii(s: string): string {
  return s.replace(/\u00a9/g, "(c)").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim();
}

// ── PNG：iTXt 文本块注入 ─────────────────────────────────────────────────────

export interface PngTextEntry {
  keyword: string;
  text: string;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function u32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/** 构造一个未压缩的 iTXt 块（UTF-8 文本，无语言标签/翻译关键字）。 */
export function buildItxtChunk(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder();
  const kw = enc.encode(keyword);
  // keyword \0 compressionFlag=0 compressionMethod=0 languageTag(空)\0 translatedKeyword(空)\0 text
  const data = concatBytes([kw, new Uint8Array([0, 0, 0, 0, 0]), enc.encode(text)]);
  const type = enc.encode("iTXt");
  const body = concatBytes([type, data]);
  return concatBytes([u32be(data.length), body, u32be(crc32(body))]);
}

/** 在 PNG 的 IHDR 之后插入一批 iTXt 文本块；输入不是 PNG 时原样返回。 */
export function injectPngTextChunks(png: Uint8Array, entries: PngTextEntry[]): Uint8Array {
  if (png.length < 33) return png;
  for (let i = 0; i < 8; i++) if (png[i] !== PNG_SIG[i]) return png;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const ihdrLen = view.getUint32(8, false);
  // 8 字节签名 + 4 长度 + 4 类型 "IHDR" + 数据 + 4 CRC
  const insertAt = 8 + 4 + 4 + ihdrLen + 4;
  if (insertAt > png.length || String.fromCharCode(png[12], png[13], png[14], png[15]) !== "IHDR") return png;
  const extra = concatBytes(entries.map((e) => buildItxtChunk(e.keyword, e.text)));
  return concatBytes([png.subarray(0, insertAt), extra, png.subarray(insertAt)]);
}

export function buildPngTextEntries(chunk: MosaicChunkGeoMetadata, exportMeta: Pick<MosaicExportMetadata, "source" | "generatedAt">): PngTextEntry[] {
  const src = exportMeta.source;
  const sourceText = `${src.englishLabel} (${src.id})${src.waybackRelease != null ? ` · release ${src.waybackRelease}` : ""}`;
  const label = src.label && src.label !== src.englishLabel ? `${src.label} / ${src.englishLabel}` : src.englishLabel;
  return [
    { keyword: "Title", text: `GGIP Mosaic · ${label} · Z${chunk.zoom} · chunk r${chunk.chunkRow} c${chunk.chunkCol}` },
    { keyword: "Software", text: MOSAIC_METADATA_SOFTWARE },
    { keyword: "Creation Time", text: exportMeta.generatedAt },
    { keyword: "Source", text: sourceText },
    { keyword: "Attribution", text: src.attribution },
    { keyword: "GeoBounds", text: `WGS84 bounds (west,south,east,north): ${boundsLine(chunk.bounds)}` },
    { keyword: "GeoCenter", text: `WGS84 center: lat=${fmtCoord(chunk.center.lat)} lon=${fmtCoord(chunk.center.lon)}` },
    { keyword: "GGIP:Mosaic", text: JSON.stringify(chunk) },
  ];
}

// ── JPEG：EXIF APP1 注入 ─────────────────────────────────────────────────────

function u16le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff]);
}
function u32le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

const IFD_ASCII = 2;
const IFD_BYTE = 1;
const IFD_UNDEFINED = 7;
const IFD_LONG = 4;
const IFD_RATIONAL = 5;

interface ExifEntry {
  tag: number;
  type: number;
  count: number;
  /** 数据字节（≤4 字节时内联，否则放额外数据区）或 LONG 指针值（inlineLong） */
  bytes?: Uint8Array;
  inlineLong?: number;
}

function asciiValue(s: string): Uint8Array {
  const enc = new TextEncoder();
  const body = enc.encode(s);
  return concatBytes([body, new Uint8Array([0])]);
}

function rationalDms(value: number): Uint8Array {
  const abs = Math.abs(value);
  let d = Math.floor(abs);
  let mf = (abs - d) * 60;
  let m = Math.floor(mf);
  let sec = Math.round((mf - m) * 60 * 10000);
  if (sec >= 600000) { sec = 0; m += 1; }
  if (m >= 60) { m = 0; d += 1; }
  const parts: number[] = [d, 1, m, 1, sec, 10000];
  const out = new Uint8Array(24);
  parts.forEach((v, i) => out.set(u32le(v >>> 0), i * 4));
  return out;
}

function buildIfdSection(entries: ExifEntry[], tableOffsets: Map<ExifEntry, { offset: number }>, extra: Uint8Array[], extraPosRef: { pos: number }): Uint8Array {
  const parts: Uint8Array[] = [u16le(entries.length)];
  for (const e of entries) {
    const inlineCandidate = e.inlineLong !== undefined || (e.bytes && e.bytes.length <= 4);
    if (inlineCandidate) {
      const val = new Uint8Array(4);
      if (e.inlineLong !== undefined) val.set(u32le(e.inlineLong >>> 0));
      else val.set(e.bytes!.subarray(0, 4));
      parts.push(u16le(e.tag), u16le(e.type), u32le(e.count), val);
    } else {
      // 额外数据区先对齐到偶数偏移（TIFF 推荐字对齐）
      if (extraPosRef.pos % 2 !== 0) { extra.push(new Uint8Array([0])); extraPosRef.pos += 1; }
      const offset = extraPosRef.pos;
      tableOffsets.set(e, { offset });
      extra.push(e.bytes!);
      extraPosRef.pos += e.bytes!.length;
      parts.push(u16le(e.tag), u16le(e.type), u32le(e.count), u32le(offset));
    }
  }
  parts.push(u32le(0)); // next IFD offset
  return concatBytes(parts);
}

function assembleTiff(ifd0: ExifEntry[], exif: ExifEntry[], gps: ExifEntry[], extraStart: number): Uint8Array {
  const extra: Uint8Array[] = [];
  const posRef = { pos: extraStart };
  const tableOffsets = new Map<ExifEntry, { offset: number }>();
  const s0 = buildIfdSection(ifd0, tableOffsets, extra, posRef);
  const s1 = buildIfdSection(exif, tableOffsets, extra, posRef);
  const s2 = buildIfdSection(gps, tableOffsets, extra, posRef);
  const header = concatBytes([new TextEncoder().encode("II"), u16le(42), u32le(8)]);
  return concatBytes([header, s0, s1, s2, ...extra]);
}

/** 构造带版权/来源的 EXIF TIFF（完整版，供 APP1 使用）。 */
export function buildExifTiffForChunk(chunk: MosaicChunkGeoMetadata, exportMeta: Pick<MosaicExportMetadata, "source" | "generatedAt">): Uint8Array {
  const iso = exportMeta.generatedAt.slice(0, 19).replace("T", " ").replace(/-/g, ":");
  const src = exportMeta.source;
  const englishSource = `${src.englishLabel} (${src.id})${src.waybackRelease != null ? ` release ${src.waybackRelease}` : ""}`;
  const desc = exifAscii(
    `GGIP satellite mosaic r${chunk.chunkRow} c${chunk.chunkCol} Z${chunk.zoom} | ${englishSource} | BBox(WGS84) ${boundsLine(chunk.bounds)} | Center lat ${fmtCoord(chunk.center.lat)} lon ${fmtCoord(chunk.center.lon)} | ${src.attribution}`,
  );
  const copyright = exifAscii(src.attribution);
  const jsonAscii = asciiJson({ ...chunk, source: { id: src.id, englishLabel: src.englishLabel, attribution: src.attribution, waybackRelease: src.waybackRelease ?? null }, generatedAt: exportMeta.generatedAt });
  const userComment = concatBytes([new TextEncoder().encode("ASCII\0\0\0"), new TextEncoder().encode(jsonAscii)]);
  const gpsDate = iso.slice(0, 10);
  const latRef = chunk.center.lat >= 0 ? "N" : "S";
  const lonRef = chunk.center.lon >= 0 ? "E" : "W";

  const ifd0Base: ExifEntry[] = [
    { tag: 0x010e, type: IFD_ASCII, count: desc.length + 1, bytes: asciiValue(desc) },
    { tag: 0x0131, type: IFD_ASCII, count: exifAscii(MOSAIC_METADATA_SOFTWARE).length + 1, bytes: asciiValue(exifAscii(MOSAIC_METADATA_SOFTWARE)) },
    { tag: 0x0132, type: IFD_ASCII, count: iso.length + 1, bytes: asciiValue(iso) },
    { tag: 0x8298, type: IFD_ASCII, count: copyright.length + 1, bytes: asciiValue(copyright) },
    { tag: 0x8769, type: IFD_LONG, count: 1, inlineLong: 0 },
    { tag: 0x8825, type: IFD_LONG, count: 1, inlineLong: 0 },
  ];
  const exifEntries: ExifEntry[] = [
    { tag: 0x9003, type: IFD_ASCII, count: iso.length + 1, bytes: asciiValue(iso) },
    { tag: 0x9286, type: IFD_UNDEFINED, count: userComment.length, bytes: userComment },
  ];
  const gpsEntries: ExifEntry[] = [
    { tag: 0x0000, type: IFD_BYTE, count: 4, bytes: new Uint8Array([2, 3, 0, 0]) },
    { tag: 0x0001, type: IFD_ASCII, count: 2, bytes: asciiValue(latRef) },
    { tag: 0x0002, type: IFD_RATIONAL, count: 3, bytes: rationalDms(chunk.center.lat) },
    { tag: 0x0003, type: IFD_ASCII, count: 2, bytes: asciiValue(lonRef) },
    { tag: 0x0004, type: IFD_RATIONAL, count: 3, bytes: rationalDms(chunk.center.lon) },
    { tag: 0x0012, type: IFD_ASCII, count: 7, bytes: asciiValue("WGS-84") },
    { tag: 0x001d, type: IFD_ASCII, count: gpsDate.length + 1, bytes: asciiValue(gpsDate) },
  ];
  const ifd0Size = 2 + 12 * ifd0Base.length + 4;
  const exifSize = 2 + 12 * exifEntries.length + 4;
  const gpsSize = 2 + 12 * gpsEntries.length + 4;
  const exifOffset = 8 + ifd0Size;
  const gpsOffset = exifOffset + exifSize;
  ifd0Base[4].inlineLong = exifOffset;
  ifd0Base[5].inlineLong = gpsOffset;
  return assembleTiff(ifd0Base, exifEntries, gpsEntries, gpsOffset + gpsSize);
}

/** 构造 APP1 Exif 段（含 FF E1 标记与长度）。 */
export function buildJpegExifSegment(chunk: MosaicChunkGeoMetadata, exportMeta: Pick<MosaicExportMetadata, "source" | "generatedAt">): Uint8Array {
  const tiff = buildExifTiffForChunk(chunk, exportMeta);
  const payload = concatBytes([new TextEncoder().encode("Exif\0\0"), tiff]);
  const len = payload.length + 2;
  if (len > 0xffff) throw new Error("EXIF segment too large");
  return concatBytes([new Uint8Array([0xff, 0xe1]), new Uint8Array([(len >>> 8) & 0xff, len & 0xff]), payload]);
}

/** 在 JPEG 的 SOI（FFD8）之后插入 EXIF APP1 段；输入不是 JPEG 时原样返回。 */
export function injectJpegExif(jpeg: Uint8Array, chunk: MosaicChunkGeoMetadata, exportMeta: Pick<MosaicExportMetadata, "source" | "generatedAt">): Uint8Array {
  if (jpeg.length < 2 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const seg = buildJpegExifSegment(chunk, exportMeta);
  return concatBytes([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
}

// ── 统一入口 ─────────────────────────────────────────────────────────────────

export function embedMetadataInImageBytes(
  bytes: Uint8Array,
  format: "jpeg" | "png",
  chunk: MosaicChunkGeoMetadata,
  exportMeta: Pick<MosaicExportMetadata, "source" | "generatedAt">,
): Uint8Array {
  if (format === "png") return injectPngTextChunks(bytes, buildPngTextEntries(chunk, exportMeta));
  return injectJpegExif(bytes, chunk, exportMeta);
}

/** 把元数据写入已经编码好的图片 Blob，返回同 MIME 类型的新 Blob。 */
export async function embedMetadataInBlob(
  blob: Blob,
  format: "jpeg" | "png",
  chunk: MosaicChunkGeoMetadata,
  exportMeta: Pick<MosaicExportMetadata, "source" | "generatedAt">,
): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const out = embedMetadataInImageBytes(bytes, format, chunk, exportMeta);
  if (out === bytes) return blob;
  const copy = new Uint8Array(out); // 独立 ArrayBuffer，避免 Blob 引用到共享 buffer
  return new Blob([copy], { type: format === "png" ? "image/png" : "image/jpeg" });
}
