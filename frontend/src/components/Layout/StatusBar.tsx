/** 底部状态栏 — 坐标、更新时间、连接状态 */

import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";

export default function StatusBar() {
  const { wsConnected, lastAircraftUpdate, lastWeatherUpdate } = useDataStore();
  const { longitude, latitude, zoom, bearing, pitch } = useMapStore();
  const cameraAltitude = useMapStore((s) => s.cameraAltitude);

  const fmtTime = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString("zh-CN", { hour12: false }) : "—";

  const fmtAlt = (m: number) =>
    m >= 1000 ? `${(m / 1000).toFixed(m >= 100000 ? 0 : 1)} km` : `${Math.round(m)} m`;

  return (
    <div style={{
      position: "absolute",
      bottom: 0,
      left: "var(--sidebar-w)",
      right: 0,
      zIndex: 15,
      height: "var(--status-h)",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 12px",
      background: "rgba(5, 10, 20, 0.92)",
      borderTop: "1px solid var(--border)",
      backdropFilter: "blur(12px)",
      fontFamily: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
      fontSize: 10,
      color: "var(--text-2)",
      gap: 16,
    }}>
      {/* 坐标与视角 */}
      <div style={{ display: "flex", gap: 14, letterSpacing: "0.02em" }}>
        <span>
          {latitude  >= 0 ? "N" : "S"}&nbsp;{Math.abs(latitude).toFixed(4)}&deg;
          &nbsp;&nbsp;
          {longitude >= 0 ? "E" : "W"}&nbsp;{Math.abs(longitude).toFixed(4)}&deg;
        </span>
        <span style={{ color: "var(--border)" }}>|</span>
        <span>缩放 {zoom.toFixed(1)}</span>
        {cameraAltitude > 0 && <span>视高 {fmtAlt(cameraAltitude)}</span>}
        {bearing !== 0 && <span>方位 {Math.round(bearing)}&deg;</span>}
        {pitch   !== 0 && <span>俯仰 {Math.round(pitch)}&deg;</span>}
      </div>

      {/* 数据时间戳 */}
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {lastAircraftUpdate && (
          <span>
            <span style={{ color: "var(--text-3)" }}>航班 </span>
            <span style={{ color: "var(--text-1)" }}>{fmtTime(lastAircraftUpdate)}</span>
          </span>
        )}
        {lastWeatherUpdate && (
          <span>
            <span style={{ color: "var(--text-3)" }}>气象 </span>
            <span style={{ color: "var(--text-1)" }}>{fmtTime(lastWeatherUpdate)}</span>
          </span>
        )}
        <span style={{ color: "var(--border)" }}>|</span>
        <span style={{
          color: wsConnected ? "var(--green)" : "var(--red)",
          fontWeight: 600,
          letterSpacing: "0.06em",
        }}>
          {wsConnected ? "● 在线" : "○ 离线"}
        </span>
      </div>
    </div>
  );
}
