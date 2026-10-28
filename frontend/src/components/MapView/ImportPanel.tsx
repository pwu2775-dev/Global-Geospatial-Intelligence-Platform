/**
 * 导入图层面板：导入 GeoJSON / 路网文件 → 作为可管理图层；图层列表（显隐/改名/删除/
 * 定位到范围）、样式设置（颜色/线宽/填充/点半径/按字段着色/文字标注）。
 *
 * 数据只存本机浏览器（localStorage），超大文件可能超出配额、刷新后丢失——会如实提示。
 */

import { useRef, useState } from "react";
import { useImportStore, type ImportLayer } from "../../store/importStore";
import { parseImportGeoJSON } from "../../utils/importGeoJSON";
import { useMapStore } from "../../store/mapStore";

const COLORS = ["#ffd24d", "#5ec8ff", "#ff5a5a", "#7ddc7d", "#ff9f43", "#c792ea", "#ffffff", "#4db8a8"];
const GEOM_ZH: Record<string, string> = { Point: "点", LineString: "线", Polygon: "面" };

const btn = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`,
  background: on ? "var(--accent-dim)" : "var(--surface)",
  color: on ? "var(--live)" : "var(--text-dim)",
  padding: "3px 8px", fontSize: 11, cursor: "pointer", borderRadius: 3,
});

export default function ImportPanel() {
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
        setMsg("导入的文件里没有可落图的有效几何（或坐标非法）");
        return;
      }
      const layer: ImportLayer = {
        id: `import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: f.name.replace(/\.(geojson|json)$/i, "") || "导入图层",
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
      setMsg(`已导入「${layer.name}」：${parsed.count} 个要素`);
    } catch (e) {
      setMsg(`导入失败：${(e as Error).message}`);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => useImportStore.getState().setPanelOpen(true)}
        style={{
          position: "absolute", zIndex: 25, bottom: 24, left: 12,
          ...btn(false), padding: "6px 12px",
          background: "var(--bg-1)", backdropFilter: "blur(20px)",
        }}
        data-testid="import-open-button"
      >
        + 导入 GeoJSON / 路网
      </button>
    );
  }

  return (
    <div style={{
      position: "absolute", zIndex: 25, width: 288, maxHeight: "calc(100vh - var(--header-h) - 160px)", overflowY: "auto",
      top: "calc(var(--header-h) + 120px)", right: "calc(var(--right-panel-w, 0px) + 52px)",
      background: "var(--bg-1)", border: "1px solid var(--border-strong)", backdropFilter: "blur(20px)",
      fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text)", padding: 10,
      display: "flex", flexDirection: "column", gap: 8,
    }} data-testid="import-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b>导入图层</b>
        <button aria-label="关闭导入面板" style={btn(false)} onClick={() => useImportStore.getState().setPanelOpen(false)}>×</button>
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        <button style={btn(false)} onClick={() => fileRef.current?.click()}>导入 GeoJSON / 路网</button>
        <input ref={fileRef} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden
          data-testid="import-file-input"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      </div>
      <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>
        支持 GeoJSON（点/多点/线/多线/面/多面/几何集合）。数据仅存本机浏览器。
      </div>

      {layers.length === 0 && (
        <div style={{ color: "var(--text-3, var(--text-dim))" }}>
          还没有导入的图层。点击上方按钮选择 .geojson 文件。
        </div>
      )}

      {layers.map((l) => {
        const sel = l.id === selectedId;
        const geomLabel = l.geomTypes.map((g) => GEOM_ZH[g] ?? g).join("/");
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
              <span style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>{l.count} 要素 · {geomLabel}</span>
            </div>
            <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
              <button style={btn(false)} title={l.visible ? "隐藏" : "显示"}
                onClick={(e) => { e.stopPropagation(); useImportStore.getState().toggleVisible(l.id); }}>
                {l.visible ? "隐藏" : "显示"}
              </button>
              {l.bounds && (
                <button style={btn(false)} title="定位到该图层范围"
                  onClick={(ev) => { ev.stopPropagation(); const [w, s, ee, n] = l.bounds!; flyTo((s + n) / 2, (w + ee) / 2); }}>
                  定位
                </button>
              )}
              <button style={btn(false)} title="删除该图层"
                onClick={(e) => { e.stopPropagation(); useImportStore.getState().remove(l.id); }}>
                删除
              </button>
            </div>
          </div>
        );
      })}

      {selected && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <b>设置：{selected.name}</b>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>名称
            <input value={selected.name} style={inputStyle}
              onChange={(e) => useImportStore.getState().update(selected.id, { name: e.target.value })} />
          </label>

          {!selected.styledBy && (
            <div style={{ display: "flex", gap: 4 }}>
              {COLORS.map((c) => (
                <button key={c} aria-label={`颜色 ${c}`}
                  onClick={() => useImportStore.getState().update(selected.id, { color: c })}
                  style={{ width: 16, height: 16, background: c, border: selected.color === c ? "2px solid var(--text-1)" : "1px solid var(--border)", cursor: "pointer", padding: 0 }} />
              ))}
            </div>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>按字段着色
            <select value={selected.styledBy ?? ""} style={inputStyle}
              onChange={(e) => useImportStore.getState().update(selected.id, { styledBy: e.target.value || null })}>
              <option value="">统一颜色</option>
              {selected.propertyKeys.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>

          {selected.geomTypes.some((g) => g !== "Point") && (
            <>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>线宽
                <input type="range" min={1} max={8} step={0.5} value={selected.lineWidth}
                  onChange={(e) => useImportStore.getState().update(selected.id, { lineWidth: Number(e.target.value) })} />
                <span style={{ fontSize: 10 }}>{selected.lineWidth}</span>
              </label>
              {selected.geomTypes.includes("Polygon") && (
                <label style={{ display: "flex", alignItems: "center", gap: 6 }}>填充
                  <input type="range" min={0} max={0.8} step={0.05} value={selected.fillOpacity}
                    onChange={(e) => useImportStore.getState().update(selected.id, { fillOpacity: Number(e.target.value) })} />
                  <span style={{ fontSize: 10 }}>{selected.fillOpacity.toFixed(2)}</span>
                </label>
              )}
            </>
          )}
          {selected.geomTypes.includes("Point") && (
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>点半径
              <input type="range" min={2} max={14} step={0.5} value={selected.pointRadius}
                onChange={(e) => useImportStore.getState().update(selected.id, { pointRadius: Number(e.target.value) })} />
              <span style={{ fontSize: 10 }}>{selected.pointRadius}</span>
            </label>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>文字标注字段
            <select value={selected.labelField ?? ""} style={inputStyle}
              onChange={(e) => useImportStore.getState().update(selected.id, { labelField: e.target.value || null })}>
              <option value="">不标注</option>
              {selected.propertyKeys.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>点选地图上的要素可查看其属性字段。</div>
        </div>
      )}

      {persistWarned && (
        <div style={{ color: "var(--amber, #ff9f43)", fontSize: 10 }}>
          提示：某些图层过大超出了本机存储配额，刷新后可能丢失（本会话内仍可用）。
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