/** 顶部标题栏 */

import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import PresetSwitcher from "./PresetSwitcher";

export default function Header() {
  const { aircraftStats, shipStats, wsConnected } = useDataStore();
  const { longitude, latitude } = useMapStore();
  const cursor = useMapStore((s) => s.cursor);

  return (
    <header style={{
      position: "absolute",
      top: 0, left: 0, right: 0,
      zIndex: 20,
      height: "var(--header-h)",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 14px",
      background: "var(--bg-1)",
      borderBottom: "1px solid var(--border)",
      backdropFilter: "blur(20px)",
    }}>
      {/* 系统标识 */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {/* 图标: 简单交叉坐标网格 */}
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" style={{ flexShrink: 0 }}>
          <circle cx="9" cy="9" r="7.5" stroke="var(--accent)" strokeWidth="1"/>
          <path d="M9 1.5 L9 16.5 M1.5 9 L16.5 9" stroke="var(--accent)" strokeWidth="0.8" opacity="0.5"/>
          <ellipse cx="9" cy="9" rx="3.5" ry="7.5" stroke="var(--accent)" strokeWidth="0.8" opacity="0.5"/>
          <circle cx="9" cy="9" r="1.5" fill="var(--accent)"/>
        </svg>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-hi)", letterSpacing: "0.08em", lineHeight: 1 }}>
            GGIP
          </div>
          <div style={{ fontSize: 9, color: "var(--text-3)", letterSpacing: "0.12em", marginTop: 1 }}>
            全球地理情报平台
          </div>
        </div>
        <div style={{ width: 1, height: 24, background: "var(--border)", margin: "0 6px" }} />
        {/* 视图中心坐标 */}
        <div style={{ fontSize: 9, color: "var(--text-3)", letterSpacing: "0.06em", fontFamily: "monospace" }}>
          <span style={{ color: "var(--text-faint)" }}>中心 </span>
          {latitude >= 0 ? "N" : "S"}&nbsp;{Math.abs(latitude).toFixed(3)}&deg;
          &nbsp;
          {longitude >= 0 ? "E" : "W"}&nbsp;{Math.abs(longitude).toFixed(3)}&deg;
        </div>
        {/* 鼠标实时坐标 */}
        <div style={{ fontSize: 9, letterSpacing: "0.06em", fontFamily: "monospace", color: cursor ? "var(--accent-hi)" : "var(--text-faint)" }}>
          <span style={{ color: "var(--text-faint)" }}>光标 </span>
          {cursor
            ? <>{cursor[1] >= 0 ? "N" : "S"}&nbsp;{Math.abs(cursor[1]).toFixed(4)}&deg;&nbsp;{cursor[0] >= 0 ? "E" : "W"}&nbsp;{Math.abs(cursor[0]).toFixed(4)}&deg;</>
            : "— —"}
        </div>
      </div>

      {/* 右侧状态 */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 11 }}>
        {/* 覆盖预设快捷切换 */}
        <PresetSwitcher />
        <div style={{ width: 1, height: 20, background: "var(--border)" }} />
        {aircraftStats && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-2)" }}>
            <svg width="11" height="11" viewBox="-8 -8 16 16" style={{ flexShrink: 0 }}>
              <path d="M0,-7 L1.5,-2.5 L7,2 L7,3.5 L1.5,2.5 L2.5,6.5 L0,6 L-2.5,6.5 L-1.5,2.5 L-7,3.5 L-7,2 L-1.5,-2.5 Z"
                fill="var(--accent)" />
            </svg>
            <span style={{ fontFamily: "monospace", color: "var(--text-1)", fontWeight: 700, fontSize: 12 }}>
              {aircraftStats.total_online.toLocaleString()}
            </span>
            <span style={{ fontSize: 10, color: "var(--text-3)", letterSpacing: "0.04em" }}>架次</span>
          </div>
        )}

        {shipStats && shipStats.total > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-2)" }}>
            <svg width="11" height="11" viewBox="-8 -8 16 16" style={{ flexShrink: 0 }}>
              <path d="M0,-7 L2,-1 L6,2 L0,6 L-6,2 L-2,-1 Z" fill="#48a8d8" />
            </svg>
            <span style={{ fontFamily: "monospace", color: "var(--text-1)", fontWeight: 700, fontSize: 12 }}>
              {shipStats.total.toLocaleString()}
            </span>
            <span style={{ fontSize: 10, color: "var(--text-3)", letterSpacing: "0.04em" }}>艘</span>
          </div>
        )}

        <div style={{ width: 1, height: 20, background: "var(--border)" }} />

        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10 }}>
          <span style={{
            display: "inline-block",
            width: 5, height: 5,
            background: wsConnected ? "var(--green)" : "var(--red)",
            animation: wsConnected ? "none" : "none",
          }}/>
          <span style={{
            color: wsConnected ? "var(--green)" : "var(--text-3)",
            letterSpacing: "0.06em",
            fontWeight: wsConnected ? 600 : 400,
          }}>
            {wsConnected ? "实时" : "离线"}
          </span>
        </div>
      </div>
    </header>
  );
}
