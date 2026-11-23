/** 底部状态栏 — 坐标、更新时间、连接状态 */

import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { useLayerStatusStore } from "../../store/layerStatusStore";
import { LAYER_ZH } from "../MapView/LayerPanel";
import { freshness, FRESHNESS_COLOR } from "../../utils/entityFormat";
import { LayerCountBadge } from "./LayerPerf";

export default function StatusBar() {
  // 精确选择器：状态栏整库订阅 mapStore 时会随 cursor（每次鼠标移动）60Hz 重渲染
  const wsConnected = useDataStore((s) => s.wsConnected);
  const lastAircraftUpdate = useDataStore((s) => s.lastAircraftUpdate);
  const lastWeatherUpdate = useDataStore((s) => s.lastWeatherUpdate);
  const longitude = useMapStore((s) => s.longitude);
  const latitude = useMapStore((s) => s.latitude);
  const zoom = useMapStore((s) => s.zoom);
  const bearing = useMapStore((s) => s.bearing);
  const pitch = useMapStore((s) => s.pitch);
  const cameraAltitude = useMapStore((s) => s.cameraAltitude);
  const layerStatusMap = useLayerStatusStore((s) => s.status);
  const failing = Object.entries(layerStatusMap).filter(([, s]) => s.state === "error");

  const fmtTime = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString("zh-CN", { hour12: false }) : "—";

  const fmtAlt = (m: number) =>
    m >= 1000 ? `${(m / 1000).toFixed(m >= 100000 ? 0 : 1)} km` : `${Math.round(m)} m`;

  return (
    <div className="ggip-statusbar" style={{
      position: "absolute",
      bottom: 0,
      // 从屏幕最左边开始：左侧图标条在 status-h 处结束，状态栏若从 sidebar-w 才开始，
      // 左下角会留出一块 sidebar-w × status-h 的空白角落；文字仍从图标条右侧起排
      left: 0,
      right: 0,
      zIndex: 14,   // 低于侧栏（15），避免盖住侧栏底部的折叠按钮
      height: "var(--status-h)",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 12px 0 calc(var(--sidebar-w) + 12px)",
      background: "var(--status-bg)",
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
        {/* 已开启图层数/总数；悬停显示逐图层类型与实时绘制耗时 */}
        <LayerCountBadge />
        <span style={{ color: "var(--border)" }}>|</span>
        {/* 信源异常汇总：侧栏收起时这里是唯一的可见提示 */}
        {failing.length > 0 && (
          <>
            <span
              title={`数据源异常：\n${failing.map(([id, s]) => `· ${LAYER_ZH[id]?.name ?? id}：${s.message ?? "加载失败"}`).join("\n")}`}
              style={{
                display: "flex", alignItems: "center", gap: 5, cursor: "help",
                color: "var(--critical)", fontWeight: 600, letterSpacing: "0.04em",
              }}
            >
              <span style={{ width: 5, height: 5, background: "var(--critical)", borderRadius: "50%" }} />
              信源异常 {failing.length}
            </span>
            <span style={{ color: "var(--border)" }}>|</span>
          </>
        )}
        {lastAircraftUpdate && (
          <span title="按数据新鲜度着色：绿=5分钟内 · 琥珀=30分钟内 · 红=更旧">
            <span style={{ color: "var(--text-3)" }}>航班 </span>
            <span style={{ color: FRESHNESS_COLOR[freshness(lastAircraftUpdate)] }}>{fmtTime(lastAircraftUpdate)}</span>
          </span>
        )}
        {lastWeatherUpdate && (
          <span title="按数据新鲜度着色：绿=5分钟内 · 琥珀=30分钟内 · 红=更旧">
            <span style={{ color: "var(--text-3)" }}>气象 </span>
            <span style={{ color: FRESHNESS_COLOR[freshness(lastWeatherUpdate)] }}>{fmtTime(lastWeatherUpdate)}</span>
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
