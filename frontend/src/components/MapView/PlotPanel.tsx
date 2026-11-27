/**
 * 战术标绘面板：工具选择、军标选择器、样式、要素列表（含编辑/显隐/删除）、GeoJSON 导入导出。
 * 通过 MeasureToolbar 里的「标绘」按钮开关（usePlotUiStore.panelOpen）。
 *
 * 多语言：文案走 PLOT_PANEL_TEXT 等三语目录（useCatalog 渲染期取词，模块顶层
 * 绝不调用）；plotSymbols.ts 的中文 label 保留为数据，已知枚举按 id 映射译名。
 */

import { useMemo, useRef, useState } from "react";
import { usePlotStore, toFeatureCollection, parsePlotGeoJSON, type PlotItem } from "../../store/plotStore";
import { usePlotUiStore, type PlotTool } from "../../store/plotUiStore";
import { AFFILIATIONS, ECHELONS, UNIT_TYPES, buildSidc, parseSidc, symbolDataUrl, type Affiliation } from "../../utils/plotSymbols";
import { pathLengthM, polygonAreaM2 } from "../../utils/plotGeo";
import { useCatalog } from "../../i18n/catalog";
import {
  PLOT_PANEL_TEXT, PLOT_KIND_TEXT, PLOT_AFFILIATION_TEXT, PLOT_UNIT_TYPE_TEXT, PLOT_ECHELON_TEXT,
} from "../../i18n/catalogs/plotPanelUi";

const COLORS = ["#ffd24d", "#ff5a5a", "#5ec8ff", "#7ddc7d", "#ff9f43", "#c792ea", "#ffffff"];
const TOOL_TEXT_IDS: Record<PlotTool, { label: string; hint: string }> = {
  off: { label: "toolOff", hint: "toolOffHint" },
  symbol: { label: "toolSymbol", hint: "toolSymbolHint" },
  text: { label: "toolText", hint: "toolTextHint" },
  line: { label: "toolLine", hint: "toolLineHint" },
  polygon: { label: "toolPolygon", hint: "toolPolygonHint" },
};

const fmtLen = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const fmtArea = (m2: number) => (m2 >= 1e6 ? `${(m2 / 1e6).toFixed(2)} km²` : `${Math.round(m2)} m²`);

const btn = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "var(--accent-dim)" : "var(--surface)",
  color: on ? "var(--live)" : "var(--text-dim)", padding: "3px 8px", fontSize: 11, cursor: "pointer", borderRadius: 3,
});

function measureOf(it: PlotItem): string {
  if (it.kind === "line") return fmtLen(pathLengthM(it.coords));
  if (it.kind === "polygon") return fmtArea(polygonAreaM2(it.coords));
  return "";
}

export default function PlotPanel() {
  const tx = useCatalog(PLOT_PANEL_TEXT, "plotPanel");
  const txKind = useCatalog(PLOT_KIND_TEXT, "plotPanel");
  const txAff = useCatalog(PLOT_AFFILIATION_TEXT, "plotPanel");
  const txUnit = useCatalog(PLOT_UNIT_TYPE_TEXT, "plotPanel");
  const txEch = useCatalog(PLOT_ECHELON_TEXT, "plotPanel");
  const open = usePlotUiStore((s) => s.panelOpen);
  const ui = usePlotUiStore();
  const items = usePlotStore((s) => s.items);
  const selectedId = usePlotStore((s) => s.selectedId);
  const [aff, setAff] = useState<Affiliation>("friend");
  const [unitId, setUnitId] = useState("infantry");
  const [echelon, setEchelon] = useState("16");
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = items.find((x) => x.id === selectedId) ?? null;

  const thumbs = useMemo(() => Object.fromEntries(
    UNIT_TYPES.map((u) => [u.id, symbolDataUrl(buildSidc(aff, u, "00"), 30)]),
  ), [aff]);

  if (!open) return null;

  const pickSymbol = (a: Affiliation, uid: string, ech: string) => {
    const u = UNIT_TYPES.find((x) => x.id === uid)!;
    setAff(a); setUnitId(uid); setEchelon(ech);
    ui.set({ sidc: buildSidc(a, u, ech), color: AFFILIATIONS.find((x) => x.id === a)!.color });
    ui.setTool("symbol");
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(toFeatureCollection(items, { includeHidden: true }), null, 2)], { type: "application/geo+json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `ggip-plot-${Date.now()}.geojson`; a.click();
    URL.revokeObjectURL(a.href);
  };
  const importJson = async (f: File) => {
    try {
      const list = parsePlotGeoJSON(JSON.parse(await f.text()));
      usePlotStore.getState().addMany(list);
      setMsg(tx("importedMsg", { n: list.length }));
    } catch (e) { setMsg(tx("importFailed", { reason: (e as Error).message })); }
  };

  const drawing = ui.tool === "line" || ui.tool === "polygon";
  const toolText = TOOL_TEXT_IDS[ui.tool];
  return (
    <div style={{
      position: "absolute", zIndex: 25, width: 268, maxHeight: "calc(calc(100 * var(--zvh)) - var(--header-h) - 180px)", overflowY: "auto",
      top: "calc(var(--header-h) + 140px)", right: "calc(var(--right-panel-w, 0px) + 52px)",
      background: "var(--bg-1)", border: "1px solid var(--border-strong)", backdropFilter: "blur(20px)",
      fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text)", padding: 10, display: "flex", flexDirection: "column", gap: 8,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b>{tx("panelTitle")}</b>
        <button aria-label={tx("closePanel")} style={btn(false)} onClick={() => ui.setPanelOpen(false)}>×</button>
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {(Object.keys(TOOL_TEXT_IDS) as PlotTool[]).map((t) => (
          <button key={t} title={tx(TOOL_TEXT_IDS[t].hint)} aria-pressed={ui.tool === t} style={btn(ui.tool === t)} onClick={() => ui.setTool(t)}>{tx(TOOL_TEXT_IDS[t].label)}</button>
        ))}
      </div>
      <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>
        {tx(toolText.hint)}{drawing && ui.draft.length ? tx("draftPoints", { n: ui.draft.length }) : ""}
      </div>

      {(ui.tool === "symbol") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 4 }}>
            {AFFILIATIONS.map((a) => (
              <button key={a.id} style={{ ...btn(aff === a.id), color: aff === a.id ? a.color : undefined, borderColor: aff === a.id ? a.color : undefined }}
                onClick={() => pickSymbol(a.id, unitId, echelon)}>{txAff(a.id)}</button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
            {UNIT_TYPES.map((u) => (
              <button key={u.id} title={txUnit(u.id)} aria-label={txUnit(u.id)} aria-pressed={unitId === u.id}
                style={{ ...btn(unitId === u.id), padding: 2, display: "flex", flexDirection: "column", alignItems: "center", gap: 1, fontSize: 9 }}
                onClick={() => pickSymbol(aff, u.id, echelon)}>
                <img src={thumbs[u.id]} width={28} height={28} alt="" />{txUnit(u.id)}
              </button>
            ))}
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("scaleLabel")}
            <select value={echelon} onChange={(e) => pickSymbol(aff, unitId, e.target.value)}
              style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", fontSize: 11 }}>
              {ECHELONS.map((x) => <option key={x.id} value={x.id}>{txEch(x.id)}</option>)}
            </select>
          </label>
          <input aria-label={tx("symbolLabelAria")} placeholder={tx("placeholderLabelSymbol")} value={ui.label} onChange={(e) => ui.set({ label: e.target.value })}
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11 }} />
        </div>
      )}

      {(ui.tool === "line" || ui.tool === "polygon" || ui.tool === "text") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 4 }}>
            {COLORS.map((c) => (
              <button key={c} aria-label={tx("colorAria", { color: c })} onClick={() => ui.set({ color: c })}
                style={{ width: 18, height: 18, background: c, border: ui.color === c ? "2px solid var(--text-1)" : "1px solid var(--border)", cursor: "pointer", padding: 0 }} />
            ))}
          </div>
          {ui.tool === "line" && (
            <div style={{ display: "flex", gap: 10 }}>
              <label><input type="checkbox" checked={ui.arrow} onChange={(e) => ui.set({ arrow: e.target.checked })} /> {tx("arrow")}</label>
              <label><input type="checkbox" checked={ui.dashed} onChange={(e) => ui.set({ dashed: e.target.checked })} /> {tx("dashed")}</label>
            </div>
          )}
          {(ui.tool === "line" || ui.tool === "polygon") && (
            <input aria-label={tx("placeholderLabel")} placeholder={tx("placeholderLabelOptional")} value={ui.label} onChange={(e) => ui.set({ label: e.target.value })}
              style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11 }} />
          )}
          {drawing && (
            <div style={{ display: "flex", gap: 4 }}>
              <button style={btn(false)} onClick={() => ui.setDraft(ui.draft.slice(0, -1))} disabled={!ui.draft.length}>{tx("undoPoint")}</button>
              <button style={btn(false)} onClick={() => ui.setDraft([])} disabled={!ui.draft.length}>{tx("clearDraft")}</button>
            </div>
          )}
        </div>
      )}

      {selected && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <b>{tx("editKind", { kind: txKind(selected.kind) })}</b>
          <input aria-label={tx("editLabelAria")} value={selected.label} placeholder={tx("placeholderLabel")}
            onChange={(e) => usePlotStore.getState().update(selected.id, { label: e.target.value })}
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11 }} />
          <textarea aria-label={tx("noteAria")} value={selected.note ?? ""} placeholder={tx("placeholderNote")} rows={2}
            onChange={(e) => usePlotStore.getState().update(selected.id, { note: e.target.value })}
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11, resize: "vertical" }} />
          {selected.kind !== "symbol" && (
            <div style={{ display: "flex", gap: 4 }}>
              {COLORS.map((c) => (
                <button key={c} aria-label={tx("setAsAria", { color: c })} onClick={() => usePlotStore.getState().update(selected.id, { color: c })}
                  style={{ width: 16, height: 16, background: c, border: selected.color === c ? "2px solid var(--text-1)" : "1px solid var(--border)", cursor: "pointer", padding: 0 }} />
              ))}
            </div>
          )}
          {selected.kind === "line" && (
            <div style={{ display: "flex", gap: 10 }}>
              <label><input type="checkbox" checked={!!selected.arrow} onChange={(e) => usePlotStore.getState().update(selected.id, { arrow: e.target.checked })} /> {tx("arrow")}</label>
              <label><input type="checkbox" checked={!!selected.dashed} onChange={(e) => usePlotStore.getState().update(selected.id, { dashed: e.target.checked })} /> {tx("dashed")}</label>
            </div>
          )}
          {selected.kind === "polygon" && (
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{tx("fillColor")}
              <input type="range" min={0} max={0.8} step={0.05} value={selected.fillOpacity ?? 0.25}
                onChange={(e) => usePlotStore.getState().update(selected.id, { fillOpacity: Number(e.target.value) })} />
            </label>
          )}
          {(selected.kind === "line" || selected.kind === "polygon") && (
            <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>{tx("vertexHint")}</div>
          )}
          {measureOf(selected) && <div style={{ color: "var(--text-dim)" }}>{selected.kind === "line" ? tx("lengthLabel") : tx("areaLabel")}：{measureOf(selected)}</div>}
        </div>
      )}

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
        <div style={{ marginBottom: 4 }}><b>{tx("featuresHeading", { n: items.length })}</b></div>
        {items.length === 0 && <div style={{ color: "var(--text-3, var(--text-dim))" }}>{tx("emptyState")}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: 180, overflowY: "auto" }}>
          {items.map((it) => {
            const sd = it.kind === "symbol" && it.sidc ? parseSidc(it.sidc) : null;
            const affColor = sd ? AFFILIATIONS.find((a) => a.id === sd.aff)!.color : it.color;
            return (
              <div key={it.id} onClick={() => usePlotStore.getState().select(it.id)}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 4px", cursor: "pointer", opacity: it.hidden ? 0.45 : 1,
                  background: it.id === selectedId ? "var(--overlay-medium)" : "transparent" }}>
                <span style={{ width: 8, height: 8, background: affColor, flex: "none" }} />
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {txKind(it.kind)} · {it.label || tx("noLabel")}
                </span>
                <button aria-label={it.hidden ? tx("show") : tx("hide")} title={it.hidden ? tx("show") : tx("hide")} style={btn(false)}
                  onClick={(e) => { e.stopPropagation(); usePlotStore.getState().toggleHidden(it.id); }}>{it.hidden ? tx("showShort") : tx("hideShort")}</button>
                <button aria-label={tx("deleteAria")} title={tx("deleteAria")} style={btn(false)}
                  onClick={(e) => { e.stopPropagation(); usePlotStore.getState().remove(it.id); }}>{tx("deleteShort")}</button>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        <button style={btn(false)} disabled={!items.length} onClick={exportJson}>{tx("exportGeoJSON")}</button>
        <button style={btn(false)} onClick={() => fileRef.current?.click()}>{tx("importBtn")}</button>
        <button style={btn(false)} disabled={!items.length}
          onClick={() => { if (window.confirm(tx("confirmClear", { n: items.length }))) usePlotStore.getState().clear(); }}>{tx("clearBtn")}</button>
        <input ref={fileRef} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ""; }} />
      </div>
      {msg && <div style={{ color: "var(--text-dim)" }} role="status">{msg}</div>}
    </div>
  );
}
