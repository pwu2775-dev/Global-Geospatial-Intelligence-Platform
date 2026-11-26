/**
 * 地球 Cesium 工作区右上角的竖排工具条，布局与太阳系工作区的 SolarToolRail 一致（top 68, right 16, 34×34 按钮、分隔线）：
 *  面板：图层与底图 / 本地 ADS-B·AIS 接收机 / 太阳与空间天气
 *  模拟飞行
 *  相机：放大 / 缩小 / 朝北 / 俯视
 * 右侧面板（位置检查器 / 气象 / 实体详情，宽度可拖拽）打开时的避让由 CSS 变量 --right-panel-w 负责（见 cesium-overrides.css）。
 */
import { Layers, Minus, Plane, Plus, RadioTower, Sun } from "lucide-react";
import type { CameraNavigation } from "./cesiumScene";
import { UI_TEXT } from "./cesiumUi";
import { useMapStore } from "../../store/mapStore";
import { requestFlightSetup, useFlightStore } from "../../store/flightStore";
import { useSolarStore } from "../../store/solarStore";
import { useCatalog } from "../../i18n/catalog";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

function RailButton({ label, title, active, disabled, onClick, children }: {
  label: string; title?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return <button type="button" aria-label={label} title={title ?? label} aria-pressed={active} disabled={disabled} onClick={onClick}>{children}</button>;
}

export default function CesiumNavigation({ navigation, layersOpen, onLayers, onReceivers }: {
  navigation: CameraNavigation | null;
  layersOpen?: boolean; onLayers?: () => void; onReceivers?: () => void;
}) {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const bearing = useMapStore(s => s.bearing);
  const flight = useFlightStore(s => s.phase !== 'idle');
  const flightSetup = useFlightStore(s => s.setup);
  const icon = { size: 16, strokeWidth: 1.6, "aria-hidden": true } as const;
  return <nav aria-label={tx("navAria")} className="cesium-navigation" style={UI_TEXT}>
    {onLayers && <RailButton label={tx("navLayers")} title={layersOpen ? tx("navLayersCollapse") : tx("navLayersExpand")} active={layersOpen} onClick={onLayers}><Layers {...icon} /></RailButton>}
    {onReceivers && <RailButton label={tx("navReceivers")} onClick={onReceivers}><RadioTower {...icon} /></RailButton>}
    {onLayers && <RailButton label={tx("navSolar")} title={tx("navSolarTitle")} onClick={() => useSolarStore.getState().show("realtime")}><Sun {...icon} /></RailButton>}
    {onLayers && <span className="cesium-rail-sep" aria-hidden />}
    {onLayers && <RailButton label={tx("navFlight")} title={flight ? tx("navFlightActive") : tx("navFlightTitle")} active={flight || flightSetup}
      disabled={!navigation?.setSuspended || flight} onClick={requestFlightSetup}><Plane {...icon} /></RailButton>}
    {onLayers && <span className="cesium-rail-sep" aria-hidden />}
    <RailButton label={tx("navZoomIn")} disabled={!navigation || flight} onClick={() => navigation?.zoom(1)}><Plus {...icon} /></RailButton>
    <RailButton label={tx("navZoomOut")} disabled={!navigation || flight} onClick={() => navigation?.zoom(-1)}><Minus {...icon} /></RailButton>
    <span className="cesium-rail-sep" aria-hidden />
    <RailButton label={tx("navNorth")} title={tx("navNorthTitle")} disabled={!navigation || flight} onClick={() => navigation?.orient(true, false)}>
      <span style={{ display: "inline-block", transform: `rotate(${-bearing}deg)` }}>N↑</span>
    </RailButton>
    <RailButton label={tx("navLookDown")} title={tx("navLookDownTitle")} disabled={!navigation || flight} onClick={() => navigation?.orient(false, true)}>{tx("navLookDown")}</RailButton>
  </nav>;
}
