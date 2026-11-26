/** 分层设色地形设置面板（嵌在图层面板该图层下方）：配色方案、透明度、海底、图例、互斥说明。 */

import { useHypsoStore } from "../../store/hypsoStore";
import { SCHEMES, legendStops, schemeHint, schemeLabel } from "../../utils/hypsometric";
import { demSourceSpec } from "../../utils/demSource";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "rgba(68,255,136,0.14)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 7px", cursor: "pointer", borderRadius: 3,
});

export default function HypsometricPanel() {
  const s = useHypsoStore();
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const scheme = SCHEMES.find((x) => x.id === s.scheme)!;
  const stops = legendStops(s.scheme, s.ocean);
  const lo = stops[0].elevation, hi = stops[stops.length - 1].elevation;
  const grad = stops.map((t) => `${t.color} ${((t.elevation - lo) / (hi - lo)) * 100}%`).join(", ");

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {SCHEMES.map((x) => (
          <button key={x.id} title={schemeHint(x.id)} style={chip(s.scheme === x.id)} aria-pressed={s.scheme === x.id} onClick={() => s.setScheme(x.id)}>{schemeLabel(x.id)}</button>
        ))}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{schemeHint(scheme.id)}</div>

      <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 10, color: "var(--text-2)", marginTop: 6 }}>
        <input type="checkbox" checked={s.ocean} onChange={(e) => s.setOcean(e.target.checked)} />
        {tx("hypsoOceanLabel")}
      </label>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)", width: 28 }}>{tx("hypsoOpacity")}</span>
        <input type="range" min={0.2} max={1} step={0.05} value={s.opacity} onChange={(e) => s.setOpacity(Number(e.target.value))}
          style={{ flex: 1, accentColor: "var(--live)", height: 3 }} />
        <span style={{ fontSize: 9, width: 26, textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{Math.round(s.opacity * 100)}%</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("hypsoDemSource")}</span>
        <button style={chip(s.demMode === "auto")} aria-pressed={s.demMode === "auto"} title={tx("hypsoDemAutoTip")} onClick={() => s.setDemMode("auto")}>{tx("hypsoDemAuto")}</button>
        <button style={chip(s.demMode === "aws")} aria-pressed={s.demMode === "aws"} onClick={() => s.setDemMode("aws")}>{tx("hypsoDemAws")}</button>
        <span style={{ fontSize: 9, color: "var(--text-2)" }} data-testid="hypso-dem-active">{tx("hypsoDemActive", { label: demSourceSpec(s.activeDem).label })}</span>
      </div>

      <div style={{ height: 8, marginTop: 8, background: `linear-gradient(90deg, ${grad})`, border: "1px solid var(--border)" }} aria-label={tx("hypsoLegendAria")} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>
        <span>{lo} m</span><span>{Math.round((lo + hi) / 2)} m</span><span>{hi} m</span>
      </div>

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
        {tx("hypsoExclusive1")}
        {tx("hypsoExclusive2")}
        {tx("hypsoSourceNote")}
      </div>
    </div>
  );
}
