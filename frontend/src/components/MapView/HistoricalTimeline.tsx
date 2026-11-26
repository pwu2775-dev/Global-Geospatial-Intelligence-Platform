/**
 * 启用 OpenHistoricalMap 底图时浮在地图下方中央的时间轴：拖动即时换年份，
 * 刻度标出常用年代；方向键、步进按钮与年份输入框也可用。年份与侧栏「底图」里的控件共用同一个 store 值。
 */
import { useEffect, useState } from "react";
import { useMapStore } from "../../store/mapStore";
import {
  OHM_BASEMAP_ID, OHM_SLIDER_STEPS, OHM_YEAR_MAX, OHM_YEAR_MIN, OHM_YEAR_PRESETS, sliderToYear, yearToSlider,
} from "../../utils/openHistoricalMap";
import { useCatalog } from "../../i18n/catalog";
import { HISTORICAL } from "../../i18n/catalogs/historical";

const stepBtn: React.CSSProperties = {
  width: 30, padding: "3px 0", fontSize: 10, cursor: "pointer", fontFamily: "var(--font-mono)",
  background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)",
};

export default function HistoricalTimeline() {
  const active = useMapStore((s) => s.activeBasemapId === OHM_BASEMAP_ID);
  const year = useMapStore((s) => s.historicalMapYear);
  const setYear = useMapStore((s) => s.setHistoricalMapYear);
  const [draft, setDraft] = useState(String(year));
  const t = useCatalog(HISTORICAL, "historical");
  useEffect(() => setDraft(String(year)), [year]);
  if (!active) return null;

  const apply = (y: number) => setYear(Math.min(9999, Math.max(OHM_YEAR_MIN, Math.round(y))));
  const commit = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && n >= OHM_YEAR_MIN && n <= 9999) setYear(Math.round(n)); else setDraft(String(year));
  };

  return (
    <div role="group" aria-label={t("timeline")} className="ggip-ohm-timeline"
      style={{
        position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: 34, zIndex: 3,
        width: "min(640px, calc(100% - 520px))", minWidth: 0, padding: "8px 12px 6px",
        background: "var(--bg-1)", border: "1px solid var(--border)", boxShadow: "var(--shadow)",
      }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
        <button type="button" aria-label={t("tlDec", { n: 10 })} style={stepBtn} onClick={() => apply(year - 10)}>−10</button>
        <button type="button" aria-label={t("tlDec", { n: 1 })} style={stepBtn} onClick={() => apply(year - 1)}>−1</button>
        <div style={{ position: "relative", flex: "1 1 160px", minWidth: 0 }}>
          <input type="range" aria-label={t("tlSlider")} min={0} max={OHM_SLIDER_STEPS} step={1} value={yearToSlider(year)}
            onChange={(e) => apply(sliderToYear(Number(e.target.value)))}
            style={{ width: "100%", margin: 0, cursor: "pointer", accentColor: "var(--accent, #44ff88)" }} />
          <div aria-hidden style={{ position: "relative", height: 14, fontSize: 9, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
            {OHM_YEAR_PRESETS.map((y) => (
              <span key={y} style={{ position: "absolute", left: `${yearToSlider(y) / 10}%`, transform: "translateX(-50%)", top: 1,
                color: y === year ? "var(--accent-hi)" : undefined }}>{y}</span>
            ))}
          </div>
        </div>
        <button type="button" aria-label={t("tlInc", { n: 1 })} style={stepBtn} onClick={() => apply(year + 1)}>+1</button>
        <button type="button" aria-label={t("tlInc", { n: 10 })} style={stepBtn} onClick={() => apply(year + 10)}>+10</button>
        <label style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 3, fontSize: 10, color: "var(--text-3)", minWidth: 0 }}>
          {t("ce")}
          <input aria-label={t("tlYear")} type="text" inputMode="numeric" value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
            onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
            style={{ width: 50, textAlign: "center", fontSize: 15, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--accent-hi)",
              background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)", outline: "none" }} />
          {t("yearSuffix")}
        </label>
      </div>
      <div style={{ textAlign: "center", fontSize: 9, color: "var(--text-3)", marginTop: 1, minWidth: 0, overflowWrap: "break-word" }}>
        {t("caption", { min: OHM_YEAR_MIN, max: OHM_YEAR_MAX })}
      </div>
    </div>
  );
}
