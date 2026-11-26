/**
 * 城市热环境分析看板：可拖动 / 缩放 / CSS 全屏的浮动面板（交互沿用 StreetviewPanel，不用原生 Fullscreen API）。
 * 由 MapWorkspace 挂载，读 useUrbanThermalStore；dashboardOpen 控制显隐。
 */

import { useCatalog as usePanelCatalog } from "../../../i18n/catalog";
import { DASHBOARD_TEXT } from "../../../i18n/catalogs/dashboardUi";
import { P6B_URBAN_THERMAL_TEXT } from "../../../i18n/catalogs/p6bAnalysisUrbanThermal";
import { useEffect, useState } from "react";
import { useUrbanThermalStore } from "../../../store/urbanThermalStore";
import type { SourceKey } from "../../../utils/urbanThermal/types";
import CirculationChart from "./charts/CirculationChart";
import FactorBreakdown from "./charts/FactorBreakdown";
import LandUseHourMatrix from "./charts/LandUseHourMatrix";
import TemperatureCurveChart from "./charts/TemperatureCurveChart";
import TransectSection from "./charts/TransectSection";

/**
 * 图表配色令牌（作用域 .ut-dash）。暗色为应用默认；亮色在 :root[data-theme="light"] 下各自选色。
 * 分类色取 dataviz 参考调色板的 蓝/橙/青/黄 固定顺序，validate_palette.js 校验：
 *   暗（表面 #161616）与亮（表面 #fcfcfb）均通过 明度带/色度/色弱相邻分离/常态分离；
 *   亮色下青、黄对比度 < 3:1，故图例 + 线型（实/点/虚）+ 数据表作补偿。
 * 发散：暖（红）↔ 冷（蓝），中点为中性灰。
 */
const THEME_CSS = `
.ut-dash {
  --ut-surface: #161616; --ut-tipbg: #0c0c0c;
  --ut-ink: #ffffff; --ut-ink2: #c3c2b7; --ut-muted: #898781;
  --ut-grid: #2c2c2a; --ut-axis: #4a4a47; --ut-night: #202020;
  --ut-s1: #3987e5; --ut-s2: #d95926; --ut-s3: #199e70; --ut-s4: #c98500;
  --ut-pos: #e66767; --ut-neg: #3987e5; --ut-mid: #383835; --ut-seq: #3987e5;
  color-scheme: dark;
}
:root[data-theme="light"] .ut-dash {
  --ut-surface: #fcfcfb; --ut-tipbg: #ffffff;
  --ut-ink: #0b0b0b; --ut-ink2: #52514e; --ut-muted: #61605b;
  --ut-grid: #e1e0d9; --ut-axis: #c3c2b7; --ut-night: #eeede8;
  --ut-s1: #2a78d6; --ut-s2: #eb6834; --ut-s3: #1baf7a; --ut-s4: #eda100;
  --ut-pos: #e34948; --ut-neg: #2a78d6; --ut-mid: #f0efec; --ut-seq: #2a78d6;
  color-scheme: light;
}
.ut-dash g, .ut-dash rect { transition: opacity 0.12s ease; }
@media (prefers-reduced-motion: reduce) { .ut-dash *, .ut-dash *::before { transition: none !important; animation: none !important; } }
`;

const PANEL_MIN_W = 420, PANEL_MIN_H = 300;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const SOURCE_LABEL: Record<SourceKey, string> = {
  landcover: "sourceLandcover", osm: "sourceOsm", weather: "sourceWeather", sst: "sourceSst", dem: "sourceDem", coast: "sourceCoast",
};

// 面板几何在组件卸载后仍保留（关闭再打开不复位）
const geom = { x: null as number | null, y: 64, w: 760, h: 620 };

export default function UrbanThermalDashboard() {
  const tx = usePanelCatalog(DASHBOARD_TEXT, "dashboardUi");
  const tu = usePanelCatalog(P6B_URBAN_THERMAL_TEXT, "p6bAnalysisUrbanThermal");
  const open = useUrbanThermalStore((s) => s.dashboardOpen);
  const setOpen = useUrbanThermalStore((s) => s.setDashboardOpen);
  const result = useUrbanThermalStore((s) => s.result);
  const inputs = useUrbanThermalStore((s) => s.inputs);
  const status = useUrbanThermalStore((s) => s.status);
  const error = useUrbanThermalStore((s) => s.error);
  const hour = useUrbanThermalStore((s) => s.hour);
  const setHour = useUrbanThermalStore((s) => s.setHour);
  const selectedCell = useUrbanThermalStore((s) => s.selectedCell);
  const transect = useUrbanThermalStore((s) => s.transect);

  const [, force] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const vw = typeof window === "undefined" ? 1280 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const w = clamp(geom.w, PANEL_MIN_W, Math.max(PANEL_MIN_W, vw));
  const h = clamp(geom.h, PANEL_MIN_H, Math.max(PANEL_MIN_H, vh));
  if (geom.x == null) geom.x = Math.max(0, vw - w - 16);
  const x = clamp(geom.x, 0, Math.max(0, vw - w));
  const y = clamp(geom.y, 0, Math.max(0, vh - 60));

  useEffect(() => {
    if (!open || !fullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFullscreen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, fullscreen]);

  if (!open) return null;

  const startDrag = (e: React.MouseEvent) => {
    if (fullscreen) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = x, oy = y;
    const move = (ev: MouseEvent) => {
      geom.x = clamp(ox + ev.clientX - sx, 0, Math.max(0, window.innerWidth - w));
      geom.y = clamp(oy + ev.clientY - sy, 0, Math.max(0, window.innerHeight - 60));
      force((n) => n + 1);
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  const startResize = (e: React.MouseEvent) => {
    if (fullscreen) return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, ow = w, oh = h;
    const move = (ev: MouseEvent) => {
      geom.w = clamp(ow + ev.clientX - sx, PANEL_MIN_W, Math.max(PANEL_MIN_W, window.innerWidth - x));
      geom.h = clamp(oh + ev.clientY - sy, PANEL_MIN_H, Math.max(PANEL_MIN_H, window.innerHeight - y));
      force((n) => n + 1);
    };
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  const headerBtn: React.CSSProperties = {
    flexShrink: 0, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer", background: "transparent", border: "1px solid var(--border-2, var(--border))",
    borderRadius: 3, color: "var(--text-2)", padding: 0,
  };

  const sources = inputs?.sources;
  const badSources = sources ? (Object.keys(sources) as SourceKey[]).filter((k) => sources[k] !== "ok") : [];

  return (
    <div className="ut-dash" role="dialog" aria-label={tx("urbanHeatEnvironmentAnalysis")} style={{
      position: "fixed", left: fullscreen ? 0 : x, top: fullscreen ? 0 : y,
      width: fullscreen ? "100%" : w, height: fullscreen ? "100%" : h, zIndex: fullscreen ? 90 : 24,
      display: "flex", flexDirection: "column",
      background: "var(--bg-1)", border: fullscreen ? "none" : "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", boxShadow: fullscreen ? "none" : "var(--shadow)",
    }}>
      <style>{THEME_CSS}</style>
      <div onMouseDown={startDrag}
        style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderBottom: "1px solid var(--border)",
          cursor: fullscreen ? "default" : "move", userSelect: "none" }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 700, color: "var(--text-1)" }}>{tx("urbanHeatEnvironmentAnalysis")}</span>
        <button type="button" aria-label={fullscreen ? tu("exitFullScreenShort") : tx("fullScreenView")} title={fullscreen ? tx("exitFullScreen") : tx("fullScreenView")}
          onMouseDown={(e) => e.stopPropagation()} onClick={() => setFullscreen((f) => !f)} style={headerBtn}>
          {fullscreen
            ? <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 2 V6 H2 M10 2 V6 H14 M6 14 V10 H2 M10 14 V10 H14" /></svg>
            : <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 6 V2 H6 M10 2 H14 V6 M14 10 V14 H10 M6 14 H2 V10" /></svg>}
        </button>
        <button type="button" aria-label={tx("closeDashboard")} onMouseDown={(e) => e.stopPropagation()} onClick={() => setOpen(false)}
          style={{ padding: 0, border: 0, background: "transparent", color: "var(--text-dim)", fontSize: 18, lineHeight: 1, cursor: "pointer" }}>×</button>
      </div>

      {/* 常驻：性质声明 + 数据源状态 */}
      <div style={{ padding: "6px 10px", borderBottom: "1px solid var(--border)", fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.6 }}>
        <div style={{ fontWeight: 700, color: "var(--text-1)" }}>{tx("messageDiagnosticDownscalingEstimationNotActualSurface")}</div>
        {sources ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", marginTop: 2 }}>
            {(Object.keys(SOURCE_LABEL) as SourceKey[]).map((k) => {
              const ok = sources[k] === "ok";
              return (
                <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <svg aria-hidden width="9" height="9" viewBox="0 0 9 9">
                    {ok ? <circle cx="4.5" cy="4.5" r="3.5" fill="var(--live, #44ff88)" />
                      : <path d="M4.5 1 L8.5 8 H0.5 Z" fill="none" stroke="var(--ut-s4, #c98500)" strokeWidth="1.3" />}
                  </svg>
                  {tu(SOURCE_LABEL[k])}{ok ? "" : tx("unavailable")}
                </span>
              );
            })}
          </div>
        ) : <div style={{ color: "var(--text-3)" }}>{tu("dataSourceStatusPending")}</div>}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 10 }}>
        {!result || !inputs ? (
          <div style={{ padding: "40px 16px", textAlign: "center", fontSize: 12, color: "var(--text-2)", lineHeight: 1.8 }}>
            {status === "loading" ? tx("loadingAndCalculating")
              : status === "error" ? (error || tx("analysisFailed"))
                : <>{tx("noAnalysisResults")}<br />{tx("selectCenterPoint")}</>}
          </div>
        ) : (
          <>
            <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", alignItems: "start" }}>
              <TemperatureCurveChart result={result} shortwave={inputs.meteo.shortwave} hour={hour} selectedCell={selectedCell} onHour={setHour} />
              <LandUseHourMatrix result={result} hour={hour} onHour={setHour} />
              <CirculationChart result={result} hour={hour} onHour={setHour} />
              <FactorBreakdown result={result} hour={hour} selectedCell={selectedCell} />
              <div style={{ gridColumn: "1 / -1" }}>
                <TransectSection result={result} grid={inputs.grid} transect={transect} hour={hour} />
              </div>
            </div>
            {(badSources.length > 0 || inputs.notes.length > 0) && (
              <div style={{ marginTop: 10, fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
                {badSources.length > 0 && <div>{tx("dataSourceUnavailable")}{badSources.map((k) => tu(SOURCE_LABEL[k])).join(tu("listSeparator"))}{tx("impactItemsSetToZero")}</div>}
                {inputs.notes.map((n, i) => <div key={i}>{n}</div>)}
              </div>
            )}
          </>
        )}
      </div>

      {!fullscreen && (
        <div onMouseDown={startResize} title={tx("resizeByDragging")}
          style={{ flexShrink: 0, height: 13, display: "flex", alignItems: "center", justifyContent: "flex-end",
            padding: "0 3px", borderTop: "1px solid var(--border)", cursor: "nwse-resize" }}>
          <svg width="13" height="13" viewBox="0 0 13 13" style={{ opacity: 0.6 }}>
            <path d="M11 2 L2 11 M11 6.5 L6.5 11" stroke="var(--text-2)" strokeWidth="1.4" />
          </svg>
        </div>
      )}
    </div>
  );
}
