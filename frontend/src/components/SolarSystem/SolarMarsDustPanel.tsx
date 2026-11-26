/**
 * 火星表面「沙尘」专题的界面，三个独立组件：
 * - MarsDustToggleRow：图层面板里只放这一行开关；
 * - MarsDustPanel：独立的专题面板（日期、数据源、透明度、色标、光标读数、季节曲线入口），不挤在图层面板里；
 * - MarsDustChartWindow：季节曲线浮窗。
 */
import { useMemo, useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { landingSiteName, sitesOf } from "./solarLandingSites";
import { useLanguage } from "../../i18n";
import MarsDustSeasonChart, { type DustTarget } from "./MarsDustSeasonChart";
import type { MarsDust, MarsDustState } from "./useMarsDust";
import { DUST_STOPS, DUST_TAU_MAX, SCENARIO_LABEL, SOURCE_CHOICES, dustLevel, sampleGrid } from "./solarMarsDust";
import { marsDateLabel, marsSeason } from "./solarMarsTime";

const LEGEND_TICKS = [0.5, 1, 2, 3.5, 6];
const legendGradient = () => `linear-gradient(90deg, ${DUST_STOPS.map(s => `rgba(${s.rgba[0]},${s.rgba[1]},${s.rgba[2]},${Math.max(0.0, s.rgba[3])}) ${(s.tau / DUST_TAU_MAX) * 100}%`).join(", ")})`;

/** 地图左下角的色标图例：图层开着就一直显示，不用打开专题面板也能读图。 */
export function MarsDustLegend({ dust }: { dust: MarsDust }) {
  const { pick } = dust;
  return (
    <aside className="solar-dust-map-legend" aria-label="沙尘色标">
      <div className="solar-dust-map-legend-head">
        <strong>沙尘 τ</strong>
        <span>{pick ? (pick.kind === "obs" ? `MY${pick.date.my} · Ls ${pick.ls.toFixed(0)}° · 观测重建` : `Ls ${pick.ls.toFixed(0)}° · ${SCENARIO_LABEL[pick.scenario!]}情景`) : "载入中"}</span>
      </div>
      <div className="solar-dust-legend-bar" style={{ backgroundImage: legendGradient() }} />
      <div className="solar-dust-legend-ticks">
        {LEGEND_TICKS.map(t => <span key={t} style={{ left: `${(t / DUST_TAU_MAX) * 100}%` }}>{t === 6 ? "6+" : t}</span>)}
      </div>
      <small>近可见光柱光学厚度：约 0.5 平静，&gt;2 区域沙尘暴，&gt;5 全球级</small>
    </aside>
  );
}

/** 图层面板里的一行：只管开关，细节都在独立的专题面板里。 */
export function MarsDustToggleRow({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <section>
      <h4>专题</h4>
      <label className="solar-layer-row">
        <span>沙尘（柱光学厚度）<small>LMD 逐日重建图，1998–2022</small></span>
        <span className="toggle-switch"><input type="checkbox" checked={enabled} aria-label="沙尘专题" onChange={e => onChange(e.target.checked)} /><span className="toggle-slider" /></span>
      </label>
    </section>
  );
}

export function MarsDustPanel({ state, onChange, dust, cursor, onOpenChart, onClose }: {
  state: MarsDustState; onChange: (next: MarsDustState) => void; dust: MarsDust; cursor: [number, number] | null;
  onOpenChart: (t: DustTarget) => void; onClose: () => void;
}) {
  const language = useLanguage();
  const sites = useMemo(() => sitesOf("mars"), []);
  const [siteId, setSiteId] = useState<string>("");
  const { pick, map, status, error, meta } = dust;
  const cursorTau = map && cursor ? sampleGrid(map.tau, map, cursor[1], cursor[0]) : null;
  const cursorRel = map?.rel && cursor ? sampleGrid(map.rel, map, cursor[1], cursor[0]) : null;
  const outOfRange = pick?.kind === "scenario" && state.source === "auto";
  const target = (): DustTarget | null => {
    if (siteId === "cursor" && cursor) return { lon: cursor[0], lat: cursor[1], label: "光标位置" };
    const s = sites.find(x => x.id === siteId);
    return s ? { lon: s.lon, lat: s.lat, label: landingSiteName(s, language) } : null;
  };
  const t = target();
  return (
    <aside className="solar-popover solar-dust-panel" aria-label="火星沙尘专题">
      <header><strong>火星沙尘 · 柱光学厚度</strong><button onClick={onClose} aria-label="关闭沙尘专题">✕</button></header>
      <div className="solar-dust-date" role="status">
        <b>{pick ? marsDateLabel(pick.date, pick.soy) : "—"}</b>
        <span>{pick ? marsSeason(pick.ls) : ""}</span>
        <em data-kind={pick?.kind ?? "none"}>{pick ? (pick.kind === "obs" ? "观测重建" : `情景 · ${SCENARIO_LABEL[pick.scenario!]}`) : "载入中"}</em>
      </div>
      {status === "loading" && <p className="solar-dust-hint">正在取数据…首次读取某个火星年时后端要先下载约 57 MB，可能要几十秒。</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}</p>}
      {outOfRange && <p className="solar-dust-hint">当前时间不在观测重建范围（MY24–MY36，1998–2022），改用气候平均情景。</p>}
      {pick?.kind === "obs" && pick.my === 24 && pick.ls < 105 && <p className="solar-dust-hint">MY24 的 Ls 0–105° 是 MY25 与 MY26 的平均，不是观测。</p>}
      <h4>数据来源</h4>
      <div className="solar-dust-seg" role="radiogroup" aria-label="数据来源">
        {SOURCE_CHOICES.map(c => (
          <button key={c.id} role="radio" aria-checked={state.source === c.id} className={state.source === c.id ? "is-on" : ""} onClick={() => onChange({ ...state, source: c.id })}>{c.label}</button>
        ))}
      </div>
      <label className="solar-dust-opacity">
        <span>透明度</span>
        <input type="range" min={0.2} max={1} step={0.05} value={state.opacity} aria-label="沙尘图层透明度" onChange={e => onChange({ ...state, opacity: Number(e.target.value) })} />
        <output>{Math.round(state.opacity * 100)}%</output>
      </label>
      <h4>读数</h4>
      <dl className="solar-dust-readout">
        <div><dt>光标处 τ</dt><dd>{cursorTau == null ? "—" : cursorTau.toFixed(2)}{cursorTau != null && <small> {dustLevel(cursorTau)}</small>}</dd></div>
        {cursorRel != null && <div><dt>重建可靠度</dt><dd>{Math.round(cursorRel * 100)}%</dd></div>}
        <div><dt>全球最大 τ</dt><dd>{map ? map.maxTau.toFixed(2) : "—"}</dd></div>
      </dl>
      <h4>季节曲线</h4>
      <div className="solar-dust-chart-pick">
        <select aria-label="沙尘季节曲线的地点" value={siteId} onChange={e => setSiteId(e.target.value)}>
          <option value="">选择地点…</option>
          {cursor && <option value="cursor">当前光标位置</option>}
          {sites.map(s => <option key={s.id} value={s.id}>{landingSiteName(s, language)}</option>)}
        </select>
        <button className="solar-detail-action" disabled={!t || !meta} onClick={() => t && onOpenChart(t)}>打开</button>
      </div>
      <p className="solar-dust-credit">数据：<a href={meta?.source.url ?? "https://www-mars.lmd.jussieu.fr/mars/dust_climatology/"} target="_blank" rel="noreferrer">LMD 火星沙尘气候学（Montabone 等）</a> · CC BY-SA 3.0。由多颗轨道器观测重建，非实时数据、非预报；可靠度低处会淡出。</p>
    </aside>
  );
}

const chartGeom = makePanelGeom(640, 480, 90);

export function MarsDustChartWindow({ target, dust, onClose }: { target: DustTarget; dust: MarsDust; onClose: () => void }) {
  const { pick, meta } = dust;
  const currentMy = pick && meta && pick.date.my >= meta.my_range[0] && pick.date.my <= meta.my_range[1] ? pick.date.my : null;
  return (
    <FloatingPanel title={`沙尘季节曲线 · ${target.label}`} ariaLabel="火星沙尘季节曲线浮窗" geom={chartGeom} onClose={onClose} minW={440} minH={360}>
      {() => (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", height: "100%" }}>
          <MarsDustSeasonChart key={`${target.lat.toFixed(3)},${target.lon.toFixed(3)}`} target={target} meta={meta} currentMy={currentMy} currentLs={pick?.ls ?? null} fill />
        </div>
      )}
    </FloatingPanel>
  );
}
