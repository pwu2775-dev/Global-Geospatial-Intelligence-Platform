/** 测量工具栏 — 测距 / 测面（Google Earth 风格）。 */

import { useMapStore } from "../../store/mapStore";

export default function MeasureToolbar() {
  const measureMode   = useMapStore((s) => s.measureMode);
  const setMeasureMode = useMapStore((s) => s.setMeasureMode);
  const queryMode    = useMapStore((s) => s.queryMode);
  const setQueryMode = useMapStore((s) => s.setQueryMode);

  const btn = (active: boolean): React.CSSProperties => ({
    width: 34, height: 34,
    display: "flex", alignItems: "center", justifyContent: "center",
    border: "1px solid var(--border)",
    borderBottom: "none",
    background: active ? "rgba(68,255,136,0.14)" : "var(--surface)",
    color: active ? "var(--live)" : "var(--text-dim)",
    cursor: "pointer", padding: 0,
  });

  return (
    <div style={{
      position: "absolute",
      top: "calc(var(--header-h) + 96px)",   // 位于导航控件下方
      right: "calc(var(--right-panel-w, 0px) + 8px)",  // 右侧面板打开时左移避让
      zIndex: 20,
      display: "flex", flexDirection: "column",
      boxShadow: "var(--shadow-sm)",
      transition: "right 0.18s ease",
    }}>
      <button
        title="测距"
        onClick={() => setMeasureMode(measureMode === "distance" ? "off" : "distance")}
        style={btn(measureMode === "distance")}
      >
        {/* 直尺图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
          <rect x="1" y="5" width="14" height="6" transform="rotate(-0 0 0)" />
          <path d="M4 5 L4 8 M7 5 L7 9 M10 5 L10 8 M13 5 L13 9" />
        </svg>
      </button>
      <button
        title="测面积"
        onClick={() => setMeasureMode(measureMode === "area" ? "off" : "area")}
        style={btn(measureMode === "area")}
      >
        {/* 多边形图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
          <path d="M3 5 L8 2 L14 6 L11 13 L4 12 Z" />
        </svg>
      </button>

      <button
        title="人群估算(MapChecking 式)"
        onClick={() => setMeasureMode(measureMode === "crowd" ? "off" : "crowd")}
        style={btn(measureMode === "crowd")}
      >
        {/* 人群图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2">
          <circle cx="5" cy="5" r="2" /><circle cx="11" cy="5" r="2" />
          <path d="M2 13 C2 9.5 8 9.5 8 13 M8 13 C8 9.5 14 9.5 14 13" />
        </svg>
      </button>
      <button
        title="路线规划(导航)"
        onClick={() => setMeasureMode(measureMode === "route" ? "off" : "route")}
        style={btn(measureMode === "route")}
      >
        {/* 路线图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
          <circle cx="4" cy="12" r="1.6" /><circle cx="12" cy="4" r="1.6" />
          <path d="M4 10.4 C4 6 12 10 12 5.6" strokeDasharray="2 1.5" />
        </svg>
      </button>
      <button
        title="地形剖面(高程分析)"
        onClick={() => setMeasureMode(measureMode === "profile" ? "off" : "profile")}
        style={btn(measureMode === "profile")}
      >
        {/* 剖面/山形图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
          <path d="M1 13 L5 6 L8 9 L11 3 L15 13 Z" />
        </svg>
      </button>

      {/* 分隔 */}
      <div style={{ height: 1, background: "var(--border)" }} />

      <button
        title="矩形框选查询"
        onClick={() => setQueryMode(queryMode === "rect" ? "off" : "rect")}
        style={btn(queryMode === "rect")}
      >
        {/* 矩形选框图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5">
          <rect x="2.5" y="3.5" width="11" height="9" />
        </svg>
      </button>
      <button
        title="圆形半径查询"
        onClick={() => setQueryMode(queryMode === "radius" ? "off" : "radius")}
        style={btn(queryMode === "radius")}
      >
        {/* 半径圆图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
          <circle cx="8" cy="8" r="5.5" strokeDasharray="2 1.5" />
          <path d="M8 8 L13.5 8" />
          <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <button
        title="多边形圈选查询"
        onClick={() => setQueryMode(queryMode === "polygon" ? "off" : "polygon")}
        style={{ ...btn(queryMode === "polygon"), borderBottom: "1px solid var(--border)" }}
      >
        {/* 多边形选框图标 */}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5">
          <path d="M3 4 L9 2 L14 7 L11 13 L4 11 Z" />
        </svg>
      </button>
    </div>
  );
}
