/** 「气候」侧栏主面板：概览 / 趋势 / 大气 / 台风 四个子页。 */

import { Component, Suspense, lazy, type ReactNode } from "react";
import { useClimateStore, type ClimatePage } from "../../store/climateStore";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import SolarOpenButton from "../Space/SolarOpenButton";
import Atmosphere from "./Atmosphere";
import Overview from "./Overview";
import Trends from "./Trends";
import { CLIMATE_THEME_CSS, StatusLine } from "./charts/common";

const HistoricalTyphoonSection = lazy(() => import("./HistoricalTyphoonSection"));
const LightningSection = lazy(() => import("./LightningSection"));

const PAGES: { key: ClimatePage; label: string }[] = [
  { key: "overview", label: "概览" },
  { key: "trends", label: "趋势" },
  { key: "atmosphere", label: "大气" },
  { key: "typhoon", label: "台风" },
  { key: "lightning", label: "雷电" },
];

/** 现役台风列表：数据读取与点击行为与 Sidebar 的 CycloneList 一致 */
function ActiveCycloneList() {
  const cyclones = useDataStore((s) => s.cyclones);
  const setSelected = useDataStore((s) => s.setSelected);
  const flyTo = useMapStore((s) => s.flyTo);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);

  if (!cyclones.length) {
    return (
      <div style={{ marginBottom: 12 }}>
        <div className="section-label">现役热带气旋</div>
        <div style={{ fontSize: 11, color: "var(--text-3)" }}>当前没有现役热带气旋（或尚未开启「台风/飓风」图层加载）</div>
      </div>
    );
  }
  const open = (c: (typeof cyclones)[number]) => {
    if (c.lat != null && c.lon != null) flyTo(c.lat, c.lon, 5);
    if (!activeLayerIds.has("weather-cyclones")) toggleLayer("weather-cyclones");
    setSelected({ kind: "cyclone", name: c.name });
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="section-label">全球热带气旋 ({cyclones.length})</div>
      {cyclones.map((c) => (
        <div key={c.id} onClick={() => open(c)} style={{
          display: "flex", alignItems: "center", gap: 8, cursor: "pointer",
          padding: "6px 0", borderBottom: "1px solid var(--border-2)",
        }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: c.color, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{c.catname} · 峰值 {c.maxwind} km/h</div>
          </div>
          <span style={{ fontSize: 9, fontWeight: 700, color: "#0a0a0a", background: c.color, padding: "1px 5px", flexShrink: 0 }}>{c.category}</span>
        </div>
      ))}
    </div>
  );
}

/** 捕获历史台风模块加载/渲染失败，降级为一句话提示 */
class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.error("历史台风模块加载失败", err); }
  render() {
    if (this.state.failed) return <StatusLine kind="error">雷电/历史台风模块加载失败</StatusLine>;
    return this.props.children;
  }
}

export default function ClimatePanel({ onGoLocalData }: { onGoLocalData: () => void }) {
  const page = useClimateStore((s) => s.page);
  const setPage = useClimateStore((s) => s.setPage);
  return (
    <div className="cl-root" style={{ background: "transparent", color: "var(--text-1)" }}>
      <SolarOpenButton tab="daylight" label="日照与太阳活动分析" />
      <style>{CLIMATE_THEME_CSS}</style>
      <div role="tablist" aria-label="气候子页" style={{ display: "flex", gap: 2, marginBottom: 10, borderBottom: "1px solid var(--border-2, #2c2c2a)" }}>
        {PAGES.map((p) => (
          <button key={p.key} type="button" role="tab" aria-selected={page === p.key} onClick={() => setPage(p.key)}
            style={{
              flex: 1, padding: "6px 0", fontSize: 12, cursor: "pointer", background: "transparent", border: 0,
              borderBottom: "2px solid " + (page === p.key ? "var(--accent, #3987e5)" : "transparent"),
              color: page === p.key ? "var(--text-1)" : "var(--text-3)", fontWeight: page === p.key ? 700 : 400,
            }}>{p.label}</button>
        ))}
      </div>
      {page === "overview" && <Overview />}
      {page === "trends" && <Trends />}
      {page === "atmosphere" && <Atmosphere />}
      {page === "lightning" && (
        <LoadBoundary>
          <Suspense fallback={<StatusLine kind="loading">正在加载雷电模块…</StatusLine>}>
            <LightningSection />
          </Suspense>
        </LoadBoundary>
      )}
      {page === "typhoon" && (
        <div>
          <ActiveCycloneList />
          <LoadBoundary>
            <Suspense fallback={<StatusLine kind="loading">正在加载历史台风模块…</StatusLine>}>
              <HistoricalTyphoonSection onGoLocalData={onGoLocalData} />
            </Suspense>
          </LoadBoundary>
        </div>
      )}
    </div>
  );
}
