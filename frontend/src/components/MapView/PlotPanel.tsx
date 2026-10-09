/**
 * 战术标绘面板：工具选择、军标选择器、样式、要素列表（含编辑/显隐/删除）、GeoJSON 导入导出。
 * 通过 MeasureToolbar 里的「标绘」按钮开关（usePlotUiStore.panelOpen）。
 */

import { useMemo, useRef, useState } from "react";
import { usePlotStore, toFeatureCollection, parsePlotGeoJSON, type PlotItem } from "../../store/plotStore";
import { usePlotUiStore, type PlotTool } from "../../store/plotUiStore";
import { AFFILIATIONS, ECHELONS, UNIT_TYPES, buildSidc, parseSidc, symbolDataUrl, type Affiliation } from "../../utils/plotSymbols";
import { pathLengthM, polygonAreaM2 } from "../../utils/plotGeo";

const COLORS = ["#ffd24d", "#ff5a5a", "#5ec8ff", "#7ddc7d", "#ff9f43", "#c792ea", "#ffffff"];
const TOOLS: { id: PlotTool; label: string; hint: string }[] = [
  { id: "off", label: "选择", hint: "点选要素；拖动军标/文字移动位置" },
  { id: "symbol", label: "军标", hint: "单击地图放置所选军标" },
  { id: "text", label: "文字", hint: "单击地图放置文字标注" },
  { id: "line", label: "路径", hint: "单击加点，双击或回车完成，退格撤销" },
  { id: "polygon", label: "选区", hint: "单击加点（≥3），双击或回车完成" },
];
const KIND_ZH: Record<PlotItem["kind"], string> = { symbol: "军标", line: "路径", polygon: "选区", text: "文字" };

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
      setMsg(`已导入 ${list.length} 个要素`);
    } catch (e) { setMsg(`导入失败：${(e as Error).message}`); }
  };

  const drawing = ui.tool === "line" || ui.tool === "polygon";
  return (
    <div style={{
      position: "absolute", zIndex: 25, width: 268, maxHeight: "calc(100vh - var(--header-h) - 180px)", overflowY: "auto",
      top: "calc(var(--header-h) + 140px)", right: "calc(var(--right-panel-w, 0px) + 52px)",
      background: "var(--bg-1)", border: "1px solid var(--border-strong)", backdropFilter: "blur(20px)",
      fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text)", padding: 10, display: "flex", flexDirection: "column", gap: 8,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b>战术标绘</b>
        <button aria-label="关闭标绘面板" style={btn(false)} onClick={() => ui.setPanelOpen(false)}>×</button>
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {TOOLS.map((t) => (
          <button key={t.id} title={t.hint} aria-pressed={ui.tool === t.id} style={btn(ui.tool === t.id)} onClick={() => ui.setTool(t.id)}>{t.label}</button>
        ))}
      </div>
      <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>
        {TOOLS.find((t) => t.id === ui.tool)!.hint}{drawing && ui.draft.length ? `（已 ${ui.draft.length} 点）` : ""}
      </div>

      {(ui.tool === "symbol") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 4 }}>
            {AFFILIATIONS.map((a) => (
              <button key={a.id} style={{ ...btn(aff === a.id), color: aff === a.id ? a.color : undefined, borderColor: aff === a.id ? a.color : undefined }}
                onClick={() => pickSymbol(a.id, unitId, echelon)}>{a.label}</button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
            {UNIT_TYPES.map((u) => (
              <button key={u.id} title={u.label} aria-label={u.label} aria-pressed={unitId === u.id}
                style={{ ...btn(unitId === u.id), padding: 2, display: "flex", flexDirection: "column", alignItems: "center", gap: 1, fontSize: 9 }}
                onClick={() => pickSymbol(aff, u.id, echelon)}>
                <img src={thumbs[u.id]} width={28} height={28} alt="" />{u.label}
              </button>
            ))}
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>规模
            <select value={echelon} onChange={(e) => pickSymbol(aff, unitId, e.target.value)}
              style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", fontSize: 11 }}>
              {ECHELONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
          <input aria-label="军标标签" placeholder="标签（如 1营）" value={ui.label} onChange={(e) => ui.set({ label: e.target.value })}
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11 }} />
        </div>
      )}

      {(ui.tool === "line" || ui.tool === "polygon" || ui.tool === "text") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 4 }}>
            {COLORS.map((c) => (
              <button key={c} aria-label={`颜色 ${c}`} onClick={() => ui.set({ color: c })}
                style={{ width: 18, height: 18, background: c, border: ui.color === c ? "2px solid var(--text-1)" : "1px solid var(--border)", cursor: "pointer", padding: 0 }} />
            ))}
          </div>
          {ui.tool === "line" && (
            <div style={{ display: "flex", gap: 10 }}>
              <label><input type="checkbox" checked={ui.arrow} onChange={(e) => ui.set({ arrow: e.target.checked })} /> 箭头</label>
              <label><input type="checkbox" checked={ui.dashed} onChange={(e) => ui.set({ dashed: e.target.checked })} /> 虚线</label>
            </div>
          )}
          {(ui.tool === "line" || ui.tool === "polygon") && (
            <input aria-label="要素标签" placeholder="标签（可选）" value={ui.label} onChange={(e) => ui.set({ label: e.target.value })}
              style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11 }} />
          )}
          {drawing && (
            <div style={{ display: "flex", gap: 4 }}>
              <button style={btn(false)} onClick={() => ui.setDraft(ui.draft.slice(0, -1))} disabled={!ui.draft.length}>撤销一点</button>
              <button style={btn(false)} onClick={() => ui.setDraft([])} disabled={!ui.draft.length}>清除草稿</button>
            </div>
          )}
        </div>
      )}

      {selected && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <b>编辑：{KIND_ZH[selected.kind]}</b>
          <input aria-label="编辑标签" value={selected.label} placeholder="标签"
            onChange={(e) => usePlotStore.getState().update(selected.id, { label: e.target.value })}
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11 }} />
          <textarea aria-label="备注" value={selected.note ?? ""} placeholder="备注" rows={2}
            onChange={(e) => usePlotStore.getState().update(selected.id, { note: e.target.value })}
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", padding: "3px 6px", fontSize: 11, resize: "vertical" }} />
          {selected.kind !== "symbol" && (
            <div style={{ display: "flex", gap: 4 }}>
              {COLORS.map((c) => (
                <button key={c} aria-label={`设为 ${c}`} onClick={() => usePlotStore.getState().update(selected.id, { color: c })}
                  style={{ width: 16, height: 16, background: c, border: selected.color === c ? "2px solid var(--text-1)" : "1px solid var(--border)", cursor: "pointer", padding: 0 }} />
              ))}
            </div>
          )}
          {selected.kind === "line" && (
            <div style={{ display: "flex", gap: 10 }}>
              <label><input type="checkbox" checked={!!selected.arrow} onChange={(e) => usePlotStore.getState().update(selected.id, { arrow: e.target.checked })} /> 箭头</label>
              <label><input type="checkbox" checked={!!selected.dashed} onChange={(e) => usePlotStore.getState().update(selected.id, { dashed: e.target.checked })} /> 虚线</label>
            </div>
          )}
          {selected.kind === "polygon" && (
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>填充
              <input type="range" min={0} max={0.8} step={0.05} value={selected.fillOpacity ?? 0.25}
                onChange={(e) => usePlotStore.getState().update(selected.id, { fillOpacity: Number(e.target.value) })} />
            </label>
          )}
          {(selected.kind === "line" || selected.kind === "polygon") && (
            <div style={{ color: "var(--text-3, var(--text-dim))", fontSize: 10 }}>拖动白点移动顶点 · 拖动半透明点插入顶点 · 双击白点删除</div>
          )}
          {measureOf(selected) && <div style={{ color: "var(--text-dim)" }}>{selected.kind === "line" ? "长度" : "面积"}：{measureOf(selected)}</div>}
        </div>
      )}

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
        <div style={{ marginBottom: 4 }}><b>要素（{items.length}）</b></div>
        {items.length === 0 && <div style={{ color: "var(--text-3, var(--text-dim))" }}>还没有标绘。选一个工具，在地图上点击开始。</div>}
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
                  {KIND_ZH[it.kind]} · {it.label || "（无标签）"}
                </span>
                <button aria-label={it.hidden ? "显示" : "隐藏"} title={it.hidden ? "显示" : "隐藏"} style={btn(false)}
                  onClick={(e) => { e.stopPropagation(); usePlotStore.getState().toggleHidden(it.id); }}>{it.hidden ? "显" : "隐"}</button>
                <button aria-label="删除" title="删除" style={btn(false)}
                  onClick={(e) => { e.stopPropagation(); usePlotStore.getState().remove(it.id); }}>删</button>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        <button style={btn(false)} disabled={!items.length} onClick={exportJson}>导出 GeoJSON</button>
        <button style={btn(false)} onClick={() => fileRef.current?.click()}>导入</button>
        <button style={btn(false)} disabled={!items.length}
          onClick={() => { if (window.confirm(`清空全部 ${items.length} 个标绘要素？`)) usePlotStore.getState().clear(); }}>清空</button>
        <input ref={fileRef} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ""; }} />
      </div>
      {msg && <div style={{ color: "var(--text-dim)" }} role="status">{msg}</div>}
    </div>
  );
}
