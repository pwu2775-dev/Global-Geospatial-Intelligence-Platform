import { describe, expect, it } from "vitest";
import { buildZipBytes, crc32 } from "./zipWriter";

/** 测试专用的最小 store-zip 解析器：顺序读取本地文件头直到中央目录签名，
 * 用于验证 buildZipBytes 产出的字节确实是可被正常解压工具读回的合法 ZIP，
 * 而不是只检查"看起来像"。 */
function parseStoreZip(bytes: Uint8Array): { name: string; data: Uint8Array; crc: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: { name: string; data: Uint8Array; crc: number }[] = [];
  let pos = 0;
  const decoder = new TextDecoder();
  while (pos < bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig === 0x02014b50 || sig === 0x06054b50) break; // 进入中央目录/结尾记录，本地文件头读完了
    if (sig !== 0x04034b50) throw new Error(`意外的签名 0x${sig.toString(16)} @${pos}`);
    const crc = view.getUint32(pos + 14, true);
    const size = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const nameStart = pos + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const data = bytes.slice(dataStart, dataStart + size);
    out.push({ name, data, crc });
    pos = dataStart + size;
  }
  return out;
}

describe("crc32", () => {
  it("空字节数组的 CRC32 为 0", () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it("已知参考向量：'123456789' 的 CRC32 是标准测试值 0xCBF43926", () => {
    const bytes = new TextEncoder().encode("123456789");
    expect(crc32(bytes)).toBe(0xcbf43926);
  });
});

describe("buildZipBytes", () => {
  it("单条目 ZIP 能被解析回原始文件名与字节内容", () => {
    const data = new Uint8Array([1, 2, 3, 4, 5, 250, 251, 252]);
    const bytes = buildZipBytes([{ name: "a.bin", data }]);
    const entries = parseStoreZip(bytes);
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe("a.bin");
    expect([...entries[0].data]).toEqual([...data]);
    expect(entries[0].crc).toBe(crc32(data));
  });

  it("多条目 ZIP 保持各自独立的名称与内容，顺序不乱", () => {
    const e1 = { name: "ggip-mosaic-r0-c0.jpg", data: new Uint8Array([10, 20, 30]) };
    const e2 = { name: "ggip-mosaic-r0-c1.jpg", data: new Uint8Array([40, 50]) };
    const e3 = { name: "ggip-mosaic-r1-c0.jpg", data: new Uint8Array(500).fill(7) };
    const bytes = buildZipBytes([e1, e2, e3]);
    const entries = parseStoreZip(bytes);
    expect(entries.map((e) => e.name)).toEqual([e1.name, e2.name, e3.name]);
    expect([...entries[0].data]).toEqual([...e1.data]);
    expect([...entries[1].data]).toEqual([...e2.data]);
    expect([...entries[2].data]).toEqual([...e3.data]);
  });

  it("空条目列表也能生成结构合法（仅结尾记录）的 ZIP", () => {
    const bytes = buildZipBytes([]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x06054b50);
    expect(parseStoreZip(bytes)).toHaveLength(0);
  });

  it("结尾记录里的条目数与中央目录大小/偏移量与实际结构一致", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({
      name: `f${i}.dat`, data: new Uint8Array([i, i + 1, i + 2]),
    }));
    const bytes = buildZipBytes(entries);
    // 定位结尾记录（最后 22 字节，本测试没有写 ZIP comment）
    const eocdOffset = bytes.length - 22;
    const ev = new DataView(bytes.buffer, eocdOffset);
    expect(ev.getUint32(0, true)).toBe(0x06054b50);
    const count = ev.getUint16(8, true);
    const centralSize = ev.getUint32(12, true);
    const centralOffset = ev.getUint32(16, true);
    expect(count).toBe(entries.length);
    expect(centralOffset + centralSize).toBe(eocdOffset);
    // 中央目录第一条记录签名核实
    const cv = new DataView(bytes.buffer, centralOffset);
    expect(cv.getUint32(0, true)).toBe(0x02014b50);
  });
});
