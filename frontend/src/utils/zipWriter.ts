/**
 * 最小 ZIP 打包器（仅 store 无压缩方式）——用于把多个已经是压缩格式
 * （JPEG/PNG）的分块图像打包成一个 ZIP 文件下载，不需要引入完整的
 * 压缩库：反正条目本身已经是压缩过的图像，再套一层 deflate 收益很小，
 * store 方式只需要正确的本地文件头/中央目录/结尾记录三段结构 + CRC32，
 * 复杂度低得多。与本项目"给小众协议手写最小解析器而非引入重型依赖"
 * 的既有做法一致（例如 OVapi GTFS-RT 的最小 protobuf 解码器）。
 *
 * 参考格式：PKZIP APPNOTE.TXT 4.5 节的三段结构，本实现只覆盖 store
 * 方式、无分卷、无加密、无 ZIP64（单个 ZIP 超过 4GB 或超过 65535 个
 * 条目才需要 ZIP64，均不在本工具的使用场景内）。
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { time: number; date: number } {
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
  const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0xf) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** 组装 ZIP 字节内容。返回原始字节数组（而非 Blob）——纯函数，方便测试；调用方按需包 Blob。 */
export function buildZipBytes(entries: ZipEntry[], when: Date = new Date()): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(when);
  const parts: Uint8Array[] = [];
  let offset = 0;
  const central: { nameBytes: Uint8Array; crc: number; size: number; offset: number }[] = [];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const header = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);   // local file header signature
    view.setUint16(4, 20, true);           // version needed to extract
    view.setUint16(6, 0, true);            // general purpose flag
    view.setUint16(8, 0, true);            // compression method: 0 = store
    view.setUint16(10, time, true);
    view.setUint16(12, date, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, size, true);        // compressed size == 原始大小（store）
    view.setUint32(22, size, true);        // uncompressed size
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);           // extra field length
    header.set(nameBytes, 30);

    parts.push(header, entry.data);
    central.push({ nameBytes, crc, size, offset });
    offset += header.length + size;
  }

  const centralStart = offset;
  for (const c of central) {
    const rec = new Uint8Array(46 + c.nameBytes.length);
    const view = new DataView(rec.buffer);
    view.setUint32(0, 0x02014b50, true);   // central directory file header signature
    view.setUint16(4, 20, true);           // version made by
    view.setUint16(6, 20, true);           // version needed
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);           // compression method: store
    view.setUint16(12, time, true);
    view.setUint16(14, date, true);
    view.setUint32(16, c.crc, true);
    view.setUint32(20, c.size, true);
    view.setUint32(24, c.size, true);
    view.setUint16(28, c.nameBytes.length, true);
    view.setUint16(30, 0, true);           // extra field length
    view.setUint16(32, 0, true);           // file comment length
    view.setUint16(34, 0, true);           // disk number start
    view.setUint32(36, 0, true);           // internal(2)+external(2 of 4) file attributes
    view.setUint32(42, c.offset, true);    // relative offset of local header
    rec.set(c.nameBytes, 46);
    parts.push(rec);
    offset += rec.length;
  }
  const centralSize = offset - centralStart;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);       // end of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);
  ev.setUint16(20, 0, true);
  parts.push(eocd);

  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

export function buildZip(entries: ZipEntry[], when?: Date): Blob {
  return new Blob([buildZipBytes(entries, when)], { type: "application/zip" });
}
