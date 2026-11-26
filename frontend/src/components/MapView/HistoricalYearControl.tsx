/**
 * OpenHistoricalMap 的年份控件：滑块（近现代分辨率更细）+ 可直接输入的年份 + 步进按钮 + 常用年代，
 * 拖动或点击即时生效，不再需要「应用」按钮。
 */
import { useEffect, useState } from "react";
import { useMapStore } from "../../store/mapStore";
import {
  OHM_SLIDER_STEPS, OHM_YEAR_MAX, OHM_YEAR_MIN, OHM_YEAR_PRESETS, sliderToYear, yearToSlider,
} from "../../utils/openHistoricalMap";
import { useCatalog } from "../../i18n/catalog";
import { HISTORICAL } from "../../i18n/catalogs/historical";

const STEPS = [-100, -10, -1, 1, 10, 100] as const;
const btn: React.CSSProperties = {
  flex: 1, minWidth: 0, padding: "3px 0", fontSize: 10, cursor: "pointer", fontFamily: "var(--font-mono)",
  background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)",
};

export default function HistoricalYearControl() {
  const year = useMapStore((s) => s.historicalMapYear);
  const setYear = useMapStore((s) => s.setHistoricalMapYear);
  const [draft, setDraft] = useState(String(year));
  const t = useCatalog(HISTORICAL, "historical");
  useEffect(() => setDraft(String(year)), [year]);

  const apply = (value: number) => setYear(Math.min(9999, Math.max(OHM_YEAR_MIN, Math.round(value))));
  const commitDraft = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && n >= OHM_YEAR_MIN && n <= 9999) setYear(Math.round(n));
    else setDraft(String(year));
  };

  return (
    <div role="group" aria-label={t("yearGroup")} style={{ display: "flex", flexDirection: "column", gap: 6, margin: "4px 9px 10px", minWidth: 0 }}>
      <label style={{ display: "flex", alignItems: "baseline", justifyContent: "center", flexWrap: "wrap", gap: 6, fontSize: 10, color: "var(--text-3)", minWidth: 0 }}>
        {t("ce")}
        <input
          aria-label={t("yearInput")} type="text" inputMode="numeric" value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
          onBlur={commitDraft}
          onKeyDown={(e) => { if (e.key === "Enter") commitDraft(); }}
          style={{
            width: 64, textAlign: "center", fontSize: 16, fontWeight: 700, fontFamily: "var(--font-mono)",
            color: "var(--accent-hi)", background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)", outline: "none",
          }}
        />
        {t("yearSuffix")}
      </label>
      <input
        type="range" aria-label={t("yearSlider")} min={0} max={OHM_SLIDER_STEPS} step={1} value={yearToSlider(year)}
        onChange={(e) => apply(sliderToYear(Number(e.target.value)))}
        style={{ width: "100%", cursor: "pointer", accentColor: "var(--accent, #44ff88)" }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 4, fontSize: 9, color: "var(--text-3)", minWidth: 0 }}>
        <span style={{ minWidth: 0 }}>{t("ceYear", { y: OHM_YEAR_MIN })}</span>
        <span style={{ minWidth: 0 }}>{t("finerRight")}</span>
        <span>{OHM_YEAR_MAX}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 3, minWidth: 0 }}>
        {STEPS.map((d) => (
          <button key={d} type="button" aria-label={t(d > 0 ? "stepInc" : "stepDec", { n: Math.abs(d) })}
            style={btn} onClick={() => apply(year + d)}>{d > 0 ? `+${d}` : d}</button>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 3, minWidth: 0 }}>
        {OHM_YEAR_PRESETS.map((y) => {
          const on = y === year;
          return (
            <button key={y} type="button" aria-pressed={on} onClick={() => apply(y)}
              style={{ ...btn, flex: "1 0 auto", padding: "3px 0",
                borderColor: on ? "var(--accent)" : "var(--border-2)", background: on ? "var(--accent-dim)" : "transparent", color: on ? "var(--accent-hi)" : "var(--text-2)" }}>
              {y}
            </button>
          );
        })}
      </div>
    </div>
  );
}
