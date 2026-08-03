/**
 * 登录页 / 首页 —— 地理气象设计风格，经纬网背景元素，现代化情报系统美学。
 *  - 项目介绍 / 功能特色
 *  - 实时数据总量计数（航班/船舶/在轨航天器/数据图层）
 *  - 「进入地图」按钮
 * 无登录功能。配色沿用全局变量（近黑 + 白强调 + 磷光绿在线）。
 */

import { useEffect, useState, useMemo } from "react";
import apiClient from "../../api/client";
import { useUIStore } from "../../store/uiStore";

// 数字滚动动画
function useCountUp(target: number | null, dur = 1200): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (target == null) return;
    let raf = 0; const t0 = performance.now(); const from = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(from + (target - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, dur]);
  return n;
}

// 真实地形 → 三维侧视地形块（斜投影分层山脊，前覆后，含景深立体感）
function lerpColor(a: number[], b: number[], t: number): string {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}
// 分形噪声地形（fBm）→ 高分辨率高程场，产生密集平滑流动的矢量等高线
function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a: number, b: number) => {
    let n = (a * 374761393 + b * 668265263 + seed * 362437) >>> 0;
    n = ((n ^ (n >>> 13)) * 1274126177) >>> 0;
    return (n % 100000) / 100000;
  };
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const n00 = h(xi, yi), n10 = h(xi + 1, yi), n01 = h(xi, yi + 1), n11 = h(xi + 1, yi + 1);
  return (n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v;
}
function fbm(x: number, y: number, seed: number): number {
  let val = 0, amp = 0.5, freq = 1;
  for (let o = 0; o < 6; o++) { val += amp * vnoise(x * freq, y * freq, seed + o * 97); amp *= 0.5; freq *= 2; }
  return val;
}
function genTerrain(): number[][] {
  const C = 180, R = 130, SEED = 11, SC = 0.05;
  let g: number[][] = [];
  for (let r = 0; r < R; r++) {
    const row: number[] = [];
    for (let c = 0; c < C; c++) row.push(fbm(c * SC, r * SC, SEED));   // 线性，不锐化
    g.push(row);
  }
  // 多遍盒式模糊：抹掉孤立尖峰，得到平缓连绵的地形
  for (let pass = 0; pass < 2; pass++) {
    const ng: number[][] = g.map((row) => row.slice());
    for (let r = 1; r < R - 1; r++) for (let c = 1; c < C - 1; c++) {
      let s = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) s += g[r + dr][c + dc];
      ng[r][c] = s / 9;
    }
    g = ng;
  }
  return g.map((row) => row.map((v) => v * 1000));
}
// Marching Squares：在阈值 T 提取等高线段（网格坐标 col,row）
function isoSegments(g: number[][], T: number): number[][][] {
  const rows = g.length, cols = g[0].length, segs: number[][][] = [];
  const ip = (x0: number, y0: number, v0: number, x1: number, y1: number, v1: number) => {
    const t = (T - v0) / ((v1 - v0) || 1e-9);
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  };
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const tl = g[r][c], tr = g[r][c + 1], br = g[r + 1][c + 1], bl = g[r + 1][c];
    let idx = 0; if (tl > T) idx |= 8; if (tr > T) idx |= 4; if (br > T) idx |= 2; if (bl > T) idx |= 1;
    if (idx === 0 || idx === 15) continue;
    const top = () => ip(c, r, tl, c + 1, r, tr);
    const right = () => ip(c + 1, r, tr, c + 1, r + 1, br);
    const bottom = () => ip(c + 1, r + 1, br, c, r + 1, bl);
    const left = () => ip(c, r + 1, bl, c, r, tl);
    if (idx === 5) { segs.push([top(), right()]); segs.push([bottom(), left()]); continue; }
    if (idx === 10) { segs.push([left(), top()]); segs.push([bottom(), right()]); continue; }
    const M: Record<number, (() => number[])[]> = {
      1: [left, bottom], 2: [bottom, right], 3: [left, right], 4: [top, right],
      6: [top, bottom], 7: [left, top], 8: [left, top], 9: [top, bottom],
      11: [top, right], 12: [left, right], 13: [bottom, right], 14: [left, bottom],
    };
    const e = M[idx]; if (e) segs.push([e[0](), e[1]()]);
  }
  return segs;
}
// 等距三维矢量等高线（密集平滑，矢量地形图风格，琥珀色）+ 高程标注
function TerrainContour3D({ profiles }: { profiles: number[][] }) {
  const { conts, labels } = useMemo(() => {
    const rows = profiles.length;
    if (rows < 2 || !profiles[0]?.length) return { conts: [], labels: [] };
    const cols = profiles[0].length;
    let mn = Infinity, mx = -Infinity;
    for (const row of profiles) for (const e of row) { if (e < mn) mn = e; if (e > mx) mx = e; }
    const span = (mx - mn) || 1;
    // 等距斜视投影（原角度）：对称菱形 → 居中；底角出血到屏幕底以下 → 底部不留空
    const SX = 5.1, SY = 1.7, HZ = 155, CX = 720, CY = 732;
    const cx0 = (cols - 1) / 2, cy0 = (rows - 1) / 2;
    const proj = (gx: number, gy: number, e: number): [number, number] => {
      const dx = gx - cx0, dy = gy - cy0;
      return [CX + (dx - dy) * SX, CY + (dx + dy) * SY - ((e - mn) / span) * HZ];
    };
    const LEVELS = 34, LABEL_EVERY = 4;
    const out: { d: string; ln: number }[] = [];
    const labels: { x: number; y: number; angle: number; value: number; ln: number }[] = [];
    for (let l = 1; l < LEVELS; l++) {
      const ln = l / LEVELS, T = mn + span * ln;
      const segs = isoSegments(profiles, T);
      if (!segs.length) continue;
      const ps = segs.map((s) => [proj(s[0][0], s[0][1], T), proj(s[1][0], s[1][1], T)] as [number[], number[]]);
      out.push({ d: ps.map(([a, b]) => `M${a[0].toFixed(1)},${a[1].toFixed(1)} L${b[0].toFixed(1)},${b[1].toFixed(1)}`).join(" "), ln });
      // 在等高线上嵌入高程数字（每隔几层，沿线取若干点）
      if (l % LABEL_EVERY === 0 && ps.length > 10) {
        const value = Math.round(((T - mn) / span) * 760 + 40);
        const sorted = ps.slice().sort((a, b) => a[0][0] - b[0][0]);
        for (const frac of [0.28, 0.62, 0.85]) {
          const [a, b] = sorted[Math.floor(sorted.length * frac)];
          let angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
          if (angle > 90) angle -= 180; else if (angle < -90) angle += 180;
          labels.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, angle, value, ln });
        }
      }
    }
    return { conts: out, labels };
  }, [profiles]);
  return (
    <g>
      {conts.map((c, i) => (
        <path key={i} d={c.d} fill="none" stroke={lerpColor([122, 60, 22], [248, 184, 108], c.ln)}
          strokeWidth={0.45 + c.ln * 0.5} strokeOpacity={0.3 + 0.5 * c.ln} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {labels.map((L, i) => (
        <text key={"lb" + i} transform={`translate(${L.x.toFixed(1)},${L.y.toFixed(1)}) rotate(${L.angle.toFixed(1)})`}
          fontSize="7" fontFamily="monospace" fill={lerpColor([210, 140, 82], [255, 218, 156], L.ln)}
          stroke="#0a0a0a" strokeWidth="2.4" paintOrder="stroke" textAnchor="middle" dominantBaseline="central"
          style={{ letterSpacing: "0.06em", opacity: 0.92 }}>
          {L.value}
        </text>
      ))}
    </g>
  );
}

// 航迹 + 方形追踪框 + 数据标签（静态态势，真实感航迹）
const PLANE = "M0,-9 L1.6,-3 L8,2 L8,4 L1.6,2.2 L1.6,6 L4,8 L4,9 L0,8 L-4,9 L-4,8 L-1.6,6 L-1.6,2.2 L-8,4 L-8,2 L-1.6,-3 Z";

// 方形追踪框（四角括号）路径
function trackBox(x: number, y: number, h: number, a: number): string {
  const L = x - h, R = x + h, T = y - h, B = y + h;
  return `M${L},${T + a} L${L},${T} L${L + a},${T} M${R - a},${T} L${R},${T} L${R},${T + a}` +
    ` M${R},${B - a} L${R},${B} L${R - a},${B} M${L + a},${B} L${L},${B} L${L},${B - a}`;
}

// 平滑航迹：二次贝塞尔曲线（流畅，无抖动），逐段渐隐
function trackPoints(sx: number, sy: number, ex: number, ey: number, n = 44): [number, number][] {
  const cx = (sx + ex) / 2 + (sy - ey) * 0.16, cy = (sy + ey) / 2 + (ex - sx) * 0.16;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, mt = 1 - t;
    pts.push([mt * mt * sx + 2 * mt * t * cx + t * t * ex, mt * mt * sy + 2 * mt * t * cy + t * t * ey]);
  }
  return pts;
}

function Flight({ x, y, hdg, callsign, alt, spd, track, labelSide, color }: {
  x: number; y: number; hdg: number; callsign: string; alt: string; spd: string;
  track: [number, number]; labelSide: "left" | "right"; color: string;
}) {
  const [sx, sy] = track;
  const pts = trackPoints(sx, sy, x, y);
  const lx = labelSide === "left" ? x - 124 : x + 18;
  const ly = y - 26;
  return (
    <g>
      {/* 渐隐航迹（尾淡头亮）*/}
      {pts.slice(1).map((p, i) => {
        const t = (i + 1) / pts.length;
        return <line key={i} x1={pts[i][0]} y1={pts[i][1]} x2={p[0]} y2={p[1]}
          stroke={color} strokeOpacity={(0.04 + 0.5 * t).toFixed(3)} strokeWidth={(0.5 + 1.0 * t).toFixed(2)} strokeLinecap="round" />;
      })}
      {/* 历史航点 ping */}
      {pts.filter((_, i) => i % 9 === 0).map((p, i, arr) => (
        <circle key={i} cx={p[0]} cy={p[1]} r={1.3} fill={color} fillOpacity={(0.12 + 0.4 * (i / arr.length)).toFixed(3)} />
      ))}
      {/* 方形追踪框 + 航向短线 */}
      <path d={trackBox(x, y, 12, 5)} fill="none" stroke={color} strokeWidth="1.4" />
      <line x1={x} y1={y - 12} x2={x} y2={y - 19} stroke={color} strokeWidth="1" strokeOpacity="0.7" />
      <g transform={`translate(${x},${y}) rotate(${hdg}) scale(0.62)`}><path d={PLANE} fill={color} /></g>
      {/* 标签连接线 + 数据框 */}
      <line x1={labelSide === "left" ? lx + 110 : lx} y1={ly + 20} x2={labelSide === "left" ? x - 12 : x + 12} y2={y} stroke={color} strokeWidth="0.6" strokeOpacity="0.4" />
      <g transform={`translate(${lx},${ly})`} style={{ fontFamily: "monospace" }}>
        <rect x="0" y="0" width="110" height="46" fill="rgba(8,12,18,0.72)" stroke={color} strokeOpacity="0.55" strokeWidth="0.8" />
        <text x="7" y="15" fontSize="11" fontWeight="700" fill={color}>{callsign}</text>
        <text x="7" y="28" fontSize="9" fill="#9fb3c8">ALT {alt}</text>
        <text x="7" y="39" fontSize="9" fill="#9fb3c8">SPD {spd} · HDG {String(hdg).padStart(3, "0")}°</text>
      </g>
    </g>
  );
}

// 综合背景：经纬网 + 真实地形剖面 + 球体弧 + 航班追踪
function LandingBackdrop() {
  // 本地分形地形（高分辨率，密集平滑等高线，不依赖会限流的接口）
  const profiles = useMemo(() => genTerrain(), []);

  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {/* 极淡点阵网格（替代生硬线网，柔和不突兀） */}
      <div style={{ position: "absolute", inset: "-60px", animation: "ggipGridDrift 60s linear infinite alternate" }}>
        <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }}>
          <defs>
            <pattern id="ggip-dots" width="40" height="40" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="#3b82f6" fillOpacity="0.13" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#ggip-dots)" />
        </svg>
      </div>

      {/* 主场景（等比裁切铺满）：等高线 + 球体弧 + 航班 */}
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <defs>
          <radialGradient id="ggip-vig" cx="50%" cy="44%" r="62%">
            <stop offset="0%" stopColor="#0a0a0a" stopOpacity="0" />
            <stop offset="62%" stopColor="#0a0a0a" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#0a0a0a" stopOpacity="0.92" />
          </radialGradient>
          <radialGradient id="ggip-globe-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1c3e72" stopOpacity="0.25" />
            <stop offset="55%" stopColor="#13294a" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#0a0a0a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ggip-tfade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a0a0a" stopOpacity="1" />
            <stop offset="42%" stopColor="#0a0a0a" stopOpacity="1" />
            <stop offset="100%" stopColor="#0a0a0a" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* 三维分层等高线（喜马拉雅·珠峰，立体地形模型） */}
        {profiles.length > 0 && <TerrainContour3D profiles={profiles} />}
        {/* 顶部渐隐：把菱形后半（戳到上方的远角/远峰）整体没入黑暗，仅留前方立体山体 */}
        <rect x="0" y="170" width="1440" height="430" fill="url(#ggip-tfade)" />

        {/* 经纬线框地球（右上角柔和点缀 + 辉光） */}
        <g transform="translate(1335,200)">
          <circle r="380" fill="url(#ggip-globe-glow)" />
          <g fill="none" stroke="#5a9bd8" opacity="0.34">
            <circle r="320" strokeWidth="0.9" strokeOpacity="0.55" />
            {[-0.84, -0.56, -0.28, 0, 0.28, 0.56, 0.84].map((s, i) => {
              const rx = 320 * Math.sqrt(1 - s * s);
              return <ellipse key={"la" + i} cy={(s * 320).toFixed(1)} rx={rx.toFixed(1)} ry={(rx * 0.3).toFixed(1)} strokeWidth="0.55" strokeOpacity="0.4" />;
            })}
            {[0, 0.4, 0.72, 0.93].map((c, i) => {
              const rx = 320 * Math.cos(c * Math.PI / 2);
              return <ellipse key={"lo" + i} rx={Math.max(1, rx).toFixed(1)} ry="320" strokeWidth="0.55" strokeOpacity="0.36" />;
            })}
          </g>
        </g>

        {/* 静态航班追踪（仅保留左侧两个） */}
        <Flight x={430} y={270} hdg={118} callsign="CCA1532" alt="11,277m" spd="842km/h" track={[110, 95]} labelSide="right" color="#44ff88" />
        <Flight x={300} y={470} hdg={64} callsign="AFR277" alt="9,449m" spd="788km/h" track={[80, 560]} labelSide="right" color="#e0b020" />

        {/* 暗角，确保中部文字可读 */}
        <rect width="1440" height="900" fill="url(#ggip-vig)" />
      </svg>

      {/* 扫描线 */}
      <div style={{ position: "absolute", left: 0, right: 0, height: 2, background: "linear-gradient(90deg, transparent, rgba(68,255,136,0.45), transparent)", animation: "ggipScan 7s linear infinite" }} />
    </div>
  );
}

const ICON: Record<string, string> = {
  track: "M12 2 L14 9 L21 11 L14 13 L12 20 L10 13 L3 11 L10 9 Z",
  infra: "M4 20 V8 L8 5 L12 8 V20 M12 20 V11 L16 8 L20 11 V20 M2 20 H22",
  conflict: "M12 2 L3 7 V12 C3 17 7 21 12 22 C17 21 21 17 21 12 V7 Z M9 12 L15 12 M12 9 L12 15",
  weather: "M7 16 a4 4 0 0 1 0 -8 a5 5 0 0 1 9 2 a3.5 3.5 0 0 1 0 7 H8 M9 20 L8 22 M13 20 L12 22 M17 20 L16 22",
  osint: "M11 4 a7 7 0 1 0 0 14 a7 7 0 0 0 0 -14 M16 16 L21 21 M11 7 V11 L14 13",
  tools: "M4 18 L10 12 M3 7 L7 3 L10 6 L14 2 L18 6 M14 14 L20 20",
};

const FEATURES: { icon: string; title: string; desc: string }[] = [
  { icon: "track", title: "实时态势追踪", desc: "航班 ADS-B、船舶 AIS、在轨航天器 SGP4，三维真实高度分层渲染" },
  { icon: "infra", title: "全球基础设施", desc: "电网/油气/通信/供水(OpenInfraMap)、海底光缆、数据中心、核设施" },
  { icon: "conflict", title: "冲突与安全", desc: "实时战线(DeepStateMap)、全球冲突区、军事设施、僵尸网络 C2" },
  { icon: "weather", title: "气象与环境", desc: "风场/温度/降水/台风、空气质量、极光带、官方天气预警" },
  { icon: "osint", title: "OSINT 信源", desc: "GDELT 新闻、Telegram 地理情报、公共摄像头、互联网中断、OFAC 制裁检索" },
  { icon: "tools", title: "专业测量分析", desc: "测距测面、人群估算、路线规划、地形剖面、点位地质、OSM 即时查询" },
];

export default function LandingPage() {
  const setView = useUIStore((s) => s.setView);
  const [stats, setStats] = useState<{ aircraft: number | null; ships: number | null; sats: number | null; layers: number | null }>({
    aircraft: null, ships: null, sats: null, layers: null,
  });
  const [clock, setClock] = useState(new Date());

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setClock(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    // -1 作为"不可用"哨兵（如航班统计需后端数据库，未启用时优雅显示 —）
    apiClient.get("/aircraft/stats").then((r) => setStats((s) => ({ ...s, aircraft: r.data?.total_online ?? -1 }))).catch(() => setStats((s) => ({ ...s, aircraft: -1 })));
    apiClient.get("/ships/stats").then((r) => setStats((s) => ({ ...s, ships: r.data?.total ?? -1 }))).catch(() => setStats((s) => ({ ...s, ships: -1 })));
    apiClient.get("/space/satellites", { params: { groups: "stations,gnss,beidou,galileo,science,geo" } }).then((r) => setStats((s) => ({ ...s, sats: r.data?.count ?? -1 }))).catch(() => setStats((s) => ({ ...s, sats: -1 })));
    apiClient.get("/map/layers").then((r) => setStats((s) => ({ ...s, layers: (r.data?.overlays?.length ?? -1) }))).catch(() => setStats((s) => ({ ...s, layers: -1 })));
  }, []);

  const counters = [
    { label: "在线航班", value: stats.aircraft, unit: "架", live: true },
    { label: "在线船舶", value: stats.ships, unit: "艘", live: true },
    { label: "在轨航天器", value: stats.sats, unit: "个", live: true },
    { label: "数据图层", value: stats.layers, unit: "层", live: false },
  ];

  return (
    <div style={{
      position: "fixed", inset: 0, overflowY: "auto", background: "var(--bg)",
      color: "var(--text)", fontFamily: "var(--font-body)",
    }}>
      <LandingBackdrop />

      {/* 顶部 HUD 条 */}
      <div style={{
        position: "relative", display: "flex", justifyContent: "space-between", alignItems: "center",
        padding: "10px 18px", borderBottom: "1px solid var(--border)", fontFamily: "var(--font-mono)",
        fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em",
      }}>
        <span>GGIP // GLOBAL GEOSPATIAL INTELLIGENCE PLATFORM</span>
        <span style={{ display: "flex", gap: 14 }}>
          <span><span style={{ color: "var(--live)" }}>●</span> SYSTEM ONLINE</span>
          <span>{clock.toISOString().slice(11, 19)} UTC</span>
        </span>
      </div>

      {/* 主体 */}
      <div style={{ position: "relative", maxWidth: 1040, margin: "0 auto", padding: "0 24px 60px" }}>
        {/* Hero */}
        <div style={{ textAlign: "center", paddingTop: "9vh", animation: "ggipFadeUp 0.7s ease both" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.35em", color: "var(--accent-cyan)", marginBottom: 16 }}>
            实 时 · 全 球 · 多 源 情 报
          </div>
          <h1 style={{
            fontSize: "clamp(34px, 6vw, 60px)", fontWeight: 800, lineHeight: 1.05, margin: 0,
            letterSpacing: "-0.01em",
          }}>
            全球地理空间<span style={{ color: "var(--live)" }}>情报平台</span>
          </h1>
          <p style={{ maxWidth: 620, margin: "18px auto 0", fontSize: 15, lineHeight: 1.7, color: "var(--text-secondary)" }}>
            汇聚航空、海事、航天、能源、气象、冲突与开源情报，于一张 WebGL 地图上实现全球态势的实时感知、专业测量与多维分析。
          </p>

          <div style={{ marginTop: 30, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={() => setView("map")} style={{
              padding: "13px 34px", cursor: "pointer", fontSize: 15, fontWeight: 700,
              border: "1px solid var(--live)", color: "#0a0a0a", background: "var(--live)",
              letterSpacing: "0.05em", display: "flex", alignItems: "center", gap: 10,
            }}>
              进入地图
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 8 H12 M8 4 L12 8 L8 12" /></svg>
            </button>
          </div>
        </div>

        {/* 实时数据总量 */}
        <div style={{
          marginTop: 48, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 1,
          background: "var(--border)", border: "1px solid var(--border)", animation: "ggipFadeUp 0.7s 0.15s ease both",
        }}>
          {counters.map((c) => <Counter key={c.label} {...c} />)}
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-faint)", marginTop: 6, textAlign: "right" }}>
          <span style={{ color: "var(--live)" }}>●</span> 实时获取 · 数据随接入实况变化
        </div>

        {/* 功能特色 */}
        <div style={{ marginTop: 44 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.2em", color: "var(--text-dim)", marginBottom: 14, display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 24, height: 1, background: "var(--accent-cyan)" }} />核 心 能 力
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
            {FEATURES.map((f, i) => (
              <div key={f.title} style={{
                border: "1px solid var(--border)", background: "var(--surface)", padding: "16px 16px",
                display: "flex", gap: 13, animation: `ggipFadeUp 0.6s ${0.2 + i * 0.06}s ease both`,
                transition: "border-color 0.15s, background 0.15s",
              }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--live)"; e.currentTarget.style.background = "var(--surface-hover)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.background = "var(--surface)"; }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="1.4" style={{ flexShrink: 0, marginTop: 2 }}>
                  <path d={ICON[f.icon]} />
                </svg>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>{f.title}</div>
                  <div style={{ fontSize: 12, lineHeight: 1.6, color: "var(--text-dim)" }}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 覆盖 / 信源 */}
        <div style={{
          marginTop: 28, display: "flex", flexWrap: "wrap", gap: "8px 28px", justifyContent: "center",
          fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-muted)",
        }}>
          {["全球 7 万+ 机场", "3800+ 港口", "270 万公里输电网", "60+ 数据图层", "OSM 即时查询", "OSRM 路线规划"].map((t) => (
            <span key={t}><span style={{ color: "var(--accent-cyan)" }}>▪</span> {t}</span>
          ))}
        </div>

        {/* 页脚 */}
        <div style={{
          marginTop: 40, paddingTop: 16, borderTop: "1px solid var(--border)",
          fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-faint)", lineHeight: 1.8,
        }}>
          数据来源：OpenStreetMap · OpenInfraMap · Open-Meteo · USGS · NASA · NOAA SWPC · OpenSky · OurAirports · NGA · GDELT · abuse.ch · OpenSanctions · DeepStateMap · Macrostrat · OSRM(FOSSGIS)
          <div style={{ marginTop: 4 }}>GGIP · 仅供研究与态势感知展示用途 · 公开开源数据</div>
        </div>
      </div>
    </div>
  );
}

function Counter({ label, value, unit, live }: { label: string; value: number | null; unit: string; live: boolean }) {
  const n = useCountUp(value != null && value >= 0 ? value : 0);
  const unavailable = value != null && value < 0;
  return (
    <div style={{ background: "var(--surface)", padding: "18px 16px", textAlign: "center" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 5 }}>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 30, fontWeight: 800, color: value == null || unavailable ? "var(--text-faint)" : "var(--live)", lineHeight: 1 }}>
          {value == null ? "····" : unavailable ? "—" : n.toLocaleString()}
        </span>
        {!unavailable && <span style={{ fontSize: 11, color: "var(--text-dim)" }}>{unit}</span>}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 7, letterSpacing: "0.06em", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>
        {live && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--live)", animation: "ggipPulse 2s ease infinite" }} />}
        {label}
      </div>
    </div>
  );
}
