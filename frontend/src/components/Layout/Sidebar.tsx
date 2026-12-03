/** 左侧可折叠控制面板 */

import { useState, useRef, useEffect, useMemo, useCallback, lazy, Suspense } from "react";
import { memo } from "react";
import type { AircraftPosition } from "../../types";
import {
  Layers, Search, Map, Plane, Ship, CloudSun, RadioTower, TrendingUp, Zap,
  Shield, FlaskConical, Activity, Palette, Home, Radar, Cctv, Radiation, Rocket, Bell, KeyRound, Info, Sparkles, Database, Globe2, Leaf, Newspaper,
  Factory, Truck, type LucideIcon,
} from "lucide-react";
import LayerPanel from "../MapView/LayerPanel";
import { useMapLayers } from "../../hooks/useMapLayers";
import BroadcastPanel from "../Broadcast/BroadcastPanel";
import CctvPanel from "../Surveillance/CctvPanel";
import AppearancePanel from "../Appearance/AppearancePanel";
import ATCPanel from "../ATC/ATCPanel";
import AviationPanel from "../Aviation/AviationPanel";
import MaritimePanel from "../Maritime/MaritimePanel";
import BaseMapSwitcher from "../MapView/BaseMapSwitcher";
import SearchBox from "../common/SearchBox";
import SanctionsPanel from "./SanctionsPanel";
import ReconPanel from "../Recon/ReconPanel";
import NewsPanel from "../News/NewsPanel";
import EconomyPanel from "../Economy/EconomyPanel";
import ProductionPanel from "../Production/ProductionPanel";
import PowerPanel from "../Power/PowerPanel";
import LocalDataPanel from "../LocalData/LocalDataPanel";
import ClimatePanel from "../Climate/ClimatePanel";
import BioTabs from "../Biology/BioTabs";
import OverpassPanel from "./OverpassPanel";
import TransportPanel from "../Transport/TransportPanel";
import StatusPanel from "./StatusPanel";
import AnalysisPanel from "../Analysis/AnalysisPanel";
import SimulationPanel from "../Simulation/SimulationPanel";
import SpacePanel from "../Space/SpacePanel";
import EnterSolarSystemButton from "../Space/EnterSolarSystemButton";
import ActivityPanel from "../Activity/ActivityPanel";
import KeysPanel from "../Keys/KeysPanel";
import AgentPanel from "../Agent/AgentPanel";
import AboutModal from "./AboutModal";
import { autoCheckDue, autoCheckEnabled, selectUpdateAvailable, useUpdateStore } from "../../store/updateStore";
import BoundaryDisclaimer from "./BoundaryDisclaimer";
import FirstRunNotice from "./FirstRunNotice";
import DemoWelcome, { demoWelcomePending } from "../../demo/DemoWelcome";
import DemoIntro, { demoIntroPending } from "../../demo/DemoIntro";
import FirstRunTour from "./FirstRunTour";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { useEngineStore } from "../../store/engineStore";
import { useUIStore } from "../../store/uiStore";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import { useMacroStore } from "../../store/macroStore";
import { useAppearanceStore } from "../../store/appearanceStore";
import { formatTime, useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { SIDEBAR_UI } from "../../i18n/catalogs/sidebarChrome";
import { BasemapSummary, LayersSubTabs, readLayersView, writeLayersView, type LayersView } from "./LayersTabViews";
import { PANEL_MAX, PANEL_MIN, defaultPanelW, parseStoredPanelW, railWidth } from "../../utils/sidebarWidth";
import { toCssPx, viewportW } from "../../utils/pageZoom";
import { usePresence } from "../../hooks/usePresence";
import KeylessBasemapNotice from "../MapView/KeylessBasemapNotice";
import { DEMO_HIDDEN_TABS, DEMO_LIMITED_TABS, isDemo } from "../../demo";
import { DemoNotice } from "../../demo/DemoUi";
const MacroWorkspace = lazy(() => import("../Macro/MacroWorkspace"));

// ── 一键谷歌地球模式（三维地球 + 卫星影像 + 三维地形 + 大气星空）────────────────
// 只判断"是否配置过密钥"，不代表当前一定有效——密钥失效时点进 maptiler-satellite
// 会被 MapView.tsx 的运行时回退逻辑自动改投到 esri-satellite，此处不做实时探测。
const GE_SAT_BM = hasAnyMaptilerKey() ? "maptiler-satellite" : "esri-satellite";

const sideWrap: React.CSSProperties = { minWidth: 0, whiteSpace: "normal" };

function GoogleEarthButton() {
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const projection = useMapStore((s) => s.projection);
  const setProjection = useMapStore((s) => s.setProjection);
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const setActiveBasemap = useMapStore((s) => s.setActiveBasemap);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const setActiveLayers = useMapStore((s) => s.setActiveLayers);
  const prev = useRef<{ p: "mercator" | "globe"; b: string } | null>(null);

  const active = projection === "globe" && activeBasemapId === GE_SAT_BM && activeLayerIds.has("terrain-3d");

  const toggle = () => {
    if (!active) {
      prev.current = { p: projection, b: activeBasemapId };
      setProjection("globe");
      setActiveBasemap(GE_SAT_BM);
      const ids = new Set(activeLayerIds);
      ids.add("terrain-3d"); ids.add("terrain-hillshade");
      ids.add("env-terminator");   // 夜半球变暗 + 金色晨昏线——谷歌地球的标志性感
      setActiveLayers([...ids]);
    } else {
      const p = prev.current;
      setProjection(p?.p ?? "mercator");
      setActiveBasemap(p && p.b !== GE_SAT_BM ? p.b : "carto-dark");
      // 三维地形/晕渲保留，交由用户在图层面板自行关闭
    }
  };

  return (
    <button
      onClick={toggle}
      style={{
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        width: "100%", padding: "9px 10px", cursor: "pointer",
        border: `1px solid ${active ? "var(--live)" : "var(--accent)"}`,
        background: active
          ? "linear-gradient(180deg, rgba(40,200,120,0.22), rgba(40,200,120,0.10))"
          : "linear-gradient(180deg, rgba(40,120,200,0.20), rgba(40,120,200,0.08))",
        color: active ? "var(--live)" : "var(--accent-hi)",
        fontWeight: 700, fontSize: 12, letterSpacing: "0.04em",
        transition: "all 0.12s",
      }}
      title={c("geTitle")}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="9" ry="3.6" />
        <path d="M12 3 C7 7 7 17 12 21 C17 17 17 7 12 3 Z" />
      </svg>
      <span style={sideWrap}>{active ? c("geExit") : c("geEnter")}</span>
    </button>
  );
}

// ── 进入 Cesium 三维工作区（原型）：以当前视角交接 ───────────────────────────────
function EnterCesiumButton() {
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const enter = () => {
    const s = useMapStore.getState();
    useEngineStore.getState().setEngine("cesium", {
      lon: s.longitude, lat: s.latitude, zoom: s.zoom, bearing: s.bearing, pitch: s.pitch,
    });
  };
  return (
    <button
      onClick={enter}
      data-tour="workspace-cesium"
      title={c("cesiumTitle")}
      style={{
        marginTop: 6, width: "100%", padding: "7px 8px", cursor: "pointer", fontSize: 11,
        border: "1px dashed var(--accent)", background: "transparent", color: "var(--accent-hi)",
        letterSpacing: "0.02em", ...sideWrap,
      }}
    >{c("cesium")}</button>
  );
}

// ── 投影/视图模式切换（平面墨卡托 / 三维地球）──────────────────────────────────
function ProjectionToggle() {
  const projection = useMapStore((s) => s.projection);
  const setProjection = useMapStore((s) => s.setProjection);
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const OPTS: { id: "mercator" | "globe"; name: string; desc: string }[] = [
    { id: "mercator", name: c("projMercator"), desc: c("projMercatorDesc") },
    { id: "globe", name: c("projGlobe"), desc: c("projGlobeDesc") },
  ];
  return (
    <div style={{ display: "flex", gap: 1 }}>
      {OPTS.map((o) => {
        const active = projection === o.id;
        return (
          <button
            key={o.id}
            onClick={() => setProjection(o.id)}
            title={o.desc}
            style={{
              flex: 1, padding: "7px 8px", cursor: "pointer",
              border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
              background: active ? "var(--accent-dim)" : "transparent",
              color: active ? "var(--accent-hi)" : "var(--text-2)",
              fontWeight: active ? 700 : 400, fontSize: 11, letterSpacing: "0.02em",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
              transition: "all 0.1s", ...sideWrap,
            }}
          >
            <span style={{ ...sideWrap, textAlign: "center" }}>{o.name}</span>
            <span style={{ fontSize: 8, color: active ? "var(--accent)" : "var(--text-3)", ...sideWrap, textAlign: "center" }}>{o.desc}</span>
          </button>
        );
      })}
    </div>
  );
}

// ── 标签页定义 ─────────────────────────────────────────────────────────────────

// ── 航班面板（基于视野内实时 ADS-B 数据，不依赖需数据库的 /aircraft/stats）──────
function altColor(a: number, ground: boolean): string {
  if (ground) return "#d05030";
  if (a > 10000) return "#48a8d8";
  if (a > 5000) return "#38b888";
  if (a > 2000) return "#d8a840";
  return "#d87030";
}

/** 航班列表行。memo：aircraft 每 12s 轮询、moveend 后高频变化，行 props 不变就不重渲染。 */
const AircraftRow = memo(function AircraftRow({ a, onOpen, onGroundLabel, unitMeter, unknownLabel }: {
  a: AircraftPosition; onOpen: (a: AircraftPosition) => void; onGroundLabel: string; unitMeter: string; unknownLabel: string;
}) {
  return (
    <div onClick={() => onOpen(a)} style={{
      display: "flex", alignItems: "center", gap: 8, padding: "6px 2px", cursor: "pointer",
      borderBottom: "1px solid var(--border-2)",
    }}>
      <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: altColor(a.altitude ?? 0, !!a.on_ground) }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {a.callsign?.trim() || a.icao24.toUpperCase()}
        </div>
        <div style={{ fontSize: 9, color: "var(--text-3)", minWidth: 0, whiteSpace: "normal" }}>{a.origin_country || unknownLabel}</div>
      </div>
      <div style={{ textAlign: "right", fontFamily: "var(--font-mono)", flexShrink: 0 }}>
        <div style={{ fontSize: 10.5, color: "var(--text-2)", ...sideWrap }}>{a.on_ground ? onGroundLabel : `${Math.round(a.altitude ?? 0).toLocaleString()}${unitMeter}`}</div>
        <div style={{ fontSize: 9, color: "var(--text-3)" }}>{a.velocity != null ? `${Math.round(a.velocity * 3.6)}km/h` : "—"}</div>
      </div>
    </div>
  );
});

function AircraftPanel() {
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const aircraft = useDataStore((s) => s.aircraft);
  const truncated = useDataStore((s) => s.aircraftTruncated);
  const matched = useDataStore((s) => s.aircraftMatched);
  const setSelected = useDataStore((s) => s.setSelected);
  const flyTo = useMapStore((s) => s.flyTo);
  const zoom = useMapStore((s) => s.zoom);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const [q, setQ] = useState("");

  // 这份列表严格限定在"当前地图视野"内——移动地图后旧目标不是消失了，只是
  // 飞出了视野范围。之前 aircraft.length===0 时会把整个面板（含用户刚打的
  // 筛选词输入框）换成一段说明文字，输入框跟着一起从视觉上消失，看起来像
  // 出了故障。现在筛选框恒定可见，且明确区分"这片视野真的没有目标"与
  // "你搜的目标飞出视野了"两种情况。
  if (!activeLayerIds.has("aircraft")) {
    return (
      <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.8, paddingTop: 4, ...sideWrap }}>
        {c("acOff")}
        <div style={{ marginTop: 10 }}>
          <button onClick={() => toggleLayer("aircraft")} style={{
            padding: "6px 12px", cursor: "pointer", fontSize: 11,
            border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)",
            ...sideWrap,
          }}>{c("acEnable")}</button>
        </div>
      </div>
    );
  }

  const unknownLabel = c("unknown");

  // 统计与列表都包 useMemo：≤3000 架航空器每 12s 轮询、moveend（400ms 防抖）后
  // 变化，组件还随搜索输入重渲染——不 memo 的话每次渲染都全量 filter/map/sort。
  const { avg, max, byCountry } = useMemo(() => {
    const airborne = aircraft.filter((a) => !a.on_ground);
    const alts = airborne.map((a) => a.altitude ?? 0).filter((v) => v > 0);
    const avgAlt = alts.length ? Math.round(alts.reduce((s, v) => s + v, 0) / alts.length) : 0;
    const maxAlt = alts.length ? Math.round(Math.max(...alts)) : 0;
    const byC: Record<string, number> = {};
    for (const a of aircraft) { const country = a.origin_country || unknownLabel; byC[country] = (byC[country] || 0) + 1; }
    return { avg: avgAlt, max: maxAlt, byCountry: byC };
  }, [aircraft, unknownLabel]);

  const ql = q.trim().toLowerCase();
  const list = useMemo(() => (ql
    ? aircraft.filter((a) => (a.callsign || "").toLowerCase().includes(ql) || a.icao24.toLowerCase().includes(ql))
    : aircraft
  ).slice().sort((a, b) => (b.altitude ?? 0) - (a.altitude ?? 0)).slice(0, 200), [aircraft, ql]);

  const open = useCallback((a: AircraftPosition) => {
    if (a.latitude != null && a.longitude != null) flyTo(a.latitude, a.longitude, Math.max(zoom, 7));
    setSelected({
      kind: "aircraft",
      props: {
        icao24: a.icao24, callsign: a.callsign?.trim(), country: a.origin_country,
        altitude: a.altitude, velocity: a.velocity, heading: a.heading,
        vertical_rate: a.vertical_rate, squawk: a.squawk, on_ground: a.on_ground ? 1 : 0,
        _lat: a.latitude, _lon: a.longitude,
      },
    });
  }, [flyTo, zoom, setSelected]);
  // 行组件的文案 props：语言切换时才会变
  const onGroundLabel = c("onGround");
  const unitMeter = c("unitMeter");

  const cards: [string, string, string][] = [
    [c("inView"), aircraft.length.toLocaleString(), c("unitAircraft")],
    [c("avgAlt"), avg.toLocaleString(), c("unitMeter")],
    [c("maxAlt"), max.toLocaleString(), c("unitMeter")],
  ];

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 12 }}>
        {cards.map(([label, val, unit]) => (
          <div key={label} style={{ border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" }}>
            <div className="section-label" style={{ marginBottom: 4, ...sideWrap }}>{label}</div>
            <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
              {val}<span style={{ fontSize: 8, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>{unit}</span>
            </div>
          </div>
        ))}
      </div>

      {truncated && (
        <div style={{
          fontSize: 9, lineHeight: 1.5, color: "var(--elevated)",
          borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 10, ...sideWrap,
        }}>
          {c("acTruncated", { matched: matched?.toLocaleString() ?? c("more"), shown: aircraft.length.toLocaleString() })}
        </div>
      )}

      {aircraft.length > 0 && (
        <>
          <div className="section-label" style={sideWrap}>{c("byCountry")}</div>
          <div style={{ marginBottom: 12 }}>
            {Object.entries(byCountry).sort(([, a], [, b]) => b - a).slice(0, 8).map(([country, count]) => (
              <div key={country} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px solid var(--border-2)", fontSize: 11 }}>
                <span style={{ color: "var(--text-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{country}</span>
                <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--text-1)" }}>{count}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={sideWrap}>{c("flightList")}</span><span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{list.length}</span>
      </div>
      <input
        value={q} onChange={(e) => setQ(e.target.value)} placeholder={c("acFilter")}
        style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", margin: "6px 0 4px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}
      />
      {list.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7, padding: "8px 2px", ...sideWrap }}>
          {ql ? c("acNoMatch", { q }) : c("acEmpty")}
        </div>
      )}
      <div>
        {list.map((a) => (
          <AircraftRow key={a.icao24} a={a} onOpen={open} onGroundLabel={onGroundLabel} unitMeter={unitMeter} unknownLabel={unknownLabel} />
        ))}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6, ...sideWrap }}>
        {c("acFoot")}
      </div>
    </div>
  );
}

type Tab = "layers" | "search" | "osm" | "aircraft" | "ships" | "transport" | "weather" | "bio" | "broadcast" | "cctv" | "economy" | "production" | "macro" | "power" | "sanctions" | "recon" | "news" | "analysis" | "simulation" | "space" | "feed" | "status" | "localdata" | "keys" | "agent" | "appearance";

const TABS: { id: Tab; icon: LucideIcon }[] = [
  {
    id: "layers",
    icon: Layers,
  },
  {
    id: "search",
    icon: Search,
  },
  {
    id: "osm",
    icon: Map,
  },
  {
    id: "aircraft",
    icon: Plane,
  },
  {
    id: "ships",
    icon: Ship,
  },
  {
    id: "transport",
    icon: Truck,
  },
  {
    id: "weather",
    icon: CloudSun,
  },
  {
    id: "bio",
    icon: Leaf,
  },
  {
    id: "broadcast",
    icon: RadioTower,
  },
  {
    id: "cctv",
    icon: Cctv,
  },
  {
    id: "macro",
    icon: Globe2,
  },
  {
    id: "economy",
    icon: TrendingUp,
  },
  {
    id: "production",
    icon: Factory,
  },
  {
    id: "power",
    icon: Zap,
  },
  {
    id: "sanctions",
    icon: Shield,
  },
  {
    id: "recon",
    icon: Radar,
  },
  {
    id: "news",
    icon: Newspaper,
  },
  {
    id: "analysis",
    icon: FlaskConical,
  },
  {
    id: "simulation",
    icon: Radiation,
  },
  {
    id: "space",
    icon: Rocket,
  },
  {
    id: "feed",
    icon: Bell,
  },
  {
    id: "status",
    icon: Activity,
  },
  {
    id: "localdata",
    icon: Database,
  },
  {
    id: "keys",
    icon: KeyRound,
  },
  {
    id: "agent",
    icon: Sparkles,   // AI 统一符号（星芒），与对话、AI 简报、「问 AI」入口一致
  },
  {
    id: "appearance",
    icon: Palette,
  },
];

// ── 组件 ────────────────────────────────────────────────────────────────────


// 新风格下导航栏按用途分组（组间加分隔线）；经典风格沿用 TABS 原顺序
const RAIL_GROUPS: Tab[][] = [
  ["layers", "search", "osm"],
  ["aircraft", "ships", "transport", "weather", "bio", "space", "power", "broadcast", "cctv"],
  ["macro", "economy", "production", "sanctions"],
  ["recon", "news", "feed", "analysis", "simulation"],
  ["status", "localdata", "keys", "agent", "appearance"],
];

/** 演示版隐藏的页签（AI 对话 / MCP、本地数据下载）在图标条上不出现。 */
const VISIBLE_TABS: { id: Tab; icon: LucideIcon }[] = TABS.filter((t) => !isDemo || !DEMO_HIDDEN_TABS.has(t.id));

export default function Sidebar() {
  // 图层总表在侧栏挂载时就拉取（状态页「性能」、状态栏图层数都依赖它，不能等到打开图层标签才有）
  useMapLayers();
  const { t, language } = useI18n();
  const c = useCatalog(SIDEBAR_UI, "sidebarChrome");
  const macroOpen = useMacroStore(s => s.open);
  const [collapsed,  setCollapsed]  = useState(false);
  // 内容面板收起时先播退场动画再卸载（原先直接卸载，HUD 下外层不裁切，开合都是瞬间出现/消失）
  const panelPresence = usePresence(!collapsed);
  // 图层标签的子视图（只在战术终端 / HUD 浮层风格下出现；经典风格保持原单页布局）
  const uiStyle = useAppearanceStore((s) => s.uiStyle);
  // 图标条宽度随界面风格（新风格加宽，CSS 里的 --sidebar-w 同步改为 56px）
  const STRIP_W = railWidth(uiStyle);
  const [layersView, setLayersViewState] = useState<LayersView>(readLayersView);
  const setLayersView = (v: LayersView) => { setLayersViewState(v); writeLayersView(v); };
  const [activeTab,  setActiveTab]  = useState<Tab>("layers");
  const [aboutOpen,  setAboutOpen]  = useState(false);
  const [welcomeHold, setWelcomeHold] = useState(() => isDemo && demoWelcomePending());
  const [introHold,   setIntroHold]   = useState(() => isDemo && demoIntroPending());
  // 自动检查更新：启动后延迟几秒静默查一次（24 小时内不重复），有新版只在「关于」入口出小红点，不弹窗
  const updateAvailable = useUpdateStore(selectUpdateAvailable);
  useEffect(() => {
    if (isDemo || !autoCheckEnabled() || !autoCheckDue()) return;
    const id = window.setTimeout(() => { void useUpdateStore.getState().loadInfo().then(() => useUpdateStore.getState().runCheck()); }, 8000);
    return () => window.clearTimeout(id);
  }, []);

  // 外部组件（如地图右键「附近物种」弹窗的查看详情）请求切换到某个 Tab：
  // 一次性消费——取值后立即置回 null，并同步本地 activeTab。
  // 演示版隐藏的页签（agent / localdata）被请求时直接忽略，不让用户落到一个空白面板上。
  const externalTab = useUIStore((s) => s.sidebarTab);
  useEffect(() => {
    if (!externalTab) return;
    useUIStore.setState({ sidebarTab: null });
    if (isDemo && DEMO_HIDDEN_TABS.has(externalTab)) return;
    setActiveTab(externalTab as Tab);
    setCollapsed(false);   // 从别处跳过来（如警铃「全部新闻」）时侧栏可能是收起的
  }, [externalTab]);
  // 宽度：用户拖过才记住；没拖过（或记住的正是旧默认 252）就按当前风格的默认值。双击拖拽手柄恢复默认
  const [userPanelW, setUserPanelW] = useState<number | null>(() => parseStoredPanelW(localStorage.getItem("ggip-sidebar-w")));
  const panelW = userPanelW ?? defaultPanelW(uiStyle);
  // 发布左侧内容面板占用的宽度（收起时为 0；HUD 下含面板与图标条之间的间距），新风格的图例据此让开面板
  useEffect(() => {
    document.documentElement.style.setProperty("--left-panel-w", collapsed ? "0px" : `calc(${panelW}px + var(--ui-gap, 0px))`);
  }, [collapsed, panelW]);
  useEffect(() => () => { document.documentElement.style.removeProperty("--left-panel-w"); }, []);
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    if (userPanelW != null) localStorage.setItem("ggip-sidebar-w", String(userPanelW));
    else localStorage.removeItem("ggip-sidebar-w");
  }, [userPanelW]);

  // 拖拽面板右边缘横向拉伸（不含图标条）
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    const sx = e.clientX, ow = panelW;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    const move = (ev: MouseEvent) => {
      const maxW = Math.min(PANEL_MAX, viewportW() - STRIP_W - 120);
      setUserPanelW(Math.max(PANEL_MIN, Math.min(maxW, ow + toCssPx(ev.clientX - sx))));
    };
    const up = () => {
      setResizing(false);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  // 精确选择器：整库订阅会让侧栏在 dataStore 任意字段变化时（船舶/航班每次轮询、
  // 卫星每 1.2s 推算）全树重渲染，是面板抖动/闪烁的推手之一
  const shipStats = useDataStore((s) => s.shipStats);
  const ships = useDataStore((s) => s.ships);
  const shipsTruncated = useDataStore((s) => s.shipsTruncated);
  const shipsMatched = useDataStore((s) => s.shipsMatched);
  const setView = useUIStore((s) => s.setView);
  const showScaleBar = useMapStore((s) => s.showScaleBar);
  const setShowScaleBar = useMapStore((s) => s.setShowScaleBar);
  const maxZoomExtended = useMapStore((s) => s.maxZoomExtended);
  const setMaxZoomExtended = useMapStore((s) => s.setMaxZoomExtended);

  const handleTabClick = (id: Tab) => {
    if (id === "macro") { const macro = useMacroStore.getState(); macro.setCountry("WLD"); macro.setPage("overview"); macro.setOpen(true); setActiveTab(id); setCollapsed(true); return; }
    if (collapsed) { setCollapsed(false); setActiveTab(id); }
    else if (activeTab === id) setCollapsed(true);
    else setActiveTab(id);
  };

  // 图层标签里的几块设置：经典风格按原顺序排在图层列表后；新风格放进「底图与视图」子标签
  const googleEarthBlock = (
    <div style={{ marginBottom: 14 }}>
      <GoogleEarthButton />
    </div>
  );
  const viewModeBlock = (
    <div style={{ marginTop: 16 }}>
      <div className="section-label" style={sideWrap}>{c("viewMode")}</div>
      <ProjectionToggle />
      <EnterCesiumButton />
      <div data-tour="workspace-solar"><EnterSolarSystemButton /></div>
    </div>
  );
  const basemapBlock = (
    <div style={{ marginTop: 16 }}>
      <div className="section-label" style={sideWrap}>{c("basemap")}</div>
      <BaseMapSwitcher />
    </div>
  );
  const displayBlock = (
    <div style={{ marginTop: 16 }}>
      <div className="section-label" style={sideWrap}>{c("display")}</div>
      <label style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        cursor: "pointer", gap: 10, padding: "6px 0",
      }}>
        <div style={sideWrap}>
          <div style={{ fontSize: 12, color: "var(--text-1)", ...sideWrap }}>{c("scale")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1, ...sideWrap }}>{c("scaleHint")}</div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input type="checkbox" checked={showScaleBar} onChange={() => setShowScaleBar(!showScaleBar)} />
          <span className="toggle-slider" />
        </div>
      </label>
      <label style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        cursor: "pointer", gap: 10, padding: "6px 0",
      }}>
        <div style={sideWrap}>
          <div style={{ fontSize: 12, color: "var(--text-1)", ...sideWrap }}>{c("maxZoom")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1, ...sideWrap }}>
            {c("maxZoomHint")}
          </div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input type="checkbox" checked={maxZoomExtended} onChange={() => setMaxZoomExtended(!maxZoomExtended)} />
          <span className="toggle-slider" />
        </div>
      </label>
    </div>
  );

  const renderTab = (tab: (typeof TABS)[number]) => (
    <button
      key={tab.id}
      title={t(`sidebar.tabs.${tab.id}`)}
      className="ggip-rail-btn"
      data-tab-id={tab.id}
      data-active={(tab.id === "macro" ? macroOpen : !collapsed && activeTab === tab.id) || undefined}
      onClick={() => handleTabClick(tab.id)}
      style={tabBtnStyle(tab.id === "macro" ? macroOpen : !collapsed && activeTab === tab.id)}
    >
      <tab.icon size={15} strokeWidth={1.5} absoluteStrokeWidth />
      <span style={{ fontSize: 8, letterSpacing: "0.04em", lineHeight: 1.15, textAlign: "center", maxWidth: "100%", overflowWrap: "anywhere", ...sideWrap }}>{t(`sidebar.tabs.${tab.id}`)}</span>
    </button>
  );

  const sidebarStyle: React.CSSProperties = {
    position: "absolute",
    top: "var(--header-h)",
    left: 0,
    bottom: "var(--status-h)",
    zIndex: 15,
    width: collapsed ? STRIP_W : STRIP_W + panelW,
    display: "flex",
    transition: resizing ? "none" : "width 0.18s ease",
    overflow: "hidden",
  };

  const tabBtnStyle = (active: boolean): React.CSSProperties => ({
    width: STRIP_W,
    height: "auto",
    minHeight: 44,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    border: "none",
    borderLeft: `2px solid ${active && !collapsed ? "var(--accent)" : "transparent"}`,
    borderBottom: "1px solid var(--border-2)",
    background: active && !collapsed ? "var(--bg-active)" : "transparent",
    cursor: "pointer",
    color: active && !collapsed ? "var(--accent-hi)" : "var(--text-3)",
    transition: "all 0.12s",
    padding: "3px 1px",
  });

  return (
    <div className="ggip-sidebar" style={sidebarStyle}>
      {/* 图标条 */}
      <div className="ggip-rail" style={{
        width: STRIP_W,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        // 实色 + 无 backdrop-filter：Firefox/WebRender 对「blur 叠加持续重绘的
        // WebGL 画布」存在闪烁类渲染缺陷，侧栏逐帧重采样毛玻璃会出现上下明暗
        // 抖动（--bg-1 本就 96% 不透明，改实色视觉上几乎无差）
        background: "var(--panel-bg)",
        borderRight: "1px solid var(--border)",
      }}>
        {uiStyle === "classic"
          ? VISIBLE_TABS.map(renderTab)
          : RAIL_GROUPS.map((ids, gi) => (
            <div key={gi} className="ggip-rail-group" style={{ display: "flex", flexDirection: "column" }}>
              {ids.map((id) => VISIBLE_TABS.find((t) => t.id === id)).filter((t): t is (typeof TABS)[number] => !!t).map(renderTab)}
            </div>
          ))}

        <div style={{ flex: 1 }} />

        {/* 关于 */}
        <button
          onClick={() => setAboutOpen(true)}
          title={t("sidebar.about")}
          style={{
            width: "100%", minHeight: 40, height: "auto", padding: "4px 1px", border: "none", background: "transparent", cursor: "pointer",
            color: "var(--text-3)", borderTop: "1px solid var(--border)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = "var(--accent-hi)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-3)"; }}
        >
          <span style={{ position: "relative", display: "inline-flex" }}>
            <Info size={14} strokeWidth={1.5} absoluteStrokeWidth />
            {updateAvailable && <span aria-hidden style={{ position: "absolute", top: -2, right: -4, width: 6, height: 6, borderRadius: "50%", background: "var(--red, #e5484d)" }} />}
          </span>
          <span style={{ fontSize: 8, letterSpacing: "0.04em", lineHeight: 1.15, textAlign: "center", maxWidth: "100%", ...sideWrap }}>{t("sidebar.about")}</span>
        </button>

        {/* 返回登录页 */}
        <button
          onClick={() => setView("landing")}
          title={t("sidebar.home")}
          style={{
            width: "100%", minHeight: 40, height: "auto", padding: "4px 1px", border: "none", background: "transparent", cursor: "pointer",
            color: "var(--text-3)", borderTop: "1px solid var(--border)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = "var(--accent-hi)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-3)"; }}
        >
          <Home size={14} strokeWidth={1.5} absoluteStrokeWidth />
          <span style={{ fontSize: 8, letterSpacing: "0.04em", lineHeight: 1.15, textAlign: "center", maxWidth: "100%", ...sideWrap }}>{t("sidebar.home")}</span>
        </button>

        {/* 折叠按钮 */}
        <button
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? t("sidebar.expandPanel") : t("sidebar.collapsePanel")}
          style={{
            width: "100%", height: 36, border: "none",
            background: "transparent", cursor: "pointer",
            color: "var(--text-3)",
            borderTop: "1px solid var(--border)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none"
            stroke="currentColor" strokeWidth="1.4" strokeLinecap="square">
            {collapsed
              ? <path d="M2,2 L8,5 L2,8" />
              : <path d="M8,2 L2,5 L8,8" />
            }
          </svg>
        </button>
      </div>

      {/* 内容面板 */}
      {panelPresence.mounted && (
        <div className="ggip-side-panel" data-closing={panelPresence.closing || undefined}
          onAnimationEnd={panelPresence.onAnimationEnd} style={{
          width: panelW,
          flexShrink: 0,
          position: "relative",
          display: "flex",
          flexDirection: "column",
          background: "var(--panel-bg)",
          borderRight: "1px solid var(--border)",
          overflow: "hidden",
        }}>
          {/* 面板标题 */}
          <div className="ggip-side-title" style={{
            padding: "8px 14px 7px",
            borderBottom: "1px solid var(--border)",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}>
            <span style={{
              fontSize: 10,
              fontWeight: 700,
              color: "var(--text-2)",
              letterSpacing: "0.10em",
              textTransform: "uppercase",
            }}>
              {TABS.find((tab) => tab.id === activeTab) ? t(`sidebar.tabs.${activeTab}`) : ""}
            </span>
          </div>

          {/*
           * 内容区。scrollbar-gutter: stable——内容高度在临界值附近时，滚动条的
           * 出现/消失会改变可用宽度引发回流跳动（Firefox 上尤为明显），固定预留槽位。
           */}
          {/* 智能体页签自己管理滚动（只有消息列表滚动、输入框固定在底部），外层不滚，否则会出现两条滚动条 */}
          <div style={activeTab === "agent"
            ? { flex: 1, minHeight: 0, overflow: "hidden", padding: "12px 14px", display: "flex", flexDirection: "column" }
            : { flex: 1, overflowY: "auto", padding: "12px 14px", scrollbarGutter: "stable" }}>

          {/* 演示模式：受限页签顶部的提示条（快照里没有的查询/推演要完整版） */}
          {isDemo && DEMO_LIMITED_TABS.has(activeTab) && <DemoNotice />}

            {activeTab === "layers" && uiStyle === "classic" && (
              <>
                {googleEarthBlock}
                <LayerPanel />
                {viewModeBlock}
                {basemapBlock}
                {displayBlock}
              </>
            )}
            {activeTab === "layers" && uiStyle !== "classic" && (
              <>
                <LayersSubTabs value={layersView} onChange={setLayersView} />
                {layersView === "layers" ? (
                  <>
                    {googleEarthBlock}
                    {/* 其他工作区入口（与「底图与视图」页的同一组按钮），按钮自带 marginTop 6，这里抵掉首个 */}
                    <div style={{ marginTop: -6, marginBottom: 14 }}>
                      <EnterCesiumButton />
                      <div data-tour="workspace-solar"><EnterSolarSystemButton /></div>
                    </div>
                    <BasemapSummary onOpen={() => setLayersView("base")} />
                    <KeylessBasemapNotice compact />
                    <LayerPanel />
                  </>
                ) : (
                  <div style={{ marginTop: -4 }}>
                    {viewModeBlock}
                    <div style={{ marginTop: 16 }}>
                      <div className="section-label" style={sideWrap}>{c("quickMode")}</div>
                      <GoogleEarthButton />
                    </div>
                    {basemapBlock}
                    {displayBlock}
                  </div>
                )}
              </>
            )}

            {activeTab === "search" && <SearchBox />}

            {activeTab === "osm" && <OverpassPanel />}

            {activeTab === "aircraft" && <AviationPanel live={<><AircraftPanel /><ATCPanel /></>} />}

            {activeTab === "ships" && (
              <MaritimePanel live={
                <div style={{ fontSize: 12 }}>
                {shipStats ? (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 14 }}>
                      <div style={{ border: "1px solid var(--border)", padding: "8px 10px", background: "var(--bg-2)" }}>
                        <div className="section-label" style={{ marginBottom: 4, ...sideWrap }}>{c("shipsOnline")}</div>
                        <div style={{ fontFamily: "var(--font-mono)", fontSize: 16, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
                          {shipStats.total.toLocaleString()}<span style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>{c("unitShip")}</span>
                        </div>
                      </div>
                      <div style={{ border: "1px solid var(--border)", padding: "8px 10px", background: "var(--bg-2)" }}>
                        <div className="section-label" style={{ marginBottom: 4, ...sideWrap }}>{c("aisLink")}</div>
                        <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: shipStats.connected ? "var(--live)" : "var(--red)", lineHeight: 1.1, ...sideWrap }}>
                          {shipStats.connected ? c("aisOn") : c("aisOff")}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: shipsTruncated ? 4 : 12, ...sideWrap }}>
                      {c("shipsLoaded", { n: ships.length.toLocaleString() })}
                    </div>
                    {shipsTruncated && (
                      <div style={{
                        fontSize: 9, lineHeight: 1.5, color: "var(--elevated)",
                        borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 12, ...sideWrap,
                      }}>
                        {c("shipsTruncated", { matched: shipsMatched?.toLocaleString() ?? c("more"), shown: ships.length.toLocaleString() })}
                      </div>
                    )}

                    <div className="section-label" style={sideWrap}>{c("byType")}</div>
                    {Object.entries(shipStats.by_type)
                      .sort(([, a], [, b]) => (b as number) - (a as number))
                      .map(([type, count]) => (
                        <div key={type} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: "1px solid var(--border-2)", fontSize: 11 }}>
                          <span style={{ color: "var(--text-2)" }}>{type}</span>
                          <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--text-1)" }}>{String(count)}</span>
                        </div>
                      ))}
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, textAlign: "right" }}>
                      {formatTime(shipStats.updated_at * 1000, language)}
                    </div>
                  </>
                ) : (
                  <div style={{ color: "var(--text-3)", fontSize: 11, paddingTop: 4, ...sideWrap }}>{c("shipsNeedLayer")}</div>
                )}
              </div>
              } />
            )}

            {activeTab === "transport" && <TransportPanel />}

            {activeTab === "weather" && <ClimatePanel onGoLocalData={() => setActiveTab("localdata")} />}
            {activeTab === "bio" && <BioTabs />}
            {activeTab === "broadcast" && <BroadcastPanel />}

            {activeTab === "cctv" && <CctvPanel />}

            {activeTab === "economy" && <EconomyPanel onOpenKeys={() => { setActiveTab("keys"); setCollapsed(false); }} />}

            {activeTab === "power" && <PowerPanel />}

            {activeTab === "localdata" && <LocalDataPanel onGoKeys={() => setActiveTab("keys")} />}

            {activeTab === "sanctions" && <SanctionsPanel />}
            {activeTab === "recon" && <ReconPanel />}

            {activeTab === "news" && <NewsPanel />}

            {activeTab === "analysis" && <AnalysisPanel />}
            {activeTab === "production" && <ProductionPanel onNavigate={destination => { setActiveTab(destination); setCollapsed(false); }} />}

            {activeTab === "simulation" && <SimulationPanel />}

            {activeTab === "space" && <SpacePanel />}

            {activeTab === "feed" && <ActivityPanel />}

            {activeTab === "status" && <StatusPanel />}

            {activeTab === "keys" && <KeysPanel />}

            {activeTab === "agent" && <AgentPanel />}

            {activeTab === "appearance" && <AppearancePanel />}
          </div>

          {/* 右边缘拖拽手柄（横向拉伸面板宽度） */}
          <div
            onMouseDown={startResize}
            onDoubleClick={() => setUserPanelW(null)}
            title={c("resizeTitle")}
            style={{
              position: "absolute", top: 0, right: 0, bottom: 0, width: 6,
              cursor: "ew-resize", zIndex: 5,
              background: resizing ? "var(--accent)" : "transparent",
              transition: "background 0.12s",
            }}
            onMouseEnter={(e) => { if (!resizing) e.currentTarget.style.background = "var(--border-strong, var(--border))"; }}
            onMouseLeave={(e) => { if (!resizing) e.currentTarget.style.background = "transparent"; }}
          />
        </div>
      )}

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <BoundaryDisclaimer />
      {isDemo && <DemoWelcome onDone={() => setWelcomeHold(false)} />}
      {isDemo && <DemoIntro hold={welcomeHold} onDone={() => setIntroHold(false)} />}
      <FirstRunNotice hold={welcomeHold || introHold} />
      {!(welcomeHold || introHold) && <FirstRunTour />}
      {macroOpen && <Suspense fallback={<div role="status" style={{ position: "fixed", left: "calc(35 * var(--zvw))", top: "calc(30 * var(--zvh))", padding: 24, background: "var(--bg-1)", border: "1px solid var(--border)", zIndex: 850, ...sideWrap }}>{c("macroLoading")}</div>}>
        <MacroWorkspace onNavigate={tab => { useMacroStore.getState().setOpen(false); setActiveTab(tab); setCollapsed(false); }} />
      </Suspense>}
    </div>
  );
}
