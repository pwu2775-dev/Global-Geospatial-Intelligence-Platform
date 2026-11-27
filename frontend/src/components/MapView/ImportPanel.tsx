/**
 * 导入图层面板：导入 GeoJSON / 路网文件 → 作为可管理图层；图层列表（显隐/改名/删除/
 * 定位到范围）、样式设置（颜色/线宽/填充/点半径/按字段着色/文字标注）。
 *
 * 数据只存本机浏览器（localStorage），超大文件可能超出配额、刷新后丢失——会如实提示。
 *
 * 多语言：全部可见文案走 IMPORT_PANEL_TEXT / IMPORT_GEOM_TEXT 三语目录，渲染期
 * useCatalog 取词（模块顶层零翻译调用）；要素数、小数位读数走 Intl，几何类型按
 * GeoJSON 的 geometry.type 枚举映射译名，不按中文匹配。
 */

import { useRef, useState } from "react";
import { useImportStore, type ImportLayer } from "../../store/importStore";
import { parseImportGeoJSON } from "../../utils/importGeoJSON";
import { useMapStore } from "../../store/mapStore";
import { useCatalog } from "../../i18n/catalog";
import { formatDecimal, formatNumber, useI18n } from "../../i18n";
import { IMPORT_GEOM_TEXT, IMPORT_PANEL_TEXT } from "../../i18n/catalogs/importPanelUi";

const COLORS = ["#ffd24d", "#5ec8ff", "#ff5a5a", "#7ddc7d", "#ff9f43", "#c792ea", "#ffffff", "#4db8a8"];

const btn = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`,
  background: on ? "var(--accent-dim)" : "var(--surface)",
  color: on ? "var(--live)" : "var(--text-dim)",
  padding: "3px 8px", fontSize: 11, cursor: "pointer", borderRadius: 3,
});

export default function ImportPanel() {
  const tx = useCatalog(IMPORT_PANEL_TEXT, "importPanel");
  const txGeom = useCatalog(IMPORT_GEOM_TEXT, "importPanel");
  const { language } = useI18n();
  const open = useImportStore((s) => s.panelOpen);
  const layers = useImportStore((s) => s.layers);
  const selectedId = useImportStore((s) => s.selectedId);
  const persistWarned = useImportStore((s) => s.persistWarned);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const flyTo = useMapStore((s) => s.flyTo);
  const selected = layers.find((l) => l.id === selectedId) ?? null;

  const importFile = async (f: File) => {
    try {
      const parsed = parseImportGeoJSON(JSON.parse(await f.text()));
      if (parsed.count === 0) {
        setMsg(tx("noGeometry"));
        return;
      }
      const layer: ImportLayer = {
        id: `import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: f.name.replace(/\.(geojson|json)$/i, "") || tx("defaultLayerName"),
        visible: true,
        color: COLORS[layers.length % COLORS.length],
        lineWidth: 2,
        fillOpacity: 0.25,
        pointRadius: 5,
        styledBy: parsed.propertyKeys[0] ?? null,
        labelField: null,
        data: { type: "FeatureCollection", features: parsed.features as never[] },
        count: parsed.count,
        bounds: parsed.bounds,
        geomTypes: parsed.geomTypes,
        propertyKeys: parsed.propertyKeys,
        createdAt: Date.now(),
      };
      useImportStore.getState().add(layer);
      if (parsed.bounds) {
        const [w, s, e, n] = parsed.bounds;
        flyTo((s + n) / 2, (w + e) / 2);
      }
      setMsg(tx("importedMsg", { name: layer.name, count: formatNumber(parsed.count, language) }));
    } catch (e) {
      setMsg(tx("importFailed", { reason: (e as Error).message }));
    }
  };

  if (!open) {
    return null;
  }

  return (
    <div style={{
      position: "absolute", zIndex: 25, width: 288, maxHeight: "calc(calc(100 * var(--zvh)) - var(--header-h) - 160px)", overflowY: "auto",
      top: "calc(var(--header-h) + 120px)", right: "calc(var(--right-panel-w, 0px) + 52px)",
      background: "var(--bg-1)", border: "1px solid var(--border-strong)", backdropFilter: "blur(20px)",
      fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text)", padding: 10,
      display: "flex", flexDirection: "column", gap: 8,
    }} data-testid="import-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b>{tx("panelTitle")}</b>
        <button aria-label={tx("closePanel")} style={btn(false)} onClick={() => useImportStore.getState().setPanelOpen(false)}>×</button>
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        <button style={btn(false)} onClick={() => fileRef.current?.click()}>{tx("importFileBtn")}</button>
        <input ref={fileRef} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden
          data-testid="import-file-input"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      </div>
      <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>
        {tx("formatHint")}
      </div>

      {layers.length === 0 && (
        <div style={{ color: "var(--text-3, var(--text-dim))" }}>
          {tx("emptyState")}
        </div>
      )}

      {layers.map((l) => {
        const sel = l.id === selectedId;
        const geomLabel = l.geomTypes.map((g) => (IMPORT_GEOM_TEXT[g] ? txGeom(g) : g)).join("/");
        return (
          <div key={l.id} data-testid={`import-layer-${l.id}`}
            onClick={() => useImportStore.getState().select(l.id)}
            style={{
              border: `1px solid ${sel ? "var(--live)" : "var(--border)"}`, borderRadius: 4, padding: "6px 8px",
              cursor: "pointer", opacity: l.visible ? 1 : 0.5, background: sel ? "var(--overlay-medium)" : "transparent",
            }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 9, height: 9, background: l.color, borderRadius: 2, flex: "none" }} />
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</span>
              <span style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>
                {tx("layerMeta", { count: formatNumber(l.count, language), types: geomLabel })}
              </span>
            </div>
            <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
              <button style={btn(false)} title={l.visible ? tx("toggleHide") : tx("toggleShow")}
                onClick={(e) => { e.stopPropagation(); useImportStore.getState().toggleVisible(l.id); }}>
                {l.visible ? tx("toggleHide") : tx("toggleShow")}
              </button>
              {l.bounds && (
                <button style={btn(false)} title={tx("flyToTitle")}
                  onClick={(ev) => { ev.stopPropagation(); const [w, s, ee, n] = l.bounds!; flyTo((s + n) / 2, (w + ee) / 2); }}>
                  {tx("flyTo")}
                </button>
              )}
              <button style={btn(false)} title={tx("deleteTitle")}
                onClick={(e) => { e.stopPropagation(); useImportStore.getState().remove(l.id); }}>
                {tx("deleteBtn")}
              </button>
            </div>
          </div>
        );
      })}

      {selected && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <b>{tx("settingsHeading", { name: selected.name })}</b>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("nameLabel")}
            <input value={selected.name} style={inputStyle} aria-label={tx("nameLabel")}
              onChange={(e) => useImportStore.getState().update(selected.id, { name: e.target.value })} />
          </label>

          {!selected.styledBy && (
            <div style={{ display: "flex", gap: 4 }}>
              {COLORS.map((c) => (
                <button key={c} aria-label={tx("colorAria", { color: c })}
                  onClick={() => useImportStore.getState().update(selected.id, { color: c })}
                  style={{ width: 16, height: 16, background: c, border: selected.color === c ? "2px solid var(--text-1)" : "1px solid var(--border)", cursor: "pointer", padding: 0 }} />
              ))}
            </div>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("styledBy")}
            <select value={selected.styledBy ?? ""} style={inputStyle} aria-label={tx("styledBy")}
              onChange={(e) => useImportStore.getState().update(selected.id, { styledBy: e.target.value || null })}>
              <option value="">{tx("styledByUniform")}</option>
              {selected.propertyKeys.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>

          {selected.geomTypes.some((g) => g !== "Point") && (
            <>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("lineWidth")}
                <input type="range" min={1} max={8} step={0.5} value={selected.lineWidth}
                  aria-label={tx("lineWidth")}
                  onChange={(e) => useImportStore.getState().update(selected.id, { lineWidth: Number(e.target.value) })} />
                <span style={{ fontSize: 10 }}>{formatDecimal(selected.lineWidth, language, Number.isInteger(selected.lineWidth) ? 0 : 1)}</span>
              </label>
              {selected.geomTypes.includes("Polygon") && (
                <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("fill")}
                  <input type="range" min={0} max={0.8} step={0.05} value={selected.fillOpacity}
                    aria-label={tx("fill")}
                    onChange={(e) => useImportStore.getState().update(selected.id, { fillOpacity: Number(e.target.value) })} />
                  <span style={{ fontSize: 10 }}>{formatDecimal(selected.fillOpacity, language, 2)}</span>
                </label>
              )}
            </>
          )}
          {selected.geomTypes.includes("Point") && (
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("pointRadius")}
              <input type="range" min={2} max={14} step={0.5} value={selected.pointRadius}
                aria-label={tx("pointRadius")}
                onChange={(e) => useImportStore.getState().update(selected.id, { pointRadius: Number(e.target.value) })} />
              <span style={{ fontSize: 10 }}>{formatDecimal(selected.pointRadius, language, Number.isInteger(selected.pointRadius) ? 0 : 1)}</span>
            </label>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("labelField")}
            <select value={selected.labelField ?? ""} style={inputStyle} aria-label={tx("labelField")}
              onChange={(e) => useImportStore.getState().update(selected.id, { labelField: e.target.value || null })}>
              <option value="">{tx("labelFieldNone")}</option>
              {selected.propertyKeys.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>{tx("attrHint")}</div>
        </div>
      )}

      {persistWarned && (
        <div style={{ color: "var(--amber, #ff9f43)", fontSize: 10 }}>
          {tx("quotaWarn")}
        </div>
      )}
      {msg && <div style={{ color: "var(--text-dim)" }} role="status" data-testid="import-msg">{msg}</div>}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)",
  padding: "3px 6px", fontSize: 11, flex: 1, minWidth: 0,
};
