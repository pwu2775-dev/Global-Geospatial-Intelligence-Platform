/**
 * 图层负载：已开启图层列表 + 逐图层实时绘制耗时（数据来自 utils/layerCost 的 painter 探针）。
 * 状态栏的「图层 N/总数」悬停弹窗（LayerCountBadge）与「状态 → 性能」页（PerfPanel）共用这里的数据与列表。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type maplibregl from "maplibre-gl";
import { useMapStore } from "../../store/mapStore";
import { LAYER_ZH } from "../MapView/LayerPanel";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { localizedLayerName } from "../../i18n/layerNames";
import { LAYER_PERF_UI } from "../../i18n/catalogs/layerPerf";
import { GROUP_COLOR, GROUP_ORDER, groupLabel, layerGroupOf } from "../../utils/layerGroups";
import { UNATTRIBUTED, createCostCollector, installPainterProbe, startRepaintDriver, type CostRow, type CostSnapshot } from "../../utils/layerCost";
import { ownerOf } from "../../utils/layerOwnership";
import { toCssPx } from "../../utils/pageZoom";

export interface LayerPerfState { snap: CostSnapshot | null; supported: boolean }

/** 采样开关：enabled 时给地图绘制套计时并定时出快照（约 2 次/秒），关闭时还原、零开销。 */
export function useLayerPerf(enabled: boolean): LayerPerfState {
  const [state, setState] = useState<LayerPerfState>({ snap: null, supported: true });
  useEffect(() => {
    if (!enabled) return;
    const map = (window as unknown as { __ggipMap?: maplibregl.Map | null }).__ggipMap;
    const collector = createCostCollector(ownerOf);
    const restore = map ? installPainterProbe(map, collector) : null;
    if (!map || !restore) { setState({ snap: null, supported: false }); return; }
    const stop = startRepaintDriver(map);
    const t = setInterval(() => setState({ snap: collector.snapshot(), supported: true }), 500);
    return () => { clearInterval(t); stop(); restore(); setState({ snap: null, supported: true }); };
  }, [enabled]);
  return state;
}

export interface LayerItem { id: string; name: string; group: string; cost: CostRow | undefined }

/** 已开启的图层（界面图层总表 ∩ 开关集合），附带各自的耗时行。 */
export function useActiveLayerItems(snap: CostSnapshot | null): { items: LayerItem[]; total: number } {
  const { language } = useI18n();
  const available = useMapStore((s) => s.availableLayers);
  const activeIds = useMapStore((s) => s.activeLayerIds);
  return useMemo(() => {
    const items = available.filter((l) => activeIds.has(l.id)).map((l) => ({
      id: l.id, name: localizedLayerName(l.id, language, LAYER_ZH[l.id]?.name, l.name), group: layerGroupOf(l.id), cost: snap?.rows.get(l.id),
    }));
    return { items, total: available.length };
  }, [available, activeIds, snap, language]);
}

const fmtMs = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));

function Summary({ snap, active, total }: { snap: CostSnapshot | null; active: number; total: number }) {
  const t = useCatalog(LAYER_PERF_UI, "layerPerf");
  const mean = snap?.frameMeanMs ?? 0;
  const other = snap?.rows.get(UNATTRIBUTED)?.meanMs ?? 0;
  const ok = !!snap && snap.frames > 0;
  const cells: { id: string; k: string; v: string; sub?: string }[] = [
    { id: "layers", k: t("layers"), v: `${active}/${total || "—"}` },
    { id: "frame", k: t("frame"), v: ok ? `${fmtMs(mean)} ms` : "—", sub: ok ? `P95 ${fmtMs(snap!.frameP95Ms)}` : undefined },
    { id: "cap", k: t("cap"), v: ok && mean > 0 ? `${Math.min(999, Math.round(1000 / mean))} fps` : "—", sub: t("capHint") },
    { id: "other", k: t("other"), v: ok ? `${fmtMs(other)} ms` : "—", sub: t("otherHint") },
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(72px, 1fr))", gap: 6 }}>
      {cells.map((cell) => (
        <div key={cell.id} style={{ border: "1px solid var(--border-2)", padding: "5px 7px", minWidth: 0 }}>
          <div style={{ fontSize: 9, color: "var(--text-3)", overflowWrap: "anywhere", lineHeight: 1.35 }}>{cell.k}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1, var(--text-2))", overflowWrap: "anywhere" }}>{cell.v}</div>
          {cell.sub && <div style={{ fontSize: 8, color: "var(--text-3)", overflowWrap: "anywhere", lineHeight: 1.35 }}>{cell.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function GroupBars({ items }: { items: LayerItem[] }) {
  const { language } = useI18n();
  const by = new Map<string, { n: number; ms: number }>();
  for (const it of items) {
    const g = by.get(it.group) ?? { n: 0, ms: 0 };
    g.n++; g.ms += it.cost?.meanMs ?? 0; by.set(it.group, g);
  }
  const groups = GROUP_ORDER.filter((g) => by.has(g));
  const sum = groups.reduce((s, g) => s + by.get(g)!.ms, 0);
  return (
    <div>
      {sum > 0 && (
        <div style={{ display: "flex", height: 6, margin: "2px 0 5px", background: "var(--border-2)" }}>
          {groups.map((g) => <div key={g} title={`${groupLabel(g, language)} ${fmtMs(by.get(g)!.ms)} ms`} style={{ width: `${(by.get(g)!.ms / sum) * 100}%`, background: GROUP_COLOR[g] }} />)}
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 10px" }}>
        {groups.map((g) => (
          <span key={g} style={{ fontSize: 9, color: "var(--text-2)", overflowWrap: "anywhere", lineHeight: 1.4 }}>
            <span style={{ display: "inline-block", width: 7, height: 7, background: GROUP_COLOR[g], marginRight: 4 }} />
            {groupLabel(g, language)} {by.get(g)!.n}{by.get(g)!.ms > 0 ? ` · ${fmtMs(by.get(g)!.ms)} ms` : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function Row({ it, maxMs, frameMs }: { it: LayerItem; maxMs: number; frameMs: number }) {
  const { language } = useI18n();
  const t = useCatalog(LAYER_PERF_UI, "layerPerf");
  const c = it.cost;
  const has = !!c && c.samples > 0 && c.meanMs > 0;
  const color = GROUP_COLOR[it.group];
  return (
    <div style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }} title={`${it.name} · ${groupLabel(it.group, language)}\n${it.id}`}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
        <span style={{ width: 8, height: 8, flex: "none", marginTop: 3, background: color }} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: "var(--text-1, var(--text-2))", overflowWrap: "anywhere", lineHeight: 1.4 }}>{it.name}</span>
        <span style={{ fontSize: 10, color: has ? "var(--text-2)" : "var(--text-3)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          {has ? `${fmtMs(c!.meanMs)} ms` : "—"}
        </span>
        <span style={{ width: 62, textAlign: "right", fontSize: 9, color: "var(--text-3)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          {has ? `P95 ${fmtMs(c!.p95Ms)}` : ""}
        </span>
      </div>
      <div style={{ height: 3, margin: "3px 0 0 14px", background: "var(--border-2)" }}>
        {has && <div style={{ height: "100%", width: `${Math.max(2, (c!.meanMs / maxMs) * 100)}%`, background: color, opacity: 0.85 }} />}
      </div>
      {has && frameMs > 0 && <div style={{ fontSize: 8, color: "var(--text-3)", margin: "1px 0 0 14px", overflowWrap: "anywhere" }}>{t("frameShare", { n: Math.round((c!.meanMs / frameMs) * 100) })}</div>}
    </div>
  );
}

/** 汇总 + 类型分布 + 逐图层列表。compact：弹窗里列表高度受限。 */
export function LayerPerfBody({ state, compact = false }: { state: LayerPerfState; compact?: boolean }) {
  const { language } = useI18n();
  const t = useCatalog(LAYER_PERF_UI, "layerPerf");
  const { snap, supported } = state;
  const { items, total } = useActiveLayerItems(snap);
  const [sort, setSort] = useState<"cost" | "group">("cost");
  const sorted = useMemo(() => {
    const arr = [...items];
    const collator = language === "zh-CN" ? "zh" : language;
    if (sort === "cost") arr.sort((a, b) => (b.cost?.meanMs ?? -1) - (a.cost?.meanMs ?? -1) || a.name.localeCompare(b.name, collator));
    else arr.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || (b.cost?.meanMs ?? -1) - (a.cost?.meanMs ?? -1));
    return arr;
  }, [items, sort, language]);
  const maxMs = Math.max(0.001, ...items.map((i) => i.cost?.meanMs ?? 0));
  const frameMs = snap?.frameMeanMs ?? 0;
  const ready = !!snap && snap.frames >= 3;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 0 }}>
      <Summary snap={snap} active={items.length} total={total} />
      <GroupBars items={items} />
      {!supported && <div style={{ fontSize: 10, color: "var(--text-3)", overflowWrap: "anywhere", lineHeight: 1.5 }}>{t("unsupported")}</div>}
      {supported && !ready && <div style={{ fontSize: 10, color: "var(--text-3)", overflowWrap: "anywhere" }}>{t("sampling")}</div>}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
        <span style={{ fontSize: 10, color: "var(--text-3)", flex: "1 1 120px", minWidth: 0, overflowWrap: "anywhere" }}>{t("enabled", { n: items.length })}</span>
        {(["cost", "group"] as const).map((k) => (
          <button key={k} onClick={() => setSort(k)} style={{
            fontSize: 9, padding: "2px 7px", cursor: "pointer", background: sort === k ? "var(--accent-dim)" : "transparent",
            color: sort === k ? "var(--accent-hi)" : "var(--text-2)", border: `1px solid ${sort === k ? "var(--accent)" : "var(--border-2)"}`,
            whiteSpace: "normal", lineHeight: 1.35, overflowWrap: "anywhere",
          }}>{k === "cost" ? t("sortCost") : t("sortGroup")}</button>
        ))}
      </div>
      <div style={{ overflowY: "auto", maxHeight: compact ? "calc(40 * var(--zvh))" : undefined, minHeight: 0 }}>
        {sorted.length === 0 && <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 0", overflowWrap: "anywhere" }}>{t("none")}</div>}
        {sorted.map((it) => <Row key={it.id} it={it} maxMs={maxMs} frameMs={frameMs} />)}
      </div>
      <div style={{ fontSize: 9, lineHeight: 1.5, color: "var(--text-3)", overflowWrap: "anywhere" }}>{t("footnote")}</div>
    </div>
  );
}

/** 「状态 → 性能」页。 */
export function PerfPanel() {
  const state = useLayerPerf(true);
  return <LayerPerfBody state={state} />;
}

/** 状态栏：「图层 已开启/总数」，悬停弹出图层负载。 */
export function LayerCountBadge() {
  const t = useCatalog(LAYER_PERF_UI, "layerPerf");
  const available = useMapStore((s) => s.availableLayers);
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const total = available.length;
  const active = useMemo(() => available.reduce((n, l) => n + (activeIds.has(l.id) ? 1 : 0), 0), [available, activeIds]);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const state = useLayerPerf(open);

  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    setRect(ref.current?.getBoundingClientRect() ?? null);
    setOpen(true);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 180);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <>
      <span ref={ref} onMouseEnter={show} onMouseLeave={hide} aria-label={t("aria")}
        style={{ cursor: "default", color: open ? "var(--accent-hi)" : undefined }}>
        <span style={{ color: "var(--text-3)" }}>{t("layerWord")} </span>
        <span style={{ fontWeight: 600 }}>{total ? `${active}/${total}` : "—"}</span>
      </span>
      {open && rect && createPortal(
        <div role="tooltip" onMouseEnter={show} onMouseLeave={hide} style={{
          position: "fixed", right: Math.max(8, toCssPx(window.innerWidth - rect.right) - 40), bottom: toCssPx(window.innerHeight - rect.top) + 8,
          width: 400, maxWidth: "calc(calc(100 * var(--zvw)) - 16px)", maxHeight: "calc(78 * var(--zvh))", zIndex: 60, padding: 10, overflowY: "auto",
          background: "var(--panel-bg, #0b1118)", border: "1px solid var(--border)", boxShadow: "0 8px 28px rgba(0,0,0,.55)",
          fontFamily: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
        }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1, var(--text-2))", marginBottom: 6, overflowWrap: "anywhere" }}>{t("tooltipTitle")}</div>
          <LayerPerfBody state={state} compact />
        </div>,
        document.body,
      )}
    </>
  );
}
