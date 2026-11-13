/**
 * 目录页动态画面的矢量线框：从官方 glTF / GLB 模型离线提取折痕边，输出成随代码发布的 JSON。
 *
 * 用法（在 frontend/ 下）：
 *   node scripts/buildHeroWires.mjs <模型.gltf|.glb> <输出.json> [--angle 22] [--max 12000] [--skip 名称,名称] [--source "来源说明"]
 *
 * 来源：
 *   卡西尼号  https://eyes.nasa.gov/assets/static/models/sc_cassini/Cassini.gltf （+ cassini.bin；NASA/JPL-Caltech）
 *            大结局时惠更斯探测器早已分离（2004-12-25），所以 --skip huygens_probe。
 *   登月舱    https://github.com/nasa/NASA-3D-Resources 「Apollo Lunar Module」GLB（Draco 压缩，用 draco3d 解码）
 *
 * 输出格式与 voyagerWire.json 相同：{ source, scale, points:[整数 xyz…], lines:[端点索引对…], soft:[] }，
 * 坐标已居中并按最长边归一化到 1，再乘 scale 取整。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import draco3d from "draco3d";

const args = process.argv.slice(2);
const [input, output] = args;
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const ANGLE = Number(opt("angle", 22)), MAX = Number(opt("max", 12000)), SCALE = 2000;
const SKIP = new Set(String(opt("skip", "")).split(",").filter(Boolean));
const SOURCE = opt("source", input);

// ── 读 glTF / GLB ──
let json, buffers;
const raw = readFileSync(input);
if (raw.readUInt32LE(0) === 0x46546c67) {
  const jsonLen = raw.readUInt32LE(12);
  json = JSON.parse(raw.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen;
  buffers = [raw.subarray(binStart + 8, binStart + 8 + raw.readUInt32LE(binStart))];
} else {
  json = JSON.parse(raw.toString("utf8"));
  buffers = json.buffers.map(b => readFileSync(join(dirname(input), decodeURIComponent(b.uri))));
}
const view = i => { const v = json.bufferViews[i]; return buffers[v.buffer].subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); };

function accessor(i) {
  const a = json.accessors[i], v = json.bufferViews[a.bufferView], buf = buffers[v.buffer];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const read = { 5120: ["getInt8", 1], 5121: ["getUint8", 1], 5122: ["getInt16", 2], 5123: ["getUint16", 2], 5125: ["getUint32", 4], 5126: ["getFloat32", 4] }[a.componentType];
  const stride = v.byteStride || comps * read[1];
  const dv = new DataView(buf.buffer, buf.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0));
  const out = new Float64Array(a.count * comps);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < comps; c++) out[k * comps + c] = dv[read[0]](k * stride + c * read[1], true);
  return out;
}

const dracoModule = await draco3d.createDecoderModule({});
function decodeDraco(prim) {
  const ext = prim.extensions.KHR_draco_mesh_compression, data = view(ext.bufferView);
  const decoder = new dracoModule.Decoder(), buffer = new dracoModule.DecoderBuffer();
  buffer.Init(new Int8Array(data.buffer, data.byteOffset, data.byteLength), data.byteLength);
  const mesh = new dracoModule.Mesh();
  if (!decoder.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error("draco decode failed");
  const attr = decoder.GetAttributeByUniqueId(mesh, ext.attributes.POSITION);
  const arr = new dracoModule.DracoFloat32Array();
  decoder.GetAttributeFloatForAllPoints(mesh, attr, arr);
  const positions = new Float64Array(mesh.num_points() * 3);
  for (let k = 0; k < positions.length; k++) positions[k] = arr.GetValue(k);
  const indices = new Uint32Array(mesh.num_faces() * 3), face = new dracoModule.DracoInt32Array();
  for (let f = 0; f < mesh.num_faces(); f++) { decoder.GetFaceFromMesh(mesh, f, face); for (let c = 0; c < 3; c++) indices[f * 3 + c] = face.GetValue(c); }
  for (const o of [arr, face, mesh, buffer, decoder]) dracoModule.destroy(o);
  return { positions, indices };
}

// ── 节点世界矩阵（列主序 4×4）──
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

// ── 收集三角形（世界坐标），按位置焊接顶点 ──
const verts = [], vkey = new Map(), tris = [];
const report = [];
function weld(x, y, z, q) {
  const key = `${Math.round(x / q)},${Math.round(y / q)},${Math.round(z / q)}`;
  let i = vkey.get(key);
  if (i === undefined) { i = verts.length / 3; verts.push(x, y, z); vkey.set(key, i); }
  return i;
}
const pending = [];
function walk(index, parent) {
  const n = json.nodes[index], world = mul(parent, local(n));
  if (n.mesh !== undefined && !SKIP.has(n.name) && !SKIP.has(json.meshes[n.mesh].name)) pending.push({ name: n.name ?? json.meshes[n.mesh].name, mesh: json.meshes[n.mesh], world });
  for (const c of n.children ?? []) walk(c, world);
}
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
for (const root of json.scenes[json.scene ?? 0].nodes) walk(root, identity);

const all = [];
for (const item of pending) {
  for (const prim of item.mesh.primitives) {
    if ((prim.mode ?? 4) !== 4) continue;
    let positions, indices;
    if (prim.extensions?.KHR_draco_mesh_compression) ({ positions, indices } = decodeDraco(prim));
    else {
      positions = accessor(prim.attributes.POSITION);
      indices = prim.indices !== undefined ? accessor(prim.indices) : Float64Array.from({ length: positions.length / 3 }, (_, k) => k);
    }
    const m = item.world, out = new Float64Array(positions.length);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < positions.length; k += 3) {
      const x = positions[k], y = positions[k + 1], z = positions[k + 2];
      for (let r = 0; r < 3; r++) { const v = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; out[k + r] = v; lo[r] = Math.min(lo[r], v); hi[r] = Math.max(hi[r], v); }
    }
    all.push({ positions: out, indices });
    report.push(`${item.name}: ${indices.length / 3} 三角形  x[${lo[0].toFixed(2)},${hi[0].toFixed(2)}] y[${lo[1].toFixed(2)},${hi[1].toFixed(2)}] z[${lo[2].toFixed(2)},${hi[2].toFixed(2)}]`);
  }
}
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const { positions } of all) for (let k = 0; k < positions.length; k++) { lo[k % 3] = Math.min(lo[k % 3], positions[k]); hi[k % 3] = Math.max(hi[k % 3], positions[k]); }
const extent = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), center = lo.map((v, k) => (v + hi[k]) / 2);
const q = extent / 4000;
for (const { positions, indices } of all) {
  for (let f = 0; f + 2 < indices.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map(k => { const i = indices[f + k] * 3; return weld(positions[i], positions[i + 1], positions[i + 2], q); });
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
}

// ── 折痕边：只有一个面的边界边，或相邻面法线夹角 ≥ ANGLE ──
const edges = new Map();
const normal = (a, b, c) => {
  const ux = verts[b * 3] - verts[a * 3], uy = verts[b * 3 + 1] - verts[a * 3 + 1], uz = verts[b * 3 + 2] - verts[a * 3 + 2];
  const vx = verts[c * 3] - verts[a * 3], vy = verts[c * 3 + 1] - verts[a * 3 + 1], vz = verts[c * 3 + 2] - verts[a * 3 + 2];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
  return l > 0 ? n.map(v => v / l) : null;
};
for (let f = 0; f < tris.length; f += 3) {
  const n = normal(tris[f], tris[f + 1], tris[f + 2]);
  if (!n) continue;
  for (let k = 0; k < 3; k++) {
    const a = tris[f + k], b = tris[f + (k + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`;
    let e = edges.get(key);
    if (!e) { e = { a: Math.min(a, b), b: Math.max(a, b), normals: [] }; edges.set(key, e); }
    e.normals.push(n);
  }
}
const cosLimit = Math.cos(ANGLE * Math.PI / 180);
let keep = [];
for (const e of edges.values()) {
  let crease = e.normals.length === 1;
  for (let i = 0; !crease && i < e.normals.length; i++) for (let j = i + 1; j < e.normals.length; j++) {
    // 双面建模的薄片：两面法线相反，按同向处理，不算折痕
    const d = Math.abs(e.normals[i][0] * e.normals[j][0] + e.normals[i][1] * e.normals[j][1] + e.normals[i][2] * e.normals[j][2]);
    if (d < cosLimit) { crease = true; break; }
  }
  if (crease) keep.push({ ...e, len: Math.hypot(verts[e.a * 3] - verts[e.b * 3], verts[e.a * 3 + 1] - verts[e.b * 3 + 1], verts[e.a * 3 + 2] - verts[e.b * 3 + 2]) });
}
const total = keep.length;
if (keep.length > MAX) keep = keep.sort((x, y) => y.len - x.len).slice(0, MAX); // 超出预算时丢最短的碎边

// ── 重新编号、归一化输出 ──
const remap = new Map(), points = [], lines = [];
const id = i => { let n = remap.get(i); if (n === undefined) { n = points.length / 3; remap.set(i, n); for (let k = 0; k < 3; k++) points.push(Math.round((verts[i * 3 + k] - center[k]) / extent * SCALE)); } return n; };
for (const e of keep) lines.push(id(e.a), id(e.b));
writeFileSync(output, JSON.stringify({ source: SOURCE, scale: SCALE, points, lines, soft: [] }));
console.log(report.join("\n"));
console.log(`整体范围 x[${lo[0].toFixed(2)},${hi[0].toFixed(2)}] y[${lo[1].toFixed(2)},${hi[1].toFixed(2)}] z[${lo[2].toFixed(2)},${hi[2].toFixed(2)}]，最长边 ${extent.toFixed(2)}`);
console.log(`三角形 ${tris.length / 3}，折痕边 ${total} → 保留 ${keep.length}，顶点 ${points.length / 3}，输出 ${output}`);
