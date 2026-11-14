/**
 * 从 Natural Earth 50m 国家面数据提取「海陆分界线」，输出成随代码发布的精简 JSON（目录页阿波罗一幕的地球用）。
 *
 * 用法（在 frontend/ 下）：
 *   node scripts/buildEarthCoast.mjs [输入.geojson] [输出.json] [--tol 0.12] [--min-len 0.8]
 *
 * 做法：国家多边形的边里，两个国家共用的是国界、只出现一次的才是海岸线，所以统计每条边（端点按 1e-4° 取整、不分方向）的出现次数，
 * 只留出现一次的；去掉沿 ±180° 经线和南极 −90° 纬线的人为切边；再把边串成折线、Douglas–Peucker 化简（容差单位：度）。
 * 输出：{ source, scale: 100, lines: [[lon0, lat0, lon1, lat1, …] × N] }，坐标 = 度 × 100 取整。
 * 数据：Natural Earth（公有领域）https://www.naturalearthdata.com/
 */
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2).filter(a => !a.startsWith("--") || true);
const pos = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
const input = pos[0] ?? "../backend/data/local/ne_50m_admin_0_countries.geojson", output = pos[1] ?? "src/components/SolarSystem/earthCoast.json";
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : fallback; };
const TOL = opt("tol", 0.12), MIN_LEN = opt("min-len", 0.8);

const geo = JSON.parse(readFileSync(input, "utf8"));
const rings = [];
for (const f of geo.features) {
  const g = f.geometry;
  if (!g) continue;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  for (const poly of polys) for (const ring of poly) rings.push(ring);
}
const q = v => Math.round(v * 1e4);
const pk = (x, y) => `${q(x)},${q(y)}`;
const ek = (a, b) => { const A = pk(a[0], a[1]), B = pk(b[0], b[1]); return A < B ? `${A}|${B}` : `${B}|${A}`; };
const count = new Map();
for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) { const k = ek(ring[i], ring[i + 1]); count.set(k, (count.get(k) ?? 0) + 1); }

const artificial = (a, b) => (Math.abs(a[0]) > 179.99 && Math.abs(b[0]) > 179.99) || (a[1] < -89.9 && b[1] < -89.9);
const segs = [];
for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) {
  const a = ring[i], b = ring[i + 1];
  if (count.get(ek(a, b)) === 1 && !artificial(a, b)) segs.push([a, b]);
}

// 串成折线
const adj = new Map();
const add = (p, s) => { const k = pk(p[0], p[1]); if (!adj.has(k)) adj.set(k, []); adj.get(k).push(s); };
segs.forEach((s, i) => { add(s[0], i); add(s[1], i); });
const used = new Uint8Array(segs.length);
const chains = [];
const walk = (startSeg, fromEnd) => {
  const pts = [];
  let s = startSeg, p = fromEnd ? segs[s][1] : segs[s][0];
  pts.push(p);
  for (;;) {
    used[s] = 1;
    const next = pk(segs[s][0][0], segs[s][0][1]) === pk(p[0], p[1]) ? segs[s][1] : segs[s][0];
    pts.push(next); p = next;
    const cand = (adj.get(pk(p[0], p[1])) ?? []).find(i => !used[i]);
    if (cand === undefined) break;
    s = cand;
  }
  return pts;
};
for (let i = 0; i < segs.length; i++) if (!used[i]) chains.push(walk(i, false));

const rdp = (pts, lo, hi, keep) => {
  let best = -1, bd = TOL;
  const [ax, ay] = pts[lo], [bx, by] = pts[hi], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-12;
  for (let i = lo + 1; i < hi; i++) {
    const t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / L2));
    const d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - ay - t * dy);
    if (d > bd) { bd = d; best = i; }
  }
  if (best >= 0) { rdp(pts, lo, best, keep); keep.push(best); rdp(pts, best, hi, keep); }
};
const lines = [];
let points = 0;
for (const pts of chains) {
  let len = 0;
  for (let i = 0; i + 1 < pts.length; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  if (len < MIN_LEN) continue;
  const keep = [0];
  rdp(pts, 0, pts.length - 1, keep); keep.push(pts.length - 1);
  keep.sort((a, b) => a - b);
  const out = [];
  for (const i of keep) out.push(Math.round(pts[i][0] * 100), Math.round(pts[i][1] * 100));
  lines.push(out); points += keep.length;
}
writeFileSync(output, JSON.stringify({ source: "Natural Earth 50m admin-0 (public domain)，去掉国界后的海陆分界线", scale: 100, lines }));
console.log(`环 ${rings.length}，海岸边 ${segs.length}（总边 ${count.size}），折线 ${chains.length} → 保留 ${lines.length} 条 / ${points} 个点，输出 ${output}`);
