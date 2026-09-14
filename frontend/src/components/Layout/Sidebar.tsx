/** 左侧可折叠控制面板 */

import { useState, useRef, useEffect } from "react";
import {
  Layers, Search, Map, Plane, Ship, CloudSun, RadioTower, TrendingUp, Zap,
  Shield, FlaskConical, Activity, Palette, Home, Radar, Cctv, Radiation, Rocket, Bell, KeyRound, Info, Bot,
  type LucideIcon,
} from "lucide-react";
import LayerPanel from "../MapView/LayerPanel";
import BroadcastPanel from "../Broadcast/BroadcastPanel";
import CctvPanel from "../Surveillance/CctvPanel";
import AppearancePanel from "../Appearance/AppearancePanel";
import ATCPanel from "../ATC/ATCPanel";
import BaseMapSwitcher from "../MapView/BaseMapSwitcher";
import SearchBox from "../common/SearchBox";
import SanctionsPanel from "./SanctionsPanel";
import ReconPanel from "../Recon/ReconPanel";
import EconomyPanel from "../Economy/EconomyPanel";
import PowerPanel from "../Power/PowerPanel";
import OverpassPanel from "./OverpassPanel";
import StatusPanel from "./StatusPanel";
import AnalysisPanel from "../Analysis/AnalysisPanel";
import SimulationPanel from "../Simulation/SimulationPanel";
import SpacePanel from "../Space/SpacePanel";
import ActivityPanel from "../Activity/ActivityPanel";
import KeysPanel from "../Keys/KeysPanel";
import AgentPanel from "../Agent/AgentPanel";
import AboutModal from "./AboutModal";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { useUIStore } from "../../store/uiStore";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import type { CurrentWeather } from "../../types";

// ── 一键谷歌地球模式（三维地球 + 卫星影像 + 三维地形 + 大气星空）────────────────
// 只判断"是否配置过密钥"，不代表当前一定有效——密钥失效时点进 maptiler-satellite
// 会被 MapView.tsx 的运行时回退逻辑自动改投到 esri-satellite，此处不做实时探测。
const GE_SAT_BM = hasAnyMaptilerKey() ? "maptiler-satellite" : "esri-satellite";

function GoogleEarthButton() {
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
      title="一键切换：三维地球 + 卫星影像 + 三维地形 + 大气/星空/晨昏线"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="9" ry="3.6" />
        <path d="M12 3 C7 7 7 17 12 21 C17 17 17 7 12 3 Z" />
      </svg>
      <span>{active ? "退出谷歌地球模式" : "谷歌地球模式"}</span>
    </button>
  );
}

// ── 投影/视图模式切换（平面墨卡托 / 三维地球）──────────────────────────────────
function ProjectionToggle() {
  const projection = useMapStore((s) => s.projection);
  const setProjection = useMapStore((s) => s.setProjection);
  const OPTS: { id: "mercator" | "globe"; name: string; desc: string }[] = [
    { id: "mercator", name: "平面地图", desc: "墨卡托投影" },
    { id: "globe", name: "三维地球", desc: "球体 + 大气层" },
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
              transition: "all 0.1s",
            }}
          >
            <span>{o.name}</span>
            <span style={{ fontSize: 8, color: active ? "var(--accent)" : "var(--text-3)" }}>{o.desc}</span>
          </button>
        );
      })}
    </div>
  );
}

// ── 全球热带气旋列表（气象子菜单顶部）─────────────────────────────────────────
function CycloneList() {
  const cyclones = useDataStore((s) => s.cyclones);
  const setSelected = useDataStore((s) => s.setSelected);
  const flyTo = useMapStore((s) => s.flyTo);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);

  if (!cyclones.length) return null;

  const open = (c: typeof cyclones[number]) => {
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
          <span style={{
            fontSize: 9, fontWeight: 700, color: "#0a0a0a", background: c.color,
            padding: "1px 5px", flexShrink: 0,
          }}>{c.category}</span>
        </div>
      ))}
    </div>
  );
}

// ── 气象数据辅助 ─────────────────────────────────────────────────────────────

const WX_CODE_ZH: Record<number, string> = {
  0:"晴",1:"晴间多云",2:"多云",3:"阴天",
  45:"大雾",48:"雨凇雾",
  51:"毛毛雨",53:"小毛毛雨",55:"强毛毛雨",
  61:"小雨",63:"中雨",65:"大雨",
  71:"小雪",73:"中雪",75:"大雪",
  80:"阵雨",81:"中阵雨",82:"强阵雨",
  95:"雷暴",96:"雷暴冰雹",99:"强雷暴冰雹",
};

function windDir(deg: number): string {
  return ["北","东北","东","东南","南","西南","西","西北"][Math.round(deg / 45) % 8];
}

// ── 气象面板行组件 ─────────────────────────────────────────────────────────────

function DataRow({ label, value, unit }: { label: string; value: string | number | null; unit?: string }) {
  return (
    <div style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "baseline",
      padding: "5px 0",
      borderBottom: "1px solid var(--border-2)",
      gap: 12,
    }}>
      <span style={{
        fontSize: 10,
        color: "var(--text-2)",
        letterSpacing: "0.03em",
        flexShrink: 0,
      }}>
        {label}
      </span>
      <span style={{
        fontFamily: '"JetBrains Mono", "Cascadia Code", monospace',
        fontSize: 11,
        fontWeight: 700,
        color: "var(--text-1)",
        textAlign: "right",
      }}>
        {value != null ? value : "—"}
        {unit && value != null && (
          <span style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>{unit}</span>
        )}
      </span>
    </div>
  );
}

// ── 气象面板 ───────────────────────────────────────────────────────────────────

function WeatherPanel({ w }: { w: CurrentWeather | null }) {
  if (!w) return (
    <div style={{ color: "var(--text-3)", fontSize: 11, padding: "12px 0", lineHeight: 1.8 }}>
      点击地图空白处打开位置检查器，选择"查看该点气象"即可显示详细数据。
    </div>
  );

  const code  = w.weather_code ?? 0;
  const cond  = WX_CODE_ZH[code] ?? "未知";
  const temp  = w.temperature_2m    != null ? Math.round(w.temperature_2m) : null;
  const feels = w.apparent_temperature != null ? Math.round(w.apparent_temperature) : null;
  const wind  = w.wind_speed_10m    != null ? Math.round(w.wind_speed_10m) : null;
  const dir   = w.wind_direction_10m != null ? windDir(w.wind_direction_10m) : "";
  const gusts = w.wind_gusts_10m    != null ? Math.round(w.wind_gusts_10m) : null;
  const pres  = w.pressure_msl       != null ? Math.round(w.pressure_msl) : null;
  const location = w.city_name ?? `${w.latitude.toFixed(2)}°, ${w.longitude.toFixed(2)}°`;

  return (
    <div>
      {/* 主温度显示 */}
      <div style={{
        padding: "12px 0 14px",
        borderBottom: "1px solid var(--border)",
        marginBottom: 10,
      }}>
        <div style={{ fontSize: 9, letterSpacing: "0.08em", color: "var(--text-3)", marginBottom: 4 }}>
          {location.toUpperCase()}
        </div>
        <div style={{
          fontSize: 32,
          fontWeight: 700,
          color: "var(--accent-hi)",
          letterSpacing: "-0.02em",
          fontFamily: '"JetBrains Mono", monospace',
          lineHeight: 1,
          marginBottom: 4,
        }}>
          {temp != null ? `${temp >= 0 ? "+" : ""}${temp}` : "—"}
          <span style={{ fontSize: 14, color: "var(--text-2)", fontWeight: 400 }}> °C</span>
        </div>
        <div style={{ fontSize: 11, color: "var(--text-2)" }}>{cond}</div>
      </div>

      <DataRow label="体感温度" value={feels != null ? `${feels >= 0 ? "+" : ""}${feels}` : null} unit="°C" />
      <DataRow label="相对湿度" value={w.relative_humidity_2m} unit="%" />
      <DataRow label="风速 / 方向" value={wind != null ? `${wind} ${dir}` : null} unit="km/h" />
      <DataRow label="阵风" value={gusts} unit="km/h" />
      <DataRow label="海平面气压" value={pres} unit="hPa" />
      <DataRow label="云量" value={w.cloud_cover} unit="%" />
      <DataRow label="降水量" value={w.precipitation != null ? w.precipitation.toFixed(1) : null} unit="mm" />
      {w.rain   != null && w.rain   > 0 && <DataRow label="雨量"   value={w.rain.toFixed(1)}   unit="mm" />}
      {w.snowfall != null && w.snowfall > 0 && <DataRow label="积雪" value={w.snowfall.toFixed(1)} unit="cm" />}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, textAlign: "right", letterSpacing: "0.04em" }}>
        {w.source} · {new Date(w.observation_time).toLocaleTimeString("zh-CN", { hour12: false })}
      </div>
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

function AircraftPanel() {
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
      <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.8, paddingTop: 4 }}>
        航班图层未开启。
        <div style={{ marginTop: 10 }}>
          <button onClick={() => toggleLayer("aircraft")} style={{
            padding: "6px 12px", cursor: "pointer", fontSize: 11,
            border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)",
          }}>启用航班图层</button>
        </div>
      </div>
    );
  }

  const airborne = aircraft.filter((a) => !a.on_ground);
  const alts = airborne.map((a) => a.altitude ?? 0).filter((v) => v > 0);
  const avg = alts.length ? Math.round(alts.reduce((s, v) => s + v, 0) / alts.length) : 0;
  const max = alts.length ? Math.round(Math.max(...alts)) : 0;
  const byCountry: Record<string, number> = {};
  for (const a of aircraft) { const c = a.origin_country || "未知"; byCountry[c] = (byCountry[c] || 0) + 1; }

  const ql = q.trim().toLowerCase();
  const list = (ql
    ? aircraft.filter((a) => (a.callsign || "").toLowerCase().includes(ql) || a.icao24.toLowerCase().includes(ql))
    : aircraft
  ).slice().sort((a, b) => (b.altitude ?? 0) - (a.altitude ?? 0)).slice(0, 200);

  const open = (a: typeof aircraft[number]) => {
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
  };

  const cards: [string, string, string][] = [
    ["视野内航班", aircraft.length.toLocaleString(), "架"],
    ["平均高度", avg.toLocaleString(), "m"],
    ["最高高度", max.toLocaleString(), "m"],
  ];

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 12 }}>
        {cards.map(([label, val, unit]) => (
          <div key={label} style={{ border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" }}>
            <div className="section-label" style={{ marginBottom: 4 }}>{label}</div>
            <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
              {val}<span style={{ fontSize: 8, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>{unit}</span>
            </div>
          </div>
        ))}
      </div>

      {truncated && (
        <div style={{
          fontSize: 9, lineHeight: 1.5, color: "var(--elevated)",
          borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 10,
        }}>
          当前视野密度过高，已达显示上限——实际约 {matched?.toLocaleString() ?? "更多"} 架，
          仅加载前 {aircraft.length.toLocaleString()} 架，非完整目标集合。
        </div>
      )}

      {aircraft.length > 0 && (
        <>
          <div className="section-label">按注册国分布</div>
          <div style={{ marginBottom: 12 }}>
            {Object.entries(byCountry).sort(([, a], [, b]) => b - a).slice(0, 8).map(([country, count]) => (
              <div key={country} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px solid var(--border-2)", fontSize: 11 }}>
                <span style={{ color: "var(--text-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{country}</span>
                <span style={{ fontFamily: "monospace", fontWeight: 700, color: "var(--text-1)" }}>{count}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>航班列表 · 当前视野</span><span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{list.length}</span>
      </div>
      <input
        value={q} onChange={(e) => setQ(e.target.value)} placeholder="按呼号 / ICAO24 过滤…"
        style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", margin: "6px 0 4px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}
      />
      {list.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7, padding: "8px 2px" }}>
          {ql
            ? `未找到匹配「${q}」的目标——可能已飞出当前视野，或已降落/信号丢失。清空筛选词可查看视野内全部目标。`
            : "当前视野内暂无航班数据。请移动/放大到有航班的区域。"}
        </div>
      )}
      <div>
        {list.map((a) => (
          <div key={a.icao24} onClick={() => open(a)} style={{
            display: "flex", alignItems: "center", gap: 8, padding: "6px 2px", cursor: "pointer",
            borderBottom: "1px solid var(--border-2)",
          }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: altColor(a.altitude ?? 0, !!a.on_ground) }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {a.callsign?.trim() || a.icao24.toUpperCase()}
              </div>
              <div style={{ fontSize: 9, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.origin_country || "未知"}</div>
            </div>
            <div style={{ textAlign: "right", fontFamily: "var(--font-mono)", flexShrink: 0 }}>
              <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>{a.on_ground ? "地面" : `${Math.round(a.altitude ?? 0).toLocaleString()}m`}</div>
              <div style={{ fontSize: 9, color: "var(--text-3)" }}>{a.velocity != null ? `${Math.round(a.velocity * 3.6)}km/h` : "—"}</div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        数据为当前地图视野内实时 ADS-B（adsb.lol）。点击任一航班可飞至并查看详情。
      </div>
    </div>
  );
}

type Tab = "layers" | "search" | "osm" | "aircraft" | "ships" | "weather" | "broadcast" | "cctv" | "economy" | "power" | "sanctions" | "recon" | "analysis" | "simulation" | "space" | "feed" | "status" | "keys" | "agent" | "appearance";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  {
    id: "layers", label: "图层",
    icon: Layers,
  },
  {
    id: "search", label: "搜索",
    icon: Search,
  },
  {
    id: "osm", label: "OSM",
    icon: Map,
  },
  {
    id: "aircraft", label: "航班",
    icon: Plane,
  },
  {
    id: "ships", label: "船舶",
    icon: Ship,
  },
  {
    id: "weather", label: "气象",
    icon: CloudSun,
  },
  {
    id: "broadcast", label: "广电",
    icon: RadioTower,
  },
  {
    id: "cctv", label: "监控",
    icon: Cctv,
  },
  {
    id: "economy", label: "经济",
    icon: TrendingUp,
  },
  {
    id: "power", label: "电力",
    icon: Zap,
  },
  {
    id: "sanctions", label: "制裁",
    icon: Shield,
  },
  {
    id: "recon", label: "情报",
    icon: Radar,
  },
  {
    id: "analysis", label: "分析",
    icon: FlaskConical,
  },
  {
    id: "simulation", label: "模拟",
    icon: Radiation,
  },
  {
    id: "space", label: "航天",
    icon: Rocket,
  },
  {
    id: "feed", label: "动态",
    icon: Bell,
  },
  {
    id: "status", label: "状态",
    icon: Activity,
  },
  {
    id: "keys", label: "密钥",
    icon: KeyRound,
  },
  {
    id: "agent", label: "智能体",
    icon: Bot,
  },
  {
    id: "appearance", label: "外观",
    icon: Palette,
  },
];

// ── 组件 ────────────────────────────────────────────────────────────────────

const PANEL_W = 252;
const PANEL_MIN = 220;
const PANEL_MAX = 680;
const STRIP_W = 44;

export default function Sidebar() {
  const [collapsed,  setCollapsed]  = useState(false);
  const [activeTab,  setActiveTab]  = useState<Tab>("layers");
  const [aboutOpen,  setAboutOpen]  = useState(false);
  const [panelW, setPanelW] = useState<number>(() => {
    const v = Number(localStorage.getItem("ggip-sidebar-w"));
    return v >= PANEL_MIN && v <= PANEL_MAX ? v : PANEL_W;
  });
  const [resizing, setResizing] = useState(false);
  useEffect(() => { localStorage.setItem("ggip-sidebar-w", String(panelW)); }, [panelW]);

  // 拖拽面板右边缘横向拉伸（不含图标条）
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    const sx = e.clientX, ow = panelW;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    const move = (ev: MouseEvent) => {
      const maxW = Math.min(PANEL_MAX, window.innerWidth - STRIP_W - 120);
      setPanelW(Math.max(PANEL_MIN, Math.min(maxW, ow + ev.clientX - sx)));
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
  const currentWeather = useDataStore((s) => s.currentWeather);
  const ships = useDataStore((s) => s.ships);
  const shipsTruncated = useDataStore((s) => s.shipsTruncated);
  const shipsMatched = useDataStore((s) => s.shipsMatched);
  const setView = useUIStore((s) => s.setView);
  const showScaleBar = useMapStore((s) => s.showScaleBar);
  const setShowScaleBar = useMapStore((s) => s.setShowScaleBar);
  const maxZoomExtended = useMapStore((s) => s.maxZoomExtended);
  const setMaxZoomExtended = useMapStore((s) => s.setMaxZoomExtended);

  const handleTabClick = (id: Tab) => {
    if (collapsed) { setCollapsed(false); setActiveTab(id); }
    else if (activeTab === id) setCollapsed(true);
    else setActiveTab(id);
  };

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
    height: 44,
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
    padding: 0,
  });

  return (
    <div style={sidebarStyle}>
      {/* 图标条 */}
      <div style={{
        width: STRIP_W,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        // 实色 + 无 backdrop-filter：Firefox/WebRender 对「blur 叠加持续重绘的
        // WebGL 画布」存在闪烁类渲染缺陷，侧栏逐帧重采样毛玻璃会出现上下明暗
        // 抖动（--bg-1 本就 96% 不透明，改实色视觉上几乎无差）
        background: "#0c0c0c",
        borderRight: "1px solid var(--border)",
      }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            title={tab.label}
            onClick={() => handleTabClick(tab.id)}
            style={tabBtnStyle(!collapsed && activeTab === tab.id)}
          >
            <tab.icon size={15} strokeWidth={1.5} absoluteStrokeWidth />
            <span style={{ fontSize: 8, letterSpacing: "0.04em" }}>{tab.label}</span>
          </button>
        ))}

        <div style={{ flex: 1 }} />

        {/* 关于 */}
        <button
          onClick={() => setAboutOpen(true)}
          title="关于本项目"
          style={{
            width: "100%", height: 40, border: "none", background: "transparent", cursor: "pointer",
            color: "var(--text-3)", borderTop: "1px solid var(--border)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = "var(--accent-hi)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-3)"; }}
        >
          <Info size={14} strokeWidth={1.5} absoluteStrokeWidth />
          <span style={{ fontSize: 8, letterSpacing: "0.04em" }}>关于</span>
        </button>

        {/* 返回登录页 */}
        <button
          onClick={() => setView("landing")}
          title="返回登录页"
          style={{
            width: "100%", height: 40, border: "none", background: "transparent", cursor: "pointer",
            color: "var(--text-3)", borderTop: "1px solid var(--border)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = "var(--accent-hi)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-3)"; }}
        >
          <Home size={14} strokeWidth={1.5} absoluteStrokeWidth />
          <span style={{ fontSize: 8, letterSpacing: "0.04em" }}>首页</span>
        </button>

        {/* 折叠按钮 */}
        <button
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? "展开面板" : "收起面板"}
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
      {!collapsed && (
        <div style={{
          width: panelW,
          flexShrink: 0,
          position: "relative",
          display: "flex",
          flexDirection: "column",
          background: "#0c0c0c",
          borderRight: "1px solid var(--border)",
          overflow: "hidden",
        }}>
          {/* 面板标题 */}
          <div style={{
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
              {TABS.find((t) => t.id === activeTab)?.label}
            </span>
          </div>

          {/* 内容区。scrollbar-gutter: stable——内容高度在临界值附近时，滚动条的
              出现/消失会改变可用宽度引发回流跳动（Firefox 上尤为明显），固定预留槽位。 */}
          <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", scrollbarGutter: "stable" }}>

            {activeTab === "layers" && (
              <>
                <div style={{ marginBottom: 14 }}>
                  <GoogleEarthButton />
                </div>
                <LayerPanel />
                <div style={{ marginTop: 16 }}>
                  <div className="section-label">视图模式</div>
                  <ProjectionToggle />
                </div>
                <div style={{ marginTop: 16 }}>
                  <div className="section-label">底图</div>
                  <BaseMapSwitcher />
                </div>
                <div style={{ marginTop: 16 }}>
                  <div className="section-label">显示</div>
                  <label style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    cursor: "pointer", gap: 10, padding: "6px 0",
                  }}>
                    <div>
                      <div style={{ fontSize: 12, color: "var(--text-1)" }}>比例尺</div>
                      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>右下角专业比例尺</div>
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
                    <div>
                      <div style={{ fontSize: 12, color: "var(--text-1)" }}>启用更大缩放等级</div>
                      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>
                        超出瓦片真实分辨率后继续放大（清晰度会下降）
                      </div>
                    </div>
                    <div className="toggle-switch" style={{ flexShrink: 0 }}>
                      <input type="checkbox" checked={maxZoomExtended} onChange={() => setMaxZoomExtended(!maxZoomExtended)} />
                      <span className="toggle-slider" />
                    </div>
                  </label>
                </div>
              </>
            )}

            {activeTab === "search" && <SearchBox />}

            {activeTab === "osm" && <OverpassPanel />}

            {activeTab === "aircraft" && <><AircraftPanel /><ATCPanel /></>}

            {activeTab === "ships" && (
              <div style={{ fontSize: 12 }}>
                {shipStats ? (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 14 }}>
                      <div style={{ border: "1px solid var(--border)", padding: "8px 10px", background: "var(--bg-2)" }}>
                        <div className="section-label" style={{ marginBottom: 4 }}>在线船舶</div>
                        <div style={{ fontFamily: "monospace", fontSize: 16, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
                          {shipStats.total.toLocaleString()}<span style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>艘</span>
                        </div>
                      </div>
                      <div style={{ border: "1px solid var(--border)", padding: "8px 10px", background: "var(--bg-2)" }}>
                        <div className="section-label" style={{ marginBottom: 4 }}>AIS 连接</div>
                        <div style={{ fontFamily: "monospace", fontSize: 14, fontWeight: 700, color: shipStats.connected ? "var(--live)" : "var(--red)", lineHeight: 1.1 }}>
                          {shipStats.connected ? "● 在线" : "○ 离线"}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: shipsTruncated ? 4 : 12 }}>
                      当前视野已加载 {ships.length.toLocaleString()} 艘
                    </div>
                    {shipsTruncated && (
                      <div style={{
                        fontSize: 9, lineHeight: 1.5, color: "var(--elevated)",
                        borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 12,
                      }}>
                        当前视野密度过高，已达显示上限——实际约 {shipsMatched?.toLocaleString() ?? "更多"} 艘，
                        仅加载前 {ships.length.toLocaleString()} 艘，非完整目标集合。
                      </div>
                    )}

                    <div className="section-label">按类型分布</div>
                    {Object.entries(shipStats.by_type)
                      .sort(([, a], [, b]) => (b as number) - (a as number))
                      .map(([type, count]) => (
                        <div key={type} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: "1px solid var(--border-2)", fontSize: 11 }}>
                          <span style={{ color: "var(--text-2)" }}>{type}</span>
                          <span style={{ fontFamily: "monospace", fontWeight: 700, color: "var(--text-1)" }}>{String(count)}</span>
                        </div>
                      ))}
                    <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, textAlign: "right" }}>
                      {new Date(shipStats.updated_at * 1000).toLocaleTimeString("zh-CN", { hour12: false })}
                    </div>
                  </>
                ) : (
                  <div style={{ color: "var(--text-3)", fontSize: 11, paddingTop: 4 }}>请启用船舶图层以获取数据。</div>
                )}
              </div>
            )}

            {activeTab === "weather" && <><CycloneList /><WeatherPanel w={currentWeather} /></>}

            {activeTab === "broadcast" && <BroadcastPanel />}

            {activeTab === "cctv" && <CctvPanel />}

            {activeTab === "economy" && <EconomyPanel />}

            {activeTab === "power" && <PowerPanel />}

            {activeTab === "sanctions" && <SanctionsPanel />}
            {activeTab === "recon" && <ReconPanel />}

            {activeTab === "analysis" && <AnalysisPanel />}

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
            title="拖动调整面板宽度"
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
    </div>
  );
}
