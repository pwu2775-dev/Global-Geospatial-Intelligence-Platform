import SolarOpenButton from "../Space/SolarOpenButton";
import { useMapStore } from "../../store/mapStore";
import { useState } from "react";
import LocalReceiversWindow from "../Receivers/LocalReceiversWindow";
import { cesiumImageryFor } from "../../utils/cesium/imagery";
import { UI_TEXT } from "./cesiumUi";
import { GRATICULE_STEPS } from "../SolarSystem/solarGraticule";

/** 三维图层按类分组（id 与二维一致，开关状态共用） */
const GROUPS: { title: string; items: readonly (readonly [string, string])[] }[] = [
  { title: "实时目标", items: [["aircraft", "航空器"], ["aircraft-local", "本地 SDR ADS-B"], ["ships", "船舶（AIS）"], ["ships-local", "本地 AIS 接收机"], ["space-satellites", "在轨航天器"]] },
  { title: "地形与建筑", items: [["terrain-3d", "三维地形"], ["osint-plateau", "PLATEAU 日本建筑"], ["osint-osm2world", "OSM2World 中欧建筑"]] },
  { title: "事件与设施", items: [["osint-quakes", "地震（24 小时）"], ["osint-volcanoes", "火山"], ["osint-air-accidents", "航空事故记录"], ["osint-marine-casualties", "海难记录"], ["transport-ports", "港口在港船舶"], ["infrastructure-airports", "机场"]] },
  { title: "边界与影像", items: [["admin-countries", "国界线"], ["admin-eez", "海上边界（EEZ）"], ["osint-fires", "活动火点"], ["night-lights", "夜光"], ["weather-sea-ice", "海冰浓度"]] },
];
const BASEMAPS = [
  ["carto-dark", "Esri World Dark Gray Canvas"], ["carto-positron", "Esri World Light Gray Canvas"], ["carto-voyager", "Esri World Street Map"],
  ["esri-satellite", "EOX Sentinel-2 cloudless 2024 + Esri World Imagery"], ["osm-standard", "OpenStreetMap Standard"],
] as const;

/** 图层开关共用，底图独立保存；不挂载二维图层。 */
export default function CesiumControls() {
  const [receiversOpen, setReceiversOpen] = useState(false);
  const layers = useMapStore((s) => s.activeLayerIds);
  const basemap = useMapStore((s) => s.cesiumBasemapId ?? s.activeBasemapId);
  const stems = useMapStore((s) => s.acShowStems);
  const clouds = useMapStore((s) => s.cesiumClouds);
  const cloudStatus = useMapStore((s) => s.cesiumCloudStatus);
  const sun = useMapStore((s) => s.cesiumSun);
  const realistic = useMapStore((s) => s.cesiumRealisticLighting);
  const nightLights = useMapStore((s) => s.cesiumNightLights);
  const edgeShadow = useMapStore((s) => s.cesiumEdgeShadow);
  const graticule = useMapStore((s) => s.cesiumGraticule);
  const graticuleStep = useMapStore((s) => s.cesiumGraticuleStep);
  const spec = cesiumImageryFor(basemap);
  return (
    <details open className="cesium-controls" style={{ ...UI_TEXT, fontSize: 13, lineHeight: 1.5 }}>
      <summary>三维图层与底图</summary>
      <div className="cesium-controls-body">
      <p style={{ color: "var(--text-3)", fontSize: 11, margin: "4px 0" }}>实验性工作区 · 仅支持下列图层</p>
      <button onClick={() => setReceiversOpen(true)} style={{ padding: "6px 8px", marginTop: 8, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border)" }}>本地 ADS-B / AIS 连接设置</button>
      <SolarOpenButton />
      {receiversOpen && <LocalReceiversWindow onClose={() => setReceiversOpen(false)} />}
      <label style={{ display: "block", margin: "12px 0" }}>三维底图
        <select aria-label="三维底图" value={["maptiler-satellite", "satellite-global-hd"].includes(spec.id) ? "esri-satellite" : spec.id}
          onChange={(e) => useMapStore.getState().setCesiumBasemap(e.target.value)}
          style={{ width: "100%", marginTop: 6, background: "var(--bg-1)", color: "var(--text-1)", padding: 6 }}>
          {BASEMAPS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <p style={{ fontSize: 10, color: "var(--text-3)", overflowWrap: "anywhere" }}>{spec.attribution}</p>
      {GROUPS.map((g) => (
        <details key={g.title} open className="cesium-control-group">
          <summary>{g.title}</summary>
          {g.items.filter(([id]) => id !== "night-lights" || !realistic).map(([id, label]) => <label key={id} style={{ display: "flex", gap: 8, margin: "6px 0", cursor: "pointer" }}>
            <input type="checkbox" checked={layers.has(id)} onChange={() => useMapStore.getState().toggleLayer(id)} />{label}
          </label>)}
        </details>
      ))}
      <label style={{ display: "flex", gap: 8, marginTop: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={stems} onChange={(e) => useMapStore.getState().setAcShowStems(e.target.checked)} />航空器高度线
      </label>
      <div style={{ borderTop: "1px solid var(--border-2)", margin: "12px 0 4px", paddingTop: 8, color: "var(--text-3)" }}>视效</div>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={realistic} onChange={(e) => useMapStore.getState().setCesiumRealisticLighting(e.target.checked)} />现实昼夜（跟随当前时间）
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={nightLights} disabled={!realistic} onChange={(e) => useMapStore.getState().setCesiumNightLights(e.target.checked)} />夜间区域显示夜光地图
      </label>
      <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0" }}>晨昏边界随现实太阳位置移动；夜光为 NASA Black Marble 历史合成影像。</p>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={edgeShadow} disabled={realistic} onChange={(e) => useMapStore.getState().setCesiumEdgeShadow(e.target.checked)} />边缘阴影（非现实模式）
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={clouds} onChange={(e) => useMapStore.getState().setCesiumClouds(e.target.checked)} />云层（拉远可见，放大消失）
      </label>
      {clouds && <p style={{ fontSize: 10, color: cloudStatus === "error" ? "var(--critical)" : "var(--text-3)", margin: "4px 0" }}>
        {cloudStatus === "ready" ? "云图已加载 · 低于 3,000 km 隐藏，10,000 km 完整显示" : cloudStatus === "error" ? "云图加载失败 · 每分钟自动重试" : "正在加载全球云图…"}
      </p>}
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={sun} onChange={(e) => useMapStore.getState().setCesiumSun(e.target.checked)} />太阳天体
      </label>
      <div style={{ borderTop: "1px solid var(--border-2)", margin: "12px 0 4px", paddingTop: 8, color: "var(--text-3)" }}>参考网格</div>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={graticule} onChange={(e) => useMapStore.getState().setCesiumGraticule(e.target.checked)} />经纬网
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", alignItems: "center", cursor: graticule ? "pointer" : "default", color: graticule ? "var(--text-1)" : "var(--text-3)" }}>
        经纬网间距
        <select aria-label="经纬网间距" value={graticuleStep} disabled={!graticule}
          onChange={(e) => useMapStore.getState().setCesiumGraticuleStep(Number(e.target.value))}
          style={{ background: "var(--bg-1)", color: "var(--text-1)", padding: "4px 6px" }}>
          {GRATICULE_STEPS.map((n) => <option key={n} value={n}>{n}°</option>)}
        </select>
      </label>
      <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0" }}>经纬线贴地绘制，数字只标在朝向相机的一面；与太阳系工作区的月球/火星表面同款。</p>
      <p style={{ fontSize: 11, color: "var(--text-3)", margin: "12px 0 0", lineHeight: 1.8 }}>
        左键拖动地球 · 滚轮缩放<br />中键拖动旋转 / 倾斜 · 右键点击菜单
      </p>
      </div>
    </details>
  );
}
