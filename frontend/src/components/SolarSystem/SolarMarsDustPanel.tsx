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
import { useCatalog } from "../../i18n/catalog";
import { P6C_SOLAR_UI } from "../../i18n/catalogs/p6cSolarUi";
import MarsDustSeasonChart, { type DustTarget } from "./MarsDustSeasonChart";
import type { MarsDust, MarsDustState } from "./useMarsDust";
import { DUST_STOPS, DUST_TAU_MAX, SCENARIO_LABEL, SOURCE_CHOICES, dustLevel, sampleGrid } from "./solarMarsDust";
import { marsDateLabel, marsSeason } from "./solarMarsTime";

const LEGEND_TICKS = [0.5, 1, 2, 3.5, 6];
const legendGradient = () => `linear-gradient(90deg, ${DUST_STOPS.map(s => `rgba(${s.rgba[0]},${s.rgba[1]},${s.rgba[2]},${Math.max(0.0, s.rgba[3])}) ${(s.tau / DUST_TAU_MAX) * 100}%`).join(", ")})`;

/** 地图左下角的色标图例：图层开着就一直显示，不用打开专题面板也能读图。 */
export function MarsDustLegend({ dust }: { dust: MarsDust }) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const { pick } = dust;
  return (
    <aside className="solar-dust-map-legend" aria-label={t("dustLegendAria")}>
      <div className="solar-dust-map-legend-head">
        <strong>{t("dustTau")}</strong>
        <span>{pick ? (pick.kind === "obs" ? t("obsLegend", { my: pick.date.my, ls: pick.ls.toFixed(0), label: t("obsLabel") }) : `Ls ${pick.ls.toFixed(0)}° · ${t("scenarioLegend", { scenario: SCENARIO_LABEL[pick.scenario!], word: t("sceneWord") })}`) : t("loading")}</span>
      </div>
      <div className="solar-dust-legend-bar" style={{ backgroundImage: legendGradient() }} />
      <div className="solar-dust-legend-ticks">
        {LEGEND_TICKS.map(t => <span key={t} style={{ left: `${(t / DUST_TAU_MAX) * 100}%` }}>{t === 6 ? "6+" : t}</span>)}
      </div>
      <small>{t("legendNote")}</small>
    </aside>
  );
}

/** 图层面板里的一行：只管开关，细节都在独立的专题面板里。 */
export function MarsDustToggleRow({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  return (
    <section>
      <h4>{t("topicHeading")}</h4>
      <label className="solar-layer-row">
        <span>{t("dustLayer")}<small>{t("dustLayerNote")}</small></span>
        <span className="toggle-switch"><input type="checkbox" checked={enabled} aria-label={t("dustToggleAria")} onChange={e => onChange(e.target.checked)} /><span className="toggle-slider" /></span>
      </label>
    </section>
  );
}

export function MarsDustPanel({ state, onChange, dust, cursor, onOpenChart, onClose }: {
  state: MarsDustState; onChange: (next: MarsDustState) => void; dust: MarsDust; cursor: [number, number] | null;
  onOpenChart: (t: DustTarget) => void; onClose: () => void;
}) {
  const language = useLanguage();
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const sites = useMemo(() => sitesOf("mars"), []);
  const [siteId, setSiteId] = useState<string>("");
  const { pick, map, status, error, meta } = dust;
  const cursorTau = map && cursor ? sampleGrid(map.tau, map, cursor[1], cursor[0]) : null;
  const cursorRel = map?.rel && cursor ? sampleGrid(map.rel, map, cursor[1], cursor[0]) : null;
  const outOfRange = pick?.kind === "scenario" && state.source === "auto";
  const target = (): DustTarget | null => {
    if (siteId === "cursor" && cursor) return { lon: cursor[0], lat: cursor[1], label: t("cursorPosition") };
    const s = sites.find(x => x.id === siteId);
    return s ? { lon: s.lon, lat: s.lat, label: landingSiteName(s, language) } : null;
  };
  const targetPoint = target();
  return (
    <aside className="solar-popover solar-dust-panel" aria-label={t("dustPanelAria")}>
      <header><strong>{t("dustPanelTitle")}</strong><button onClick={onClose} aria-label={t("dustCloseAria")}>✕</button></header>
      <div className="solar-dust-date" role="status">
        <b>{pick ? marsDateLabel(pick.date, pick.soy) : "—"}</b>
        <span>{pick ? marsSeason(pick.ls) : ""}</span>
        <em data-kind={pick?.kind ?? "none"}>{pick ? (pick.kind === "obs" ? t("obsLabel") : t("scenarioLead", { scenario: SCENARIO_LABEL[pick.scenario!], word: t("sceneWord") })) : t("loading")}</em>
      </div>
      {status === "loading" && <p className="solar-dust-hint">{t("loadingFirstRead")}</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}</p>}
      {outOfRange && <p className="solar-dust-hint">{t("outOfRange")}</p>}
      {pick?.kind === "obs" && pick.my === 24 && pick.ls < 105 && <p className="solar-dust-hint">{t("my24Average")}</p>}
      <h4>{t("dataSource")}</h4>
      <div className="solar-dust-seg" role="radiogroup" aria-label={t("dataSource")}>
        {SOURCE_CHOICES.map(c => (
          <button key={c.id} role="radio" aria-checked={state.source === c.id} className={state.source === c.id ? "is-on" : ""} onClick={() => onChange({ ...state, source: c.id })}>{c.label}</button>
        ))}
      </div>
      <label className="solar-dust-opacity">
        <span>{t("opacity")}</span>
        <input type="range" min={0.2} max={1} step={0.05} value={state.opacity} aria-label={t("dustOpacityAria")} onChange={e => onChange({ ...state, opacity: Number(e.target.value) })} />
        <output>{Math.round(state.opacity * 100)}%</output>
      </label>
      <h4>{t("readouts")}</h4>
      <dl className="solar-dust-readout">
        <div><dt>{t("cursorTau")}</dt><dd>{cursorTau == null ? "—" : cursorTau.toFixed(2)}{cursorTau != null && <small> {dustLevel(cursorTau)}</small>}</dd></div>
        {cursorRel != null && <div><dt>{t("reliability")}</dt><dd>{Math.round(cursorRel * 100)}%</dd></div>}
        <div><dt>{t("maxTau")}</dt><dd>{map ? map.maxTau.toFixed(2) : "—"}</dd></div>
      </dl>
      <h4>{t("seasonCurve")}</h4>
      <div className="solar-dust-chart-pick">
        <select aria-label={t("curveSiteAria")} value={siteId} onChange={e => setSiteId(e.target.value)}>
          <option value="">{t("chooseSite")}</option>
          {cursor && <option value="cursor">{t("currentCursor")}</option>}
          {sites.map(s => <option key={s.id} value={s.id}>{landingSiteName(s, language)}</option>)}
        </select>
        <button className="solar-detail-action" disabled={!targetPoint || !meta} onClick={() => targetPoint && onOpenChart(targetPoint)}>{t("btnOpen")}</button>
      </div>
      <p className="solar-dust-credit">{t("creditPrefix")}<a href={meta?.source.url ?? "https://www-mars.lmd.jussieu.fr/mars/dust_climatology/"} target="_blank" rel="noreferrer">{t("creditLink")}</a>{t("creditSuffix")}</p>
    </aside>
  );
}

const chartGeom = makePanelGeom(640, 480, 90);

export function MarsDustChartWindow({ target, dust, onClose }: { target: DustTarget; dust: MarsDust; onClose: () => void }) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const { pick, meta } = dust;
  const currentMy = pick && meta && pick.date.my >= meta.my_range[0] && pick.date.my <= meta.my_range[1] ? pick.date.my : null;
  return (
    <FloatingPanel title={t("chartWindowTitle", { label: target.label })} ariaLabel={t("chartWindowAria")} geom={chartGeom} onClose={onClose} minW={440} minH={360}>
      {() => (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", height: "100%" }}>
          <MarsDustSeasonChart key={`${target.lat.toFixed(3)},${target.lon.toFixed(3)}`} target={target} meta={meta} currentMy={currentMy} currentLs={pick?.ls ?? null} fill />
        </div>
      )}
    </FloatingPanel>
  );
}
