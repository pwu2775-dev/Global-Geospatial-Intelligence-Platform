/**
 * 坐标网格样式调节面板（挂在图层面板「坐标参考系」组内，任一网格开启时显示）。
 * 三种网格（经纬网 / GZD 分区 / MGRS）各自：线色/线宽/线透明度/标注开关/
 * 标注色/字号/标注透明度；经纬网另有间距（自动或固定度数）与标注格式
 * （度分/十进制/度分秒），MGRS 另有网格级别（自动或固定 100km/10km/1km）。
 * 全部写入 mapStore.gridStyles（持久化），GraticuleLayer 监听后即时重建生效。
 */

import { useState } from "react";
import { DEFAULT_GRID_STYLES, useMapStore, type GridKey } from "../../store/mapStore";

const GEO_SPACINGS: { v: "auto" | number; label: string }[] = [
  { v: "auto", label: "自动" },
  { v: 30, label: "30°" }, { v: 20, label: "20°" }, { v: 10, label: "10°" },
  { v: 5, label: "5°" }, { v: 2, label: "2°" }, { v: 1, label: "1°" },
  { v: 0.5, label: "0.5°" }, { v: 0.25, label: "0.25°" }, { v: 0.1, label: "0.1°" }, { v: 0.05, label: "0.05°" },
];
const LABEL_FORMATS: { v: "dm" | "dec" | "dms"; label: string }[] = [
  { v: "dm", label: "度分 5°30′" }, { v: "dec", label: "十进制 5.5°" }, { v: "dms", label: "度分秒 5°30′00″" },
];
const MGRS_LEVELS: { v: "auto" | 100000 | 10000 | 1000; label: string }[] = [
  { v: "auto", label: "自动" }, { v: 100000, label: "100 km" }, { v: 10000, label: "10 km" }, { v: 1000, label: "1 km" },
];
const GRID_TITLES: Record<GridKey, string> = { geo: "经纬网", utm: "GZD 分区", mgrs: "MGRS 方格" };

const sel = "var(--text-1)";
const inputCls = {
  fontSize: 10, background: "var(--bg-2)", color: sel, border: "1px solid var(--border-2)",
  padding: "2px 4px", outline: "none", cursor: "pointer",
} as const;

function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input type="color" value={value} onChange={(e) => onChange(e.target.value)}
      title="点击选色" style={{
        width: 22, height: 16, padding: 0, border: "1px solid var(--border-2)",
        background: "transparent", cursor: "pointer", borderRadius: 2,
      }} />
  );
}

function Slider({ label, value, min, max, step, fmt, onChange }: {
  label: string; value: number; min: number; max: number; step: number;
  fmt?: (v: number) => string; onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: "var(--text-2)" }}>
      <span style={{ width: 34, flexShrink: 0 }}>{label}</span>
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
  const [open, setOpen] = useState(false);
  const isDefault = JSON.stringify(cfg) === JSON.stringify(DEFAULT_GRID_STYLES[gridKey]);

  return (
    <div style={{ border: "1px solid var(--border-2)", borderRadius: 3, background: "var(--bg-1)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 6px" }}>
        <button onClick={() => setOpen((o) => !o)} style={{
          border: "none", background: "transparent", color: "var(--text-2)", cursor: "pointer",
          fontSize: 9, padding: 0, width: 12, transform: open ? "none" : "rotate(-90deg)", transition: "transform 0.1s",
        }} aria-expanded={open} aria-label={`展开${GRID_TITLES[gridKey]}调节`}>▼</button>
        <span style={{ fontSize: 10, color: "var(--text-1)", fontWeight: 700, flex: 1 }}>{GRID_TITLES[gridKey]}</span>
        {!isDefault && <span title="已自定义（与默认不同）" style={{ fontSize: 8, color: "var(--accent-hi)", border: "1px solid var(--accent)", padding: "0 3px" }}>已调</span>}
        {!isDefault && (
          <button onClick={() => set(gridKey, DEFAULT_GRID_STYLES[gridKey])} title="恢复该网格默认"
            style={{ fontSize: 9, border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", padding: "0 4px" }}>重置</button>
        )}
      </div>
      {open && (
        <div style={{ padding: "4px 8px 6px", display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid var(--border-2)" }}>
          <Row>
            <span style={{ width: 34 }}>线色</span>
            <ColorInput value={cfg.lineColor} onChange={(v) => set(gridKey, { lineColor: v })} />
            <span style={{ width: 34, marginLeft: 8 }}>标注</span>
            <input type="checkbox" checked={cfg.labelVisible}
              onChange={(e) => set(gridKey, { labelVisible: e.target.checked })} style={{ accentColor: "var(--accent)", cursor: "pointer" }} />
            <ColorInput value={cfg.labelColor} onChange={(v) => set(gridKey, { labelColor: v })} />
          </Row>
          <Slider label="线宽" value={cfg.lineWidth} min={0.3} max={3} step={0.05}
            fmt={(v) => v.toFixed(2)} onChange={(v) => set(gridKey, { lineWidth: v })} />
          <Slider label="线透明" value={cfg.lineOpacity} min={0.1} max={1} step={0.05}
            fmt={(v) => v.toFixed(2)} onChange={(v) => set(gridKey, { lineOpacity: v })} />
          {cfg.labelVisible && <>
            <Slider label="字号" value={cfg.labelSize} min={8} max={16} step={1}
              onChange={(v) => set(gridKey, { labelSize: v })} />
            <Slider label="标透明" value={cfg.labelOpacity} min={0.2} max={1} step={0.05}
              fmt={(v) => v.toFixed(2)} onChange={(v) => set(gridKey, { labelOpacity: v })} />
          </>}
          {gridKey === "geo" && (
            <>
              <Row>
                <span style={{ width: 34 }}>间距</span>
                <select value={String(cfg.geoSpacing)} style={inputCls}
                  onChange={(e) => set(gridKey, { geoSpacing: e.target.value === "auto" ? "auto" : Number(e.target.value) })}>
                  {GEO_SPACINGS.map((o) => <option key={String(o.v)} value={String(o.v)}>{o.label}</option>)}
                </select>
              </Row>
              <Row>
                <span style={{ width: 34 }}>格式</span>
                <select value={cfg.geoLabelFormat} style={inputCls}
                  onChange={(e) => set(gridKey, { geoLabelFormat: e.target.value as "dm" | "dec" | "dms" })}>
                  {LABEL_FORMATS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select>
              </Row>
            </>
          )}
          {gridKey === "mgrs" && (
            <Row>
              <span style={{ width: 34 }}>级别</span>
              <select value={String(cfg.mgrsLevel)} style={inputCls}
                onChange={(e) => set(gridKey, { mgrsLevel: e.target.value === "auto" ? "auto" : Number(e.target.value) as 100000 | 10000 | 1000 })}>
                {MGRS_LEVELS.map((o) => <option key={String(o.v)} value={String(o.v)}>{o.label}</option>)}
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
  const anyOn = activeIds.has("grid-geo") || activeIds.has("grid-utm") || activeIds.has("grid-mgrs");
  if (!anyOn) return null;
  return (
    <div style={{ gridColumn: "1 / -1", padding: "4px 0 6px", display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span className="section-label" style={{ marginBottom: 0 }}>网格调节</span>
        <button onClick={reset} title="三种网格全部恢复默认样式"
          style={{ fontSize: 9, border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)", cursor: "pointer", padding: "0 5px" }}>
          全部默认
        </button>
      </div>
      {(["geo", "utm", "mgrs"] as GridKey[]).map((k) => <GridSection key={k} gridKey={k} />)}
    </div>
  );
}
