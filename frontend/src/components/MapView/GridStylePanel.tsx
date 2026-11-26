/**
 * 坐标网格样式调节面板（挂在图层面板「坐标参考系」组内，任一网格开启时显示）。
 * 三种网格（经纬网 / GZD 分区 / MGRS）各自：线色/线宽/线透明度/标注开关/
 * 标注色/字号/标注透明度；经纬网另有间距（自动或固定度数）与标注格式
 * （度分/十进制/度分秒），MGRS 另有网格级别（自动或固定 100km/10km/1km）。
 * 全部写入 mapStore.gridStyles（持久化），GraticuleLayer 监听后即时重建生效。
 */

import { useState } from "react";
import { DEFAULT_GRID_STYLES, useMapStore, type GridKey } from "../../store/mapStore";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const GEO_SPACINGS: { v: "auto" | number; label: string }[] = [
  { v: "auto", label: "gridAuto" },
  { v: 30, label: "30°" }, { v: 20, label: "20°" }, { v: 10, label: "10°" },
  { v: 5, label: "5°" }, { v: 2, label: "2°" }, { v: 1, label: "1°" },
  { v: 0.5, label: "0.5°" }, { v: 0.25, label: "0.25°" }, { v: 0.1, label: "0.1°" }, { v: 0.05, label: "0.05°" },
];
const LABEL_FORMATS: { v: "dm" | "dec" | "dms"; label: string }[] = [
  { v: "dm", label: "gridFormatDm" }, { v: "dec", label: "gridFormatDec" }, { v: "dms", label: "gridFormatDms" },
];
const MGRS_LEVELS: { v: "auto" | 100000 | 10000 | 1000; label: string }[] = [
  { v: "auto", label: "gridAuto" }, { v: 100000, label: "100 km" }, { v: 10000, label: "10 km" }, { v: 1000, label: "1 km" },
];
const GRID_TITLES: Record<GridKey, string> = { geo: "gridTitleGeo", utm: "gridTitleUtm", mgrs: "gridTitleMgrs" };

const sel = "var(--text-1)";
const inputCls = {
  fontSize: 10, background: "var(--bg-2)", color: sel, border: "1px solid var(--border-2)",
  padding: "2px 4px", outline: "none", cursor: "pointer",
} as const;

function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  return (
    <input type="color" value={value} onChange={(e) => onChange(e.target.value)}
      title={tx("gridColorInputTitle")} style={{
        width: 22, height: 16, padding: 0, border: "1px solid var(--border-2)",
        background: "transparent", cursor: "pointer", borderRadius: 2,
      }} />
  );
}

function Slider({ label, value, min, max, step, fmt, onChange }: {
  label: string; value: number; min: number; max: number; step: number;
  fmt?: (v: number) => string; onChange: (v: number) => void;
}) {
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: "var(--text-2)" }}>
      <span style={{ width: 34, flexShrink: 0 }}>{tx(label)}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ flex: 1, height: 10, accentColor: "var(--accent)", cursor: "pointer" }} />
      <span style={{ width: 24, textAlign: "right", fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-3)" }}>
        {fmt ? fmt(value) : value}
      </span>
    </label>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: "var(--text-2)" }}>{children}</div>;
}

function GridSection({ gridKey }: { gridKey: GridKey }) {
  const cfg = useMapStore((s) => s.gridStyles[gridKey]);
  const set = useMapStore((s) => s.setGridStyle);
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const [open, setOpen] = useState(false);
  const isDefault = JSON.stringify(cfg) === JSON.stringify(DEFAULT_GRID_STYLES[gridKey]);

  return (
    <div style={{ border: "1px solid var(--border-2)", borderRadius: 3, background: "var(--bg-1)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 6px" }}>
        <button onClick={() => setOpen((o) => !o)} style={{
          border: "none", background: "transparent", color: "var(--text-2)", cursor: "pointer",
          fontSize: 9, padding: 0, width: 12, transform: open ? "none" : "rotate(-90deg)", transition: "transform 0.1s",
        }} aria-expanded={open} aria-label={tx("gridAriaExpand", { name: tx(GRID_TITLES[gridKey]) })}>▼</button>
        <span style={{ fontSize: 10, color: "var(--text-1)", fontWeight: 700, flex: 1 }}>{tx(GRID_TITLES[gridKey])}</span>
        {!isDefault && <span title={tx("gridCustomized")} style={{ fontSize: 8, color: "var(--accent-hi)", border: "1px solid var(--accent)", padding: "0 3px" }}>{tx("gridAdjusted")}</span>}
        {!isDefault && (
          <button onClick={() => set(gridKey, DEFAULT_GRID_STYLES[gridKey])} title={tx("gridRestoreOne")}
            style={{ fontSize: 9, border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", padding: "0 4px" }}>{tx("gridResetOneShort")}</button>
        )}
      </div>
      {open && (
        <div style={{ padding: "4px 8px 6px", display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid var(--border-2)" }}>
          <Row>
            <span style={{ width: 34 }}>{tx("gridLabelLineColor")}</span>
            <ColorInput value={cfg.lineColor} onChange={(v) => set(gridKey, { lineColor: v })} />
            <span style={{ width: 34, marginLeft: 8 }}>{tx("gridLabelLabel")}</span>
            <input type="checkbox" checked={cfg.labelVisible}
              onChange={(e) => set(gridKey, { labelVisible: e.target.checked })} style={{ accentColor: "var(--accent)", cursor: "pointer" }} />
            <ColorInput value={cfg.labelColor} onChange={(v) => set(gridKey, { labelColor: v })} />
          </Row>
          <Slider label="gridLabelLineWidth" value={cfg.lineWidth} min={0.3} max={3} step={0.05}
            fmt={(v) => v.toFixed(2)} onChange={(v) => set(gridKey, { lineWidth: v })} />
          <Slider label="gridLabelLineOpacity" value={cfg.lineOpacity} min={0.1} max={1} step={0.05}
            fmt={(v) => v.toFixed(2)} onChange={(v) => set(gridKey, { lineOpacity: v })} />
          {cfg.labelVisible && <>
            <Slider label="gridLabelFontSize" value={cfg.labelSize} min={8} max={16} step={1}
              onChange={(v) => set(gridKey, { labelSize: v })} />
            <Slider label="gridLabelLabelOpacity" value={cfg.labelOpacity} min={0.2} max={1} step={0.05}
              fmt={(v) => v.toFixed(2)} onChange={(v) => set(gridKey, { labelOpacity: v })} />
          </>}
          {gridKey === "geo" && (
            <>
              <Row>
                <span style={{ width: 34 }}>{tx("gridLabelSpacing")}</span>
                <select value={String(cfg.geoSpacing)} style={inputCls}
                  onChange={(e) => set(gridKey, { geoSpacing: e.target.value === "auto" ? "auto" : Number(e.target.value) })}>
                  {GEO_SPACINGS.map((o) => <option key={String(o.v)} value={String(o.v)}>{tx(o.label)}</option>)}
                </select>
              </Row>
              <Row>
                <span style={{ width: 34 }}>{tx("gridLabelFormat")}</span>
                <select value={cfg.geoLabelFormat} style={inputCls}
                  onChange={(e) => set(gridKey, { geoLabelFormat: e.target.value as "dm" | "dec" | "dms" })}>
                  {LABEL_FORMATS.map((o) => <option key={o.v} value={o.v}>{tx(o.label)}</option>)}
                </select>
              </Row>
            </>
          )}
          {gridKey === "mgrs" && (
            <Row>
              <span style={{ width: 34 }}>{tx("gridLabelLevel")}</span>
              <select value={String(cfg.mgrsLevel)} style={inputCls}
                onChange={(e) => set(gridKey, { mgrsLevel: e.target.value === "auto" ? "auto" : Number(e.target.value) as 100000 | 10000 | 1000 })}>
                {MGRS_LEVELS.map((o) => <option key={String(o.v)} value={String(o.v)}>{tx(o.label)}</option>)}
              </select>
            </Row>
          )}
        </div>
      )}
    </div>
  );
}

export default function GridStylePanel() {
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const reset = useMapStore((s) => s.resetGridStyles);
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const anyOn = activeIds.has("grid-geo") || activeIds.has("grid-utm") || activeIds.has("grid-mgrs");
  if (!anyOn) return null;
  return (
    <div style={{ gridColumn: "1 / -1", padding: "4px 0 6px", display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span className="section-label" style={{ marginBottom: 0 }}>{tx("gridTitleSection")}</span>
        <button onClick={reset} title={tx("gridResetAllTitle")}
          style={{ fontSize: 9, border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", padding: "0 5px" }}>
          {tx("gridResetAll")}
        </button>
      </div>
      {(["geo", "utm", "mgrs"] as GridKey[]).map((k) => <GridSection key={k} gridKey={k} />)}
    </div>
  );
}
