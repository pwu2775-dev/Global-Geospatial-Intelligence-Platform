/** 「气候」侧栏主面板：概览 / 趋势 / 大气 / 台风 / 雷电 五个子页。
 *  界面文案走 climateSectionsUi 三语目录；台风等级代码查 detailPanelUi 的 CYC_CAT_ID，
 *  查不到回退后端 catname（数据）；数字与单位走 Intl。 */

import { Component, Suspense, lazy, type ReactNode } from "react";
import { useClimateStore, type ClimatePage } from "../../store/climateStore";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import SolarOpenButton from "../Space/SolarOpenButton";
import Atmosphere from "./Atmosphere";
import Overview from "./Overview";
import Trends from "./Trends";
import { CLIMATE_THEME_CSS, StatusLine } from "./charts/common";
import { useCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n";
import { formatNumber } from "../../i18n/format";
import { CLIMATE_SECTIONS_UI } from "../../i18n/catalogs/climateSectionsUi";
import { CYC_CAT_ID, DETAIL_PANEL_UI } from "../../i18n/catalogs/detailPanelUi";

const HistoricalTyphoonSection = lazy(() => import("./HistoricalTyphoonSection"));
const LightningSection = lazy(() => import("./LightningSection"));

/** 子页标签的目录键（模块顶层只放键名，不做翻译调用）。 */
const PAGES: { key: ClimatePage; labelKey: string }[] = [
  { key: "overview", labelKey: "pageOverview" },
  { key: "trends", labelKey: "pageTrends" },
  { key: "atmosphere", labelKey: "pageAtmosphere" },
  { key: "typhoon", labelKey: "pageTyphoon" },
  { key: "lightning", labelKey: "pageLightning" },
];

/** 现役台风列表：数据读取与点击行为与 Sidebar 的 CycloneList 一致 */
function ActiveCycloneList() {
  const tx = useCatalog(CLIMATE_SECTIONS_UI, "climateSections");
  const txCat = useCatalog(DETAIL_PANEL_UI, "detailPanel");
  const { language } = useI18n();
  const cyclones = useDataStore((s) => s.cyclones);
  const setSelected = useDataStore((s) => s.setSelected);
  const flyTo = useMapStore((s) => s.flyTo);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);

  if (!cyclones.length) {
    return (
      <div style={{ marginBottom: 12 }}>
        <div className="section-label">{tx("activeCyclones")}</div>
        <div style={{ fontSize: 11, color: "var(--text-3)" }}>{tx("noCyclones")}</div>
      </div>
    );
  }
  const open = (c: (typeof cyclones)[number]) => {
    if (c.lat != null && c.lon != null) flyTo(c.lat, c.lon, 5);
    if (!activeLayerIds.has("weather-cyclones")) toggleLayer("weather-cyclones");
    setSelected({ kind: "cyclone", name: c.name });
  };
  /** 等级代码 → 译名（"C5" 与 "5" 视为同一档）；查不到保留后端 catname。 */
  const catName = (category: string, catname: string) => {
    const code = category.replace(/^C(?=\d)/, "");
    const key = CYC_CAT_ID[code];
    return key ? txCat(key) : catname;
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="section-label">{tx("globalCyclones", { n: formatNumber(cyclones.length, language) })}</div>
      {cyclones.map((c) => (
        <div key={c.id} onClick={() => open(c)} style={{
          display: "flex", alignItems: "center", gap: 8, cursor: "pointer",
          padding: "6px 0", borderBottom: "1px solid var(--border-2)",
        }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: c.color, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>
              {catName(c.category, c.catname)} · {tx("peakWind", { wind: formatNumber(c.maxwind, language) })}
            </div>
          </div>
          <span style={{ fontSize: 9, fontWeight: 700, color: "#0a0a0a", background: c.color, padding: "1px 5px", flexShrink: 0 }}>{c.category}</span>
        </div>
      ))}
    </div>
  );
}

/** 捕获历史台风模块加载/渲染失败，降级为一句话提示（文案由外层目录给出，类组件里不调 hook） */
class LoadBoundary extends Component<{ children: ReactNode; errorText: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.error("climate module load failed", err); }
  render() {
    if (this.state.failed) return <StatusLine kind="error">{this.props.errorText}</StatusLine>;
    return this.props.children;
  }
}

export default function ClimatePanel({ onGoLocalData }: { onGoLocalData: () => void }) {
  const page = useClimateStore((s) => s.page);
  const setPage = useClimateStore((s) => s.setPage);
  const tx = useCatalog(CLIMATE_SECTIONS_UI, "climateSections");
  return (
    <div className="cl-root" style={{ background: "transparent", color: "var(--text-1)" }}>
      <SolarOpenButton tab="daylight" label={tx("solarAnalysisLabel")} />
      <style>{CLIMATE_THEME_CSS}</style>
      <div role="tablist" aria-label={tx("pagesAria")} style={{ display: "flex", gap: 2, marginBottom: 10, borderBottom: "1px solid var(--border-2, #2c2c2a)" }}>
        {PAGES.map((p) => (
          <button key={p.key} type="button" role="tab" aria-selected={page === p.key} onClick={() => setPage(p.key)}
            style={{
              flex: 1, padding: "6px 0", fontSize: 12, cursor: "pointer", background: "transparent", border: 0,
              borderBottom: "2px solid " + (page === p.key ? "var(--accent, #3987e5)" : "transparent"),
              color: page === p.key ? "var(--text-1)" : "var(--text-3)", fontWeight: page === p.key ? 700 : 400,
            }}>{tx(p.labelKey)}</button>
        ))}
      </div>
      {page === "overview" && <Overview />}
      {page === "trends" && <Trends />}
      {page === "atmosphere" && <Atmosphere />}
      {page === "lightning" && (
        <LoadBoundary errorText={tx("moduleFailed")}>
          <Suspense fallback={<StatusLine kind="loading">{tx("loadingLightning")}</StatusLine>}>
            <LightningSection />
          </Suspense>
        </LoadBoundary>
      )}
      {page === "typhoon" && (
        <div>
          <ActiveCycloneList />
          <LoadBoundary errorText={tx("moduleFailed")}>
            <Suspense fallback={<StatusLine kind="loading">{tx("loadingTyphoon")}</StatusLine>}>
              <HistoricalTyphoonSection onGoLocalData={onGoLocalData} />
            </Suspense>
          </LoadBoundary>
        </div>
      )}
    </div>
  );
}
