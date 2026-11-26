/**
 * 天体动力学专题面板（太阳系工作区左侧）：发射窗口猪排图 / 引力弹弓能量分析。
 * 计算全部在后端（DE440 + 兰伯特；Horizons 航线 + 飞掠细采样），这里只负责取数、作图与联动。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import apiClient from "../../api/client";
import { useEngineStore } from "../../store/engineStore";
import { useMapStore } from "../../store/mapStore";
import { useCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n";
import { SOLAR_DYNAMICS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { bodyName } from "./solarFormat";
import {
  PLANET_OPTIONS, axisIndex, colorRange, contourLevels, contourSegments, defaultDepartureRange, fmtDate, fmtNum, planetName, rampColor, rampCss,
  type Grid,
} from "./dynamicsMath";

type Metric = "c3" | "vinf_arr" | "dv_total";
const METRICS: { id: Metric; key: string }[] = [
  { id: "c3", key: "metricC3" },
  { id: "vinf_arr", key: "metricVinf" },
  { id: "dv_total", key: "metricDv" },
];
interface Best { dep_ms: number; arr_ms: number; tof_days: number; c3: number; vinf_arr: number; dv_total: number }
interface Porkchop {
  origin: number; target: number; n: number; dep_ms: number[]; arr_ms: number[];
  c3: Grid; vinf_arr: Grid; dv_total: Grid; best_c3: Best | null; best_dv: Best | null; synodic_days: number; note: string;
  tof_min: number; tof_max: number;
}
interface Mission { name: string; origin: number; target: number; launch_ms: number; arrive_ms: number; site_name: string; site_lat: number; site_lon: number }
interface Transfer { points_au: number[][]; c3: number; vinf_arr: number; dv_total: number; tof_days: number; dep_ms: number; arr_ms: number }
interface FlybyEvent {
  planet: number; planet_name: string; kind: "flyby" | "orbit"; t_ms: number; predicted: boolean;
  geometry: { r_min_km: number; alt_km: number; vinf: number | null; deflection_deg: number | null; dv_assist: number | null } | null;
  energy_before: number; d_energy: number; energy_after: number;
}
interface Flybys {
  id: number; launch: string; step_days: number; escape_ms: number | null; now_ms: number; note: string;
  series: { t_ms: number[]; r_au: number[]; v: number[]; v_esc: number[]; energy: number[] }; events: FlybyEvent[];
}

/** 引力弹弓子页可选的探测器（Horizons 编号）；名称按 SOLAR_DYNAMICS_TEXT 的 craft* 键查表。 */
export const FLYBY_CRAFT: { id: number; key: string }[] = [
  { id: -32, key: "craftVoyager2" }, { id: -31, key: "craftVoyager1" }, { id: -98, key: "craftNewHorizons" },
  { id: -23, key: "craftPioneer10" }, { id: -24, key: "craftPioneer11" }, { id: -61, key: "craftJuno" },
  { id: -96, key: "craftParker" }, { id: -121, key: "craftBepiColombo" }, { id: -144, key: "craftSolarOrbiter" },
  { id: -49, key: "craftLucy" }, { id: -28, key: "craftJUICE" }, { id: -159, key: "craftEuropaClipper" },
  { id: -255, key: "craftPsyche" }, { id: -64, key: "craftOsirisApex" },
];

const W = 340, H = 300, ML = 40, MB = 30, MT = 8, MR = 8;
const PW = W - ML - MR, PH = H - MT - MB;

function errText(e: any, fallback: string): string {
  return e?.response?.data?.error ?? e?.response?.data?.detail ?? fallback;
}

function PorkchopChart({ data, metric, missions, picked, onPick }: {
  data: Porkchop; metric: Metric; missions: Mission[]; picked: { i: number; j: number } | null; onPick: (i: number, j: number) => void;
}) {
  const tx = useCatalog(SOLAR_DYNAMICS_TEXT, "solarSystemWorkspace");
  const canvas = useRef<HTMLCanvasElement>(null);
  const grid = data[metric];
  const range = useMemo(() => colorRange(grid), [grid]);
  const n = data.n;
  useEffect(() => {
    const c = canvas.current;
    if (!c || !range) return;
    c.width = n; c.height = n;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(n, n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = grid[i][j];
      const k = ((n - 1 - j) * n + i) * 4;
      if (v == null) { img.data[k + 3] = 0; continue; }
      const [r, g, b] = rampColor((v - range[0]) / (range[1] - range[0]));
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [grid, range, n]);

  const x = (i: number) => ML + (i / (n - 1)) * PW;
  const y = (j: number) => MT + PH - (j / (n - 1)) * PH;
  const levels = useMemo(() => contourLevels(grid, 5, range), [grid, range]);
  const contours = useMemo(() => levels.map((lv) => ({ lv, segs: contourSegments(grid, lv) })), [grid, levels]);
  // 飞行时间等值线：arr = dep + T 是一条直线
  const tofLines = useMemo(() => {
    const step = data.tof_max - data.tof_min > 1500 ? 500 : data.tof_max - data.tof_min > 500 ? 100 : 50;
    const span = data.arr_ms[n - 1] - data.arr_ms[0];
    const slope = (data.dep_ms[n - 1] - data.dep_ms[0]) / span;            // 网格里 dj/di
    const out: { T: number; p: [number, number, number, number] }[] = [];
    for (let T = Math.ceil(data.tof_min / step) * step; T <= data.tof_max; T += step) {
      const j0 = ((data.dep_ms[0] + T * 86_400_000 - data.arr_ms[0]) / span) * (n - 1);   // j(i) = j0 + slope·i
      const iA = Math.max(0, -j0 / slope), iB = Math.min(n - 1, (n - 1 - j0) / slope);
      if (!(iA < iB)) continue;
      out.push({ T, p: [x(iA), y(j0 + slope * iA), x(iB), y(j0 + slope * iB)] });
    }
    return out;
  }, [data, n]);   // eslint-disable-line react-hooks/exhaustive-deps

  const pts = missions.filter((m) => m.origin === data.origin && m.target === data.target)
    .map((m) => ({ m, i: axisIndex(data.dep_ms, m.launch_ms), j: axisIndex(data.arr_ms, m.arrive_ms) }))
    .filter((p) => p.i != null && p.j != null) as { m: Mission; i: number; j: number }[];
  const bi = data.best_c3 ? { i: axisIndex(data.dep_ms, data.best_c3.dep_ms)!, j: axisIndex(data.arr_ms, data.best_c3.arr_ms)! } : null;
  const ticks = (axis: number[]) => [0, 0.25, 0.5, 0.75, 1].map((f) => ({ f, ms: axis[0] + f * (axis[axis.length - 1] - axis[0]) }));

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W, py = ((e.clientY - r.top) / r.height) * H;
    const i = Math.round(((px - ML) / PW) * (n - 1)), j = Math.round(((MT + PH - py) / PH) * (n - 1));
    if (i >= 0 && i < n && j >= 0 && j < n && grid[i][j] != null) onPick(i, j);
  };

  return (
    <div className="solar-dyn-chart" style={{ position: "relative" }}>
      <canvas ref={canvas} style={{ position: "absolute", left: `${(ML / W) * 100}%`, top: `${(MT / H) * 100}%`, width: `${(PW / W) * 100}%`, height: `${(PH / H) * 100}%`, imageRendering: "auto" }} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ position: "relative", display: "block", cursor: "crosshair" }} onClick={click} role="img" aria-label={tx("chartPorkchopAria")}>
        <rect x={ML} y={MT} width={PW} height={PH} fill="none" stroke="var(--solar-hair, #333)" />
        {contours.map(({ lv, segs }) => (
          <g key={lv}>
            {segs.map((s, k) => <line key={k} x1={x(s[0])} y1={y(s[1])} x2={x(s[2])} y2={y(s[3])} stroke="rgba(255,255,255,.55)" strokeWidth={0.7} />)}
            {segs.length > 0 && <text x={x(segs[Math.floor(segs.length / 2)][0])} y={y(segs[Math.floor(segs.length / 2)][1]) - 2} fontSize={7} fill="#fff" textAnchor="middle">{lv}</text>}
          </g>
        ))}
        {tofLines.map(({ T, p }) => (
          <g key={T}>
            <line x1={p[0]} y1={p[1]} x2={p[2]} y2={p[3]} stroke="rgba(125,211,252,.55)" strokeDasharray="3 3" strokeWidth={0.8} />
            <text x={p[2] - 2} y={p[3] + 9} fontSize={7} fill="#7dd3fc" textAnchor="end">{tx("daysValue", { n: T })}</text>
          </g>
        ))}
        {pts.map(({ m, i, j }) => (
          <g key={m.name}><circle cx={x(i)} cy={y(j)} r={3.2} fill="none" stroke="#5dff9a" strokeWidth={1.4} /><text x={x(i) + 5} y={y(j) + 3} fontSize={7.5} fill="#5dff9a">{m.name}</text></g>
        ))}
        {bi && <text x={x(bi.i)} y={y(bi.j) + 3.5} fontSize={11} fill="#fff" textAnchor="middle" stroke="#000" strokeWidth={0.4}>★</text>}
        {picked && <circle cx={x(picked.i)} cy={y(picked.j)} r={4.5} fill="none" stroke="#fff" strokeWidth={1.6} />}
        {ticks(data.dep_ms).map(({ f, ms }) => <text key={`x${f}`} x={ML + f * PW} y={H - MB + 12} fontSize={7.5} fill="var(--text-3)" textAnchor="middle">{fmtDate(ms).slice(2)}</text>)}
        {ticks(data.arr_ms).map(({ f, ms }) => <text key={`y${f}`} x={ML - 3} y={MT + PH - f * PH + 3} fontSize={7.5} fill="var(--text-3)" textAnchor="end">{fmtDate(ms).slice(2, 7)}</text>)}
        <text x={ML + PW / 2} y={H - 3} fontSize={8} fill="var(--text-2)" textAnchor="middle">{tx("axisDeparture")}</text>
        <text x={9} y={MT + PH / 2} fontSize={8} fill="var(--text-2)" textAnchor="middle" transform={`rotate(-90 9 ${MT + PH / 2})`}>{tx("axisArrival")}</text>
      </svg>
      {range && (
        <div className="solar-dyn-legend">
          <span style={{ background: `linear-gradient(90deg, ${[0, 0.2, 0.4, 0.6, 0.8, 1].map(rampCss).join(",")})` }} />
          <em>{fmtNum(range[0], 1)}</em><em>{fmtNum(range[1], 1)}+</em>
        </div>
      )}
    </div>
  );
}

/** 默认时间窗：发射 → 最后一次交会后 3 年（至少 5 年），不超过航线末端；完整航线（含几十年的预测）用「全程」切换。 */
export function energyWindow(data: Flybys, full: boolean): [number, number] {
  const t = data.series.t_ms;
  if (full || !data.events.length) return [t[0], t[t.length - 1]];
  const last = Math.max(...data.events.map((e) => e.t_ms));
  return [t[0], Math.min(t[t.length - 1], Math.max(last + 3 * 365.25 * 86_400_000, t[0] + 5 * 365.25 * 86_400_000))];
}

function EnergyChart({ data, onSeek, full }: { data: Flybys; onSeek: (ms: number) => void; full: boolean }) {
  const tx = useCatalog(SOLAR_DYNAMICS_TEXT, "solarSystemWorkspace");
  const [wa, wb] = energyWindow(data, full);
  const keep = data.series.t_ms.map((t, k) => (t >= wa && t <= wb ? k : -1)).filter((k) => k >= 0);
  const pick = (arr: number[]) => keep.map((k) => arr[k]);
  const s = { t_ms: pick(data.series.t_ms), v: pick(data.series.v), v_esc: pick(data.series.v_esc), energy: pick(data.series.energy) };
  const n = s.t_ms.length;
  const t0 = s.t_ms[0], t1 = s.t_ms[n - 1];
  const vmax = Math.max(...s.v, ...s.v_esc.slice(Math.floor(n * 0.02))) * 1.05;
  const emin = Math.min(...s.energy), emax = Math.max(...s.energy, 10);
  const CW = 340, CH = 230, L = 34, R = 34, T = 8, B = 22, pw = CW - L - R, ph = CH - T - B;
  const X = (ms: number) => L + ((ms - t0) / (t1 - t0)) * pw;
  const Yv = (v: number) => T + ph - (Math.min(v, vmax) / vmax) * ph;
  const Ye = (e: number) => T + ph - ((e - emin) / (emax - emin)) * ph;
  const path = (ys: number[], f: (v: number) => number) => ys.map((v, k) => `${k ? "L" : "M"}${X(s.t_ms[k]).toFixed(1)},${f(v).toFixed(1)}`).join("");
  const years = useMemo(() => {
    const out: number[] = [];
    const y0 = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear();
    const step = Math.max(1, Math.ceil((y1 - y0) / 6));
    for (let y = y0 + 1; y <= y1; y += step) out.push(Date.UTC(y, 0, 1));
    return out;
  }, [t0, t1]);
  return (
    <svg viewBox={`0 0 ${CW} ${CH}`} width="100%" role="img" aria-label={tx("chartEnergyAria")}>
      <rect x={L} y={T} width={pw} height={ph} fill="none" stroke="var(--solar-hair, #333)" />
      {data.now_ms > t0 && data.now_ms < t1 && <rect x={X(data.now_ms)} y={T} width={L + pw - X(data.now_ms)} height={ph} fill="rgba(255,255,255,.04)" />}
      {emin < 0 && emax > 0 && <line x1={L} x2={L + pw} y1={Ye(0)} y2={Ye(0)} stroke="rgba(192,132,252,.5)" strokeDasharray="2 2" />}
      <path d={path(s.v_esc, Yv)} fill="none" stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 2" />
      <path d={path(s.v, Yv)} fill="none" stroke="#fbbf24" strokeWidth={1.4} />
      <path d={path(s.energy, Ye)} fill="none" stroke="#c084fc" strokeWidth={1.2} />
      {data.events.filter((e) => e.t_ms >= t0 && e.t_ms <= t1).map((e) => (
        <g key={e.t_ms} style={{ cursor: "pointer" }} onClick={() => onSeek(e.t_ms)}>
          <line x1={X(e.t_ms)} x2={X(e.t_ms)} y1={T} y2={T + ph} stroke={e.kind === "orbit" ? "#38bdf8" : "#5dff9a"} strokeWidth={0.8} />
          <text x={X(e.t_ms) + 2} y={T + 9} fontSize={8} fill={e.kind === "orbit" ? "#38bdf8" : "#5dff9a"}>{e.planet_name[0]}</text>
        </g>
      ))}
      {data.escape_ms && data.escape_ms <= t1 && <text x={X(data.escape_ms) + 2} y={Ye(0) - 3} fontSize={7.5} fill="#c084fc">{tx("escape")}</text>}
      {[0, 0.5, 1].map((f) => <text key={`v${f}`} x={L - 3} y={T + ph - f * ph + 3} fontSize={7.5} fill="#fbbf24" textAnchor="end">{Math.round(vmax * f)}</text>)}
      {[0, 0.5, 1].map((f) => <text key={`e${f}`} x={L + pw + 3} y={T + ph - f * ph + 3} fontSize={7.5} fill="#c084fc">{Math.round(emin + (emax - emin) * f)}</text>)}
      {years.map((ms) => <text key={ms} x={X(ms)} y={CH - 8} fontSize={7.5} fill="var(--text-3)" textAnchor="middle">{new Date(ms).getUTCFullYear()}</text>)}
    </svg>
  );
}

export default function DynamicsPanel({ epochMs, seek, onTransfer, onClose, initial }: {
  epochMs: number; seek: (ms: number) => void;
  onTransfer: (t: { points_au: number[][]; label: string } | null) => void;
  onClose: () => void; initial?: { origin: number; target: number } | null;
}) {
  const tx = useCatalog(SOLAR_DYNAMICS_TEXT, "solarSystemWorkspace");
  const { language } = useI18n();
  const txRef = useRef(tx); txRef.current = tx;
  const [tab, setTab] = useState<"window" | "flyby">("window");
  const [origin, setOrigin] = useState(initial?.origin ?? 399);
  const [target, setTarget] = useState(initial?.target ?? 499);
  const [range, setRange] = useState<[number, number]>(() => defaultDepartureRange(initial?.origin ?? 399, initial?.target ?? 499, epochMs));
  const [metric, setMetric] = useState<Metric>("c3");
  const [pc, setPc] = useState<Porkchop | null>(null);
  const [pcErr, setPcErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [picked, setPicked] = useState<{ i: number; j: number } | null>(null);
  const [tr, setTr] = useState<Transfer | null>(null);
  const [craft, setCraft] = useState(-32);
  const [fb, setFb] = useState<Flybys | null>(null);
  const [fbErr, setFbErr] = useState<string | null>(null);
  const [fullSpan, setFullSpan] = useState(false);

  useEffect(() => { apiClient.get("/space/solar-system/dynamics/missions").then((r) => setMissions(r.data.missions)).catch(() => setMissions([])); }, []);

  useEffect(() => {
    if (tab !== "window") return;
    let alive = true;
    setLoading(true); setPcErr(null); setPicked(null); setTr(null); onTransfer(null);
    apiClient.get("/space/solar-system/dynamics/porkchop", {
      params: { origin, target, dep_start: new Date(range[0]).toISOString(), dep_end: new Date(range[1]).toISOString(), n: 120 }, timeout: 60000,
    }).then((r) => { if (alive) setPc(r.data); })
      .catch((e) => { if (alive) { setPc(null); setPcErr(errText(e, txRef.current("errPorkchop"))); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [tab, origin, target, range]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab !== "flyby") return;
    let alive = true;
    setFb(null); setFbErr(null);
    apiClient.get(`/space/solar-system/dynamics/flybys/${craft}`, { timeout: 120000 })
      .then((r) => { if (alive) setFb(r.data); })
      .catch((e) => { if (alive) setFbErr(errText(e, txRef.current("errFlyby"))); });
    return () => { alive = false; };
  }, [tab, craft]);

  useEffect(() => () => onTransfer(null), []);   // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (i: number, j: number) => {
    if (!pc) return;
    setPicked({ i, j });
    apiClient.get("/space/solar-system/dynamics/transfer", {
      params: { origin, target, dep: new Date(pc.dep_ms[i]).toISOString(), arr: new Date(pc.arr_ms[j]).toISOString() },
    }).then((r) => {
      setTr(r.data);
      onTransfer({
        points_au: r.data.points_au,
        label: tx("routeLabel", {
          from: bodyName(origin, language, planetName(origin)),
          to: bodyName(target, language, planetName(target)),
          date: fmtDate(r.data.dep_ms),
        }),
      });
      seek(r.data.dep_ms);
    }).catch((e) => setPcErr(errText(e, tx("errNoTransfer"))));
  };
  const pickBest = (b: Best | null) => {
    if (!pc || !b) return;
    pick(Math.round(axisIndex(pc.dep_ms, b.dep_ms)!), Math.round(axisIndex(pc.arr_ms, b.arr_ms)!));
  };
  const swapPlanets = (o: number, t: number) => { if (o === t) return; setOrigin(o); setTarget(t); setRange(defaultDepartureRange(o, t, epochMs)); };
  const shift = (sign: number) => setRange(([a, b]) => { const d = (b - a) * 0.75 * sign; return [a + d, b + d]; });
  const showSite = (m: Mission) => {
    useMapStore.setState({ latitude: m.site_lat, longitude: m.site_lon, zoom: 12 });
    useMapStore.getState().setSearchMarker({ lat: m.site_lat, lon: m.site_lon, label: tx("siteMarker", { site: m.site_name, mission: m.name }) });
    useMapStore.getState().flyTo(m.site_lat, m.site_lon, 12);
    useEngineStore.getState().setEngine("maplibre");
  };
  const relMissions = missions.filter((m) => m.origin === origin && m.target === target);

  return (
    <aside className="solar-popover solar-dust-panel solar-helio-panel solar-dyn-panel" aria-label={tx("panelAria")}>
      <header><strong>{tx("panelTitle")}</strong><button onClick={onClose} aria-label={tx("closeAria")}>✕</button></header>
      <div className="solar-dust-seg" role="tablist" aria-label={tx("tabsAria")} style={{ gridTemplateColumns: "1fr 1fr" }}>
        <button role="tab" aria-selected={tab === "window"} className={tab === "window" ? "is-on" : ""} onClick={() => setTab("window")}>{tx("tabWindow")}</button>
        <button role="tab" aria-selected={tab === "flyby"} className={tab === "flyby" ? "is-on" : ""} onClick={() => { setTab("flyby"); onTransfer(null); }}>{tx("tabFlyby")}</button>
      </div>

      {tab === "window" && (
        <div>
          <div className="solar-dyn-row">
            <select aria-label={tx("fromPlanet")} value={origin} onChange={(e) => swapPlanets(Number(e.target.value), target)}>
              {PLANET_OPTIONS.map(([id]) => <option key={id} value={id} disabled={id === target}>{bodyName(id, language, planetName(id))}</option>)}
            </select>
            <span>→</span>
            <select aria-label={tx("toPlanet")} value={target} onChange={(e) => swapPlanets(origin, Number(e.target.value))}>
              {PLANET_OPTIONS.map(([id]) => <option key={id} value={id} disabled={id === origin}>{bodyName(id, language, planetName(id))}</option>)}
            </select>
            <button onClick={() => shift(-1)} title={tx("rangePrev")}>◀</button>
            <button onClick={() => setRange(defaultDepartureRange(origin, target, epochMs))} title={tx("rangeCenter")}>{tx("btnNow")}</button>
            <button onClick={() => shift(1)} title={tx("rangeNext")}>▶</button>
          </div>
          <div className="solar-dust-seg" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
            {METRICS.map(({ id, key }) => <button key={id} className={metric === id ? "is-on" : ""} aria-pressed={metric === id} onClick={() => setMetric(id)}>{tx(key)}</button>)}
          </div>
          {loading && <p className="solar-dust-hint">{tx("computing")}</p>}
          {pcErr && <p className="solar-dust-hint is-error" role="alert">{pcErr}</p>}
          {pc && <PorkchopChart data={pc} metric={metric} missions={missions} picked={picked} onPick={pick} />}
          {pc && (
            <dl className="solar-dust-readout">
              <div><dt>{tx("synodic")}</dt><dd>{tx("daysValue", { n: Math.round(pc.synodic_days) })}<small>{tx("synodicNote", { n: (pc.synodic_days / 365.25).toFixed(1) })}</small></dd></div>
              {pc.best_c3 && <div><dt>{tx("bestC3")}</dt><dd><button className="solar-dyn-link" onClick={() => pickBest(pc.best_c3)}>{fmtDate(pc.best_c3.dep_ms)}</button><small>{tx("bestC3Note", { c3: fmtNum(pc.best_c3.c3), tof: pc.best_c3.tof_days })}</small></dd></div>}
              {pc.best_dv && <div><dt>{tx("bestDv")}</dt><dd><button className="solar-dyn-link" onClick={() => pickBest(pc.best_dv)}>{fmtDate(pc.best_dv.dep_ms)}</button><small>{tx("bestDvNote", { dv: fmtNum(pc.best_dv.dv_total), tof: pc.best_dv.tof_days })}</small></dd></div>}
            </dl>
          )}
          {tr && (
            <div className="solar-dyn-pick">
              <b>{fmtDate(tr.dep_ms)} → {fmtDate(tr.arr_ms)}</b>{tx("daysParen", { n: tr.tof_days })}
              <span>{tx("transferStats", { c3: fmtNum(tr.c3), v: fmtNum(tr.vinf_arr), dv: fmtNum(tr.dv_total) })}</span>
              <em>{tx("transferNote")}</em>
            </div>
          )}
          {relMissions.length > 0 && (
            <>
              <h4 className="solar-dyn-h">{tx("realMissions")}</h4>
              {relMissions.map((m) => (
                <div key={m.name} className="solar-dyn-mission">
                  <button className="solar-dyn-link" onClick={() => setRange(defaultDepartureRange(origin, target, m.launch_ms))}>{m.name}</button>
                  <span>{fmtDate(m.launch_ms)} → {fmtDate(m.arrive_ms)}</span>
                  <button className="solar-helio-ev-earth" onClick={() => showSite(m)} title={tx("launchSiteTitle", { site: m.site_name })}>{tx("launchSite")}</button>
                </div>
              ))}
            </>
          )}
          <p className="solar-dust-hint">
            {tx("chartHint")}{pc?.note}
            {tx("hintAccuracy")}
          </p>
        </div>
      )}

      {tab === "flyby" && (
        <div>
          <div className="solar-dyn-row">
            <select aria-label={tx("craftAria")} value={craft} onChange={(e) => setCraft(Number(e.target.value))} style={{ flex: 1 }}>
              {FLYBY_CRAFT.map(({ id, key }) => <option key={id} value={id}>{tx(key)}</option>)}
            </select>
            <button aria-pressed={fullSpan} onClick={() => setFullSpan((f) => !f)} title={tx("fullTitle")}
              style={fullSpan ? { color: "#5dff9a", borderColor: "#5dff9a" } : undefined}>{tx("btnFull")}</button>
          </div>
          {!fb && !fbErr && <p className="solar-dust-hint">{tx("flybyLoading")}</p>}
          {fbErr && <p className="solar-dust-hint is-error" role="alert">{fbErr}</p>}
          {fb && (
            <>
              <EnergyChart data={fb} onSeek={seek} full={fullSpan} />
              <div className="solar-dyn-key"><i style={{ background: "#fbbf24" }} />{tx("legendSpeed")} <i style={{ background: "#94a3b8" }} />{tx("legendEscapeSpeed")} <i style={{ background: "#c084fc" }} />{tx("legendEnergy")}</div>
              {fb.escape_ms && <p className="solar-dust-hint">{tx("escapeNote", { date: fmtDate(fb.escape_ms) })}</p>}
              <table className="solar-helio-table">
                <thead><tr><th>{tx("colEncounter")}</th><th>{tx("colDate")}</th><th>{tx("colAltKm")}</th><th>{tx("colVinf")}</th><th>{tx("colDeflection")}</th><th>{tx("colDv")}</th><th>{tx("colDEnergy")}</th></tr></thead>
                <tbody>
                  {fb.events.map((e) => (
                    <tr key={e.t_ms} onClick={() => seek(e.t_ms)} style={{ cursor: "pointer" }} title={tx("rowTitle")}>
                      <th>{e.planet_name}{e.kind === "orbit" ? <small>{tx("inserted")}</small> : null}{e.predicted ? <small>{tx("planned")}</small> : null}</th>
                      <td>{fmtDate(e.t_ms).slice(2)}</td>
                      <td>{e.geometry ? Math.round(e.geometry.alt_km).toLocaleString() : "—"}</td>
                      <td>{fmtNum(e.geometry?.vinf ?? null, 1)}</td>
                      <td>{e.geometry?.deflection_deg != null ? `${Math.round(e.geometry.deflection_deg)}°` : "—"}</td>
                      <td>{fmtNum(e.geometry?.dv_assist ?? null, 1)}</td>
                      <td>{e.d_energy > 0 ? "+" : ""}{Math.round(e.d_energy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="solar-dust-hint">
                {tx("flybyNote")}
                {fb.note} {tx("sampleNote", { n: fb.step_days })}
              </p>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
