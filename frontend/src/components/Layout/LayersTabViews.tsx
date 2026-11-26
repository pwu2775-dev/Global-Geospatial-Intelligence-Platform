/**
 * 图层标签的两个子视图（仅战术终端 / HUD 浮层风格；经典风格保持原来「图层列表 + 底部底图设置」的单页）：
 *  · 数据图层：顶部一行当前底图摘要，点「底图与视图」直达第二个子标签；
 *  · 底图与视图：视图模式、底图（底层 + 叠加栈）与显示设置。
 * 现状这些设置排在 128 个图层之后，要滚到底才找得到（见 docs/ui-audit/README.md）。
 */

import { useMapStore } from "../../store/mapStore";
import { basemapCatalog } from "../../utils/basemapCatalog";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { localizedBasemapName } from "../../i18n/basemapNames";
import { SIDEBAR_UI } from "../../i18n/catalogs/sidebarChrome";

export type LayersView = "layers" | "base";
const VIEW_KEY = "ggip-layers-view";

export function readLayersView(): LayersView {
  try { return window.localStorage.getItem(VIEW_KEY) === "base" ? "base" : "layers"; } catch { return "layers"; }
}
export function writeLayersView(v: LayersView) {
  try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* 隐私模式等 */ }
}

/** 子标签条。 */
export function LayersSubTabs({ value, onChange }: { value: LayersView; onChange: (v: LayersView) => void }) {
  const available = useMapStore((s) => s.availableLayers);
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const active = available.reduce((n, l) => n + (activeIds.has(l.id) ? 1 : 0), 0);
  const tab = (id: LayersView, label: React.ReactNode) => (
    <button
      role="tab" aria-selected={value === id} onClick={() => onChange(id)} className="ggip-subtab"
      data-active={value === id || undefined}
      style={{
        position: "relative", height: "auto", minHeight: 34, padding: "4px 0", background: "none", border: "none", cursor: "pointer",
        fontSize: 13, color: value === id ? "var(--text-1)" : "var(--text-3)", display: "flex", alignItems: "center", gap: 6,
        minWidth: 0, whiteSpace: "normal", textAlign: "left",
      }}
    >{label}</button>
  );
  return (
    <div role="tablist" aria-label={c("lvAria")} style={{ display: "flex", gap: 20, margin: "-12px -14px 12px", padding: "0 14px", borderBottom: "1px solid var(--border)" }}>
      {tab("layers", <>{c("lvData")} <span title={c("lvCountTitle")} style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-3)", minWidth: 0, whiteSpace: "normal" }}>{active} / {available.length}</span></>)}
      {tab("base", c("lvBase"))}
    </div>
  );
}

/** 当前底图摘要：底层名称、投影、叠加层数；点击进入「底图与视图」。 */
export function BasemapSummary({ onOpen }: { onOpen: () => void }) {
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const overlays = useMapStore((s) => s.basemapOverlays);
  const projection = useMapStore((s) => s.projection);
  const { language } = useI18n();
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const catalog = basemapCatalog(hasAnyMaptilerKey());
  const base = catalog.find((b) => b.id === activeBasemapId);
  const name = base ? localizedBasemapName(base.id, language, base.name) : activeBasemapId;
  const overlayNames = overlays.map((id) => {
    const bm = catalog.find((b) => b.id === id);
    return bm ? localizedBasemapName(bm.id, language, bm.name) : id;
  });
  const sep = language === "en" ? ", " : "、";
  const projectionLine = overlays.length
    ? c(projection === "globe" ? "lvGlobeN" : "lvFlatN", { n: overlays.length })
    : c(projection === "globe" ? "lvGlobe" : "lvFlat");
  return (
    <button
      onClick={onOpen} className="ggip-basemap-summary"
      title={overlayNames.length ? c("lvOverlayTitle", { names: overlayNames.join(sep) }) : c("lvSummaryHint")}
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", marginBottom: 12, cursor: "pointer", textAlign: "left",
        background: "var(--bg-2)", border: "1px solid var(--border)", color: "var(--text-1)",
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-3)" strokeWidth="1.6" aria-hidden style={{ flexShrink: 0 }}>
        <path d="M12 3 3 8l9 5 9-5-9-5Z" /><path d="m3 13 9 5 9-5" />
      </svg>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontSize: 13, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
        <span style={{ display: "block", fontSize: 11, color: "var(--text-3)", minWidth: 0, whiteSpace: "normal" }}>
          {projectionLine}
        </span>
      </span>
      <span style={{ flexShrink: 1, minWidth: 0, fontSize: 12, color: "var(--text-2)", whiteSpace: "normal", textAlign: "right" }}>{c("lvOpen")}</span>
    </button>
  );
}
