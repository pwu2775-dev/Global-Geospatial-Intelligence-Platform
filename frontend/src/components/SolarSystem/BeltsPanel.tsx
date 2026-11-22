/**
 * 小天体带专题面板：小行星带（半长轴直方图 + 柯克伍德空隙）、柯伊伯带（a–e 图 + 动力学分类）、奥尔特云（对数尺度标尺 + 长周期彗星 1/a 分布）。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AU_KM, ASTEROID_CLASSES, TNO_CLS_COL, TNO_STRIDE, KIRKWOOD, NEPTUNE_RES, OORT, TNO_COLORS, VOYAGER1_AU_PER_YEAR, histogram, lightTime, scaleMarks, voyagerYears,
} from "./beltsMath";
import type { BeltsDecoded } from "./useBelts";
import type { BeltsVisibility } from "./solarBeltsLayer";
import { APPARITIONS, HALLEY_EVENTS, meteorDates } from "./halleyMath";
import { elementPositionAu, jdFromMs, type OrbitElements } from "./solarKepler";
import { ui, useFontsVersion } from "../../utils/fonts";

type Tab = "asteroids" | "kuiper" | "oort" | "halley";
const W = 268, H = 170;
const nf = (v: number) => v.toLocaleString("zh-CN");

function useCanvas(draw: (ctx: CanvasRenderingContext2D) => void, deps: unknown[], h = H) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fontsVersion = useFontsVersion();   // 网页字体分片加载完成后重画（canvas 字形画一次就固化）
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = h * dpr;
    const ctx = cv.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, h); ctx.font = ui("9px");
    draw(ctx);
  }, [...deps, fontsVersion]);   // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} style={{ width: W, height: h, display: "block", margin: "4px auto" }} />;
}

function AsteroidHistogram({ d }: { d: BeltsDecoded }) {
  const [lo, hi, step] = d.raw.asteroids.hist_edges;
  const hist = d.raw.asteroids.hist;
  return useCanvas((ctx) => {
    const L = 26, B = 18, T = 14;
    const max = Math.log10(Math.max(...hist) + 1);
    const x = (a: number) => L + ((a - lo) / (hi - lo)) * (W - L - 4);
    const y = (c: number) => H - B - (Math.log10(c + 1) / max) * (H - B - T);
    ctx.fillStyle = "#cbd5e1";
    hist.forEach((c, k) => { const a = lo + k * step; ctx.fillRect(x(a), y(c), Math.max(1, x(a + step) - x(a)), H - B - y(c)); });
    ctx.strokeStyle = "#475569"; ctx.beginPath(); ctx.moveTo(L, H - B); ctx.lineTo(W - 4, H - B); ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    for (let a = 2; a <= 5.5; a += 0.5) ctx.fillText(a.toFixed(1), x(a) - 7, H - 5);
    for (const c of [10, 1000, 100000]) if (Math.log10(c + 1) <= max) ctx.fillText(c >= 1000 ? `${c / 1000}k` : String(c), 1, y(c) + 3);
    KIRKWOOD.forEach((r, k) => {
      ctx.strokeStyle = r.label === "3:2" || r.label === "1:1" ? "#4ade80" : "#f87171"; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(x(r.a), T); ctx.lineTo(x(r.a), H - B); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = ctx.strokeStyle; ctx.fillText(r.label, x(r.a) - 8, k % 2 ? T - 3 : 9);
    });
  }, [d]);
}

function KuiperScatter({ d }: { d: BeltsDecoded }) {
  const rows = d.tnos;
  return useCanvas((ctx) => {
    const L = 24, B = 18, T = 12, a0 = 30, a1 = 100, e1 = 0.7;
    const x = (a: number) => L + ((a - a0) / (a1 - a0)) * (W - L - 4);
    const y = (e: number) => H - B - (e / e1) * (H - B - T);
    NEPTUNE_RES.forEach((r) => {
      ctx.strokeStyle = "rgba(148,163,184,0.45)"; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(x(r.a), T); ctx.lineTo(x(r.a), H - B); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#94a3b8"; ctx.fillText(r.label, x(r.a) - 7, 9);
    });
    for (let k = 0; k + TNO_STRIDE <= rows.length; k += TNO_STRIDE) {
      const a = rows[k], e = rows[k + 1];
      if (a < a0 || a > a1 || e > e1) continue;
      ctx.fillStyle = TNO_COLORS[rows[k + TNO_CLS_COL]] ?? TNO_COLORS[5];
      ctx.fillRect(x(a) - 0.8, y(e) - 0.8, 1.6, 1.6);
    }
    for (const [q, c] of [[30, "#f87171"], [40, "#34d399"]] as const) {
      ctx.strokeStyle = c; ctx.beginPath();
      for (let a = Math.max(q, a0); a <= a1; a += 0.5) { const e = 1 - q / a; if (e > e1) break; a === Math.max(q, a0) ? ctx.moveTo(x(a), y(e)) : ctx.lineTo(x(a), y(e)); }
      ctx.stroke(); ctx.fillStyle = c; ctx.fillText(`q=${q}`, x(95) - 10, y(1 - q / 95) - 3);
    }
    ctx.strokeStyle = "#475569"; ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(L, H - B); ctx.lineTo(W - 4, H - B); ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    for (let a = 30; a <= 100; a += 10) ctx.fillText(String(a), x(a) - 5, H - 5);
    for (const e of [0.2, 0.4, 0.6]) ctx.fillText(e.toFixed(1), 2, y(e) + 3);
  }, [d]);
}

function OortRuler({ voyager }: { voyager: number | null }) {
  const marks = scaleMarks(voyager);
  const lo = 0, hi = Math.log10(400_000), h = 250;
  const colors = { planet: "#58a6ff", belt: "#38bdf8", craft: "#facc15", oort: "#c4b5fd", star: "#fca5a5" };
  return useCanvas((ctx) => {
    const X = 70, y = (au: number) => 8 + ((Math.log10(au) - lo) / (hi - lo)) * (h - 16);
    // 奥尔特云范围色带
    ctx.fillStyle = "rgba(147,197,253,0.18)"; ctx.fillRect(X - 5, y(OORT.innerMin), 10, y(OORT.innerMax) - y(OORT.innerMin));
    ctx.fillStyle = "rgba(196,181,253,0.18)"; ctx.fillRect(X - 5, y(OORT.innerMax), 10, y(OORT.outerMax) - y(OORT.innerMax));
    ctx.fillStyle = "rgba(56,189,248,0.25)"; ctx.fillRect(X - 5, y(30), 10, y(50) - y(30));
    ctx.strokeStyle = "#475569"; ctx.beginPath(); ctx.moveTo(X, 8); ctx.lineTo(X, h - 8); ctx.stroke();
    ctx.fillStyle = "#64748b";
    for (let p = 0; p <= 5; p++) { ctx.fillText(p === 0 ? "1 AU" : `10${"¹²³⁴⁵"[p - 1]}`, 4, y(10 ** p) + 3); ctx.fillRect(X - 3, y(10 ** p), 6, 1); }
    // 标注避让：按 y 排序后至少相隔 11 px，用细线连回刻度点
    let last = -Infinity;
    [...marks].sort((a, b) => a.au - b.au).forEach((m) => {
      const yy = y(m.au), ty = Math.max(yy, last + 11); last = ty;
      ctx.fillStyle = colors[m.kind];
      ctx.beginPath(); ctx.arc(X, yy, 2.5, 0, 7); ctx.fill();
      if (ty !== yy) { ctx.strokeStyle = colors[m.kind]; ctx.beginPath(); ctx.moveTo(X + 3, yy); ctx.lineTo(X + 7, ty); ctx.stroke(); }
      ctx.fillText(`${m.label} · ${lightTime(m.au)}`, X + 9, ty + 3);
    });
  }, [voyager], h);
}

function CometInvA({ d }: { d: BeltsDecoded }) {
  const lo = -200, hi = 1000, bins = 60;
  const vals = useMemo(() => d.raw.comets.inv_a.map((v) => v * 1e6), [d]);
  const hist = useMemo(() => histogram(vals, lo, hi, bins), [vals]);
  return useCanvas((ctx) => {
    const L = 20, B = 18, T = 10, max = Math.max(...hist);
    const x = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - 4);
    ctx.fillStyle = "rgba(196,181,253,0.18)"; ctx.fillRect(x(0), T, x(100) - x(0), H - B - T);
    hist.forEach((c, k) => {
      const v = lo + (k * (hi - lo)) / bins;
      ctx.fillStyle = v < 0 ? "#f87171" : "#c4b5fd";
      const yy = H - B - (c / max) * (H - B - T);
      ctx.fillRect(x(v) + 0.5, yy, x(v + (hi - lo) / bins) - x(v) - 1, H - B - yy);
    });
    ctx.strokeStyle = "#475569"; ctx.beginPath(); ctx.moveTo(L, H - B); ctx.lineTo(W - 4, H - B); ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    for (const v of [-200, 0, 200, 400, 600, 800, 1000]) ctx.fillText(String(v), x(v) - 8, H - 5);
    ctx.fillStyle = "#c4b5fd"; ctx.fillText("奥尔特尖峰 1/a < 10⁻⁴", x(0) + 2, T + 8);
    ctx.fillStyle = "#94a3b8"; ctx.fillText(String(max), 2, T + 6);
  }, [hist]);
}

function HalleyTab({ el, epochMs, earthAu, onJump, onFocus }: {
  el: OrbitElements | null; epochMs: number; earthAu: [number, number, number] | null; onJump: (ms: number) => void; onFocus: () => void;
}) {
  const year = new Date(epochMs).getUTCFullYear();
  const showers = useMemo(() => (el ? meteorDates(el, year) : []), [el, year]);
  if (!el) return <p className="solar-dust-hint">正在载入哈雷彗星轨道根数（目录接口）…</p>;
  const p = elementPositionAu(el, jdFromMs(epochMs));
  const r = p ? Math.hypot(...p) : null;
  const dE = p && earthAu ? Math.hypot(p[0] - earthAu[0], p[1] - earthAu[1], p[2] - earthAu[2]) : null;
  const a = el.q_au! / (1 - el.e), Q = a * (1 + el.e);
  const toNext = (HALLEY_EVENTS.nextPerihelion - epochMs) / 86_400_000;
  const md = (ms: number) => { const d = new Date(ms); return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日`; };
  return (
    <>
      <dl className="solar-dust-readout">
        <div><dt>日心距</dt><dd>{r ? `${r.toFixed(2)} AU` : "—"}<small>{r ? lightTime(r) : ""}</small></dd></div>
        <div><dt>距地球</dt><dd>{dE ? `${dE.toFixed(2)} AU` : "—"}</dd></div>
        <div><dt>{toNext > 0 ? "距下次近日点" : "已过近日点"}</dt><dd>{toNext > 0 ? `${Math.round(toNext).toLocaleString("zh-CN")} 天` : "—"}<small>2061-07-28（JPL）</small></dd></div>
        <div><dt>近 / 远日点</dt><dd>{el.q_au!.toFixed(3)} / {Q.toFixed(1)} AU<small>近日点在金星轨道内，远日点越过海王星</small></dd></div>
        <div><dt>倾角</dt><dd>{el.i.toFixed(1)}°<small>逆行：绕太阳方向与行星相反</small></dd></div>
        <div><dt>周期</dt><dd>{(el.period_days! / 365.25).toFixed(1)} 年<small>受木星、土星摄动在 74–79 年间变化</small></dd></div>
      </dl>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="solar-dyn-link" onClick={onFocus}>在场景中选中</button>
        <button className="solar-dyn-link" onClick={() => onJump(Date.UTC(1986, 2, 14))}>跳到 1986 年乔托号飞掠</button>
        <button className="solar-dyn-link" onClick={() => onJump(HALLEY_EVENTS.aphelion)}>跳到 2023 年远日点</button>
      </div>
      <h4 className="solar-dyn-h">它留下的流星雨（{year} 年，地球离哈雷轨道最近的日子）</h4>
      {showers.map((m) => (
        <div key={m.ms} className="solar-dyn-mission">
          <b style={{ fontWeight: 500 }}>{new Date(m.ms).getUTCMonth() < 6 ? "宝瓶座 η 流星雨" : "猎户座流星雨"}</b>
          <span>{md(m.ms)}</span><span>离轨道 {(m.au * AU_KM / 1e6).toFixed(1)} 百万 km</span>
        </div>
      ))}
      <p className="solar-dust-hint">日期由本页算出：逐日求地球到哈雷轨道的最近距离，取两个极小值。实际极大约在 5 月 6 日、10 月 21 日前后；尘埃流历经多次回归已经散开，所以离轨道几百万公里仍能看到。</p>
      <h4 className="solar-dyn-h">回归年表</h4>
      {APPARITIONS.map((x) => (
        <div key={x.year} className="solar-dyn-mission">
          {x.ms ? <button className="solar-dyn-link" onClick={() => onJump(x.ms!)}>{x.year}</button> : <b style={{ fontWeight: 500 }}>{x.year}</b>}
          <span style={{ whiteSpace: "normal" }}>{x.note}</span><span />
        </div>
      ))}
      <p className="solar-dust-hint">轨道根数：JPL SBDB（1986 年回归拟合），场景里按二体传播；离 1986 年越远，位置与实际（含行星摄动与彗星喷流的非引力力）偏差越大，2061 年的近日点时刻以 JPL 公布值为准。哈雷彗星属「哈雷型」彗星，一般认为最初来自奥尔特云。</p>
    </>
  );
}

export function BeltsPanel({ belts, status, error, voyagerAu, onZoom, onClose, left, vis, halley, epochMs, earthAu, onJump, onFocusHalley }: {
  belts: BeltsDecoded | null; status: string; error: string | null; voyagerAu: number | null;
  onZoom: (au: number) => void; onClose: () => void;
  /** 右侧被拉格朗日面板占用时放到左侧。 */
  left?: boolean;
  vis: BeltsVisibility; halley: OrbitElements | null; epochMs: number; earthAu: [number, number, number] | null;
  onJump: (ms: number) => void; onFocusHalley: () => void;
}) {
  const [tab, setTab] = useState<Tab>(vis.asteroids ? "asteroids" : vis.kuiper ? "kuiper" : vis.oort ? "oort" : "halley");
  // 新打开的图层自动切到对应子页
  const prev = useRef(vis);
  useEffect(() => {
    const p = prev.current; prev.current = vis;
    if (vis.halley && !p.halley) setTab("halley"); else if (vis.oort && !p.oort) setTab("oort");
    else if (vis.kuiper && !p.kuiper) setTab("kuiper"); else if (vis.asteroids && !p.asteroids) setTab("asteroids");
  }, [vis]);
  const r = belts?.raw;
  const spike = useMemo(() => (r ? r.comets.inv_a.filter((v) => v > 0 && v < 1e-4).length : 0), [r]);
  const hyper = useMemo(() => (r ? r.comets.inv_a.filter((v) => v < 0).length : 0), [r]);
  return (
    <aside className="solar-popover solar-dust-panel solar-belts-panel" aria-label="小天体带" style={left ? { left: 16, right: "auto" } : undefined}>
      <header><strong>小天体带</strong><button onClick={onClose} aria-label="关闭小天体带">✕</button></header>
      <div className="solar-dust-seg" role="tablist" aria-label="小天体带子页" style={{ gridTemplateColumns: "1fr 1fr 1fr 1fr" }}>
        {([["asteroids", "小行星带"], ["kuiper", "柯伊伯带"], ["oort", "奥尔特云"], ["halley", "哈雷彗星"]] as const).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{t}</button>
        ))}
      </div>
      {tab === "halley" && <HalleyTab el={halley} epochMs={epochMs} earthAu={earthAu} onJump={onJump} onFocus={onFocusHalley} />}
      {tab !== "halley" && status === "idle" && <p className="solar-dust-hint">在「图层 → 小天体带」打开小行星带、柯伊伯带或奥尔特云后载入统计数据。</p>}
      {status === "loading" && <p className="solar-dust-hint">正在从 JPL 小天体数据库取数（首次约十几秒）…</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}（30 秒后重试）</p>}
      {tab === "asteroids" && r && belts && (
        <>
          <h4 className="solar-dyn-h">已编号小行星的半长轴分布（{nf(r.asteroids.count_numbered)} 颗，对数纵轴）</h4>
          <AsteroidHistogram d={belts} />
          <p className="solar-dust-hint">红线为与木星的平运动共振：4:1、3:1、5:2、7:3、2:1 处轨道被反复拉扯而变空（柯克伍德空隙）；绿线 3:2（希尔达群）和 1:1（特洛伊）反而是稳定的聚集。共振位置由开普勒第三定律从木星半长轴算出。</p>
          <dl className="solar-dust-readout">
            {Object.entries(r.asteroids.zones).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{nf(v)}</dd></div>)}
          </dl>
          <div className="solar-dust-hint">{ASTEROID_CLASSES.map((c) => <span key={c.label} style={{ color: c.color, marginRight: 8 }}>■ {c.label}</span>)}</div>
          <p className="solar-dust-hint">场景里画的是 {r.asteroids.sample_rule}（直径大致 5 km 以上）的 {nf(r.asteroids.sample_count)} 颗，真实根数按时间轴二体传播（不含摄动）。主带总质量只有月球的约 3%，其中谷神星占约四成；平均间距在百万公里量级，远不是电影里那样拥挤。编号小行星偏向亮、近的天体，暗小天体被低估。</p>
        </>
      )}
      {tab === "kuiper" && r && belts && (
        <>
          <h4 className="solar-dyn-h">海王星外天体 a–e 图（{nf(r.tnos.count)} 颗）</h4>
          <KuiperScatter d={belts} />
          <div className="solar-dust-hint">{r.tnos.classes.map((c, k) => <span key={c} style={{ color: TNO_COLORS[k], marginRight: 8 }}>■ {c} {nf(r.tnos.class_counts[k])}</span>)}</div>
          <p className="solar-dust-hint">竖虚线为与海王星的共振；冥王星在 3:2 共振里，所以虽然近日点在海王星轨道内却永远撞不上。红线 q = 30 AU（近日点到海王星轨道）以上的天体被海王星散射；绿线 q = 40 AU 以上的「独立天体」（赛德娜等）海王星已管不着，它们的成因是外太阳系研究热点。分类为按 a、q 的简化分法。场景里的蓝色光晕由这些天体当前位置撒点而成，呈团块状一半来自观测偏差：巡天只覆盖了部分天区，已知天体集中在被搜索过的方向。</p>
          <h4 className="solar-dyn-h">著名天体</h4>
          {r.tnos.notable.map((n) => (
            <div key={n.name} className="solar-dyn-mission"><b style={{ fontWeight: 500 }}>{n.name}</b><span>a {n.a} AU · e {n.e} · i {n.i}°</span><span>{n.cls}</span></div>
          ))}
          <button className="solar-dyn-link" style={{ marginTop: 6 }} onClick={() => onZoom(130)}>拉远看柯伊伯带（约 130 AU）</button>
        </>
      )}
      {tab === "oort" && (
        <>
          <p className="solar-dust-hint">奥尔特云从未被直接观测到：它的存在和范围是从长周期彗星轨道反推的（Oort 1950）。场景里的点是按推断范围生成的示意，不是真实天体；相机拉远到 150 AU 以外才显示。</p>
          <button className="solar-dyn-link" onClick={() => onZoom(250_000)}>拉远到奥尔特云尺度（25 万 AU）</button>
          <h4 className="solar-dyn-h">对数尺度标尺（每格 10 倍）</h4>
          <OortRuler voyager={voyagerAu} />
          {voyagerAu && (
            <p className="solar-dust-hint">
              旅行者 1 号（{voyagerAu.toFixed(1)} AU，每年约 {VOYAGER1_AU_PER_YEAR} AU）飞到内奥尔特云还要约 {nf(Math.round(voyagerYears(voyagerAu, OORT.innerMin)))} 年，
              穿出外缘约 {nf(Math.round(voyagerYears(voyagerAu, OORT.outerMax)))} 年。整个奥尔特云的总质量估计只有几个地球质量，彗核间距可达上亿公里。
            </p>
          )}
          {r && belts && (
            <>
              <h4 className="solar-dyn-h">长周期彗星 1/a 分布（×10⁻⁶ AU⁻¹，{nf(r.comets.count)} 颗 e &gt; 0.98）</h4>
              <CometInvA d={belts} />
              <p className="solar-dust-hint">
                1/a 越接近 0，轨道越大。0–100（a &gt; 1 万 AU）的尖峰共 {nf(spike)} 颗，就是来自奥尔特云的「新」彗星；红色为双曲（1/a &lt; 0）{nf(hyper)} 颗，
                多数是进入行星区后被木星等扰动所致，并非星际来客。口径：SBDB 给的是当前密切根数，不是进入行星区之前的「原始」1/a，尖峰因而被展宽。
              </p>
              <h4 className="solar-dyn-h">远日距最大的彗星（密切根数）</h4>
              {r.comets.farthest.slice(0, 5).map((c) => (
                <div key={c.name} className="solar-dyn-mission"><b style={{ fontWeight: 500 }}>{c.name}</b><span>q {c.q} AU</span><span>Q ≈ {nf(c.aphelion_au)} AU</span></div>
              ))}
              <p className="solar-dust-hint">远日距超过约 20 万 AU 的值是密切根数外推的结果，实际轨道会被银河潮汐和过路恒星改变。</p>
            </>
          )}
        </>
      )}
      <p className="solar-dust-hint">数据：{r?.source ?? "NASA/JPL SBDB"}{r ? `，取于 ${new Date(r.fetched).toLocaleDateString("zh-CN")}` : ""}。奥尔特云范围：内云约 2,000–20,000 AU、外云至约 100,000 AU（文献估计差异较大）。</p>
    </aside>
  );
}
