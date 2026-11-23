import { Minus, Plus } from "lucide-react";
import type { CameraNavigation } from "./cesiumScene";
import { UI_TEXT } from "./cesiumUi";
import { useMapStore } from "../../store/mapStore";
import { useFlightStore } from '../../store/flightStore';

export default function CesiumNavigation({ navigation }: { navigation: CameraNavigation | null }) {
  const bearing = useMapStore(s => s.bearing);
  const flight = useFlightStore(s => s.phase !== 'idle');
  // 右侧面板（位置检查器 / 气象 / 实体详情，宽度可拖拽）打开时的避让由 CSS 变量 --right-panel-w 负责
  // （见 cesium-overrides.css 的 .cesium-navigation）；以前这里写死 selected ? 376 : 16，面板宽度不是 376 时会遮挡或留大空档。
  // 竖排工具条，位置与按钮尺寸和太阳系工作区右上角的工具条一致（top 68, right 16, 34×34）
  return <nav aria-label="三维相机导航" className="cesium-navigation" style={UI_TEXT}>
    <button type="button" aria-label="放大" title="放大" disabled={!navigation || flight} onClick={() => navigation?.zoom(1)}><Plus size={16} strokeWidth={1.6} aria-hidden /></button>
    <button type="button" aria-label="缩小" title="缩小" disabled={!navigation || flight} onClick={() => navigation?.zoom(-1)}><Minus size={16} strokeWidth={1.6} aria-hidden /></button>
    <span className="cesium-rail-sep" aria-hidden />
    <button type="button" aria-label="朝北" title="朝北（保留当前俯仰）" disabled={!navigation || flight} onClick={() => navigation?.orient(true, false)}>
      <span style={{display:"inline-block",transform:`rotate(${-bearing}deg)`}}>N↑</span>
    </button>
    <button type="button" aria-label="俯视" title="俯视（保留当前方位）" disabled={!navigation || flight} onClick={() => navigation?.orient(false, true)}>俯视</button>
  </nav>;
}
