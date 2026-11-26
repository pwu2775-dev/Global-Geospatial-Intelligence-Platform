/**
 * 重力场专题（月球 / 火星表面）：图层面板里一行开关；左侧专题面板（异常 / 大地水准面切换、透明度、光标读数、统计、
 * 最强正负异常及最近地名，点击飞过去）；左下角色标。
 */

import { useMemo } from "react";
import { GRAVITY_KINDS, legendGradient, nearestFeature, sampleGravity, symmetricRange, type GravityGrid, type GravityPeak } from "./solarGravity";
import type { GravityState } from "./useGravity";
import type { FeatureName } from "./solarSurfaceOverlay";
import { useCatalog } from "../../i18n/catalog";
import { P6C_SOLAR_UI } from "../../i18n/catalogs/p6cSolarUi";

const BODY_RADIUS_KM = { moon: 1737.4, mars: 3389.5 } as const;
const fmt = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(d));
const ll = (lat: number, lon: number) => `${Math.abs(lat).toFixed(0)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(0)}°${lon >= 0 ? "E" : "W"}`;

export function GravityToggleRow({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  return (
    <label className="solar-layer-row">
      <span>{t("gravityField")}<small>{t("gravityToggleHint")}</small></span>
      <span className="toggle-switch"><input type="checkbox" checked={enabled} aria-label={t("gravityToggleAria")} onChange={(e) => onChange(e.target.checked)} /><span className="toggle-slider" /></span>
    </label>
  );
}

export function GravityLegend({ grid }: { grid: GravityGrid | null }) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  if (!grid) return null;
  const R = symmetricRange(grid);
  const kind = GRAVITY_KINDS.find((k) => k.id === grid.kind)!;
  return (
    <aside className="solar-dust-map-legend" aria-label={t("gravityLegendAria")}>
      <div className="solar-dust-map-legend-head"><strong style={{ whiteSpace: "nowrap" }}>{kind.label}</strong><span>{grid.model.split("（")[0]} · {t("order", { n: grid.nmax })}</span></div>
      <div className="solar-dust-legend-bar" style={{ backgroundImage: legendGradient() }} />
      <div className="solar-dust-legend-ticks"><span style={{ left: 0 }}>−{fmt(R)}</span><span style={{ left: "50%" }}>0</span><span style={{ left: "100%" }}>+{fmt(R)} {kind.unit}</span></div>
    </aside>
  );
}

export function GravityPanel({ body, state, onChange, grid, status, error, cursor, names, onFocus, onClose }: {
  body: "moon" | "mars"; state: GravityState; onChange: (s: GravityState) => void;
  grid: GravityGrid | null; status: string; error: string | null; cursor: [number, number] | null;
  names: FeatureName[]; onFocus: (f: FeatureName) => void; onClose: () => void;
}) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const kind = GRAVITY_KINDS.find((k) => k.id === state.kind)!;
  const radius = BODY_RADIUS_KM[body];
  const label = (p: GravityPeak) => {
    const n = nearestFeature(names, p.lat, p.lon, radius);
    const apart = n && n.km > 40 ? t("distanceApart", { km: n.km }) : "";
    return { n, text: n ? `${n.feature.zh || n.feature.name}${apart}` : ll(p.lat, p.lon) };
  };
  const highs = useMemo(() => (grid?.highs ?? []).slice(0, 8).map((p) => ({ p, ...label(p) })), [grid, names]);   // eslint-disable-line react-hooks/exhaustive-deps
  const lows = useMemo(() => (grid?.lows ?? []).slice(0, 5).map((p) => ({ p, ...label(p) })), [grid, names]);    // eslint-disable-line react-hooks/exhaustive-deps
  const at = grid && cursor ? sampleGravity(grid, cursor[1], cursor[0]) : null;
  const row = ({ p, n, text }: { p: GravityPeak; n: ReturnType<typeof nearestFeature>; text: string }) => (
    <div key={`${p.lat},${p.lon}`} className="solar-dyn-mission">
      <button className="solar-dyn-link" onClick={() => n && onFocus(n.feature)} disabled={!n}>{text}</button>
      <span>{ll(p.lat, p.lon)}</span>
      <span style={{ fontFamily: "var(--solar-mono)", color: p.value >= 0 ? "#f87171" : "#60a5fa" }}>{p.value > 0 ? "+" : ""}{fmt(p.value)}</span>
    </div>
  );
  return (
    <aside className="solar-popover solar-dust-panel" aria-label={t("gravityToggleAria")}>
      <header><strong>{t("gravityPanelTitle", { body: t(body === "moon" ? "moonName" : "marsName") })}</strong><button onClick={onClose} aria-label={t("gravityCloseAria")}>✕</button></header>
      <div className="solar-dust-seg" role="radiogroup" aria-label={t("gravityQuantityAria")} style={{ gridTemplateColumns: "1fr 1fr" }}>
        {GRAVITY_KINDS.map((k) => (
          <button key={k.id} role="radio" aria-checked={state.kind === k.id} className={state.kind === k.id ? "is-on" : ""} onClick={() => onChange({ ...state, kind: k.id })}>{k.label}</button>
        ))}
      </div>
      <p className="solar-dust-hint">{kind.hint}</p>
      <label className="solar-dust-opacity">
        <span>{t("opacity")}</span>
        <input type="range" min={0.2} max={1} step={0.05} value={state.opacity} aria-label={t("gravityOpacityAria")} onChange={(e) => onChange({ ...state, opacity: Number(e.target.value) })} />
        <output>{Math.round(state.opacity * 100)}%</output>
      </label>
      {status === "loading" && <p className="solar-dust-hint">{t("gravityLoading")}</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}</p>}
      {grid && (
        <>
          <dl className="solar-dust-readout">
            <div><dt>{t("gravityAtCursor")}</dt><dd>{at == null ? "—" : `${at > 0 ? "+" : ""}${fmt(at, state.kind === "geoid" ? 0 : 0)} ${grid.unit}`}<small>{cursor ? ll(cursor[1], cursor[0]) : t("moveToSurface")}</small></dd></div>
            <div><dt>{t("globalRange")}</dt><dd>{fmt(grid.min)} … {fmt(grid.max)}<small>{grid.unit}</small></dd></div>
            <div><dt>{t("areaRms")}</dt><dd>{fmt(grid.rms)}<small>{grid.unit}</small></dd></div>
            <div><dt>{t("resolution")}</dt><dd>{t("aboutDistance", { n: grid.resolution_km })}<small>{t("sphericalOrder", { n: grid.nmax })}</small></dd></div>
          </dl>
          <h4 className="solar-dyn-h">{t("strongestPositive", { kind: t(state.kind === "freeair" ? "strongestPositiveFreeair" : "peakUndulation") })}</h4>
          {highs.map(row)}
          <h4 className="solar-dyn-h">{t("strongestNegative", { kind: t(state.kind === "freeair" ? "strongestNegativeFreeair" : "peakUndulation") })}</h4>
          {lows.map(row)}
          <p className="solar-dust-hint">
            {t("featureHint")} {grid.note} {t("gravityCredit", { prefix: t("creditPrefix"), model: grid.model, citation: grid.citation, tail: t("nasaTail") })}
            {t("freeAirNote")}
          </p>
        </>
      )}
    </aside>
  );
}
