/**
 * 路线规划信息面板（底部）——对标 OSRM/FacilMap 导航：
 *  - 全程概要：距离 / 时间
 *  - 全程海拔剖面曲线（/osint/elevation 沿路线采样）
 *  - 全程航向变化曲线（由几何逐段方位角计算）
 *  - 转向逐步指引（中文）
 *  - 以 GeoJSON 下载路线 · 归属 OSRM (FOSSGIS)
 */

import { useEffect, useRef, useState } from "react";
import { linearScale, niceTicks } from "../../utils/urbanThermal/chartScales";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface RouteData {
  geometry: GeoJSON.LineString;
  distance: number;
  duration: number;
  profile?: string;
  steps?: { type: string; modifier?: string; name: string; distance: number }[];
}

const MOD: Record<string, string> = {
  left: "左", right: "右", "slight left": "稍向左", "slight right": "稍向右",
  "sharp left": "急左", "sharp right": "急右", straight: "直行", uturn: "掉头",
};

function instruction(s: { type: string; modifier?: string; name: string }): string {
  const name = s.name || "未命名道路";
  const mod = (s.modifier && MOD[s.modifier]) || "";
  switch (s.type) {
    case "depart": return `在${name}出发`;
    case "arrive": return "到达目的地";
    case "turn": return `${mod}转至${name}`;
    case "new name": return `继续沿${name}`;
    case "continue": return s.modifier === "uturn" ? `沿着${name}掉头` : `继续沿${name}`;
    case "merge": return `并入${name}`;
    case "on ramp": return `驶入匝道 ${name}`;
    case "off ramp": return `驶出匝道 ${name}`;
    case "fork": return `${mod}岔路至${name}`;
    case "end of road": return `在道路尽头${mod}转至${name}`;
    case "roundabout":
    case "rotary": return `进入环岛，前往${name}`;
    case "roundabout turn": return `环岛${mod}转至${name}`;
    default: return `${mod}前往${name}`.trim();
  }
}

const fmtD = (m: number) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`);
const fmtT = (s: number) => `${Math.floor(s / 3600) > 0 ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function bearing(a: number[], b: number[]): number {
  const toR = Math.PI / 180;
  const y = Math.sin((b[0] - a[0]) * toR) * Math.cos(b[1] * toR);
  const x = Math.cos(a[1] * toR) * Math.sin(b[1] * toR) - Math.sin(a[1] * toR) * Math.cos(b[1] * toR) * Math.cos((b[0] - a[0]) * toR);
  return (Math.atan2(y, x) / toR + 360) % 360;
}
function haversine(a: number[], b: number[]): number {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toR, dLng = (b[0] - a[0]) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toR) * Math.cos(b[1] * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * 环向展开：航向是 0–360° 环状量，逐段方位角在跨越正北（0°/360°）时
 * 会从 359° 跳到 1°，在曲线上画成贯穿整个量程的假跳变。展开后相邻值差
 * 落在 ±180° 以内，曲线连续（值可能暂时 <0 或 >360，但语义是「相对起点
 * 的累计航向方向」，不再有 0=360 的断崖误导）。
 */
export function unwrap(headings: number[]): number[] {
  if (headings.length === 0) return [];
  const out: number[] = [headings[0]];
  let acc = headings[0];
  let prev = headings[0];
  for (let i = 1; i < headings.length; i++) {
    const raw = headings[i];
    let delta = raw - prev;              // 相对上一原始值的差
    if (delta > 180) delta -= 360;       // 跨越正北（如 359→1）按"继续增加"展开
    else if (delta < -180) delta += 360; // 反向跨越
    acc += delta;                        // 累计展开值
    out.push(acc);
    prev = raw;
  }
  return out;
}

// 带刻度与悬停读数的标准迷你曲线：Y 轴用 niceTicks 规整刻度（非数据 min/max），
// 悬停显示精确值。对齐项目统一图表刻度规范（同 niceTicks/linearScale）。
function MiniChart({ title, unit, color, values, totalM, fixedMin, fixedMax, loading }: {
  title: string; unit: string; color: string; values: number[]; totalM: number;
  fixedMin?: number; fixedMax?: number; loading?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300, H = 64, ML = 30, MR = 6, MT = 6, MB = 16;
  const vals = values.filter((v) => Number.isFinite(v));
  const mn = fixedMin ?? (vals.length ? Math.min(...vals) : 0);
  const mx = fixedMax ?? (vals.length ? Math.max(...vals) : 1);
  const { ticks, niceMin, niceMax } = niceTicks(mn, mx, 3);
  const x = linearScale([0, Math.max(1, vals.length - 1)], [ML, W - MR]);
  const y = linearScale([niceMin, niceMax], [H - MB, MT]);
  const km = (totalM / 1000).toFixed(1);
  let d = "";
  vals.forEach((v, i) => {
    d += `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * (W - ML - MR) + ML;
    const idx = Math.round(x.invert(px));
    setHover(Math.max(0, Math.min(vals.length - 1, idx)));
  };
  const hv = hover != null && hover < vals.length ? vals[hover] : null;
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-muted)", marginBottom: 2 }}>
        <span>{title} ({unit})</span>
        {hv != null && (
          <span style={{ color, fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}>
            {Math.round(hv)} {unit}（{x(hover!).toFixed(0)} / {totalM.toFixed(0)} m）
          </span>
        )}
      </div>
      {loading ? (
        <div style={{ height: H, display: "flex", alignItems: "center", fontSize: 10, color: "var(--text-faint)", background: "var(--bg-2)", border: "1px solid var(--border-subtle)", paddingLeft: 6 }}>采样中…</div>
      ) : (
        <div style={{ display: "flex", gap: 4 }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 30, textAlign: "right", fontSize: 8, color: "var(--text-faint)", fontFamily: "var(--font-mono)", lineHeight: 1 }}>
            {ticks.map((t) => <span key={t}>{Math.round(t)}</span>)}
          </div>
          <div style={{ flex: 1, minWidth: 0, position: "relative" }}>
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
              style={{ display: "block", width: "100%", background: "var(--bg-2)", border: "1px solid var(--border-subtle)" }}>
              {ticks.map((t) => (
                <line key={t} x1={ML} x2={W - MR} y1={y(t)} y2={y(t)} stroke="var(--border-subtle)" strokeWidth={0.5} strokeDasharray="2 2" />
              ))}
              <path d={d} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
              {hv != null && (
                <g pointerEvents="none">
                  <line x1={x(hover!)} x2={x(hover!)} y1={MT} y2={H - MB} stroke="var(--text-muted)" strokeDasharray="3 3" strokeWidth={0.6} />
                  <circle cx={x(hover!)} cy={y(hv)} r={3} fill={color} stroke="var(--bg-1)" strokeWidth={1} />
                </g>
              )}
              <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="transparent"
                style={{ cursor: "crosshair" }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: "var(--text-faint)", fontFamily: "var(--font-mono)", marginTop: 1 }}>
              <span>起点 0</span><span>{km} km</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RoutePanel({ route, onClear }: { route: RouteData; onClear: () => void }) {
  const [elev, setElev] = useState<{ d: number; e: number }[] | null>(null);
  const reqRef = useRef(0);

  // 沿路线几何采样高程
  useEffect(() => {
    const coords = route.geometry.coordinates as number[][];
    if (!coords || coords.length < 2) { setElev(null); return; }
    const step = Math.max(1, Math.floor(coords.length / 90));
    const sampled = coords.filter((_, i) => i % step === 0).slice(0, 100);
    const path = sampled.map((c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`).join(";");
    const id = ++reqRef.current;
    setElev(null);
    fetch(`${API}/osint/elevation?path=${encodeURIComponent(path)}&samples=${Math.min(90, sampled.length)}`)
      .then((r) => r.json())
      .then((d) => { if (id === reqRef.current) setElev(d.profile || null); })
      .catch(() => { if (id === reqRef.current) setElev(null); });
  }, [route]);

  // 航向曲线（逐段方位角 vs 累计距离；unwrap 消除跨越正北的假断崖）
  const coords = route.geometry.coordinates as number[][];
  let cum = 0;
  const rawHeadings: number[] = [];
  const headingDists: number[] = [];
  for (let i = 1; i < coords.length; i++) {
    cum += haversine(coords[i - 1], coords[i]);
    rawHeadings.push(bearing(coords[i - 1], coords[i]));
    headingDists.push(cum);
  }
  const unwrapped = unwrap(rawHeadings);
  const headings = headingDists.map((d, i) => ({ d, h: unwrapped[i] }));

  const download = () => {
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: route.geometry, properties: { distance: route.distance, duration: route.duration, profile: route.profile } }],
    };
    const blob = new Blob([JSON.stringify(fc)], { type: "application/geo+json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ggip-route-${Date.now()}.geojson`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 10px)", left: "50%", transform: "translateX(-50%)",
      zIndex: 25, background: "var(--bg-1)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(20px)", padding: "10px 12px", width: 640, maxWidth: "94vw",
      maxHeight: "46vh", overflowY: "auto", fontFamily: "var(--font-mono)",
    }}>
      {/* 概要 */}
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ color: "var(--live)", fontWeight: 700, fontSize: 13 }}>路线规划</span>
        <span style={{ fontSize: 12, color: "var(--text)" }}>
          距离 <b>{(route.distance / 1000).toFixed(1)} 公里</b> · 时间 <b>{fmtT(route.duration)}</b>
        </span>
        <button onClick={onClear} style={{
          border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text-dim)",
          fontSize: 11, padding: "2px 8px", cursor: "pointer", fontFamily: "var(--font-mono)",
        }}>清除</button>
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {/* 左：曲线 */}
        <div style={{ flex: "1 1 280px", minWidth: 240 }}>
          <MiniChart title="全程海拔" unit="m" color="#52c98a"
            values={(elev || []).map((p) => p.e)} totalM={route.distance} loading={!elev} />
          <MiniChart title="全程航向" unit="°" color="#48a8d8"
            values={headings.map((p) => p.h)} totalM={route.distance} />
        </div>

        {/* 右：转向指引 */}
        <div style={{ flex: "1 1 280px", minWidth: 240 }}>
          <div style={{ fontSize: 9, color: "var(--text-muted)", marginBottom: 4 }}>路线指引</div>
          <div style={{ maxHeight: 150, overflowY: "auto" }}>
            {(route.steps || []).map((s, i) => (
              <div key={i} style={{
                display: "flex", justifyContent: "space-between", gap: 8,
                padding: "4px 0", borderBottom: "1px solid var(--border-subtle)", fontSize: 11,
              }}>
                <span style={{ color: "var(--text)", flex: 1 }}>
                  <span style={{ color: "var(--text-faint)", marginRight: 6 }}>{i + 1}.</span>{instruction(s)}
                </span>
                {s.distance > 0 && <span style={{ color: "var(--text-muted)", flexShrink: 0 }}>{fmtD(s.distance)}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 底栏 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
        <button onClick={download} style={{
          fontSize: 10, padding: "3px 10px", cursor: "pointer", border: "1px solid var(--accent)",
          background: "var(--accent-dim)", color: "var(--accent-hi)", fontFamily: "var(--font-mono)",
        }}>以 GeoJSON 下载路线</button>
        <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener"
          style={{ fontSize: 9, color: "var(--text-faint)" }}>方向经由 OSRM (FOSSGIS)</a>
      </div>
    </div>
  );
}
