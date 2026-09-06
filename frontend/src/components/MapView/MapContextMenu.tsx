/**
 * 地图右键菜单：任意地表点 → 添加图钉 / 查询该点气象 / 位置详情 / 查询附近要素 /
 * 查看并复制经纬度（多格式）。
 *
 * 右键在这个应用里已经被测量工具占用（撤销上一个测点），所以这里跟点击路由
 * （MapInteractions.tsx）同样的"让位"原则：任何取点模式（测量/空间查询/灾害
 * 推演爆心取点）激活时不弹出菜单，交还给它们各自的 contextmenu 处理。
 *
 * 定位用 position:fixed + 地图容器的 getBoundingClientRect()，不依赖菜单在
 * DOM 里具体挂在哪一层的相对定位链——地图容器本身在页面里的偏移（顶部
 * Header、可能的侧栏）都不用关心。
 */

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { usePinStore } from "../../store/pinStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useEarthquakeStore } from "../../store/earthquakeStore";
import { useFloodStore } from "../../store/floodStore";
import { useTsunamiStore } from "../../store/tsunamiStore";
import { useWildfireStore } from "../../store/wildfireStore";
import { useStormStore } from "../../store/stormStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import CoordCopyList from "./CoordCopyList";

interface MenuState { screenX: number; screenY: number; lon: number; lat: number }

const MENU_W = 210;

const itemStyle: React.CSSProperties = {
  padding: "8px 12px", fontSize: 12, color: "var(--text-1)",
  cursor: "pointer", whiteSpace: "nowrap",
};
const sepStyle: React.CSSProperties = { borderTop: "1px solid var(--border-2)", margin: "4px 0" };

export default function MapContextMenu() {
  const map = useMap();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [showCoords, setShowCoords] = useState(false);
  const setSelected = useDataStore((s) => s.setSelected);
  const addPin = usePinStore((s) => s.addPin);
  const setPointQueryRequest = useMapStore((s) => s.setPointQueryRequest);

  // 与 MapInteractions 同一套"让位"判断：任一取点/测量模式激活时不弹菜单。
  const measureMode = useMapStore((s) => s.measureMode);
  const queryMode = useMapStore((s) => s.queryMode);
  const nukePickMode = useSimulationStore((s) => s.pickMode);
  const eqPickMode = useEarthquakeStore((s) => s.pickMode);
  const floodPickMode = useFloodStore((s) => s.pickMode);
  const tsunamiPickMode = useTsunamiStore((s) => s.pickMode);
  const wildfirePickMode = useWildfireStore((s) => s.pickMode);
  const stormPickMode = useStormStore((s) => s.pickMode);
  const evacPickMode = useEvacuationStore((s) => s.pickMode);
  const blocked = measureMode !== "off" || queryMode !== "off"
    || nukePickMode || eqPickMode || floodPickMode || tsunamiPickMode || wildfirePickMode || stormPickMode || evacPickMode;
  const blockedRef = useRef(blocked); blockedRef.current = blocked;

  useEffect(() => {
    if (!map) return;
    const onCtx = (e: maplibregl.MapMouseEvent) => {
      if (blockedRef.current) return;
      // 三维地球模式下右键点在球体轮廓之外的星空背景上时不弹菜单
      // （跟 MapInteractions 左键点击同一处理，避免对着不存在的地表坐标操作）。
      try {
        if (!map.transform.isPointOnMapSurface(e.point)) return;
      } catch { /* 判断失败时不影响原有行为 */ }
      e.preventDefault();
      const rect = map.getContainer().getBoundingClientRect();
      setMenu({ screenX: rect.left + e.point.x, screenY: rect.top + e.point.y, lon: e.lngLat.lng, lat: e.lngLat.lat });
      setShowCoords(false);
    };
    map.on("contextmenu", onCtx);
    return () => { map.off("contextmenu", onCtx); };
  }, [map]);

  // 地图移动/缩放/普通左键点击/Esc → 关闭菜单
  useEffect(() => {
    if (!map || !menu) return;
    const close = () => setMenu(null);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") close(); };
    map.on("movestart", close);
    map.on("zoomstart", close);
    map.on("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      map.off("movestart", close);
      map.off("zoomstart", close);
      map.off("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [map, menu]);

  if (!menu) return null;

  const { lon, lat } = menu;
  const act = (fn: () => void) => { fn(); setMenu(null); };

  // 贴边处理：菜单不超出视口右/下边缘
  const vw = window.innerWidth, vh = window.innerHeight;
  const estH = showCoords ? 340 : 210;
  const left = Math.min(menu.screenX, vw - MENU_W - 8);
  const top = Math.min(menu.screenY, vh - estH - 8);

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed", left, top, width: MENU_W, zIndex: 60,
        background: "var(--bg-1)", border: "1px solid var(--border-strong)",
        boxShadow: "var(--shadow)", backdropFilter: "blur(20px)",
        fontFamily: "var(--font-body)", padding: "4px 0",
      }}
    >
      <div style={{ padding: "5px 12px 6px", fontSize: 9, color: "var(--text-3)", fontFamily: "var(--font-mono)", borderBottom: "1px solid var(--border-2)", marginBottom: 4 }}>
        {lat.toFixed(5)}°{lat >= 0 ? "N" : "S"}  {lon.toFixed(5)}°{lon >= 0 ? "E" : "W"}
      </div>

      <div className="ggip-ctx-item" style={itemStyle} onClick={() => act(() => addPin(lon, lat))}>添加图钉</div>
      <div className="ggip-ctx-item" style={itemStyle} onClick={() => act(() => setSelected({ kind: "weather", lat, lon }))}>查询该点气象信息</div>
      <div className="ggip-ctx-item" style={itemStyle} onClick={() => act(() => setSelected({ kind: "location", lat, lon }))}>位置详情（当地时间/广播电视）</div>
      <div className="ggip-ctx-item" style={itemStyle} onClick={() => act(() => setPointQueryRequest({ lon, lat }))}>查询附近要素（半径 5km）</div>

      <div style={sepStyle} />
      <div className="ggip-ctx-item" style={itemStyle} onClick={() => setShowCoords((v) => !v)}>
        {showCoords ? "收起坐标" : "查看并复制经纬度 ›"}
      </div>
      {showCoords && (
        <div style={{ padding: "2px 12px 6px" }}>
          <CoordCopyList lat={lat} lon={lon} />
        </div>
      )}
    </div>
  );
}
