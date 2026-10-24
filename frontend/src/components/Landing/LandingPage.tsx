/**
 * 登录页 / 首页 —— 非对称控制台布局：左列简报（标题/进入/计数），右侧无边框
 * 循环视频（城市航拍/太空/自然），下方地形等高线与雷达式静态航班点缀，
 * 底部一整行核心能力条 + 数据源页脚。整屏不滚动（窄屏降级为可滚动单列）。
 * 无登录功能。配色沿用全局变量（近黑 + 白强调 + 磷光绿在线）。
 */

import { useEffect, useMemo, useRef, useState } from "react";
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

function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduce;
}

/* ══════════════════════════════════════════════════════════════
   地形：分形高程 → Marching Squares → Canvas（静态，仅在尺寸变化时重绘）
   ══════════════════════════════════════════════════════════════ */
const T_C = 260, T_R = 230, T_SEED = 11, T_SC = 0.05, T_LEVELS = 28;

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
function genGrid(): number[][] {
  let g: number[][] = [];
  for (let r = 0; r < T_R; r++) {
    const row: number[] = [];
    for (let c = 0; c < T_C; c++) row.push(fbm(c * T_SC, r * T_SC, T_SEED));
    g.push(row);
  }
  for (let pass = 0; pass < 2; pass++) {
    const ng: number[][] = g.map((row) => row.slice());
    for (let r = 1; r < T_R - 1; r++) for (let c = 1; c < T_C - 1; c++) {
      let s = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) s += g[r + dr][c + dc];
      ng[r][c] = s / 9;
    }
    g = ng;
  }
  return g;
}
// 热路径：每格都会跑，循环体里不建闭包（260×230×28 层 ≈ 170 万次进入）
function isoSegments(g: number[][], T: number): Float32Array {
  const out: number[] = [];
  for (let r = 0; r < T_R - 1; r++) {
    const g0 = g[r], g1 = g[r + 1];
    for (let c = 0; c < T_C - 1; c++) {
      const tl = g0[c], tr = g0[c + 1], br = g1[c + 1], bl = g1[c];
      let idx = 0;
      if (tl > T) idx |= 8;
      if (tr > T) idx |= 4;
      if (br > T) idx |= 2;
      if (bl > T) idx |= 1;
      if (idx === 0 || idx === 15) continue;
      const tX = c + (T - tl) / ((tr - tl) || 1e-9), tY = r;
      const rX = c + 1, rY = r + (T - tr) / ((br - tr) || 1e-9);
      const bX = c + 1 - (T - br) / ((bl - br) || 1e-9), bY = r + 1;
      const lX = c, lY = r + 1 - (T - bl) / ((tl - bl) || 1e-9);
      switch (idx) {
        case 1: case 14: out.push(lX, lY, bX, bY); break;
        case 2: case 13: out.push(bX, bY, rX, rY); break;
        case 3: case 12: out.push(lX, lY, rX, rY); break;
        case 4: case 11: out.push(tX, tY, rX, rY); break;
        case 6: case 9: out.push(tX, tY, bX, bY); break;
        case 7: case 8: out.push(lX, lY, tX, tY); break;
        case 5: out.push(tX, tY, rX, rY, bX, bY, lX, lY); break;
        case 10: out.push(lX, lY, tX, tY, bX, bY, rX, rY); break;
      }
    }
  }
  return new Float32Array(out);
}
function mixColor(a: number[], b: number[], t: number): string {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}
interface TerrainLevel { ln: number; segs: Float32Array; alt: number; }
function buildTerrainLevels(): TerrainLevel[] {
  const g = genGrid();
  let mn = Infinity, mx = -Infinity;
  for (let r = 0; r < T_R; r++) for (let c = 0; c < T_C; c++) {
    if (g[r][c] < mn) mn = g[r][c];
    if (g[r][c] > mx) mx = g[r][c];
  }
  const span = (mx - mn) || 1;
  const out: TerrainLevel[] = [];
  for (let l = 1; l < T_LEVELS; l++) {
    const ln = l / T_LEVELS;
    const segs = isoSegments(g, mn + span * ln);
    if (segs.length) out.push({ ln, segs, alt: Math.round(ln * 7600 + 400) });
  }
  return out;
}

function TerrainCanvas() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levels = useMemo(() => buildTerrainLevels(), []);

  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const rect = wrap.getBoundingClientRect();
      const W = Math.max(1, rect.width), H = Math.max(1, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 投影参数由容器尺寸推导：菱形必定盖满整条带，两端不缺角
      const SX = W / 220, SY = H / 160, HZ = H * 0.42, CX = W / 2, CY = H * 0.62;
      const cx0 = (T_C - 1) / 2, cy0 = (T_R - 1) / 2;

      ctx.lineCap = "round";
      for (let i = 0; i < levels.length; i++) {
        const L = levels[i], s = L.segs, lift = Math.pow(L.ln, 1.45), zoff = L.ln * HZ;
        ctx.beginPath();
        for (let k = 0; k < s.length; k += 4) {
          const dxa = s[k] - cx0, dya = s[k + 1] - cy0;
          const dxb = s[k + 2] - cx0, dyb = s[k + 3] - cy0;
          ctx.moveTo(CX + (dxa - dya) * SX, CY + (dxa + dya) * SY - zoff);
          ctx.lineTo(CX + (dxb - dyb) * SX, CY + (dxb + dyb) * SY - zoff);
        }
        ctx.strokeStyle = mixColor([56, 27, 11], [250, 200, 132], lift);
        ctx.globalAlpha = 0.13 + 0.5 * lift;
        ctx.lineWidth = 0.45 + lift * 0.65;
        ctx.stroke();

        if (i % 5 === 4 && s.length > 400) {
          ctx.globalAlpha = 0.42;
          ctx.fillStyle = mixColor([150, 100, 60], [255, 226, 176], lift);
          ctx.strokeStyle = "#0a0a0a"; ctx.lineWidth = 2.6;
          ctx.font = "6.5px monospace";
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          for (let q = 1; q <= 4; q++) {
            const kk = (Math.floor(s.length / 16 * q) * 4) % s.length;
            const ax = CX + ((s[kk] - cx0) - (s[kk + 1] - cy0)) * SX, ay = CY + ((s[kk] - cx0) + (s[kk + 1] - cy0)) * SY - zoff;
            const bx = CX + ((s[kk + 2] - cx0) - (s[kk + 3] - cy0)) * SX, by = CY + ((s[kk + 2] - cx0) + (s[kk + 3] - cy0)) * SY - zoff;
            let ang = Math.atan2(by - ay, bx - ax);
            if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
            ctx.save();
            ctx.translate((ax + bx) / 2, (ay + by) / 2); ctx.rotate(ang);
            ctx.strokeText(String(L.alt), 0, 0); ctx.fillText(String(L.alt), 0, 0);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      }
    };

    draw();
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    });
    ro.observe(wrap);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [levels]);

  return (
    <div className="ggipl-terrain" ref={wrapRef} aria-hidden>
      <canvas ref={canvasRef} />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   航班：二次雷达 / ATC 显示画法（静态，不闪烁）
     · 航迹 = 离散历史点迹（越旧越小越淡），巡航段近乎直线，仅带轻微转弯
     · 机头前方一条速度矢量线（预测位置）
   ══════════════════════════════════════════════════════════════ */
const PLANE_PATH = "M0,-9 L1.6,-3 L8,2 L8,4 L1.6,2.2 L1.6,6 L4,8 L4,9 L0,8 L-4,9 L-4,8 L-1.6,6 L-1.6,2.2 L-8,4 L-8,2 L-1.6,-3 Z";

function historyPoints(x: number, y: number, hdgDeg: number, len: number, bend: number, n: number): [number, number][] {
  const rad = hdgDeg * Math.PI / 180, dx = Math.sin(rad), dy = -Math.cos(rad);
  const sx = x - dx * len, sy = y - dy * len;
  const cx = (sx + x) / 2 - dy * bend, cy = (sy + y) / 2 + dx * bend;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, m = 1 - t;
    pts.push([m * m * sx + 2 * m * t * cx + t * t * x, m * m * sy + 2 * m * t * cy + t * t * y]);
  }
  return pts;
}
function bracketPath(L: number, T: number, R: number, B: number, a: number): string {
  return `M${L},${T + a} L${L},${T} L${L + a},${T}` +
    ` M${R - a},${T} L${R},${T} L${R},${T + a}` +
    ` M${R},${B - a} L${R},${B} L${R - a},${B}` +
    ` M${L + a},${B} L${L},${B} L${L},${B - a}`;
}

interface FlightSpec {
  x: number; y: number; hdg: number; cs: string; alt: string; spd: string;
  len: number; bend: number; vec: number; ly: number; color: string;
}
const FLIGHTS: FlightSpec[] = [
  // ly 相对机位：数据块摆在速度矢量指向的另一侧，避免压住矢量线
  { x: 210, y: 90, hdg: 116, cs: "CCA1532", alt: "11,277 m", spd: "842 km/h", len: 168, bend: 11, vec: 34, ly: -74, color: "#44ff88" },
  { x: 390, y: 205, hdg: 74, cs: "AFR277", alt: "9,449 m", spd: "788 km/h", len: 150, bend: -8, vec: 30, ly: 26, color: "#f8b86c" },
];

function FlightMark({ f }: { f: FlightSpec }) {
  const PLOTS = 9;
  const pts = useMemo(() => historyPoints(f.x, f.y, f.hdg, f.len, f.bend, PLOTS), [f]);
  const rad = f.hdg * Math.PI / 180, vx = Math.sin(rad), vy = -Math.cos(rad);
  const ex = f.x + vx * f.vec, ey = f.y + vy * f.vec;
  const w = 128, h = 47, lx = f.x + 24, ly = f.y + f.ly;
  const ay = ly + h / 2 < f.y ? ly + h : ly;

  return (
    <g>
      {/* 极淡连线：只交代航迹走向，不抢点迹 */}
      <path d={"M" + pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join("L")}
        fill="none" stroke={f.color} strokeOpacity="0.09" strokeWidth="0.8" />
      {/* 离散点迹：最旧最小最淡 */}
      {pts.map(([px, py], i) => {
        const t = i / (PLOTS - 1), s = 1.3 + 1.1 * t;
        return <rect key={i} x={px - s / 2} y={py - s / 2} width={s} height={s} fill={f.color} fillOpacity={0.1 + 0.45 * t * t} />;
      })}
      {/* 速度矢量：机头正前方，末端一道短横表示预测位置 */}
      <line x1={f.x + vx * 14} y1={f.y + vy * 14} x2={ex} y2={ey} stroke={f.color} strokeWidth="1" strokeOpacity="0.5" />
      <line x1={ex - vy * 3} y1={ey + vx * 3} x2={ex + vy * 3} y2={ey - vx * 3} stroke={f.color} strokeWidth="1" strokeOpacity="0.5" />
      {/* 四角括号锁定框 + 机型 */}
      <path d={bracketPath(f.x - 13, f.y - 13, f.x + 13, f.y + 13, 5)} fill="none" stroke={f.color} strokeWidth="1.4" strokeOpacity="0.85" />
      <g transform={`translate(${f.x},${f.y}) rotate(${f.hdg}) scale(0.6)`}><path d={PLANE_PATH} fill={f.color} /></g>
      {/* 引出线 + 数据牌 */}
      <line x1={f.x + 10} y1={f.y + (ay < f.y ? -10 : 10)} x2={lx} y2={ay} stroke={f.color} strokeWidth="0.7" strokeOpacity="0.4" />
      <circle cx={lx} cy={ay} r="1.6" fill={f.color} />
      <rect x={lx} y={ly} width={w} height={h} fill="rgba(8,11,16,0.55)" />
      <path d={bracketPath(lx, ly, lx + w, ly + h, 8)} fill="none" stroke={f.color} strokeWidth="1" strokeOpacity="0.7" />
      <g fontFamily="monospace">
        <text x={lx + 9} y={ly + 16} fontSize="11.5" fontWeight="700" fill={f.color} letterSpacing="0.06em">{f.cs}</text>
        <text x={lx + 9} y={ly + 29} fontSize="9" fill="#9aa6b2">ALT {f.alt}</text>
        <text x={lx + 9} y={ly + 41} fontSize="9" fill="#9aa6b2">SPD {f.spd} · HDG {String(f.hdg).padStart(3, "0")}°</text>
      </g>
    </g>
  );
}

function FlightTracks() {
  return (
    <div className="ggipl-flights" aria-hidden>
      <svg viewBox="0 0 620 300" preserveAspectRatio="xMidYMid meet">
        {FLIGHTS.map((f) => <FlightMark key={f.cs} f={f} />)}
      </svg>
    </div>
  );
}

export const ICON: Record<string, string> = {
  track: "M12 2 L14 9 L21 11 L14 13 L12 20 L10 13 L3 11 L10 9 Z",
  infra: "M4 20 V8 L8 5 L12 8 V20 M12 20 V11 L16 8 L20 11 V20 M2 20 H22",
  conflict: "M12 2 L3 7 V12 C3 17 7 21 12 22 C17 21 21 17 21 12 V7 Z M9 12 L15 12 M12 9 L12 15",
  weather: "M7 16 a4 4 0 0 1 0 -8 a5 5 0 0 1 9 2 a3.5 3.5 0 0 1 0 7 H8 M9 20 L8 22 M13 20 L12 22 M17 20 L16 22",
  osint: "M11 4 a7 7 0 1 0 0 14 a7 7 0 0 0 0 -14 M16 16 L21 21 M11 7 V11 L14 13",
  sim: "M12 2 V6 M12 18 V22 M2 12 H6 M18 12 H22 M12 12 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0 M12 12 m-2.4 0 a2.4 2.4 0 1 0 4.8 0 a2.4 2.4 0 1 0 -4.8 0",
  tools: "M4 18 L10 12 M3 7 L7 3 L10 6 L14 2 L18 6 M14 14 L20 20",
  recon: "M12 4 C8 8 8 16 12 20 M12 4 C16 8 16 16 12 20 M4 12 H20 M12 4 V20",
  economy: "M4 21 V11 M10 21 V5 M16 21 V14 M22 21 H2",
  broadcast: "M12 22 V13 M8.5 16.3 a5 5 0 0 1 7 0 M5 12.8 a10 10 0 0 1 14 0 M1.5 9.3 a15 15 0 0 1 21 0 M12 13 m-1.6 0 a1.6 1.6 0 1 0 3.2 0 a1.6 1.6 0 1 0 -3.2 0",
  globe: "M12 12 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M3 12 H21 M12 3 C8 7 8 17 12 21 M12 3 C16 7 16 17 12 21",
  pulse: "M2 12 H6 L9 5 L13 19 L16 12 H22",
  energy: "M13 2 L4 14 H11 L10 22 L20 9 H13 Z",
};

const FEATURES: { icon: string; title: string; desc: string }[] = [
  { icon: "track", title: "准实时目标追踪", desc: "航班 ADS-B · 船舶 AIS / 芬兰官方 AIS · 在轨航天器 SGP4 · 全球公交/地铁车辆" },
  { icon: "infra", title: "基础设施图层", desc: "电网(含实时负荷) · 油气 · 海底光缆 · 数据中心 · 核设施 · 道路拥堵/信号灯 · 三维建筑(日本/中欧) · 立体路网(车道线/人行横道)" },
  { icon: "conflict", title: "冲突与安全", desc: "战线态势 · 冲突区 · 台海周边军事活动(国防部通报) · 军事设施 · 僵尸网络 C2" },
  { icon: "weather", title: "气象与环境", desc: "风场/海流/海浪粒子 · 降水 · 静止卫星云图 · 台风与历史检索 · 模式探空 · 机场实测气象 / SIGMET · NDBC 浮标实测 · 全球气候 · 空气质量 · 官方预警" },
  { icon: "osint", title: "OSINT 信源", desc: "GDELT · Telegram 地理情报 · 制裁检索 · 监控画面(交通摄像头+公开直播) · 街景影像 · 众包三维模型" },
  { icon: "pulse", title: "宏观实时态势", desc: "跨领域脉搏：全球航班/船舶秒级 · 地震/气旋/火点/断网分钟级 · 纳指/国债/债务/原油/KEV 日级 · 实时情报流(新闻/科技/灾害/健康/自然/地震/断网/漏洞)可筛选并可定位" },
  { icon: "sim", title: "灾害与事件推演", desc: "核打击 · 地震 · 洪水 · 海啸 · 野火 · 风暴" },
  { icon: "tools", title: "专业测量与分析", desc: "战术标绘(军标/路径/选区) · 测距测面 · 密度/覆盖/视域分析 · 城市热环境估算 · 地形剖面 · 分层设色地形 · 雨滴流向(流路+流经水体分析) · 太阳直射点 · OSM 查询" },
  { icon: "recon", title: "网络情报 RECON", desc: "DNS/IP 情报 · WHOIS/SSL · CVE 检索 · 加密钱包追踪" },
  { icon: "economy", title: "经济与金融", desc: "财政部债务 · 世界银行 · 大宗贸易流 · 宏观利率/能源" },
  { icon: "broadcast", title: "广播电视与短波", desc: "全球电台 · 网络电视 · KiwiSDR 短波接收站" },
  { icon: "globe", title: "三维地球", desc: "Cesium 三维视角 · 全球地形与卫星影像 · 城市建筑 · 飞机、船舶与航天器 · 星空与太阳" },
  { icon: "energy", title: "能源与资源", desc: "电网负荷 · 油气燃料与进口 · 全球能源结构 · WRI 电厂清单 · 太阳能与风能资源评估" },
];

/**
 * 影像左缘的渐进模糊层。
 *
 * 关键在于「叠加」而不是「并排」：backdrop-filter 模糊的是它下方**已合成**的
 * 结果，所以这些层从上到下依次加深，有效模糊沿 x 轴连续累积（σ 总 = √Σσᵢ²），
 * 左缘约 30px、到 40% 处归零。
 *
 * 并排切条（无论切多细、是否加透明度羽化）都做不到：每条只对原始画面采样，
 * 边界处是「blur(a) 的画面」与「blur(b) 的画面」在做溶解，高对比处必然留下
 * 重影接缝——这正是之前反复出现竖线的原因。
 *
 * from/to 为占影像宽度的百分比：from 之前保持满强度，到 to 处淡出为零。
 */
const FILM_BLUR_LAYERS = [
  { blur: 1, from: 26, to: 40 },
  { blur: 2, from: 21, to: 34 },
  { blur: 4, from: 16, to: 28 },
  { blur: 8, from: 11, to: 22 },
  { blur: 16, from: 6, to: 15 },
  { blur: 24, from: 2, to: 9 },
];

export default function LandingPage() {
  const setView = useUIStore((s) => s.setView);
  const reduceMotion = usePrefersReducedMotion();
  const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  const showVideo = !reduceMotion && !saveData;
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
    { label: "追踪中航班", value: stats.aircraft, unit: "架", live: true },
    { label: "追踪中船舶", value: stats.ships, unit: "艘", live: true },
    { label: "在轨航天器", value: stats.sats, unit: "个", live: true },
    { label: "可用图层", value: stats.layers, unit: "层", live: false },
  ];
  const resolvedStats = Object.values(stats).filter((value) => value !== null);
  const healthyStats = resolvedStats.filter((value) => value !== -1).length;
  const systemState = resolvedStats.length === 0
    ? { label: "SYSTEM CHECKING", color: "var(--text-faint)" }
    : healthyStats === 0
      ? { label: "SYSTEM OFFLINE", color: "var(--red)" }
      : healthyStats < resolvedStats.length
        ? { label: "SYSTEM DEGRADED", color: "var(--accent-warm, #d8a840)" }
        : { label: "SYSTEM ONLINE", color: "var(--live)" };

  return (
    <div style={{ position: "fixed", inset: 0, overflowY: "auto", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-body)" }}>
      <style>{LANDING_CSS}</style>
      <div className="ggipl-page">
        <header className="ggipl-hud">
          <span>GGIP <b>//</b> GLOBAL GEOSPATIAL INTELLIGENCE PLATFORM</span>
          <span className="ggipl-hud-r">
            <span style={{ color: systemState.color }}><span className="ggipl-led" style={{ background: systemState.color, boxShadow: `0 0 7px ${systemState.color}` }} /> {systemState.label}</span>
            <span>{clock.toISOString().slice(11, 19)} UTC</span>
          </span>
        </header>

        <main className="ggipl-stage">
          {/* 右侧无边框循环影像：左缘模糊 + 同色渐变羽化融入背景 */}
          <div className="ggipl-film" aria-hidden>
            {showVideo ? (
              <video
                className="ggipl-film-media"
                muted loop playsInline preload="metadata" autoPlay
                poster="/media/landing-loop.jpg"
              >
                <source src="/media/landing-loop.webm" type="video/webm" />
                <source src="/media/landing-loop.mp4" type="video/mp4" />
              </video>
            ) : (
              <div className="ggipl-film-media ggipl-film-poster" />
            )}
            {FILM_BLUR_LAYERS.map(({ blur, from, to }) => {
              const mask = `linear-gradient(90deg, #000 0%, #000 ${((from / to) * 100).toFixed(1)}%, transparent 100%)`;
              return (
                <div
                  key={blur}
                  className="ggipl-film-blur"
                  style={{
                    width: `${to}%`,
                    backdropFilter: `blur(${blur}px)`,
                    WebkitBackdropFilter: `blur(${blur}px)`,
                    maskImage: mask,
                    WebkitMaskImage: mask,
                  }}
                />
              );
            })}
            <div className="ggipl-film-fade" />
          </div>

          <TerrainCanvas />
          <FlightTracks />

          <div className="ggipl-brief">
            <div className="ggipl-eyebrow ggipl-rise">多 源 汇 聚 · 公 开 情 报</div>
            <h1 className="ggipl-h1 ggipl-rise ggipl-d1">全球地理空间<span className="ggipl-live">情报平台</span></h1>
            <div className="ggipl-h1sub ggipl-rise ggipl-d1">GLOBAL GEOSPATIAL INTELLIGENCE PLATFORM · 无需登录</div>
            <p className="ggipl-lede ggipl-rise ggipl-d2">
              汇聚航空、海事、航天、能源、气象、冲突与开源情报，在一张可交互的全球地图上呈现世界的联系与变化。追踪飞机、船舶与在轨航天器，探索地形、城市与基础设施，在平面地图和三维地球之间切换视角。结合测量、标绘、历史回放与情景推演，从全球态势深入到每一个地点的细节；宏观工作台的「实时」页还把航班与船舶、灾害与断网、金融与漏洞等跨领域脉搏集中到一屏，并附一条可筛选、可定位的多源实时情报流（其中的新闻为机器筛选、未经人工核实）。
            </p>
            <div className="ggipl-actions ggipl-rise ggipl-d2">
              <button className="ggipl-btn" onClick={() => setView("map")}>
                进入地图
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 8 H12 M8 4 L12 8 L8 12" /></svg>
              </button>
              <button className="ggipl-btn ggipl-btn-g" onClick={() => setView("sources")}>
                数据源与覆盖
              </button>
            </div>
            <div className="ggipl-counters ggipl-rise ggipl-d3">
              {counters.map((c) => <Counter key={c.label} {...c} />)}
            </div>
            <p className="ggipl-ct-note ggipl-rise ggipl-d3">
              以上为本次打开页面时向各统计接口取得的一次快照：航班、船舶来自 ADS-B 与 AIS 公开信源，在轨航天器按选定星组的 TLE 推算，可用图层为当前可加载的叠加图层数；显示「—」表示该接口未启用或暂不可达。
            </p>
          </div>
        </main>

        <div className="ggipl-rail">
          <div className="ggipl-caps">
            {FEATURES.map((f) => (
              <button key={f.title} type="button" className="ggipl-cap" onClick={() => setView("map")}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="1.5" aria-hidden><path d={ICON[f.icon]} /></svg>
                <span className="ggipl-cap-body">
                  <span className="ggipl-cap-t">{f.title}</span>
                  <span className="ggipl-cap-d">{f.desc}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="ggipl-foot">
            <span>数据来源 OpenStreetMap · OpenInfraMap · Open-Meteo · USGS · NASA · NOAA SWPC · OpenSky · OurAirports · NGA · GDELT · abuse.ch · OpenSanctions · DeepStateMap · Macrostrat · OSRM</span>
            <span>GGIP · 仅供研究与态势感知展示 · 公开开源数据</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Counter({ label, value, unit, live }: { label: string; value: number | null; unit: string; live: boolean }) {
  const n = useCountUp(value != null && value >= 0 ? value : 0);
  const unavailable = value != null && value < 0;
  return (
    <div className="ggipl-ct">
      <div className="ggipl-ct-n">
        <span style={{ color: value == null || unavailable ? "var(--text-faint)" : "var(--live)" }}>
          {value == null ? "····" : unavailable ? "—" : n.toLocaleString()}
        </span>
        {!unavailable && <span className="ggipl-ct-u">{unit}</span>}
      </div>
      <div className="ggipl-ct-l">
        {live && <i />}
        {label}
      </div>
    </div>
  );
}

const LANDING_CSS = `
.ggipl-page {
  height: 100dvh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  overflow: hidden;
}
:focus-visible { outline: 1px solid var(--live); outline-offset: 3px; }

.ggipl-hud {
  position: relative; z-index: 8;
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
  padding: 10px clamp(20px, 4vw, 80px);
  border-bottom: 1px solid var(--border);
  font-family: var(--font-mono); font-size: 10px;
  letter-spacing: 0.1em; color: var(--text-dim);
}
.ggipl-hud b { font-weight: 400; color: var(--text-secondary); }
.ggipl-hud-r { display: flex; gap: 18px; align-items: center; }
.ggipl-led {
  display: inline-block; width: 5px; height: 5px; border-radius: 50%;
  background: var(--live); box-shadow: 0 0 7px var(--live);
  animation: ggipPulse 2.4s ease-in-out infinite;
}

.ggipl-stage {
  position: relative; overflow: hidden;
  display: flex; align-items: flex-start;
  padding: clamp(18px, 6vh, 70px) clamp(20px, 4vw, 80px) 0;
}

.ggipl-film { position: absolute; top: 0; right: 0; bottom: 0; left: 42%; z-index: 1; }
.ggipl-film-media {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  object-fit: cover; display: block; background: #04060c;
}
.ggipl-film-poster {
  background: #04060c url("/media/landing-loop.jpg") center / cover no-repeat;
}
/* 逐层叠加的渐进模糊，宽度/模糊/遮罩由 FILM_BLUR_LAYERS 逐层注入（见该常量注释）。 */
.ggipl-film-blur { position: absolute; top: 0; bottom: 0; left: 0; pointer-events: none; }
.ggipl-film-fade {
  position: absolute; inset: 0; pointer-events: none;
  background:
    linear-gradient(90deg,
      #0a0a0a 0%, rgba(10,10,10,0.93) 10%, rgba(10,10,10,0.62) 22%,
      rgba(10,10,10,0.28) 34%, rgba(10,10,10,0.06) 46%, rgba(10,10,10,0) 56%),
    linear-gradient(180deg,
      #0a0a0a 0%, rgba(10,10,10,0.5) 8%, rgba(10,10,10,0) 24%,
      rgba(10,10,10,0) 76%, rgba(10,10,10,0.45) 94%, rgba(10,10,10,0.82) 100%);
}

.ggipl-terrain {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 3;
  height: min(40%, 360px); pointer-events: none;
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 40%);
          mask-image: linear-gradient(180deg, transparent 0%, #000 40%);
}
.ggipl-terrain canvas { width: 100%; height: 100%; display: block; }

.ggipl-flights {
  position: absolute; z-index: 4; pointer-events: none;
  left: 34%; top: 13%; width: min(38%, 620px); height: 30%;
}
.ggipl-flights svg { width: 100%; height: 100%; display: block; overflow: visible; }

.ggipl-brief { position: relative; z-index: 5; width: min(52%, 700px); }

.ggipl-eyebrow {
  font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.44em;
  color: var(--accent-cyan); display: flex; align-items: center; gap: 12px;
  margin-bottom: clamp(12px, 2vh, 22px);
}
.ggipl-eyebrow::before { content: ""; width: 26px; height: 1px; background: var(--accent-cyan); opacity: .7; }

.ggipl-h1 {
  margin: 0;
  font-size: clamp(30px, min(4.6vw, 7.4vh), 62px);
  font-weight: 800; line-height: 1.04; letter-spacing: -0.015em;
}
.ggipl-h1 .ggipl-live { color: var(--live); }

.ggipl-h1sub {
  margin-top: clamp(10px, 1.6vh, 16px); padding-top: clamp(9px, 1.4vh, 14px);
  border-top: 1px solid var(--border);
  font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.24em;
  color: var(--text-muted);
}
.ggipl-lede {
  margin: clamp(12px, 2.2vh, 22px) 0 0; max-width: 540px;
  font-size: clamp(13px, 1.6vh, 15px); line-height: 1.8; color: var(--text-secondary);
}

.ggipl-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: clamp(16px, 3vh, 30px); }
.ggipl-btn {
  font-family: var(--font-body); font-size: 14px; font-weight: 700; letter-spacing: .06em;
  padding: 12px 28px; cursor: pointer;
  border: 1px solid var(--live); background: var(--live); color: var(--on-accent);
  display: inline-flex; align-items: center; gap: 10px;
  transition: box-shadow .18s, transform .18s;
}
.ggipl-btn:hover { box-shadow: 0 0 0 1px var(--live), 0 0 24px rgba(68,255,136,.32); transform: translateY(-1px); }
.ggipl-btn-g { border-color: var(--border-strong); background: none; color: var(--text-secondary); font-weight: 500; }
.ggipl-btn-g:hover { border-color: var(--text-dim); color: var(--text); box-shadow: none; }

.ggipl-counters { margin-top: clamp(18px, 3.2vh, 34px); display: flex; flex-wrap: wrap; gap: 0 clamp(18px, 2.6vw, 40px); }
.ggipl-ct { padding-right: clamp(18px, 2.6vw, 40px); border-right: 1px solid var(--border); }
.ggipl-ct:last-child { border-right: 0; padding-right: 0; }
.ggipl-ct-n {
  font-family: var(--font-mono); font-variant-numeric: tabular-nums;
  font-size: clamp(19px, 2.5vh, 27px); font-weight: 800; line-height: 1;
}
.ggipl-ct-u { font-size: 10px; color: var(--text-dim); margin-left: 3px; font-family: var(--font-body); font-weight: 400; }
.ggipl-ct-l { margin-top: 8px; font-size: 11px; color: var(--text-dim); letter-spacing: .05em; display: flex; align-items: center; gap: 6px; }
.ggipl-ct-l i { width: 5px; height: 5px; border-radius: 50%; background: var(--live); animation: ggipPulse 2.4s ease-in-out infinite; }
.ggipl-ct-note {
  margin: clamp(9px, 1.4vh, 14px) 0 0; max-width: 540px;
  font-family: var(--font-mono); font-size: 9.5px; line-height: 1.65;
  color: var(--text-faint);
}

.ggipl-rail { position: relative; z-index: 8; background: var(--bg-1); backdrop-filter: blur(8px); }
:root[data-theme="light"] .ggipl-film-fade {
  background: linear-gradient(90deg, var(--bg) 0%, rgba(238,241,245,.96) 10%, rgba(238,241,245,.80) 22%, rgba(238,241,245,.38) 42%, transparent 64%), linear-gradient(180deg, var(--bg) 0%, transparent 24%, transparent 76%, var(--bg) 100%);
}
.ggipl-caps { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border-top: 1px solid var(--border); }
/* 12 张等宽卡：桌面每行 6 张，窄屏每行 2 张。 */
.ggipl-cap:nth-child(6n), .ggipl-cap:last-child { border-right: 0; }
.ggipl-cap:nth-child(n+7) { border-top: 1px solid var(--border-subtle); }
/* 能力卡是真按钮（点击进入地图），因此需要完整重置浏览器默认按钮样式 */
.ggipl-cap {
  -webkit-appearance: none; appearance: none;
  margin: 0; width: 100%; background: none; color: inherit;
  font: inherit; text-align: left; cursor: pointer;
  padding: clamp(9px, 1.5vh, 15px) clamp(10px, 1.3vw, 20px);
  border: 0; border-right: 1px solid var(--border-subtle);
  display: flex; gap: 10px; align-items: flex-start;
  transition: background .16s, box-shadow .16s;
}
.ggipl-cap:last-child { border-right: 0; }
/* 描边用 inset 阴影而不是 border，避免 hover 时挤动网格 */
.ggipl-cap:hover { background: var(--surface); box-shadow: inset 0 0 0 1px var(--live); }
.ggipl-cap svg { flex: 0 0 auto; margin-top: 1px; }
.ggipl-cap-body { display: block; }
.ggipl-cap-t { display: block; margin: 0 0 3px; font-size: 12.5px; font-weight: 700; color: var(--text); line-height: 1.3; }
.ggipl-cap-d { display: block; margin: 0; font-size: 10.5px; line-height: 1.5; color: var(--text-muted); }

.ggipl-foot {
  padding: 8px clamp(20px, 4vw, 80px) 10px; border-top: 1px solid var(--border);
  font-family: var(--font-mono); font-size: 9px; color: var(--text-faint); line-height: 1.7;
  display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap;
}
.ggipl-foot span { color: var(--text-muted); }

.ggipl-rise { animation: ggipFadeUp .75s cubic-bezier(.22,.8,.28,1) both; }
.ggipl-d1 { animation-delay: .07s; } .ggipl-d2 { animation-delay: .15s; }
.ggipl-d3 { animation-delay: .23s; } .ggipl-d4 { animation-delay: .33s; }

@media (prefers-reduced-motion: reduce) {
  .ggipl-page *, .ggipl-page *::before, .ggipl-page *::after { animation: none !important; transition: none !important; }
}

@media (max-width: 1200px) {
  .ggipl-flights { left: 30%; width: min(46%, 560px); }
}
@media (max-width: 900px) {
  .ggipl-page { height: auto; min-height: 100dvh; }
  .ggipl-stage { padding-bottom: 260px; }
  .ggipl-brief { width: 100%; }
  .ggipl-film { left: 0; opacity: .45; }
  .ggipl-film-fade { background: linear-gradient(180deg, rgba(10,10,10,.7) 0%, rgba(10,10,10,.5) 40%, #0a0a0a 100%); }
  .ggipl-film-blur { display: none; }
  .ggipl-flights { left: 4%; width: 92%; top: auto; bottom: 190px; height: 150px; }
  .ggipl-caps { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ggipl-cap { border-bottom: 1px solid var(--border-subtle); }
  .ggipl-cap:nth-child(6n) { border-right: 1px solid var(--border-subtle); }
  .ggipl-cap:nth-child(2n) { border-right: 0; }
}
`;
