/** 地图覆盖预设快捷切换（顶栏）。悬停显示该预设功能概览。 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useMapStore } from "../../store/mapStore";

const BASE = ["terrain-hillshade"]; // 始终保留的底层（地形阴影）

interface Preset {
  id: string; label: string; desc: string;
  layers: string[]; items: string[];
}

const PRESETS: Preset[] = [
  { id: "aviation", label: "航空", desc: "实时航班、全球航线网、机场",
    layers: ["aircraft", "routes-air", "infrastructure-airports"],
    items: ["实时航班 (ADS-B)", "全球航空航线网", "主要机场"] },
  { id: "maritime", label: "航海", desc: "实时船舶、海运走廊、港口、航海标记、海浪与海流",
    layers: ["ships", "routes-sea", "infrastructure-ports", "infrastructure-seamarks", "weather-waves", "weather-ocean-current"],
    items: ["实时船舶 (AIS)", "主要海运走廊", "港口", "航海标记", "海浪", "海流"] },
  { id: "weather", label: "气象", desc: "风场、温度、云量、降水雷达、台风、官方预警、空气质量",
    layers: ["weather-wind", "weather-temperature", "weather-clouds", "osint-radar", "weather-cyclones",
             "weather-alerts", "osint-airquality"],
    items: ["风场粒子", "温度", "云量", "降水雷达", "台风/飓风路径", "官方气象预警(美国)", "城市空气质量"] },
  { id: "climate", label: "气候", desc: "全球温度场、海冰、海流、空气质量、台风；详细指标与趋势见左侧「气候」标签",
    layers: ["weather-temperature", "weather-sea-ice", "weather-ocean-current", "osint-airquality", "weather-cyclones"],
    items: ["温度分布", "两极海冰", "海流", "城市空气质量", "台风/飓风路径"] },
  { id: "space", label: "航天", desc: "在轨航天器、航天发射场、近期发射计划",
    layers: ["space-satellites", "space-launch", "space-launch-events"],
    items: ["在轨航天器 (SGP4)", "航天发射场", "近期发射计划"] },
  { id: "infra", label: "基础设施", desc: "机场/港口/铁路/海缆/数据中心/核电",
    layers: ["infrastructure-airports", "infrastructure-ports", "infrastructure-railways",
             "strategic-cables", "strategic-datacenters", "strategic-nuclear"],
    items: ["机场", "港口", "铁路网", "海底光缆", "数据中心", "核电站"] },
  { id: "military", label: "军事", desc: "军用航空器、军事基地、核设施",
    layers: ["mil-aircraft", "mil-bases", "mil-nuclear"],
    items: ["军用航空器 (公开 ADS-B)", "军事基地", "军事核设施"] },
  { id: "hazard", label: "灾害", desc: "地震、火山、台风、活动火点、NASA 自然事件、气象预警",
    layers: ["osint-quakes", "osint-volcanoes", "weather-cyclones", "osint-fires", "osint-eonet", "weather-alerts"],
    items: ["地震 (USGS)", "火山", "台风/飓风", "活动火点", "自然事件 (NASA EONET)", "官方气象预警(美国)"] },
  { id: "energy", label: "能源", desc: "风电、光伏、火电、核电、油田、电网与实时负荷",
    layers: ["energy-wind", "energy-solar", "energy-thermal", "strategic-nuclear", "strategic-oil", "strategic-offshore",
             "energy-grid-lines", "energy-live-power"],
    items: ["风力发电", "太阳能", "火力发电", "核电站", "油田", "海上平台", "输电网", "实时负荷(美/英)"] },
  { id: "surveillance", label: "监控", desc: "全球交通摄像头与直播画面(1 万余路)、芬兰道路传感器",
    layers: ["osint-cctv", "road-tms"],
    items: ["监控画面 (交通局快照 + 直播)", "芬兰道路交通传感器"] },
  { id: "research", label: "科研", desc: "极地科考站、射电/光学望远镜、发射场",
    layers: ["research-polar", "research-radio", "research-observatory", "space-launch", "strategic-special"],
    items: ["极地科考站", "射电望远镜/DSN", "光学天文台", "航天发射场", "战略设施"] },
];

export default function PresetSwitcher() {
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const setActiveLayers = useMapStore((s) => s.setActiveLayers);
  const [hover, setHover] = useState<string | null>(null);
  const [pending, setPending] = useState<Preset | null>(null);
  const previousRef = useRef<string[] | null>(null);
  // 弹层内首个按钮 + 触发它的预设按钮，用于开合时的焦点交接
  const firstDialogBtnRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const closePending = useCallback(() => {
    setPending(null);
    // 关闭后把焦点还给触发它的预设按钮，键盘用户不会掉回文档开头
    triggerRef.current?.focus();
  }, []);

  // 弹层打开时把焦点移入，并支持 Escape 关闭
  useEffect(() => {
    if (!pending) return;
    firstDialogBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closePending();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, closePending]);

  const applyPreset = (preset: Preset, mode: "replace" | "merge") => {
    previousRef.current = Array.from(activeLayerIds);
    const next = mode === "replace"
      ? [...BASE, ...preset.layers]
      : [...activeLayerIds, ...BASE, ...preset.layers];
    setActiveLayers(Array.from(new Set(next)));
    closePending();
  };

  const undo = () => {
    if (!previousRef.current) return;
    setActiveLayers(previousRef.current);
    previousRef.current = null;
  };

  // 判断某预设是否正是当前激活组合（其全部图层都开启）
  const isActive = (p: Preset) => p.layers.every((l) => activeLayerIds.has(l));
  // 组内已开启的比例（经典外观只用「全开」高亮；新外观据此画部分开启的进度底线）
  const coverage = (p: Preset) => p.layers.filter((l) => activeLayerIds.has(l)).length / p.layers.length;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
      {previousRef.current && (
        <button onClick={undo} title="撤销最近一次预设操作" style={{
          fontSize: 10, padding: "3px 7px", cursor: "pointer", border: "1px solid var(--border-2)",
          background: "transparent", color: "var(--text-3)",
        }}>撤销</button>
      )}
      {PRESETS.map((p) => {
        const active = isActive(p);
        const cov = coverage(p);
        return (
          <div key={p.id} style={{ position: "relative" }}
            onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}>
            <button
              onClick={(e) => { triggerRef.current = e.currentTarget; setPending(p); }}
              className="ggip-preset"
              data-state={active ? "full" : cov > 0 ? "part" : "off"}
              aria-haspopup="dialog"
              aria-expanded={pending?.id === p.id}
              style={{
                fontSize: 11, padding: "3px 8px", cursor: "pointer",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : "var(--text-2)",
                whiteSpace: "nowrap", lineHeight: 1.4,
                transition: "all 0.12s",
                ["--cov" as string]: String(cov),
              }}
            >
              {p.label}
            </button>

            {hover === p.id && (
              <div className="ggip-preset-pop" style={{
                position: "absolute", top: "calc(100% + 5px)", left: 0, zIndex: 40,
                minWidth: 180, background: "var(--bg-1)", border: "1px solid var(--border-strong)",
                boxShadow: "var(--shadow)", backdropFilter: "blur(20px)", padding: "8px 10px",
                animation: "fadeSlideIn 0.12s ease",
              }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-hi)", marginBottom: 2 }}>
                  {p.label}预设
                  <span className="ggip-preset-cov">{p.layers.filter((l) => activeLayerIds.has(l)).length} / {p.layers.length} 已开</span>
                </div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 6 }}>{p.desc}</div>
                {p.items.map((it, i) => (
                  <div key={it} className="ggip-preset-item" data-on={activeLayerIds.has(p.layers[i]) || undefined} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-2)", padding: "1px 0" }}>
                    <span style={{ width: 4, height: 4, borderRadius: "50%", background: "var(--live)", flexShrink: 0 }} />
                    {it}
                  </div>
                ))}
                <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 6 }}>点击切换到该组合</div>
              </div>
            )}
          </div>
        );
      })}
      {pending && (
        <div role="dialog" aria-modal="true" aria-label="选择预设应用方式" style={{
          position: "absolute", top: 38, right: 12, zIndex: 80, padding: 10,
          background: "var(--bg-1)", border: "1px solid var(--border-strong)", boxShadow: "var(--shadow)",
        }}>
          <div style={{ fontSize: 11, color: "var(--text-1)", marginBottom: 7 }}>应用「{pending.label}」预设</div>
          <div style={{ display: "flex", gap: 5 }}>
            <button ref={firstDialogBtnRef} onClick={() => applyPreset(pending, "merge")} style={{ fontSize: 10, padding: "5px 9px", cursor: "pointer" }}>叠加现有图层</button>
            <button onClick={() => applyPreset(pending, "replace")} style={{ fontSize: 10, padding: "5px 9px", cursor: "pointer" }}>替换现有图层</button>
            <button onClick={closePending} style={{ fontSize: 10, padding: "5px 9px", cursor: "pointer" }}>取消</button>
          </div>
        </div>
      )}
    </div>
  );
}
