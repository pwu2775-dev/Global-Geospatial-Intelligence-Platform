/** 图层控制面板 — 可折叠图层树（QGIS/ArcGIS 风格） */

import TaiwanAdizPanel from "./TaiwanAdizPanel";
import GeoSatPanel from "./GeoSatPanel";
import HypsometricPanel from "./HypsometricPanel";
import RainPathPanel from "./RainPathPanel";
import { useEffect, useState, type CSSProperties } from "react";
import { useMapStore } from "../../store/mapStore";
import { useBioStore } from "../../store/bioStore";
import { useMapLayers } from "../../hooks/useMapLayers";
import GridStylePanel from "./GridStylePanel";
import { useLayerStatusStore, type LayerStatus } from "../../store/layerStatusStore";
import { freshnessOf } from "../../utils/layerFreshness";
import { layerMatchesQuery } from "../../utils/layerSearch";
import { GROUP_ORDER, groupLabel, layerGroupOf } from "../../utils/layerGroups";
import { formatNumber, useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { layerDiagnosticMessage } from "../../i18n/catalogs/mapDiagnostics";
import { localizedLayerName } from "../../i18n/layerNames";
import { LAYER_PANEL_UI, localizedLayerDesc } from "../../i18n/catalogs/layerDesc";
import { LAYER_ZH } from "../../i18n/catalogs/layerZh";
import { requirementDisplayZoom, requirementNotices, requirementZoomBucket } from "../../utils/layerRequirements";
import { isDemo, DEMO_NO_DATA_LAYERS, demoNoDataLayers } from "../../demo";
import { DEMO_TEXT } from "../../i18n/catalogs/demo";
import type { Trio } from "../../i18n/catalog";

/** 非演示构建下传给 useCatalog 的空表，让 DEMO_TEXT 引用被摇掉（同 FirstRunTour.tsx 写法）。 */
const NO_DEMO_TEXT: Record<string, Trio> = {};

// 图层中文名称映射（状态栏亦复用此表展示异常图层名）
export { LAYER_ZH } from "../../i18n/catalogs/layerZh";

// 卫星类别 / 样式的 id。显示名在渲染时从 LAYER_PANEL_UI 取。
const SAT_GROUP_IDS = ["stations", "weather", "gnss", "beidou", "galileo", "starlink", "science", "geo", "resource"] as const;
const SAT_STYLE_IDS = ["bracket", "dot", "cross"] as const;
const SAT_SEL_IDS = ["bracket", "ring", "crosshair"] as const;

const wrap: CSSProperties = { minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere" };



// 折叠状态持久化：76 个图层分 16 组，此前每次刷新都会全部重新展开，
// 面板瞬间铺满几百行——用户手动收起的分组理应留住。
const COLLAPSE_STORAGE_KEY = "ggip-layerpanel-collapsed";

function loadCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch { return {}; }
}

// 这些栅格叠加层提供透明度调节
const OPACITY_LAYERS = new Set([
  "osint-satellite", "osint-fires", "osint-radar", "osint-population", "osint-landcover",
  "osint-ndvi", "osint-landcover-10m", "bio-gbif-density",
  "infrastructure-railways", "infrastructure-seamarks", "admin-eez",
]);
const DEFAULT_OPACITY: Record<string, number> = {
  "osint-satellite": 1.0, "osint-fires": 0.9, "osint-radar": 0.7, "osint-population": 0.75, "osint-landcover": 0.75,
  "osint-ndvi": 0.8, "osint-landcover-10m": 0.75, "bio-gbif-density": 0.85,
  "infrastructure-railways": 0.85, "infrastructure-seamarks": 0.9, "admin-eez": 0.9,
};

// ── 图层数据状态指示 ─────────────────────────────────────────────────────────
// 打开图层后什么都不显示时，用户需要知道究竟是信源挂了还是这里本来就没数据。
const STATE_COLOR: Record<LayerStatus["state"], string> = {
  loading: "var(--text-muted)",
  ok: "var(--live)",
  empty: "var(--elevated)",
  error: "var(--critical)",
};

/**
 * 演示模式下「演示版无数据」的灰色小标签：图层在快照里没有数据（不是信源故障）。
 * 非演示构建 isDemo 为编译期 false，传空表，DEMO_TEXT 引用随演示代码整体摇掉。
 */
function DemoNoDataBadge() {
  const txDemo = useCatalog(isDemo ? DEMO_TEXT : NO_DEMO_TEXT, "demo");
  return (
    <span
      title={txDemo("layerNoDataHover")}
      style={{
        fontSize: 8, fontWeight: 700, letterSpacing: "0.03em", lineHeight: 1.5,
        color: "var(--text-3)", border: "1px solid var(--border-2)",
        padding: "0 4px", flexShrink: 0,
      }}
    >
      {txDemo("layerNoData")}
    </span>
  );
}

function StatusDot({ st }: { st: LayerStatus }) {
  const uiText = useCatalog(LAYER_PANEL_UI, "layerPanel");
  const { language } = useI18n();
  // 演示模式下「快照里没数据」不显示红点，换灰色小标签（DemoNoDataBadge）
  if (isDemo && st.state === "error" && st.diagnosticId === "demoNoData") {
    return <DemoNoDataBadge />;
  }
  const color = STATE_COLOR[st.state];
  const label = uiText(`status.${st.state}`);
  return (
    <span
      title={layerDiagnosticMessage(st, language) || label}
      style={{
        width: 5, height: 5, flexShrink: 0, borderRadius: "50%",
        // error 与 empty 颜色相近（红/琥珀），色弱用户不易区分——error 额外加一圈
        // 描边做形状区分，不完全依赖颜色本身。loading 用呼吸效果区分于静态状态。
        background: color,
        boxShadow: st.state === "error" ? `0 0 0 1.5px ${color}33, 0 0 0 2.5px var(--bg-1)` : undefined,
        animation: st.state === "loading" ? "ggipPulse 1.2s ease-in-out infinite" : undefined,
      }}
    />
  );
}

/** 静态资料徽标：与图层名并排，一眼区分"实时观测"与"人工汇编的固定清单"。 */
function StaticBadge() {
  const { t } = useI18n();
  return (
    <span
      title={t("layers.staticBadgeTitle")}
      style={{
        fontSize: 8, fontWeight: 700, letterSpacing: "0.03em", lineHeight: 1.5,
        color: "var(--elevated)", border: "1px solid var(--elevated)",
        padding: "0 4px", flexShrink: 0,
      }}
    >
      {t("layers.staticBadge")}
    </span>
  );
}

function StatusNote({ st }: { st: LayerStatus }) {
  // 只内联展示 error。「无要素」（empty）同样有提示行——但 empty 是轮询图层
  // 最常见的翻转态（视野里有目标↔没目标），内联会让整列上下跳动；
  // 其信息保留在状态点的悬停提示里（StatusDot title）。
  const uiText = useCatalog(LAYER_PANEL_UI, "layerPanel");
  const { language } = useI18n();
  if (st.state !== "error") return null;
  // 演示模式下「快照里没数据」的说明由 DemoNoDataBadge 的悬停提示承担，不标红
  if (isDemo && st.diagnosticId === "demoNoData") return null;
  const color = STATE_COLOR[st.state];
  return (
    <div style={{
      display: "flex", alignItems: "flex-start", gap: 5, marginTop: 4,
      fontSize: 9, lineHeight: 1.5, color,
      borderLeft: `2px solid ${color}`, paddingLeft: 6, ...wrap,
    }}>
      <span>{layerDiagnosticMessage(st, language) || uiText(`status.${st.state}`)}</span>
    </div>
  );
}

/** bio-gbif-density 展开区：当前参数化的分类 + 抽样偏差口径。 */
function BioDensityNote() {
  const taxon = useBioStore((s) => s.selectedTaxon);
  const ui = useCatalog(LAYER_PANEL_UI, "layerPanel");
  return (
    <div style={{ marginTop: 6, fontSize: 9, lineHeight: 1.65, color: "var(--text-3)", ...wrap }}>
      <div>
        {ui("bio.param")}{" "}
        {taxon
          ? <span style={{ color: "var(--text-1)" }}>{ui("bio.taxon", { key: taxon.key, label: taxon.label })}</span>
          : <span style={{ color: "var(--text-1)" }}>{ui("bio.all")}</span>}
      </div>
      <div style={{ marginTop: 3 }}>{ui("bio.bias")}</div>
    </div>
  );
}

/** 图层前置条件提示：在打开开关前就告诉用户为什么可能没有数据。 */function RequirementNote({ layerId, projection, id }: { layerId: string; projection: string; id?: string }) {
  // 只有"需放大到 N 级"未满足时才订阅具体读数，其余缩放变化不重渲染（OPT-002）
  const zoom = useMapStore((s) => requirementDisplayZoom(layerId, s.zoom));
  const { language } = useI18n();
  const notices = requirementNotices(layerId, zoom, projection, undefined, language);
  if (!notices.length) return null;
  return (
    <div id={id} style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
      {notices.map((n, i) => {
        // blocked 复用面板既有的 empty 语义色，与 StatusNote 保持一致
        const color = n.level === "blocked" ? "var(--elevated)" : "var(--text-faint)";
        return (
          <div
            key={i}
            style={{
              fontSize: 9,
              lineHeight: 1.5,
              color,
              borderLeft: `2px solid ${color}`,
              paddingLeft: 6,
            }}
          >
            {n.text}
          </div>
        );
      })}
    </div>
  );
}

export default function LayerPanel() {
  useMapLayers();
  const layerStatusMap = useLayerStatusStore((s) => s.status);
  // 精确选择器：整库订阅会让面板在 cursor（每次鼠标移动）等瞬时字段变化时全树重渲染
  const availableLayers = useMapStore((s) => s.availableLayers);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const layerOpacity = useMapStore((s) => s.layerOpacity);
  const setLayerOpacity = useMapStore((s) => s.setLayerOpacity);
  const satGroups = useMapStore((s) => s.satGroups);
  const setSatGroups = useMapStore((s) => s.setSatGroups);
  const satStyle = useMapStore((s) => s.satStyle);
  const setSatStyle = useMapStore((s) => s.setSatStyle);
  const satSelStyle = useMapStore((s) => s.satSelStyle);
  const setSatSelStyle = useMapStore((s) => s.setSatSelStyle);
  const satShowStems = useMapStore((s) => s.satShowStems);
  const setSatShowStems = useMapStore((s) => s.setSatShowStems);
  const satShowStemDistance = useMapStore((s) => s.satShowStemDistance);
  const setSatShowStemDistance = useMapStore((s) => s.setSatShowStemDistance);
  const acShowStems = useMapStore((s) => s.acShowStems);
  const roadLaneLines = useMapStore((s) => s.roadLaneLines);
  const setRoadLaneLines = useMapStore((s) => s.setRoadLaneLines);
  const roadCrosswalks = useMapStore((s) => s.roadCrosswalks);
  const setRoadCrosswalks = useMapStore((s) => s.setRoadCrosswalks);
  const setAcShowStems = useMapStore((s) => s.setAcShowStems);
  const acShowStemAlt = useMapStore((s) => s.acShowStemAlt);
  const setAcShowStemAlt = useMapStore((s) => s.setAcShowStemAlt);
  const terminatorNightFade = useMapStore((s) => s.terminatorNightFade);
  const setTerminatorNightFade = useMapStore((s) => s.setTerminatorNightFade);
  const terminatorFadeStrength = useMapStore((s) => s.terminatorFadeStrength);
  const setTerminatorFadeStrength = useMapStore((s) => s.setTerminatorFadeStrength);
  // 订阅阈值分档而非原始 zoom：手势结束不再整面板重渲染（OPT-002）；分档变化时再读当前值
  const zoomBucket = useMapStore((s) => requirementZoomBucket(s.zoom));
  const zoom = useMapStore.getState().zoom;
  void zoomBucket;
  const projection = useMapStore((s) => s.projection);
  const isGlobe = projection === "globe";
  const { t, language } = useI18n();
  const ui = useCatalog(LAYER_PANEL_UI, "layerPanel");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(loadCollapsedGroups);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  useEffect(() => {
    try { localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedGroups)); } catch { /* */ }
  }, [collapsedGroups]);

  const toggleSatGroup = (id: string) => {
    setSatGroups(satGroups.includes(id) ? satGroups.filter((g) => g !== id) : [...satGroups, id]);
  };

  const groups: Record<string, typeof availableLayers> = {};
  for (const layer of availableLayers) {
    const group = layerGroupOf(layer.id);
    if (!groups[group]) groups[group] = [];
    groups[group].push(layer);
  }

  if (availableLayers.length === 0) {
    return <div style={{ color: "var(--text-3)", fontSize: 11, paddingTop: 4 }}>{t("layers.loading")}</div>;
  }

  const orderedGroups = [
    ...GROUP_ORDER.filter((g) => groups[g]),
    ...Object.keys(groups).filter((g) => !GROUP_ORDER.includes(g)),
  ];

  // 搜索时只保留有命中项的分组；命中项本身由下方 filtered 决定
  const visibleGroups = orderedGroups
    .map((group) => ({
      group,
      all: groups[group],
      filtered: q
        ? groups[group].filter((l) => layerMatchesQuery(
            l,
            localizedLayerName(l.id, language, LAYER_ZH[l.id]?.name, l.name),
            localizedLayerDesc(l.id, language, LAYER_ZH[l.id]?.desc),
            groupLabel(group, language),
            q,
          ))
        : groups[group],
    }))
    .filter((g) => g.filtered.length > 0);

  return (
    <div>
      {/* 搜索：76 个图层平铺在 16 个分组里，靠肉眼翻找效率很低 */}
      <div style={{ position: "relative", marginBottom: 10 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("layers.searchPlaceholder")}
          style={{
            width: "100%", boxSizing: "border-box", padding: "6px 26px 6px 8px",
            fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            title={t("layers.clearSearch")}
            style={{
              position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)",
              width: 18, height: 18, padding: 0, border: "none", background: "transparent",
              color: "var(--text-3)", cursor: "pointer", fontSize: 13, lineHeight: 1,
            }}
          >
            ×
          </button>
        )}
      </div>

      {q && visibleGroups.length === 0 && (
        <div style={{ color: "var(--text-3)", fontSize: 11, padding: "8px 0" }}>
          {t("layers.noMatch", { query })}
        </div>
      )}

      {visibleGroups.map(({ group, all, filtered }) => {
        const layers = filtered;
        // 计数徽标反映分组整体状态（未过滤），搜索只影响下方渲染出的具体条目
        const activeCount = all.filter((l) => activeLayerIds.has(l.id)).length;
        // 搜索时强制展开——用户是来找东西的，不该被上次收起的状态挡住
        const collapsed = q ? false : (collapsedGroups[group] ?? false);
        // 分组折叠时仍需暴露组内的信源异常，否则错误会被藏起来
        // 演示模式下「快照里没数据」不算信源异常，不进红色计数
        const errCount = all.filter(
          (l) => activeLayerIds.has(l.id)
            && layerStatusMap[l.id]?.state === "error"
            && !(isDemo && layerStatusMap[l.id]?.diagnosticId === "demoNoData"),
        ).length;

        return (
        <div key={group} style={{ marginBottom: 4 }}>
          {/* 分组标题（可折叠；搜索时强制展开，点击不生效——避免"点了却没反应"的困惑） */}
          <button
            type="button"
            className="ggip-layer-group"
            onClick={() => { if (!q) setCollapsedGroups((c) => ({ ...c, [group]: !collapsed })); }}
            aria-expanded={!collapsed}
            aria-controls={`layergroup-${group.replace(/\s+/g, "-")}`}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "6px 0", cursor: q ? "default" : "pointer", userSelect: "none",
              width: "100%", appearance: "none", margin: 0,
              background: "none", border: "none",
              borderBottom: "1px solid var(--border)",
              boxSizing: "border-box", color: "inherit", font: "inherit", textAlign: "left",
            }}
          >
            <svg aria-hidden="true" width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.4"
              style={{ transform: collapsed ? "rotate(-90deg)" : "none", transition: "transform 0.12s", flexShrink: 0 }}>
              <path d="M2,3.5 L5,6.5 L8,3.5" />
            </svg>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-2)", flex: 1 }}>
              {groupLabel(group, language)}
            </span>
            {errCount > 0 && (
              <span
                title={t("layers.groupErrors", { n: formatNumber(errCount, language) })}
                style={{
                  fontSize: 9, color: "var(--critical)", fontFamily: "var(--font-mono)",
                  border: "1px solid var(--critical)", padding: "0 4px", lineHeight: 1.5,
                }}
              >
                {errCount}
              </span>
            )}
            {activeCount > 0 && (
              <span title={t("layers.groupActive")} style={{ fontSize: 9, color: "var(--live)", fontFamily: "var(--font-mono)" }}>{formatNumber(activeCount, language)}</span>
            )}
          </button>

          {!collapsed && <div id={`layergroup-${group.replace(/\s+/g, "-")}`} style={{
            padding: "2px 0 8px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 230px), 1fr))",
            columnGap: 16, alignItems: "start",
          }}>
          {group === "Grid" && <GridStylePanel />}
          {layers.map((layer) => {
            const on  = activeLayerIds.has(layer.id);
            const zh  = LAYER_ZH[layer.id];
            const name = localizedLayerName(layer.id, language, zh?.name, layer.name);
            const desc = localizedLayerDesc(layer.id, language, zh?.desc ?? layer.description);

            const showOpacity = on && OPACITY_LAYERS.has(layer.id);
            const op = layerOpacity[layer.id] ?? DEFAULT_OPACITY[layer.id] ?? 1;
            const st = on ? layerStatusMap[layer.id] : undefined;
            const reqId = `layer-req-${layer.id}`;
            const hasReqNotices = requirementNotices(layer.id, zoom, projection).length > 0;
            // 带展开控件（透明度/卫星设置）的项跨整行，避免双排时高度错位留白
            const spanFull = showOpacity
              || (layer.id === "space-satellites" && on)
              || (layer.id === "aircraft" && on && isGlobe)
              || (layer.id === "infrastructure-roads-3d" && on)
              || (layer.id === "osint-taiwan-adiz" && on)
              || (layer.id === "weather-geosat" && on)
              || (layer.id === "terrain-hypsometric" && on)
              || (layer.id === "terrain-rainpath" && on);

            return (
              <div key={layer.id} className="ggip-layer-row" data-on={on || undefined} style={{ borderBottom: "1px solid var(--border-2)", padding: "6px 0", gridColumn: spanFull ? "1 / -1" : undefined }}>
                <label style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  cursor: "pointer", gap: 10,
                }}>
                  <div style={{ ...wrap, flex: 1 }}>
                    <div style={{
                      display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap",
                      fontSize: 12,
                      color: on ? "var(--text-1)" : "var(--text-2)",
                      fontWeight: on ? 600 : 400,
                      transition: "color 0.15s",
                      ...wrap,
                    }}>
                      {name}
                      {freshnessOf(layer.id) === "static" && <StaticBadge />}
                      {isDemo && (DEMO_NO_DATA_LAYERS.has(layer.id) || demoNoDataLayers.current.has(layer.id))
                        ? <DemoNoDataBadge />
                        : st && <StatusDot st={st} />}
                    </div>
                    {desc && (
                      <div className="ggip-layer-desc" title={desc} style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1, letterSpacing: "0.02em", ...wrap }}>
                        {desc}
                      </div>
                    )}
                  </div>
                  <div className="toggle-switch" style={{ flexShrink: 0 }}>
                    <input type="checkbox" checked={on} onChange={() => toggleLayer(layer.id)}
                      aria-describedby={hasReqNotices ? reqId : undefined} />
                    <span className="toggle-slider" />
                  </div>
                </label>

                {st && <StatusNote st={st} />}
                <RequirementNote layerId={layer.id} projection={projection} id={reqId} />

                {showOpacity && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                    <span style={{ fontSize: 9, color: "var(--text-3)", flexShrink: 0, ...wrap }}>{ui("opacity")}</span>
                    <input
                      type="range" min={0} max={1} step={0.05} value={op}
                      onChange={(e) => setLayerOpacity(layer.id, Number(e.target.value))}
                      style={{ flex: 1, accentColor: "var(--live)", height: 3 }}
                    />
                    <span style={{ fontSize: 9, color: "var(--text-2)", width: 26, textAlign: "right", fontFamily: "var(--font-mono)" }}>
                      {Math.round(op * 100)}%
                    </span>
                  </div>
                )}

                {layer.id === "osint-taiwan-adiz" && on && <TaiwanAdizPanel />}
                {layer.id === "weather-geosat" && on && <GeoSatPanel />}
                {layer.id === "terrain-hypsometric" && on && <HypsometricPanel />}
                {layer.id === "terrain-rainpath" && on && <RainPathPanel />}
                {layer.id === "bio-gbif-density" && on && <BioDensityNote />}

                {/* 立体路网细节：车道线 / 人行横道（缩放≥16 生效） */}
                {layer.id === "infrastructure-roads-3d" && on && (
                  <div style={{ marginTop: 6, ...wrap }}>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4, ...wrap }}>{ui("roads.detail")}</div>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 10, color: "var(--text-2)", marginBottom: 4, ...wrap }}>
                      <input type="checkbox" checked={roadLaneLines} onChange={(e) => setRoadLaneLines(e.target.checked)} />
                      {ui("roads.lanes")}
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 10, color: "var(--text-2)", ...wrap }}>
                      <input type="checkbox" checked={roadCrosswalks} onChange={(e) => setRoadCrosswalks(e.target.checked)} />
                      {ui("roads.cross")}
                    </label>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6, ...wrap }}>
                      {ui("roads.note")}
                    </div>
                  </div>
                )}

                {/* 航空器三维高度（仅三维地球模式有意义） */}
                {layer.id === "aircraft" && on && isGlobe && (
                  <div style={{ marginTop: 6, ...wrap }}>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4, ...wrap }}>
                      {ui("ac.height")}
                    </div>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: "var(--text-2)", marginBottom: 4, ...wrap,
                    }}>
                      <input type="checkbox" checked={acShowStems}
                        onChange={(e) => setAcShowStems(e.target.checked)} />
                      {ui("ac.stem")}
                    </label>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: acShowStems ? "var(--text-2)" : "var(--text-3)",
                      opacity: acShowStems ? 1 : 0.5, ...wrap,
                    }}>
                      <input type="checkbox" checked={acShowStemAlt} disabled={!acShowStems}
                        onChange={(e) => setAcShowStemAlt(e.target.checked)} />
                      {ui("ac.alt")}
                    </label>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6, ...wrap }}>
                      {ui("ac.note")}
                    </div>
                  </div>
                )}

                {/* 晨昏线：夜影随缩放淡化（放大后别让阴影盖住地景） */}
                {layer.id === "env-terminator" && on && (
                  <div style={{ marginTop: 6, ...wrap }}>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: "var(--text-2)", marginBottom: 4, ...wrap,
                    }}>
                      <input type="checkbox" checked={terminatorNightFade}
                        onChange={(e) => setTerminatorNightFade(e.target.checked)} />
                      {ui("term.fade")}
                    </label>
                    {terminatorNightFade && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                        <span style={{ fontSize: 9, color: "var(--text-3)", flexShrink: 0, ...wrap }}>{ui("term.strength")}</span>
                        <input
                          type="range" min={0} max={1} step={0.05} value={terminatorFadeStrength}
                          onChange={(e) => setTerminatorFadeStrength(Number(e.target.value))}
                          style={{ flex: 1, accentColor: "var(--live)", height: 3 }}
                        />
                        <span style={{ fontSize: 9, color: "var(--text-2)", width: 34, textAlign: "right", fontFamily: "var(--font-mono)" }}>
                          {Math.round(terminatorFadeStrength * 100)}%
                        </span>
                      </div>
                    )}
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6, ...wrap }}>
                      {ui("term.note")}
                    </div>
                  </div>
                )}

                {/* 卫星类别多选 + 显示/选中样式 */}
                {layer.id === "space-satellites" && on && (
                  <div style={{ marginTop: 6, ...wrap }}>
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4, ...wrap }}>{ui("sat.groups")}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {SAT_GROUP_IDS.map((id) => {
                        const sel = satGroups.includes(id);
                        return (
                          <button key={id} onClick={() => toggleSatGroup(id)} style={{
                            fontSize: 10, padding: "2px 7px", cursor: "pointer", ...wrap,
                            border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                            background: sel ? "var(--accent-dim)" : "transparent",
                            color: sel ? "var(--accent-hi)" : "var(--text-3)",
                          }}>{ui(`sat.${id}`)}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 4px", ...wrap }}>{ui("sat.style")}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {SAT_STYLE_IDS.map((id) => {
                        const sel = satStyle === id;
                        return (
                          <button key={id} onClick={() => setSatStyle(id)} style={{
                            fontSize: 10, padding: "2px 9px", cursor: "pointer", ...wrap,
                            border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                            background: sel ? "var(--accent-dim)" : "transparent",
                            color: sel ? "var(--accent-hi)" : "var(--text-3)",
                          }}>{ui(`style.${id}`)}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 4px", ...wrap }}>{ui("sat.sel")}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {SAT_SEL_IDS.map((id) => {
                        const sel = satSelStyle === id;
                        return (
                          <button key={id} onClick={() => setSatSelStyle(id)} style={{
                            fontSize: 10, padding: "2px 9px", cursor: "pointer", ...wrap,
                            border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                            background: sel ? "var(--accent-dim)" : "transparent",
                            color: sel ? "var(--accent-hi)" : "var(--text-3)",
                          }}>{ui(`style.${id}`)}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 4px", ...wrap }}>{ui("sat.stemTitle")}</div>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: "var(--text-2)", marginBottom: 4, ...wrap,
                    }}>
                      <input type="checkbox" checked={satShowStems}
                        onChange={(e) => setSatShowStems(e.target.checked)} />
                      {ui("sat.stem")}
                    </label>
                    <label style={{
                      display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
                      fontSize: 10, color: satShowStems ? "var(--text-2)" : "var(--text-3)",
                      opacity: satShowStems ? 1 : 0.5, ...wrap,
                    }}>
                      <input type="checkbox" checked={satShowStemDistance} disabled={!satShowStems}
                        onChange={(e) => setSatShowStemDistance(e.target.checked)} />
                      {ui("sat.dist")}
                    </label>
                  </div>
                )}
              </div>
            );
          })}
          </div>}
        </div>
        );
      })}
    </div>
  );
}
