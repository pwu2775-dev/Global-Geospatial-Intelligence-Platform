/**
 * 目录页左上角的「旅行者的伟大旅程」动态画面。
 * - 两艘旅行者外形相同，画面只画一艘；读数同时给出旅行者 1 号与 2 号此刻离地球的距离。
 * - 线框来自 NASA 3D Resources 的「Voyager Probe (A)」模型（NASA/JPL-Caltech），离线提取全部折痕边（≥20°）
 *   后以矢量线段随代码发布（voyagerWire.json，约 1.56 万条），不在运行时加载网格。早先用的 (B) 模型只保留了
 *   最长的 3600 条边，仪器与 RTG 等小部件被截掉，看起来缺边少角。
 * - 姿态与真实飞行一致：探测器朝画面右后方飞行，星尘向左前方掠过；高增益天线的抛物面
 *   朝向航向的反方向——也就是回望地球。
 * - 距离为实时计算：DE440 的地球位置与 JPL Horizons 的探测器星历在「此刻」与「一小时后」
 *   各取一次，中间按线性变化率逐帧推进，读数连续跳动而不必持续请求后端。
 */
import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import type { CraftPosition, Snapshot } from "./solarTypes";
// NASA 标志（维基共享资源矢量，已检查无脚本）以内联 SVG 渲染，才能单独驱动红色「矢量」丝带的旋转动画。
import nasaSvg from "./nasaMeatball.svg?raw";
import { composeApolloModel, drawApollo, setEarthCoast, drawCassini, makeApolloState, makeCassiniState, type ApolloModel, type EarthCoast, type MeshData, type Wire as SceneWire } from "./heroScenes";
import { useStoredState } from "./solarPrefs";
import { SOLAR_STORIES, type SolarStory } from "./solarStories";

// NASA 直播（「LIVE EVENT STARTS SOON」）里的动态标志：红色矢量与字母不动，一段短弧沿倾斜的
// 轨道椭圆绕球体飞行——从右下方升起、越过顶部、从左侧落下并收成一个点，约 2.4 秒一圈并有停顿。
// 这里在原标志上叠一条同样倾角的椭圆，用 stroke-dashoffset 让短弧沿椭圆逆时针移动。
// 椭圆参数拟合自原标志里的静态轨道（包围盒约 42.7×49.9，中心 51.2,43.5）；静态轨道本身隐藏，与直播一致。
const NASA_ORBIT = '<g class="nasa-orbit-anim" transform="rotate(-40 51.15 43.45)"><ellipse cx="51.15" cy="43.45" rx="15" ry="28" pathLength="100" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="22 78"/></g>';
const NASA_ANIMATED = nasaSvg.replace(/<\?xml[^>]*>/, "").replace('<path d="M44.884', '<path class="nasa-orbit-static" d="M44.884').replace("</svg>", `${NASA_ORBIT}</svg>`);

const AU_KM = 149_597_870.7;
const LIGHT_KM_S = 299_792.458;
const PROBES = [
  { id: -31, name: "旅行者 1 号", en: "VOYAGER 1", launched: "1977-09-05" },
  { id: -32, name: "旅行者 2 号", en: "VOYAGER 2", launched: "1977-08-20" },
] as const;

export interface VoyagerRange { km: number; rateKmS: number; atMs: number }

/** 两个时刻的地心距离 → 距离与径向变化率。纯函数，便于测试。 */
export function rangeFromSamples(d0Km: number, d1Km: number, t0Ms: number, t1Ms: number): VoyagerRange {
  const seconds = Math.max(1, (t1Ms - t0Ms) / 1000);
  return { km: d0Km, rateKmS: (d1Km - d0Km) / seconds, atMs: t0Ms };
}
export function rangeAt(range: VoyagerRange, nowMs: number): number {
  return range.km + range.rateKmS * ((nowMs - range.atMs) / 1000);
}
export function formatLightTime(km: number): string {
  const total = Math.max(0, Math.round(km / LIGHT_KM_S));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return `${h} 小时 ${String(m).padStart(2, "0")} 分 ${String(s).padStart(2, "0")} 秒`;
}
/** 任务已飞行的天数（按 UTC 日历日）。 */
export function missionDays(launchedIso: string, nowMs: number): number {
  return Math.floor((nowMs - Date.parse(`${launchedIso}T00:00:00Z`)) / 86_400_000);
}

async function distancesKm(at: Date, signal: AbortSignal): Promise<Record<number, number>> {
  const iso = at.toISOString();
  const [planets, craft] = await Promise.all([
    apiClient.get<Snapshot>("/space/solar-system/positions", { params: { at: iso }, signal }),
    apiClient.get<{ spacecraft: CraftPosition[] }>("/space/solar-system/spacecraft-positions", { params: { at: iso }, signal, timeout: 90_000 }),
  ]);
  const earth = planets.data.bodies.find(b => b.id === 399)?.position_au;
  if (!earth) throw new Error("no earth");
  const out: Record<number, number> = {};
  for (const probe of PROBES) {
    const p = craft.data.spacecraft.find(c => c.id === probe.id && c.available)?.position_au;
    if (p) out[probe.id] = Math.hypot(p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]) * AU_KM;
  }
  return out;
}

function useVoyagerRanges(active: boolean) {
  const [ranges, setRanges] = useState<Record<number, VoyagerRange>>({});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const load = async () => {
      const t0 = Date.now(), t1 = t0 + 3_600_000;
      try {
        const [d0, d1] = await Promise.all([distancesKm(new Date(t0), controller.signal), distancesKm(new Date(t1), controller.signal)]);
        if (controller.signal.aborted) return;
        const next: Record<number, VoyagerRange> = {};
        for (const probe of PROBES) if (d0[probe.id] && d1[probe.id]) next[probe.id] = rangeFromSamples(d0[probe.id], d1[probe.id], t0, t1);
        setRanges(next); setFailed(!Object.keys(next).length);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    };
    void load();
    const timer = window.setInterval(load, 30 * 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [active]);
  return { ranges, failed };
}

interface Wire { scale: number; points: number[]; lines: number[]; soft: number[]; boom?: Uint8Array }

// 线框取自 NASA 3D Resources「Voyager Probe (A)」（结构完整：十边形本体、扫描平台、RTG 臂与高增益天线）。
// 归一化坐标里天线开口朝 +Y，RTG 臂沿 +Z；枢轴取天线与本体之间，使整机重心落在画面指定位置。
const PIVOT: [number, number, number] = [0, -0.11, -0.13];
const DUST = 170;
// 星尘在相机坐标里的速度（x 右、y 上、z 朝屏幕里）：向左、朝镜头掠过 → 探测器朝右后方飞。
const DUST_V: [number, number, number] = [-1.3, 0.08, -1.05];

/** 标出远离本体的线段（磁强计桁架）：桁架格构很密，按本体同样的亮度画会糊成一根白棒。 */
function markBoom(wire: Wire): Wire {
  const boom = new Uint8Array(wire.lines.length / 2);
  const far = (i: number) => Math.hypot(wire.points[i * 3] / wire.scale - PIVOT[0], wire.points[i * 3 + 1] / wire.scale - PIVOT[1], wire.points[i * 3 + 2] / wire.scale - PIVOT[2]) > 0.62;
  for (let k = 0; k < boom.length; k++) boom[k] = far(wire.lines[k * 2]) && far(wire.lines[k * 2 + 1]) ? 1 : 0;
  return { ...wire, boom };
}

type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * 姿态基：模型 +Y（天线开口）→ 航向反方向 D；桁架 → 右上后方 T。返回模型 X/Y/Z 轴在相机坐标里的方向。
 * 纯函数，导出供测试校验「天线背对航向」。
 */
export function voyagerBasis(time: number): { x: V3; y: V3; z: V3 } {
  const sway = Math.sin(time * 0.23) * 0.06, nod = Math.sin(time * 0.31) * 0.04;
  // 星尘速度方向 = 航向的反方向（探测器向前飞，周围物质相对它向后掠过）
  // 在此基础上再朝镜头偏约 12°，让观者能看到天线盘面的正面，而不是几乎侧对的一条椭圆。
  const D = norm([DUST_V[0] + sway, DUST_V[1] + nod, DUST_V[2] * 1.45 - sway]);
  // 模型 +Z（RTG 臂）取水平朝右前方、科学仪器臂朝左后方，与天线轴正交——经典的旅行者 3/4 视角。
  const U: V3 = [0.62 + nod, 0.12, -0.77 + sway];
  const k = dot(U, D);
  const E = norm([U[0] - k * D[0], U[1] - k * D[1], U[2] - k * D[2]]);
  return { x: cross(D, E), y: D, z: E };
}

function drawScene(canvas: HTMLCanvasElement, wire: Wire | null, dust: Float32Array, time: number, dt: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  // 目录页里画面向右多铺一段「淡出区」（CSS 变量 --voyager-bleed），构图仍按原来的宽度居中，淡出区只延伸星空
  // 变量值是 clamp() 表达式、取不到像素，所以用文字层右内边距（= 淡出区 + 18px）反推
  let bleed = 0;
  if (getComputedStyle(canvas).getPropertyValue("--voyager-bleed").trim()) {
    const copy = canvas.nextElementSibling as HTMLElement | null;
    bleed = copy ? Math.max(0, Math.min(w * 0.5, Number.parseFloat(getComputedStyle(copy).paddingRight) - 18 || 0)) : 0;
  }
  const we = w - bleed;
  const cx = we * 0.64, cy = h * 0.38, focal = Math.min(we * 0.75, h * 1.7);

  // ── 星尘：带拖尾的线段，近处粗亮、远处细暗；少量暖色作远方恒星 ──
  const [vx, vy, vz] = DUST_V;
  ctx.lineCap = "round";
  for (let i = 0; i < DUST; i++) {
    const o = i * 4;
    const speed = dust[o + 3];
    dust[o] += vx * speed * dt; dust[o + 1] += vy * speed * dt; dust[o + 2] += vz * speed * dt;
    // 星尘主要朝镜头涌来：在远处整幅重生，形成从右后方灭点向外辐射的高速感
    if (dust[o] < -3.4 || dust[o + 2] < 0.2) { dust[o] = (Math.random() - 0.2) * 4.6; dust[o + 1] = (Math.random() - 0.5) * 2.6; dust[o + 2] = 2.8 + Math.random() * 1.6; }
    const z = dust[o + 2], f = focal / (z + 1.2);
    const x1 = cx + dust[o] * f, y1 = cy - dust[o + 1] * f;
    const tail = 0.09 * speed;
    const zt = z - vz * tail, ft = focal / (zt + 1.2);
    const x2 = cx + (dust[o] - vx * tail) * ft, y2 = cy - (dust[o + 1] - vy * tail) * ft;
    const near = Math.max(0, 1 - z / 4.2);
    const warm = i % 23 === 0;
    ctx.strokeStyle = warm ? `rgba(255,214,160,${(0.15 + near * 0.5).toFixed(3)})` : `rgba(186,212,255,${(0.08 + near * 0.55).toFixed(3)})`;
    ctx.lineWidth = 0.45 + near * 1.4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  if (!wire) return;

  const { x: X, y: Y, z: Z } = voyagerBasis(time);
  const bob = Math.sin(time * 0.6) * 0.01;
  const size = 2.5, depth = 2.9;
  const project = (px: number, py: number, pz: number, out: number[], at: number) => {
    const mx = (px / wire.scale - PIVOT[0]) * size, my = (py / wire.scale - PIVOT[1]) * size, mz = (pz / wire.scale - PIVOT[2]) * size;
    const x = mx * X[0] + my * Y[0] + mz * Z[0];
    const y = mx * X[1] + my * Y[1] + mz * Z[1] + bob;
    const z = mx * X[2] + my * Y[2] + mz * Z[2];
    const f = focal / (z + depth);
    out[at] = cx + x * f; out[at + 1] = cy - y * f; out[at + 2] = z;
  };
  const count = wire.points.length / 3;
  const screen = drawScene.scratch.length >= count * 3 ? drawScene.scratch : (drawScene.scratch = new Array<number>(count * 3));
  for (let i = 0; i < count; i++) project(wire.points[i * 3], wire.points[i * 3 + 1], wire.points[i * 3 + 2], screen, i * 3);

  // 天线盘面：半透明填充 + 经纬线，读得出「一口朝向地球的锅」
  const a = [0, 0, 0], b = [0, 0, 0];
  ctx.strokeStyle = "rgba(140,200,240,0.26)"; ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let k = 0; k + 5 < wire.soft.length; k += 6) {
    project(wire.soft[k], wire.soft[k + 1], wire.soft[k + 2], a, 0);
    project(wire.soft[k + 3], wire.soft[k + 4], wire.soft[k + 5], b, 0);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
  if (wire.boom) {
    ctx.strokeStyle = "rgba(130,180,225,0.22)"; ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let k = 0; k + 1 < wire.lines.length; k += 2) {
      if (!wire.boom[k >> 1]) continue;
      const i = wire.lines[k] * 3, j = wire.lines[k + 1] * 3;
      ctx.moveTo(screen[i], screen[i + 1]); ctx.lineTo(screen[j], screen[j + 1]);
    }
    ctx.stroke();
  }
  // 结构线按深度分三层描边：远处细而暗，近处亮，带轻微辉光
  const layers: [number, number, string, number][] = [
    [0.3, 9, "rgba(96,150,200,0.42)", 0.7],
    [-0.25, 0.3, "rgba(150,208,245,0.74)", 0.9],
    [-9, -0.25, "rgba(232,246,255,0.96)", 1.1],
  ];
  for (const [lo, hi, stroke, width] of layers) {
    ctx.strokeStyle = stroke; ctx.lineWidth = width;
    ctx.shadowColor = "rgba(120,200,255,0.55)"; ctx.shadowBlur = hi <= -0.25 ? 6 : 0;
    ctx.beginPath();
    for (let k = 0; k + 1 < wire.lines.length; k += 2) {
      if (wire.boom?.[k >> 1]) continue;
      const i = wire.lines[k] * 3, j = wire.lines[k + 1] * 3;
      const z = (screen[i + 2] + screen[j + 2]) / 2;
      if (z < lo || z >= hi) continue;
      ctx.moveTo(screen[i], screen[i + 1]); ctx.lineTo(screen[j], screen[j + 1]);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}
drawScene.scratch = [] as number[];

/** 工作区数据与模型来源：机构矢量 logo（维基共享资源），点击跳转官方首页。 */
const SOURCES = [
  { id: "nasa", name: "NASA", href: "https://www.nasa.gov/", logo: "/solar/logos/nasa.svg", note: "DE440 星历 · Horizons · SBDB · CNEOS · Eyes 与 3D Resources 模型（含空间站、哈勃、对地观测卫星、行星轨道器）· Solar System Treks · Black Marble 夜光" },
  { id: "jpl", name: "NASA/JPL-Caltech", href: "https://www.jpl.nasa.gov/", logo: "/solar/logos/jpl.svg", note: "Solar System Dynamics 组：DE440、Horizons、SBDB、CNEOS；NASA Eyes 由 JPL VTAD 制作" },
  { id: "esa", name: "ESA", href: "https://www.esa.int/", logo: "/solar/logos/esa.svg", note: "SciFleet 官方模型：贝皮可伦坡号、太阳轨道器（Blender 重建完整 PBR 材质）" },
  { id: "usgs", name: "USGS", href: "https://www.usgs.gov/", logo: "/solar/logos/usgs.svg", note: "Astrogeology 行星地质中心：卫星 / 矮行星全球镶嵌贴图、月球与火星 IAU 地名（行星命名表）" },
  { id: "sasclouds", name: "自然资源卫星遥感云服务平台", href: "https://www.sasclouds.com/", logo: "/solar/logos/sasclouds.png", note: "中国民用遥感卫星目录：高分、资源、海洋、陆地探测、高景等卫星的 NORAD 编号取自该平台轨道预测页的卫星目录，并经 TLE 源按名称核对；轨道位置由 TLE 计算，不依赖该平台" },
  { id: "norad", name: "NORAD", href: "https://celestrak.org/", logo: "/solar/logos/norad.svg", note: "地球轨道 76 个主要平台的公开两行根数（与 CelesTrak 同源，经 tle.ivanstanojevic.me 取得）：国际空间站、中国空间站与高分 / 资源 / 海洋 / 风云 / 陆地探测系列、日本 ALOS / GCOM / GOSAT / 向日葵、欧洲、印度与俄罗斯平台；SGP4 传播，精度约公里级，非实时遥测。中国与日本平台无开放授权三维模型，以默认标记显示" },
] as const;

export function SourceStrip() {
  return (
    <nav className="voyager-sources" aria-label="数据与模型来源">
      <span className="voyager-sources-label">DATA &amp; MODELS</span>
      <ul>
        {SOURCES.map(s => (
          <li key={s.id}>
            <a href={s.href} target="_blank" rel="noreferrer" title={`${s.name}：${s.note}（打开官方首页）`} className={`voyager-source is-${s.id}`}>
              {s.id === "nasa"
                ? <span className="nasa-meatball" role="img" aria-label="NASA" dangerouslySetInnerHTML={{ __html: NASA_ANIMATED }} />
                : <img src={s.logo} alt={s.name} draggable={false} />}
            </a>
          </li>
        ))}
      </ul>
      <span className="voyager-sources-note">距离由 Horizons 星历与 DE440 实时推算</span>
    </nav>
  );
}

/** 三幕画面：旅行者（实时距离）、卡西尼号的终章、阿波罗 13 号返航。后两幕是历史事件，数字取自任务公布的记录。 */
const SCENES = [
  { id: "voyager", label: "旅行者的伟大旅程", tag: "INTERSTELLAR MISSION · SINCE 1977", en: "The Grand Journey of the Voyagers" },
  { id: "cassini", label: "卡西尼号的壮丽终章", tag: "GRAND FINALE · 2017-09-15", en: "Cassini · The Grand Finale" },
  { id: "apollo13", label: "阿波罗 13 号：成功的失败", tag: "APOLLO 13 · APRIL 1970", en: "Apollo 13 · A Successful Failure" },
] as const;
const CASSINI_SOI = Date.UTC(2004, 6, 1), CASSINI_END = Date.UTC(2017, 8, 15);
/** 卡西尼号在土星轨道上的天数（2004-07-01 入轨 → 2017-09-15 坠入大气）。 */
export const CASSINI_ORBIT_DAYS = Math.round((CASSINI_END - CASSINI_SOI) / 86_400_000);

export default function VoyagerHero({ active, onLocate, onStory }: { active: boolean; onLocate?: (id: number) => void; onStory?: (story: SolarStory) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const readouts = useRef<Record<number, { km: HTMLElement | null; au: HTMLElement | null; light: HTMLElement | null }>>({});
  const [stored, setStored] = useStoredState<number>("hero-scene", 0);
  const sceneIndex = Number.isInteger(stored) && stored >= 0 && stored < SCENES.length ? stored : 0;
  const scene = SCENES[sceneIndex];
  const step = (delta: number) => setStored((sceneIndex + delta + SCENES.length) % SCENES.length);
  const { ranges, failed } = useVoyagerRanges(active && scene.id === "voyager");
  const rangesRef = useRef(ranges); rangesRef.current = ranges;
  const now = Date.now();

  useEffect(() => {
    if (!active || !canvas.current) return;
    const el = canvas.current;
    let wire: Wire | null = null, sceneWire: SceneWire | null = null, apolloModel: ApolloModel | null = null;
    let alive = true;
    const failSilently = () => { /* 线框缺失时仍显示背景与读数 */ };
    if (scene.id === "voyager") void import("./voyagerWire.json").then(mod => { if (alive) wire = markBoom((mod.default ?? mod) as unknown as Wire); }).catch(failSilently);
    else if (scene.id === "cassini") void import("./cassiniWire.json").then(mod => { if (alive) sceneWire = (mod.default ?? mod) as unknown as SceneWire; }).catch(failSilently);
    else void Promise.all([
      import("./apolloSmWire.json"), import("./apolloCmWire.json"), import("./lunarModuleWire.json"),
      import("./apolloSmMesh.json"), import("./apolloCmMesh.json"), import("./lunarModuleMesh.json"),
    ]).then(([sm, cm, lm, smMesh, cmMesh, lmMesh]) => {
      const pick = <T,>(m: { default?: unknown }) => (m.default ?? m) as unknown as T;
      if (alive) apolloModel = composeApolloModel({ sm: pick<SceneWire>(sm), cm: pick<SceneWire>(cm), lm: pick<SceneWire>(lm), smMesh: pick<MeshData>(smMesh), cmMesh: pick<MeshData>(cmMesh), lmMesh: pick<MeshData>(lmMesh) });
    }).catch(failSilently);
    if (scene.id === "apollo13") void import("./earthCoast.json").then(mod => { if (alive) setEarthCoast((mod.default ?? mod) as unknown as EarthCoast); }).catch(failSilently);
    const dust = new Float32Array(DUST * 4);
    for (let i = 0; i < DUST; i++) { dust[i * 4] = (Math.random() - 0.5) * 6.4; dust[i * 4 + 1] = (Math.random() - 0.5) * 2.8; dust[i * 4 + 2] = 0.6 + Math.random() * 3.6; dust[i * 4 + 3] = 0.5 + Math.random() * 1.6; }
    const cassini = scene.id === "cassini" ? makeCassiniState() : null;
    const apollo = scene.id === "apollo13" ? makeApolloState() : null;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0, last = performance.now(), lastText = 0;
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const time = still ? 0 : t / 1000, delta = still ? 0 : dt;
      if (cassini) drawCassini(el, sceneWire, cassini, time, delta);
      else if (apollo) drawApollo(el, apolloModel, apollo, time, delta);
      else drawScene(el, wire, dust, time, delta);
      if (scene.id === "voyager" && t - lastText > 90) {
        lastText = t;
        for (const probe of PROBES) {
          const range = rangesRef.current[probe.id], out = readouts.current[probe.id];
          if (!range || !out) continue;
          const km = rangeAt(range, Date.now());
          if (out.km) out.km.textContent = Math.round(km).toLocaleString("en-US");
          if (out.au) out.au.textContent = (km / AU_KM).toFixed(5);
          if (out.light) out.light.textContent = formatLightTime(km);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [active, scene.id]);

  const storyButton = (title: string, text: string) => {
    const target = SOLAR_STORIES.find(s => s.title === title);
    return onStory && target ? <button onClick={() => onStory(target)}>{text}</button> : null;
  };

  return (
    <section className={`voyager-hero is-${scene.id}`} aria-label={scene.label}>
      <canvas ref={canvas} className="voyager-hero-canvas" aria-hidden="true" />
      <div className="voyager-hero-copy">
        <header>
          <span className="voyager-hero-tag"><i />{scene.tag}</span>
          <h2>{scene.label}</h2>
          <p className="voyager-hero-en">{scene.en}</p>
        </header>
        <div className="voyager-hero-switch" role="group" aria-label="切换画面">
          <button onClick={() => step(-1)} aria-label="上一幕" title="上一幕">‹</button>
          <span aria-hidden="true">{SCENES.map((s, i) => <i key={s.id} className={i === sceneIndex ? "is-on" : ""} />)}</span>
          <button onClick={() => step(1)} aria-label="下一幕" title="下一幕">›</button>
        </div>
        {scene.id === "voyager" && <div className="voyager-hero-probes">
          {PROBES.map(probe => {
            const range = ranges[probe.id];
            const km = range ? rangeAt(range, now) : null;
            return (
              <article key={probe.id}>
                <h3><span>{probe.name}</span><small>{probe.en} · 第 {missionDays(probe.launched, now).toLocaleString("en-US")} 天</small></h3>
                <p className="voyager-hero-km">
                  {km !== null ? <><strong ref={el => { (readouts.current[probe.id] ??= { km: null, au: null, light: null }).km = el; }}>{Math.round(km).toLocaleString("en-US")}</strong><em>km</em></>
                    : <strong className="is-pending">{failed ? "星历暂不可用" : "正在计算…"}</strong>}
                </p>
                {km !== null && range && <p className="voyager-hero-meta">
                  <span><b ref={el => { (readouts.current[probe.id] ??= { km: null, au: null, light: null }).au = el; }}>{(km / AU_KM).toFixed(5)}</b> AU</span>
                  <span>光行 <b ref={el => { (readouts.current[probe.id] ??= { km: null, au: null, light: null }).light = el; }}>{formatLightTime(km)}</b></span>
                  <span>{range.rateKmS >= 0 ? "远离" : "接近"} <b>{Math.abs(range.rateKmS).toFixed(2)}</b> km/s</span>
                </p>}
                {onLocate && <button onClick={() => onLocate(probe.id)}>在场景中定位</button>}
              </article>
            );
          })}
        </div>}
        {scene.id === "cassini" && <div className="voyager-hero-probes">
          <article>
            <h3><span>最后的信号</span><small>LOSS OF SIGNAL · 2017-09-15</small></h3>
            <p className="voyager-hero-km"><strong>11:55:46</strong><em>UTC</em></p>
            <p className="voyager-hero-meta"><span>地面收到最后信号的时刻</span><span>信号在路上走了约 <b>83</b> 分钟</span></p>
            {storyButton("卡西尼号坠入土星", "回到那一刻")}
          </article>
          <article>
            <h3><span>土星轨道上</span><small>2004-07-01 – 2017-09-15</small></h3>
            <p className="voyager-hero-km"><strong>{CASSINI_ORBIT_DAYS.toLocaleString("en-US")}</strong><em>天</em></p>
            <p className="voyager-hero-meta"><span>绕土星 <b>294</b> 圈</span><span>进入大气约 <b>34</b> km/s</span><span>天线始终指向地球</span></p>
            {storyButton("卡西尼号抵达土星", "回到入轨之日")}
          </article>
        </div>}
        {scene.id === "apollo13" && <div className="voyager-hero-probes">
          <article>
            <h3><span>氧气罐爆炸</span><small>GET 55:54:53 · 1970-04-14</small></h3>
            <p className="voyager-hero-km"><strong>03:07:53</strong><em>UTC</em></p>
            <p className="voyager-hero-meta"><span>距地球约 <b>32</b> 万公里</span><span>服务舱 4 号扇区蒙皮被炸飞</span></p>
            {storyButton("阿波罗 13 号遇险", "回到那一刻")}
          </article>
          <article>
            <h3><span>安全溅落</span><small>SPLASHDOWN · 1970-04-17</small></h3>
            <p className="voyager-hero-km"><strong>142:54:41</strong><em>任务时长</em></p>
            <p className="voyager-hero-meta"><span>溅落 <b>18:07:41</b> UTC</span><span>最远距地 <b>400,171</b> km</span><span>登月舱「水瓶座」作救生艇</span></p>
          </article>
        </div>}
        <SourceStrip />
      </div>
    </section>
  );
}
