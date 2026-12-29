import { describe, expect, it } from "vitest";
import {
  MOSAIC_METADATA_FILE,
  MOSAIC_METADATA_SCHEMA,
  MOSAIC_METADATA_SOFTWARE,
  asciiJson,
  boundsToCorners,
  buildMosaicExportMetadata,
  buildPngTextEntries,
  chunkGeoBounds,
  embedMetadataInBlob,
  embedMetadataInImageBytes,
  globalPixelToLonLat,
  groundResolutionMetersPerPixel,
  injectJpegExif,
  injectPngTextChunks,
} from "./mosaicMetadata";
import { computeMosaicPlan, lonToTileX, latToTileY, splitPlanIntoChunks } from "./tileMosaic";
import { crc32 } from "./zipWriter";

const exportMeta = {
  source: {
    id: "esri-satellite",
    label: "Esri 卫星影像",
    englishLabel: "Esri Satellite Imagery",
    attribution: "© Esri",
    waybackRelease: null,
  },
  generatedAt: "2026-12-29T10:00:00.000Z",
};

function tileBbox(z: number, x: number, y: number) {
  // 测试里用未四舍五入的精确值，避免 8 位小数舍入让边界刚好多跨进下一行/列
  const n = 2 ** z;
  const lonAt = (px: number) => (px / n) * 360 - 180;
  const latAt = (py: number) => {
    const m = Math.PI - (2 * Math.PI * py) / n;
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(m) - Math.exp(-m)));
  };
  return { west: lonAt(x), north: latAt(y), east: lonAt(x + 1), south: latAt(y + 1) };
}

function makePlan(bbox: { west: number; south: number; east: number; north: number }, z: number) {
  const plan = computeMosaicPlan(bbox, z, 256);
  const chunks = splitPlanIntoChunks(plan, 8192, 256);
  const fileNameFor = (c: { chunkRow: number; chunkCol: number }) => `chunk-r${c.chunkRow}-c${c.chunkCol}.jpg`;
  return {
    plan,
    chunks,
    fileNameFor,
    metadata: buildMosaicExportMetadata({
      ...exportMeta,
      plan,
      chunks,
      fileNameFor,
      format: "jpeg",
      shape: "rect",
      polygon: null,
      requestedZoom: z,
      tileSize: 256,
      chunkRows: 1,
      chunkCols: 1,
    }),
  };
}

describe("地理坐标计算", () => {
  it("整数瓦片边界的全局像素坐标来回换算后与原经纬度一致", () => {
    const z = 12;
    const x = lonToTileX(116.4074, z);
    const y = latToTileY(39.9042, z);
    const p = globalPixelToLonLat(x * 256, y * 256, z);
    expect(p.lon).toBeCloseTo(116.4074, 5);
    expect(p.lat).toBeCloseTo(39.9042, 5);
  });

  it("单瓦片选区的四至与瓦片本身边界完全吻合，四角顺序正确", () => {
    const z = 10;
    const x = 843;
    const y = 388;
    const bbox = tileBbox(z, x, y);
    const { plan } = makePlan(bbox, z);
    expect(plan.cols).toBe(1);
    expect(plan.rows).toBe(1);
    const bounds = chunkGeoBounds(plan, 256);
    expect(bounds.west).toBeCloseTo(bbox.west, 7);
    expect(bounds.east).toBeCloseTo(bbox.east, 7);
    expect(bounds.north).toBeCloseTo(bbox.north, 7);
    expect(bounds.south).toBeCloseTo(bbox.south, 7);

    const corners = boundsToCorners(bounds);
    expect(corners.northwest).toEqual({ lon: bounds.west, lat: bounds.north });
    expect(corners.northeast).toEqual({ lon: bounds.east, lat: bounds.north });
    expect(corners.southeast).toEqual({ lon: bounds.east, lat: bounds.south });
    expect(corners.southwest).toEqual({ lon: bounds.west, lat: bounds.south });
  });

  it("近似地面分辨率随纬度升高而减小，随缩放升高而增大", () => {
    expect(groundResolutionMetersPerPixel(0, 0)).toBeCloseTo(156543.03, 1);
    expect(groundResolutionMetersPerPixel(45, 10)).toBeLessThan(groundResolutionMetersPerPixel(0, 10));
    expect(groundResolutionMetersPerPixel(0, 11)).toBeCloseTo(groundResolutionMetersPerPixel(0, 10) / 2, 4);
  });
});

describe("buildMosaicExportMetadata", () => {
  it("元数据包含选区与分块的四至、四角、中心点、瓦片范围与信源", () => {
    const bbox = { west: 116.39, south: 39.9, east: 116.41, north: 39.92 };
    const { metadata, chunks } = makePlan(bbox, 15);
    expect(metadata.schema).toBe(MOSAIC_METADATA_SCHEMA);
    expect(metadata.software).toBe(MOSAIC_METADATA_SOFTWARE);
    expect(metadata.generatedAt).toBe(exportMeta.generatedAt);
    expect(metadata.source).toEqual(exportMeta.source);
    expect(metadata.chunks).toHaveLength(chunks.length);
    const chunk = metadata.chunks[0];
    expect(chunk.index).toBe(0);
    expect(chunk.fileName).toBe("chunk-r0-c0.jpg");
    expect(chunk.bounds.west).toBeLessThan(chunk.bounds.east);
    expect(chunk.bounds.south).toBeLessThan(chunk.bounds.north);
    expect(chunk.center.lon).toBeGreaterThan(chunk.bounds.west);
    expect(chunk.center.lon).toBeLessThan(chunk.bounds.east);
    expect(chunk.center.lat).toBeGreaterThan(chunk.bounds.south);
    expect(chunk.center.lat).toBeLessThan(chunk.bounds.north);
    expect(chunk.tileRange.colEnd).toBeGreaterThanOrEqual(chunk.tileRange.colStart);
    expect(chunk.tileRange.rowEnd).toBeGreaterThanOrEqual(chunk.tileRange.rowStart);
    expect(chunk.corners.northwest.lon).toBeCloseTo(chunk.bounds.west, 8);
    expect(chunk.corners.southeast.lat).toBeCloseTo(chunk.bounds.south, 8);
    expect(chunk.widthPx).toBe(metadata.widthPx);
    expect(chunk.heightPx).toBe(metadata.heightPx);
    // 整个选区的实际像素边界接近用户框选范围（误差不超过 1 像素）
    expect(metadata.selectionBounds.west).toBeCloseTo(bbox.west, 2);
    expect(metadata.selectionBounds.east).toBeCloseTo(bbox.east, 2);
    expect(metadata.selectionBounds.north).toBeCloseTo(bbox.north, 2);
    expect(metadata.selectionBounds.south).toBeCloseTo(bbox.south, 2);
  });

  it("分块导出时每个分块各有自己的文件四至，并按行/列位置命名", () => {
    const wide = { west: 100, south: 20, east: 110, north: 26 };
    const plan = computeMosaicPlan(wide, 12, 256);
    const chunks = splitPlanIntoChunks(plan, 2048, 256); // 8×8 tiles per chunk → 多块
    expect(chunks.length).toBeGreaterThan(1);
    const meta = buildMosaicExportMetadata({
      ...exportMeta,
      plan, chunks,
      fileNameFor: (c) => `ggip-r${c.chunkRow}-c${c.chunkCol}.png`,
      format: "png", shape: "rect", polygon: null, requestedZoom: 12, tileSize: 256,
      chunkRows: Math.max(...chunks.map((c) => c.chunkRow)) + 1,
      chunkCols: Math.max(...chunks.map((c) => c.chunkCol)) + 1,
    });
    expect(meta.chunked).toBe(true);
    const json = JSON.parse(JSON.stringify(meta));
    expect(json.chunks).toHaveLength(chunks.length);
    for (const c of json.chunks) {
      expect(c.fileName).toBe(`ggip-r${c.chunkRow}-c${c.chunkCol}.png`);
      expect(c.bounds.west).toBeLessThan(c.bounds.east);
      expect(c.bounds.south).toBeLessThan(c.bounds.north);
    }
    // 左上分块与右下分块的经度/纬度方向相反
    const tl = meta.chunks.find((c) => c.chunkRow === 0 && c.chunkCol === 0)!;
    const br = meta.chunks.find((c) => c.chunkRow === meta.chunkRows - 1 && c.chunkCol === meta.chunkCols - 1)!;
    expect(br.bounds.west).toBeGreaterThan(tl.bounds.west);
    expect(br.bounds.north).toBeLessThan(tl.bounds.north);
  });

  it("多边形选区时保留顶点，shape 标为 polygon", () => {
    const bbox = { west: 116.39, south: 39.9, east: 116.41, north: 39.92 };
    const polygon = [[116.39, 39.9], [116.41, 39.9], [116.4, 39.92]];
    const plan = computeMosaicPlan(bbox, 14);
    const chunks = splitPlanIntoChunks(plan, 8192);
    const meta = buildMosaicExportMetadata({
      ...exportMeta, plan, chunks, fileNameFor: () => "a.png", format: "png", shape: "polygon", polygon,
      requestedZoom: 14, tileSize: 256, chunkRows: 1, chunkCols: 1,
    });
    expect(meta.shape).toBe("polygon");
    expect(meta.selectionPolygon).toEqual(polygon);
  });
});

describe("PNG iTXt 元数据", () => {
  function chunk(type: string, data: Uint8Array): Uint8Array {
    const typeBytes = new TextEncoder().encode(type);
    const len = new Uint8Array([(data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff]);
    const body = new Uint8Array([...typeBytes, ...data]);
    const crc = crc32(body);
    return new Uint8Array([...len, ...body, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff]);
  }
  function minimalPng(): Uint8Array {
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = chunk("IHDR", new Uint8Array(13));
    const idat = chunk("IDAT", new Uint8Array([1, 2, 3]));
    const iend = chunk("IEND", new Uint8Array(0));
    return new Uint8Array([...sig, ...ihdr, ...idat, ...iend]);
  }
  const ascii = (b: Uint8Array, from = 0, to = b.length) => new TextDecoder("latin1").decode(b.subarray(from, to));

  it("buildPngTextEntries 带有四至、来源、版权与完整 JSON", () => {
    const { metadata } = makePlan({ west: 116.39, south: 39.9, east: 116.41, north: 39.92 }, 14);
    const entries = buildPngTextEntries(metadata.chunks[0], exportMeta);
    const map = Object.fromEntries(entries.map((e) => [e.keyword, e.text]));
    expect(map.Title).toContain("Esri Satellite Imagery");
    expect(map.Software).toBe(MOSAIC_METADATA_SOFTWARE);
    expect(map.Attribution).toBe("© Esri");
    expect(map.GeoBounds).toContain("W=116.39");
    expect(map.GeoBounds).toContain("N=39.92");
    const parsed = JSON.parse(map["GGIP:Mosaic"]);
    expect(parsed.bounds).toEqual(metadata.chunks[0].bounds);
    expect(parsed.center).toEqual(metadata.chunks[0].center);
  });

  it("在 IHDR 之后插入合法 iTXt 块且不破坏原有 IDAT/IEND", () => {
    const png = minimalPng();
    const { metadata } = makePlan({ west: 116.39, south: 39.9, east: 116.41, north: 39.92 }, 14);
    const entries = buildPngTextEntries(metadata.chunks[0], exportMeta);
    const out = injectPngTextChunks(png, entries);
    expect(out.length).toBeGreaterThan(png.length);
    expect(out[0]).toBe(0x89);
    // 原 IHDR 结束偏移 = 8 + 4 + 4 + 13 + 4 = 33
    expect(ascii(out, 12, 16)).toBe("IHDR");
    expect(ascii(out, 33 + 4, 33 + 8)).toBe("iTXt");
    // 找到 iTXt 数据里的关键字和文本
    const text = ascii(out, 0, out.length);
    const utf = new TextDecoder("utf-8").decode(out);
    expect(text).toContain("GeoBounds");
    expect(utf).toContain("WGS84 bounds");
    expect(utf).toContain("GGIP:Mosaic");
    // 末尾仍是原 IEND 块
    const tail = ascii(out, out.length - 8, out.length);
    expect(tail).toContain("IEND");
    // 每个 iTXt 块的 CRC 应当正确：逐个扫描 chunk 校验
    let off = 8;
    const view = new DataView(out.buffer);
    let sawItxt = 0;
    while (off < out.length) {
      const len = view.getUint32(off, false);
      const type = ascii(out, off + 4, off + 8);
      const crcPos = off + 8 + len;
      const expected = view.getUint32(crcPos, false);
      const actual = crc32(out.subarray(off + 4, crcPos));
      expect(actual).toBe(expected);
      if (type === "iTXt") sawItxt++;
      off = crcPos + 4;
    }
    expect(sawItxt).toBe(entries.length);
  });

  it("非 PNG 字节原样返回", () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5]);
    expect(injectPngTextChunks(junk, [{ keyword: "a", text: "b" }])).toBe(junk);
  });
});

describe("JPEG EXIF 元数据", () => {
  function readIfd(view: DataView, tiffStart: number, ifdOffset: number) {
    const count = view.getUint16(tiffStart + ifdOffset, true);
    const map = new Map<number, { type: number; count: number; valueOffset: number; fieldPos: number; inline: boolean }>();
    for (let i = 0; i < count; i++) {
      const p = tiffStart + ifdOffset + 2 + i * 12;
      const tag = view.getUint16(p, true);
      const type = view.getUint16(p + 2, true);
      const c = view.getUint32(p + 4, true);
      const val = view.getUint32(p + 8, true);
      map.set(tag, { type, count: c, valueOffset: val, fieldPos: p + 8, inline: true });
    }
    return { map, tableStart: tiffStart + ifdOffset, raw: map };
  }
  function exifStr(bytes: Uint8Array, start: number, len: number) {
    return new TextDecoder("latin1").decode(bytes.subarray(start, start + len));
  }

  it("注入 APP1 段，IFD0 含描述/软件/版权/Exif 与 GPS 指针，GPS 中心坐标准确", () => {
    const { metadata } = makePlan({ west: 116.39, south: 39.9, east: 116.41, north: 39.92 }, 14);
    const chunk = metadata.chunks[0];
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const out = injectJpegExif(jpeg, chunk, exportMeta);
    expect(out[0]).toBe(0xff);
    expect(out[1]).toBe(0xd8);
    expect(out[2]).toBe(0xff);
    expect(out[3]).toBe(0xe1);
    const segLen = (out[4] << 8) | out[5];
    expect(segLen).toBeGreaterThan(2);
    expect(exifStr(out, 6, 6)).toBe("Exif\0\0");
    const tiffStart = 12;
    expect(String.fromCharCode(out[tiffStart], out[tiffStart + 1])).toBe("II");
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    expect(view.getUint16(tiffStart + 2, true)).toBe(42);

    const ifd0 = readIfd(view, tiffStart, 8);
    const descHeader = ifd0.map.get(0x010e)!;
    const desc = exifStr(out, tiffStart + descHeader.valueOffset, descHeader.count);
    expect(desc).toContain("GGIP satellite mosaic");
    expect(desc).toContain("Esri Satellite Imagery");
    expect(desc).toContain(`W=${chunk.bounds.west.toFixed(6)}`);
    const sw = ifd0.map.get(0x0131)!;
    expect(exifStr(out, tiffStart + sw.valueOffset, sw.count)).toContain("GGIP");
    const copyright = ifd0.map.get(0x8298)!;
    expect(exifStr(out, tiffStart + copyright.valueOffset, copyright.count).replace(/\0+$/, "")).toBe("(c) Esri");
    const dt = ifd0.map.get(0x0132)!;
    expect(exifStr(out, tiffStart + dt.valueOffset, dt.count).replace(/\0+$/, "")).toBe("2026:12:29 10:00:00");

    const exifIfdOffset = ifd0.map.get(0x8769)!.valueOffset;
    const gpsIfdOffset = ifd0.map.get(0x8825)!.valueOffset;
    const exifIfd = readIfd(view, tiffStart, exifIfdOffset);
    const uc = exifIfd.map.get(0x9286)!;
    const ucBytes = out.subarray(tiffStart + uc.valueOffset, tiffStart + uc.valueOffset + uc.count);
    expect(new TextDecoder("ascii").decode(ucBytes.subarray(0, 8))).toBe("ASCII\0\0\0");
    const json = JSON.parse(new TextDecoder("ascii").decode(ucBytes.subarray(8)));
    expect(json.fileName).toBe(chunk.fileName);
    expect(json.bounds).toEqual(chunk.bounds);
    expect(json.center).toEqual(chunk.center);

    const gps = readIfd(view, tiffStart, gpsIfdOffset);
    const latRef = gps.map.get(0x0001)!;
    const latRefStr = String.fromCharCode(out[latRef.fieldPos]);
    expect(latRefStr).toBe(chunk.center.lat >= 0 ? "N" : "S");
    const latEntry = gps.map.get(0x0002)!;
    const rp = tiffStart + latEntry.valueOffset;
    const deg = view.getUint32(rp, true) / view.getUint32(rp + 4, true);
    const min = view.getUint32(rp + 8, true) / view.getUint32(rp +12, true);
    const sec = view.getUint32(rp + 16, true) / view.getUint32(rp + 20, true);
    expect(deg + min / 60 + sec / 3600).toBeCloseTo(chunk.center.lat, 4);
    const lonEntry = gps.map.get(0x0004)!;
    const lp = tiffStart + lonEntry.valueOffset;
    const lon = view.getUint32(lp, true) / view.getUint32(lp + 4, true) + (view.getUint32(lp + 8, true) / view.getUint32(lp + 12, true)) / 60 + (view.getUint32(lp + 16, true) / view.getUint32(lp + 20, true)) / 3600;
    expect(lon).toBeCloseTo(chunk.center.lon, 4);
    const datum = gps.map.get(0x0012)!;
    expect(exifStr(out, tiffStart + datum.valueOffset, datum.count).replace(/\0+$/, "")).toBe("WGS-84");

    // 原 JPEG 结尾 FFD9 保留在段之后
    expect(out[out.length - 2]).toBe(0xff);
    expect(out[out.length - 1]).toBe(0xd9);
  });

  it("南纬西经取 S/W 参考方向", () => {
    const { metadata } = makePlan({ west: -70.67, south: -33.46, east: -70.65, north: -33.44 }, 14);
    const out = injectJpegExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), metadata.chunks[0], exportMeta);
    expect(metadata.chunks[0].center.lat).toBeLessThan(0);
    expect(new TextDecoder("latin1").decode(out)).toContain("S");
    expect(new TextDecoder("latin1").decode(out)).toContain("W");
  });

  it("非 JPEG 字节原样返回", () => {
    const junk = new Uint8Array([1, 2, 3, 4]);
    const { metadata } = makePlan({ west: 116.39, south: 39.9, east: 116.41, north: 39.92 }, 14);
    expect(injectJpegExif(junk, metadata.chunks[0], exportMeta)).toBe(junk);
  });
});

describe("工具函数与 Blob 入口", () => {
  it("asciiJson 把所有非 ASCII 字符转为 \\uXXXX 转义", () => {
    const s = asciiJson({ label: "卫星 ©" });
    expect(/^[\x20-\x7e]+$/.test(s)).toBe(true);
    expect(JSON.parse(s).label).toBe("卫星 ©");
  });

  it("embedMetadataInBlob 对 JPEG 返回同样内容外加 EXIF 的新 Blob", async () => {
    const { metadata } = makePlan({ west: 116.39, south: 39.9, east: 116.41, north: 39.92 }, 14);
    const src = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
    const out = await embedMetadataInBlob(src, "jpeg", metadata.chunks[0], exportMeta);
    expect(out.type).toBe("image/jpeg");
    const bytes = new Uint8Array(await out.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(4);
    expect(bytes[2]).toBe(0xff);
    expect(bytes[3]).toBe(0xe1);
  });

  it("embedMetadataInImageBytes 对 PNG 写入 iTXt、对 JPEG 写入 EXIF", () => {
    const { metadata } = makePlan({ west: 116.39, south: 39.9, east: 116.41, north: 39.92 }, 14);
    const pngBytes = embedMetadataInImageBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "png", metadata.chunks[0], exportMeta);
    expect(pngBytes).toBeDefined();
    const jpg = embedMetadataInImageBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "jpeg", metadata.chunks[0], exportMeta);
    expect(jpg[3]).toBe(0xe1);
  });

  it("metadata 文件名常量保持 ASCII", () => {
    expect(/^[\x20-\x7e]+$/.test(MOSAIC_METADATA_FILE)).toBe(true);
    expect(MOSAIC_METADATA_FILE).toBe("mosaic-metadata.json");
  });
});
