/**
 * 空间天气面板「磁层」子页：当前太阳风驱动的磁层顶、弓激波、等离子体层顶读数；±5 天的磁层顶 / 等离子体层顶曲线；
 * 磁层顶压入地球静止轨道（GEO）的时段（GEO 卫星直接暴露在太阳风中）。
 */

import { useMemo } from "react";
import { GEO_RE, geoExposures, type MagnetoState } from "../../utils/magnetosphere";
import { useCatalog } from "../../i18n/catalog";
import { P6C_SOLAR_UI } from "../../i18n/catalogs/p6cSolarUi";

const fmt = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(d));
const utc = (ms: number) => new Date(ms).toISOString().slice(5, 16).replace("T", " ");

export default function MagnetoTab({ series, now, epochMs, seek }: {
  series: MagnetoState[]; now: MagnetoState | null; epochMs: number; seek: (ms: number) => void;
}) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const span = useMemo(() => series.filter((s) => Math.abs(s.time - epochMs) <= 5 * 86_400_000), [series, Math.floor(epochMs / 3_600_000)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const exposures = useMemo(() => geoExposures(series), [series]);
  const W = 340, H = 150, L = 28, R = 8, T = 8, B = 18, pw = W - L - R, ph = H - T - B;
  const t0 = span[0]?.time ?? epochMs - 5 * 86_400_000, t1 = span[span.length - 1]?.time ?? epochMs + 5 * 86_400_000;
  const rMax = 14;
  const X = (ms: number) => L + ((ms - t0) / Math.max(1, t1 - t0)) * pw;
  const Y = (r: number) => T + ph - (Math.min(r, rMax) / rMax) * ph;
  const path = (key: "r0" | "lpp") => {
    let d = "", pen = false;
    for (const s of span) {
      const v = s[key];
      if (v == null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${X(s.time).toFixed(1)},${Y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  return (
    <div>
      <dl className="solar-dust-readout">
        <div><dt>{t("magnetopauseSubsolar")}</dt><dd>{fmt(now?.r0)} Re<small>{now?.geoExposed ? t("insideGeo") : now?.r0 != null ? t("geoAt", { v: GEO_RE }) : t("missing")}</small></dd></div>
        <div><dt>{t("bowShock")}</dt><dd>{fmt(now?.bowShock)} Re</dd></div>
        <div><dt>{t("plasmapause")}</dt><dd>{fmt(now?.lpp)}<small>{t("kpMax24", { v: fmt(now?.kpMax24) })}</small></dd></div>
        <div><dt>{t("solarWind")}</dt><dd>{fmt(now?.v, 0)} km/s<small>n {fmt(now?.n)} cm⁻³ · Bz {fmt(now?.bz)} nT · {t("dynamicPressure", { v: fmt(now?.dp, 2) })}</small></dd></div>
      </dl>
      {span.length > 1 && (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={t("magnetoChartAria")} style={{ marginTop: 8 }}>
          <rect x={L} y={T} width={pw} height={ph} fill="none" stroke="var(--solar-hair, #333)" />
          <line x1={L} x2={L + pw} y1={Y(GEO_RE)} y2={Y(GEO_RE)} stroke="#cbd5e1" strokeDasharray="3 3" strokeWidth={0.8} />
          <text x={L + pw - 2} y={Y(GEO_RE) - 2} fontSize={7.5} fill="#cbd5e1" textAnchor="end">GEO 6.6 Re</text>
          <path d={path("r0")} fill="none" stroke="#67e8f9" strokeWidth={1.4} />
          <path d={path("lpp")} fill="none" stroke="#f8fafc" strokeWidth={1} strokeDasharray="2 1.5" />
          {epochMs >= t0 && epochMs <= t1 && <line x1={X(epochMs)} x2={X(epochMs)} y1={T} y2={T + ph} stroke="#fbbf24" strokeWidth={0.8} />}
          {[0, 5, 10].map((r) => <text key={r} x={L - 3} y={Y(r) + 3} fontSize={7.5} fill="var(--text-3)" textAnchor="end">{r}</text>)}
          <text x={L} y={H - 4} fontSize={7.5} fill="var(--text-3)">{utc(t0)}</text>
          <text x={L + pw} y={H - 4} fontSize={7.5} fill="var(--text-3)" textAnchor="end">{utc(t1)}</text>
        </svg>
      )}
      <div className="solar-dyn-key"><i style={{ background: "#67e8f9" }} />{t("legendMagnetopause")} <i style={{ background: "#f8fafc" }} />{t("plasmapause")} <i style={{ background: "#fbbf24" }} />{t("currentTime")}</div>
      <h4 className="solar-dyn-h">{t("exposureHeading")}</h4>
      {exposures.length === 0 && <p className="solar-dust-hint">{t("noExposure")}</p>}
      {exposures.map((e) => (
        <div key={e.start} className="solar-dyn-mission">
          <button className="solar-dyn-link" onClick={() => seek(e.start)}>{utc(e.start)}</button>
          <span>{t("exposureRow", { end: utc(e.end + 3_600_000), v: e.minR0.toFixed(1) })}</span>
          <span />
        </div>
      ))}
      <p className="solar-dust-hint">
        {t("modelHint1")}
        {t("modelHint2")}
        {t("modelHint3")}
        {t("modelHint4")}
      </p>
    </div>
  );
}
