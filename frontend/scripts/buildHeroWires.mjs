/**
 * 目录页动态画面的矢量线框：从官方 glTF / GLB 模型离线提取折痕边，输出成随代码发布的 JSON。
 *
 * 用法（在 frontend/ 下）：
 *   node scripts/buildHeroWires.mjs <模型.gltf|.glb> <输出.json> [--angle 22] [--max 12000] [--skip 名称,名称] [--min-part 0.06] [--clip "x<-0.3"] [--cut "x0,x1,θ0,θ1,cy,cz,rmin"] [--units 100] [--sil-min 0.02] [--contours "z,40,16,0.4"] [--local] [--source "来源说明"]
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
  // --local：忽略节点变换，直接用网格自身坐标（扫描模型的根节点常带一个任意倾斜，网格本身才是轴对齐的）
  const n = json.nodes[index], world = args.includes("--local") ? parent : mul(parent, local(n));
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
// --clip "x<-0.3"：只保留重心满足条件的三角形（从一整块网格里切出某个部件，如阿波罗-联盟号模型里的阿波罗）
const centroid = (f, k) => (verts[tris[f] * 3 + k] + verts[tris[f + 1] * 3 + k] + verts[tris[f + 2] * 3 + k]) / 3;
const clip = opt("clip", "");
if (clip) {
  const m = /^([xyz])([<>])(-?[\d.]+)$/.exec(clip.replace(/\s/g, ""));
  if (!m) throw new Error(`--clip 格式应为 x<-0.3，收到 ${clip}`);
  const axis = "xyz".indexOf(m[1]), limit = Number(m[3]), below = m[2] === "<";
  const kept = [];
  for (let f = 0; f < tris.length; f += 3) { const c = centroid(f, axis); if (below ? c < limit : c > limit) kept.push(tris[f], tris[f + 1], tris[f + 2]); }
  console.log(`--clip ${clip}：${tris.length / 3} → ${kept.length / 3} 个三角形`);
  tris.length = 0; tris.push(...kept);
}
// --cut "x0,x1,θ0,θ1,cy,cz,rmin[,rmax]"：沿 x 轴的圆柱上挖掉一块蒙皮（θ = atan2(z−cz, y−cy)，度），模拟被炸飞的面板；
// 挖出来的洞口边缘单独输出为 damage，前端用警示色描。
const damageKeys = new Set();
const cut = opt("cut", "");
if (cut) {
  const [x0, x1, t0, t1, cy, cz, rmin, rmax = Infinity] = cut.split(",").map(Number);
  const before = new Map();
  const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  for (let f = 0; f < tris.length; f += 3) for (let k = 0; k < 3; k++) { const key = edgeKey(tris[f + k], tris[f + (k + 1) % 3]); before.set(key, (before.get(key) ?? 0) + 1); }
  const kept = [];
  let removed = 0;
  for (let f = 0; f < tris.length; f += 3) {
    const x = centroid(f, 0), y = centroid(f, 1) - cy, z = centroid(f, 2) - cz;
    const theta = ((Math.atan2(z, y) * 180) / Math.PI + 360) % 360, r = Math.hypot(y, z);
    if (x > x0 && x < x1 && r > rmin && r < rmax && theta > t0 && theta < t1) { removed++; continue; }
    kept.push(tris[f], tris[f + 1], tris[f + 2]);
  }
  const after = new Map();
  for (let f = 0; f < kept.length; f += 3) for (let k = 0; k < 3; k++) { const key = edgeKey(kept[f + k], kept[f + (k + 1) % 3]); after.set(key, (after.get(key) ?? 0) + 1); }
  for (const [key, n] of after) if (n < (before.get(key) ?? n)) damageKeys.add(key);
  console.log(`--cut ${cut}：挖掉 ${removed} 个三角形，洞口边 ${damageKeys.size} 条`);
  tris.length = 0; tris.push(...kept);
}

// --mesh：输出实体三角网（用于带遮挡的实心渲染）。--cluster 0.004：按「最长边 × 该比例」的网格再焊一次顶点，把扫描模型（15 万面）
// 压到几千面；顶点按 --units 取整，与同参数烘出的线框共用同一坐标系。输出 {source, scale, points, tris}。
if (args.includes("--mesh")) {
  const U = Number(opt("units", 1)) || 1, C = Number(opt("cluster", 0));
  const remap2 = new Map(), keyOf = new Map(), pts = [], out = [];
  const cq = C > 0 ? extent * C : 0;
  const idOf = i => {
    const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2];
    const key = cq ? `${Math.round(x / cq)},${Math.round(y / cq)},${Math.round(z / cq)}` : String(i);
    let n = keyOf.get(key);
    if (n === undefined) { n = pts.length / 3; keyOf.set(key, n); pts.push(x, y, z); }
    return n;
  };
  for (let f = 0; f < tris.length; f += 3) {
    const a = idOf(tris[f]), b = idOf(tris[f + 1]), c = idOf(tris[f + 2]);
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  void remap2;
  writeFileSync(output, JSON.stringify({ source: SOURCE, scale: U, points: pts.map(v => Math.round(v * U)), tris: out }));
  console.log(`实体网格：${tris.length / 3} → ${out.length / 3} 个三角形，${pts.length / 3} 个点，输出 ${output}`);
  process.exit(0);
}

// --contours "z,40,16,0.4"：扫描模型（表面有噪点、折痕边会糊成一团）改用等高截面线：沿轴向等距切 N 刀得到一圈圈截面，
// 再过轴切 M 个子午面得到侧面轮廓；截线按网格边串成折线后用 Douglas–Peucker 化简（容差为原始单位）。
const contours = opt("contours", "");
if (contours) {
  const [axisName, nStr, mStr, tolStr] = contours.split(",");
  const axis = "xyz".indexOf(axisName), N = Number(nStr), M = Number(mStr), TOL = Number(tolStr ?? 0.5);
  const u = (axis + 1) % 3, v = (axis + 2) % 3;
  let aLo = Infinity, aHi = -Infinity, uLo = Infinity, uHi = -Infinity, vLo = Infinity, vHi = -Infinity;
  for (let i = 0; i < verts.length; i += 3) { aLo = Math.min(aLo, verts[i + axis]); aHi = Math.max(aHi, verts[i + axis]); uLo = Math.min(uLo, verts[i + u]); uHi = Math.max(uHi, verts[i + u]); vLo = Math.min(vLo, verts[i + v]); vHi = Math.max(vHi, verts[i + v]); }
  const cu = (uLo + uHi) / 2, cv = (vLo + vHi) / 2;
  const planes = [];
  for (let k = 1; k <= N; k++) { const n = [0, 0, 0]; n[axis] = 1; planes.push({ n, d: aLo + ((aHi - aLo) * k) / (N + 1) }); }
  for (let k = 0; k < M; k++) { const t = (Math.PI * k) / M, n = [0, 0, 0]; n[u] = Math.cos(t); n[v] = Math.sin(t); planes.push({ n, d: n[u] * cu + n[v] * cv }); }
  const outPts = [], outLines = [];
  const rdp = (pts, lo, hi, keepIdx) => {
    let best = -1, bd = TOL;
    const [ax, ay, az] = pts[lo], [bx, by, bz] = pts[hi], dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz || 1e-12;
    for (let i = lo + 1; i < hi; i++) {
      const [px, py, pz] = pts[i], t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / L2));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy, pz - az - t * dz);
      if (d > bd) { bd = d; best = i; }
    }
    if (best >= 0) { rdp(pts, lo, best, keepIdx); keepIdx.push(best); rdp(pts, best, hi, keepIdx); }
  };
  for (const { n, d } of planes) {
    const f = i => n[0] * verts[i * 3] + n[1] * verts[i * 3 + 1] + n[2] * verts[i * 3 + 2] - d;
    const pointOf = new Map(), adj = new Map();
    const cross = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!pointOf.has(key)) { const fa = f(a), fb = f(b), t = fa / (fa - fb); pointOf.set(key, [0, 1, 2].map(k => verts[a * 3 + k] + (verts[b * 3 + k] - verts[a * 3 + k]) * t)); }
      return key;
    };
    const link = (p, q) => { if (!adj.has(p)) adj.set(p, []); if (!adj.has(q)) adj.set(q, []); adj.get(p).push(q); adj.get(q).push(p); };
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2], fa = f(a), fb = f(b), fc = f(c);
      const hits = [];
      if ((fa > 0) !== (fb > 0)) hits.push(cross(a, b));
      if ((fb > 0) !== (fc > 0)) hits.push(cross(b, c));
      if ((fc > 0) !== (fa > 0)) hits.push(cross(c, a));
      if (hits.length === 2) link(hits[0], hits[1]);
    }
    const seen = new Set();
    const ends = [...adj.keys()].sort((x, y) => adj.get(x).length - adj.get(y).length); // 先从端点（度为 1）出发，再处理闭环
    for (const start of ends) {
      if (seen.has(start)) continue;
      const chain = [start]; seen.add(start);
      let cur = start;
      for (;;) { const next = adj.get(cur).find(q => !seen.has(q)); if (!next) break; seen.add(next); chain.push(next); cur = next; }
      if (chain.length < 4) continue;
      const pts = chain.map(k => pointOf.get(k)), keepIdx = [0];
      rdp(pts, 0, pts.length - 1, keepIdx); keepIdx.push(pts.length - 1);
      keepIdx.sort((x, y) => x - y);
      const base = outPts.length / 3;
      for (const i of keepIdx) outPts.push(...pts[i]);
      for (let i = 0; i + 1 < keepIdx.length; i++) outLines.push(base + i, base + i + 1);
    }
  }
  const U = Number(opt("units", 1)) || 1;
  writeFileSync(output, JSON.stringify({ source: SOURCE, scale: U, points: outPts.map(x => Math.round(x * U)), lines: outLines, soft: [] }));
  console.log(`等高截面线：${planes.length} 个截面，${outLines.length / 2} 条线段，${outPts.length / 3} 个点；轴 ${axisName} 范围 [${aLo.toFixed(1)}, ${aHi.toFixed(1)}]，截面中心 (${cu.toFixed(1)}, ${cv.toFixed(1)})，输出 ${output}`);
  process.exit(0);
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
const SIL_MIN = Number(opt("sil-min", 0)), silhouettes = [];
let keep = [];
for (const e of edges.values()) {
  let crease = e.normals.length === 1;
  for (let i = 0; !crease && i < e.normals.length; i++) for (let j = i + 1; j < e.normals.length; j++) {
    // 双面建模的薄片：两面法线相反，按同向处理，不算折痕
    const d = Math.abs(e.normals[i][0] * e.normals[j][0] + e.normals[i][1] * e.normals[j][1] + e.normals[i][2] * e.normals[j][2]);
    if (d < cosLimit) { crease = true; break; }
  }
  if (damageKeys.has(`${e.a}_${e.b}`)) { crease = true; e.damage = true; }
  const len = Math.hypot(verts[e.a * 3] - verts[e.b * 3], verts[e.a * 3 + 1] - verts[e.b * 3 + 1], verts[e.a * 3 + 2] - verts[e.b * 3 + 2]);
  if (crease) keep.push({ ...e, len });
  // 光滑曲面（圆柱、圆锥）没有折痕，只能在运行时按视线画轮廓：保留两侧面法线，前端判断「一面朝向、一面背向」即为轮廓边
  else if (SIL_MIN > 0 && e.normals.length === 2 && len >= SIL_MIN * extent) silhouettes.push({ ...e, len });
}
// 去掉悬空的小零件（贴花、铆钉、离散的小面片）：按连通分量的包围盒对角线过滤，否则线框周围会飘着一圈碎屑
const MIN_PART = Number(opt("min-part", 0));
if (MIN_PART > 0) {
  const parent = new Map();
  const find = v => { let r = v; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(v) !== r) { const n = parent.get(v); parent.set(v, r); v = n; } return r; };
  for (const e of keep) { for (const v of [e.a, e.b]) if (!parent.has(v)) parent.set(v, v); parent.set(find(e.a), find(e.b)); }
  const box = new Map();
  for (const v of parent.keys()) {
    const r = find(v); let b = box.get(r);
    if (!b) { b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; box.set(r, b); }
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], verts[v * 3 + k]); b[3 + k] = Math.max(b[3 + k], verts[v * 3 + k]); }
  }
  const before = keep.length;
  keep = keep.filter(e => { if (e.damage) return true; const b = box.get(find(e.a)); return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) >= MIN_PART * extent; });
  console.log(`去掉悬空小零件：${before} → ${keep.length} 条边`);
}
const total = keep.length;
if (keep.length > MAX) keep = keep.sort((x, y) => (y.damage ? 1e9 : y.len) - (x.damage ? 1e9 : x.len)).slice(0, MAX); // 超出预算时丢最短的碎边

// ── 重新编号、归一化输出 ──
// --units 100：不居中、不归一化，按原始单位 × units 取整输出（多个部件要在前端按真实尺寸拼装时用）
const UNITS = Number(opt("units", 0));
const outScale = UNITS > 0 ? UNITS : SCALE;
const remap = new Map(), points = [], lines = [], damage = [];
const id = i => { let n = remap.get(i); if (n === undefined) { n = points.length / 3; remap.set(i, n); for (let k = 0; k < 3; k++) points.push(UNITS > 0 ? Math.round(verts[i * 3 + k] * UNITS) : Math.round((verts[i * 3 + k] - center[k]) / extent * SCALE)); } return n; };
for (const e of keep) (e.damage ? damage : lines).push(id(e.a), id(e.b));
// sil：[端点 a, 端点 b, 法线 1（×127 取整）, 法线 2]×N
const sil = [];
for (const e of silhouettes) sil.push(id(e.a), id(e.b), ...e.normals[0].map(v => Math.round(v * 127)), ...e.normals[1].map(v => Math.round(v * 127)));
if (SIL_MIN > 0) console.log(`轮廓候选边 ${silhouettes.length} 条`);
writeFileSync(output, JSON.stringify({ source: SOURCE, scale: outScale, points, lines, soft: [], ...(damage.length ? { damage } : {}), ...(sil.length ? { sil } : {}) }));
console.log(report.join("\n"));
console.log(`整体范围 x[${lo[0].toFixed(2)},${hi[0].toFixed(2)}] y[${lo[1].toFixed(2)},${hi[1].toFixed(2)}] z[${lo[2].toFixed(2)},${hi[2].toFixed(2)}]，最长边 ${extent.toFixed(2)}`);
console.log(`三角形 ${tris.length / 3}，折痕边 ${total} → 保留 ${keep.length}，顶点 ${points.length / 3}，输出 ${output}`);
