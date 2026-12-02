/** 底部状态栏 — 坐标、更新时间、连接状态 */

import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { useLayerStatusStore } from "../../store/layerStatusStore";
import { LAYER_ZH } from "../MapView/LayerPanel";
import { freshness, FRESHNESS_COLOR } from "../../utils/entityFormat";
import { LayerCountBadge } from "./LayerPerf";
import { useI18n } from "../../i18n";
import { localizedLayerName } from "../../i18n/layerNames";
import { formatTime } from "../../i18n/format";
import { layerDiagnosticMessage } from "../../i18n/catalogs/mapDiagnostics";
import { isDemo } from "../../demo";

export default function StatusBar() {
  const { t, language } = useI18n();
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
  // 演示模式下「快照里没数据」（标为 demoNoData 的 error）不是信源故障，不进「信源异常」汇总
  const failing = Object.entries(layerStatusMap).filter(
    ([, s]) => s.state === "error" && !(isDemo && s.diagnosticId === "demoNoData"),
  );

  const fmtTime = (iso: string | null) =>
    iso ? formatTime(new Date(iso), language) : "—";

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
        <span>{t("status.zoom")} {zoom.toFixed(1)}</span>
        {cameraAltitude > 0 && <span>{t("status.cameraAltitude")} {fmtAlt(cameraAltitude)}</span>}
        {bearing !== 0 && <span>{t("status.bearing")} {Math.round(bearing)}&deg;</span>}
        {pitch   !== 0 && <span>{t("status.pitch")} {Math.round(pitch)}&deg;</span>}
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
              title={`${t("status.sourceError")}：\n${failing.map(([id, s]) => `· ${localizedLayerName(id, language, LAYER_ZH[id]?.name, id)}：${layerDiagnosticMessage(s, language) ?? t("common.loading")}`).join("\n")}`}
              style={{
                display: "flex", alignItems: "center", gap: 5, cursor: "help",
                color: "var(--critical)", fontWeight: 600, letterSpacing: "0.04em",
              }}
            >
              <span style={{ width: 5, height: 5, background: "var(--critical)", borderRadius: "50%" }} />
              {t("status.sourceError")} {failing.length}
            </span>
            <span style={{ color: "var(--border)" }}>|</span>
          </>
        )}
        {lastAircraftUpdate && (
          <span title={t("status.freshnessLegend")}>
            <span style={{ color: "var(--text-3)" }}>{t("status.flight")} </span>
            <span style={{ color: FRESHNESS_COLOR[freshness(lastAircraftUpdate)] }}>{fmtTime(lastAircraftUpdate)}</span>
          </span>
        )}
        {lastWeatherUpdate && (
          <span title={t("status.freshnessLegend")}>
            <span style={{ color: "var(--text-3)" }}>{t("status.weather")} </span>
            <span style={{ color: FRESHNESS_COLOR[freshness(lastWeatherUpdate)] }}>{fmtTime(lastWeatherUpdate)}</span>
          </span>
        )}
        <span style={{ color: "var(--border)" }}>|</span>
        <span style={{
          color: wsConnected ? "var(--green)" : "var(--red)",
          fontWeight: 600,
          letterSpacing: "0.06em",
        }}>
          {wsConnected ? `● ${t("status.airborne")}` : `○ ${t("status.offline")}`}
        </span>
      </div>
    </div>
  );
}
