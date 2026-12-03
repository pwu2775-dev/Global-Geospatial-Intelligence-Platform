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
import { useI18n } from "../../i18n";
import type { Language } from "../../i18n/types";
import { localeTag } from "../../i18n/format";
import { useCatalog } from "../../i18n/catalog";
import { SOLAR_BELTS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

type Tab = "asteroids" | "kuiper" | "oort" | "halley";
const W = 268, H = 170;
const TABS: { id: Tab; key: string }[] = [
  { id: "asteroids", key: "tabAsteroids" },
  { id: "kuiper", key: "tabKuiper" },
  { id: "oort", key: "tabOort" },
  { id: "halley", key: "tabHalley" },
];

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

function OortRuler({ voyager, language }: { voyager: number | null; language: Language }) {
  const marks = scaleMarks(voyager, language);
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
      ctx.fillText(`${m.label} · ${lightTime(m.au, language)}`, X + 9, ty + 3);
    });
  }, [voyager, language], h);
}

function CometInvA({ d }: { d: BeltsDecoded }) {
  const tx = useCatalog(SOLAR_BELTS_TEXT, "solarSystemWorkspace");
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
    ctx.fillStyle = "#c4b5fd"; ctx.fillText(tx("cometSpikeLabel"), x(0) + 2, T + 8);
    ctx.fillStyle = "#94a3b8"; ctx.fillText(String(max), 2, T + 6);
  }, [hist, tx]);
}

function HalleyTab({ el, epochMs, earthAu, onJump, onFocus }: {
  el: OrbitElements | null; epochMs: number; earthAu: [number, number, number] | null; onJump: (ms: number) => void; onFocus: () => void;
}) {
  const tx = useCatalog(SOLAR_BELTS_TEXT, "solarSystemWorkspace");
  const { language } = useI18n();
  const nf = (v: number) => v.toLocaleString(localeTag(language));
  const year = new Date(epochMs).getUTCFullYear();
  const showers = useMemo(() => (el ? meteorDates(el, year) : []), [el, year]);
  if (!el) return <p className="solar-dust-hint">{tx("halleyLoading")}</p>;
  const p = elementPositionAu(el, jdFromMs(epochMs));
  const r = p ? Math.hypot(...p) : null;
  const dE = p && earthAu ? Math.hypot(p[0] - earthAu[0], p[1] - earthAu[1], p[2] - earthAu[2]) : null;
  const a = el.q_au! / (1 - el.e), Q = a * (1 + el.e);
  const toNext = (HALLEY_EVENTS.nextPerihelion - epochMs) / 86_400_000;
  const md = (ms: number) => { const d = new Date(ms); return tx("showerDate", { m: d.getUTCMonth() + 1, d: d.getUTCDate() }); };
  return (
    <>
      <dl className="solar-dust-readout">
        <div><dt>{tx("halleyDistSun")}</dt><dd>{r ? `${r.toFixed(2)} AU` : "—"}<small>{r ? lightTime(r, language) : ""}</small></dd></div>
        <div><dt>{tx("halleyDistEarth")}</dt><dd>{dE ? `${dE.toFixed(2)} AU` : "—"}</dd></div>
        <div><dt>{toNext > 0 ? tx("halleyToPerihelion") : tx("halleyPastPerihelion")}</dt><dd>{toNext > 0 ? tx("halleyDays", { n: nf(Math.round(toNext)) }) : "—"}<small>{tx("halleyNextNote")}</small></dd></div>
        <div><dt>{tx("halleyApsides")}</dt><dd>{el.q_au!.toFixed(3)} / {Q.toFixed(1)} AU<small>{tx("halleyApsidesNote")}</small></dd></div>
        <div><dt>{tx("halleyInclination")}</dt><dd>{el.i.toFixed(1)}°<small>{tx("halleyRetrogradeNote")}</small></dd></div>
        <div><dt>{tx("halleyPeriod")}</dt><dd>{tx("halleyYears", { n: (el.period_days! / 365.25).toFixed(1) })}<small>{tx("halleyPeriodNote")}</small></dd></div>
      </dl>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="solar-dyn-link" onClick={onFocus}>{tx("halleyFocus")}</button>
        <button className="solar-dyn-link" onClick={() => onJump(Date.UTC(1986, 2, 14))}>{tx("halleyJumpGiotto")}</button>
        <button className="solar-dyn-link" onClick={() => onJump(HALLEY_EVENTS.aphelion)}>{tx("halleyJumpAphelion")}</button>
      </div>
      <h4 className="solar-dyn-h">{tx("showerHeading", { year })}</h4>
      {showers.map((m) => (
        <div key={m.ms} className="solar-dyn-mission">
          <b style={{ fontWeight: 500 }}>{new Date(m.ms).getUTCMonth() < 6 ? tx("showerEtaAquariids") : tx("showerOrionids")}</b>
          <span>{md(m.ms)}</span><span>{tx("showerDistance", { d: (m.au * AU_KM / 1e6).toFixed(1) })}</span>
        </div>
      ))}
      <p className="solar-dust-hint">{tx("showerHint")}</p>
      <h4 className="solar-dyn-h">{tx("apparitionsHeading")}</h4>
      {APPARITIONS.map((x) => (
        <div key={x.yearKey} className="solar-dyn-mission">
          {x.ms ? <button className="solar-dyn-link" onClick={() => onJump(x.ms!)}>{tx(x.yearKey)}</button> : <b style={{ fontWeight: 500 }}>{tx(x.yearKey)}</b>}
          <span style={{ whiteSpace: "normal" }}>{tx(x.noteKey)}</span><span />
        </div>
      ))}
      <p className="solar-dust-hint">{tx("halleyNote")}</p>
    </>
  );
}

/** 后端小行星分区名只有中文（形如「主带内区（2.06–2.50）」），按前缀换成界面语言，括号内的轨道半长径区间原样保留。 */
const ZONE_NAME: Record<string, [string, string]> = {
  "匈牙利族": ["Hungaria group", "ハンガリア群"],
  "主带内区": ["Inner main belt", "主帯内側"],
  "主带中区": ["Middle main belt", "主帯中央"],
  "主带外区": ["Outer main belt", "主帯外側"],
  "希尔达群": ["Hilda group", "ヒルダ群"],
  "木星特洛伊": ["Jupiter trojans", "木星トロヤ群"],
};
function zoneLabel(key: string, language: string): string {
  if (language === "zh-CN") return key;
  const i = key.indexOf("（");
  const stem = i < 0 ? key : key.slice(0, i);
  const row = ZONE_NAME[stem];
  if (!row) return key;
  return (language === "ja" ? row[1] : row[0]) + (i < 0 ? "" : ` ${key.slice(i).replace("（", "(").replace("）", ")")}`);
}

export function BeltsPanel({ belts, status, error, voyagerAu, onZoom, onClose, left, vis, halley, epochMs, earthAu, onJump, onFocusHalley }: {
  belts: BeltsDecoded | null; status: string; error: string | null; voyagerAu: number | null;
  onZoom: (au: number) => void; onClose: () => void;
  /** 右侧被拉格朗日面板占用时放到左侧。 */
  left?: boolean;
  vis: BeltsVisibility; halley: OrbitElements | null; epochMs: number; earthAu: [number, number, number] | null;
  onJump: (ms: number) => void; onFocusHalley: () => void;
}) {
  const tx = useCatalog(SOLAR_BELTS_TEXT, "solarSystemWorkspace");
  const { language } = useI18n();
  const nf = (v: number) => v.toLocaleString(localeTag(language));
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
    <aside className="solar-popover solar-dust-panel solar-belts-panel" aria-label={tx("panelAria")} style={left ? { left: 16, right: "auto" } : undefined}>
      <header><strong>{tx("panelTitle")}</strong><button onClick={onClose} aria-label={tx("closeAria")}>✕</button></header>
      <div className="solar-dust-seg" role="tablist" aria-label={tx("tabsAria")} style={{ gridTemplateColumns: "1fr 1fr 1fr 1fr" }}>
        {TABS.map(({ id, key }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>{tx(key)}</button>
        ))}
      </div>
      {tab === "halley" && <HalleyTab el={halley} epochMs={epochMs} earthAu={earthAu} onJump={onJump} onFocus={onFocusHalley} />}
      {tab !== "halley" && status === "idle" && <p className="solar-dust-hint">{tx("idleHint")}</p>}
      {status === "loading" && <p className="solar-dust-hint">{tx("loadingHint")}</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}{tx("retrySuffix")}</p>}
      {tab === "asteroids" && r && belts && (
        <>
          <h4 className="solar-dyn-h">{tx("asteroidHeading", { n: nf(r.asteroids.count_numbered) })}</h4>
          <AsteroidHistogram d={belts} />
          <p className="solar-dust-hint">{tx("asteroidResonanceHint")}</p>
          <dl className="solar-dust-readout">
            {Object.entries(r.asteroids.zones).map(([k, v]) => <div key={k}><dt>{zoneLabel(k, language)}</dt><dd>{nf(v)}</dd></div>)}
          </dl>
          <div className="solar-dust-hint">{ASTEROID_CLASSES.map((c) => <span key={c.key} style={{ color: c.color, marginRight: 8 }}>■ {tx(c.key)}</span>)}</div>
          <p className="solar-dust-hint">{tx("asteroidSampleNote", { rule: r.asteroids.sample_rule, n: nf(r.asteroids.sample_count) })}</p>
        </>
      )}
      {tab === "kuiper" && r && belts && (
        <>
          <h4 className="solar-dyn-h">{tx("kuiperHeading", { n: nf(r.tnos.count) })}</h4>
          <KuiperScatter d={belts} />
          <div className="solar-dust-hint">{r.tnos.classes.map((c, k) => <span key={c} style={{ color: TNO_COLORS[k], marginRight: 8 }}>■ {c} {nf(r.tnos.class_counts[k])}</span>)}</div>
          <p className="solar-dust-hint">{tx("kuiperHint")}</p>
          <h4 className="solar-dyn-h">{tx("notableHeading")}</h4>
          {r.tnos.notable.map((n) => (
            <div key={n.name} className="solar-dyn-mission"><b style={{ fontWeight: 500 }}>{n.name}</b><span>a {n.a} AU · e {n.e} · i {n.i}°</span><span>{n.cls}</span></div>
          ))}
          <button className="solar-dyn-link" style={{ marginTop: 6 }} onClick={() => onZoom(130)}>{tx("zoomKuiper")}</button>
        </>
      )}
      {tab === "oort" && (
        <>
          <p className="solar-dust-hint">{tx("oortHint")}</p>
          <button className="solar-dyn-link" onClick={() => onZoom(250_000)}>{tx("zoomOort")}</button>
          <h4 className="solar-dyn-h">{tx("rulerHeading")}</h4>
          <OortRuler voyager={voyagerAu} language={language} />
          {voyagerAu && (
            <p className="solar-dust-hint">
              {tx("oortVoyagerNote", {
                au: voyagerAu.toFixed(1),
                rate: VOYAGER1_AU_PER_YEAR,
                inner: nf(Math.round(voyagerYears(voyagerAu, OORT.innerMin))),
                outer: nf(Math.round(voyagerYears(voyagerAu, OORT.outerMax))),
              })}
            </p>
          )}
          {r && belts && (
            <>
              <h4 className="solar-dyn-h">{tx("cometHeading", { n: nf(r.comets.count) })}</h4>
              <CometInvA d={belts} />
              <p className="solar-dust-hint">
                {tx("cometNote", { spike: nf(spike), hyper: nf(hyper) })}
              </p>
              <h4 className="solar-dyn-h">{tx("farthestHeading")}</h4>
              {r.comets.farthest.slice(0, 5).map((c) => (
                <div key={c.name} className="solar-dyn-mission"><b style={{ fontWeight: 500 }}>{c.name}</b><span>q {c.q} AU</span><span>Q ≈ {nf(c.aphelion_au)} AU</span></div>
              ))}
              <p className="solar-dust-hint">{tx("farthestHint")}</p>
            </>
          )}
        </>
      )}
      <p className="solar-dust-hint">
        {tx("dataNote", {
          source: r?.source ?? "NASA/JPL SBDB",
          fetched: r ? tx("fetchedAt", { date: new Date(r.fetched).toLocaleDateString(localeTag(language)) }) : "",
        })}
      </p>
    </aside>
  );
}
