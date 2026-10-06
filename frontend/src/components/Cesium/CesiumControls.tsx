import { useMapStore } from "../../store/mapStore";
import { cesiumImageryFor } from "../../utils/cesium/imagery";

const LAYERS = [
  ["aircraft", "航空器"], ["space-satellites", "在轨航天器"], ["terrain-3d", "三维地形"],
  ["osint-plateau", "PLATEAU 日本建筑"], ["osint-osm2world", "OSM2World 中欧建筑"],
] as const;
const BASEMAPS = [
  ["carto-dark", "深灰底图"], ["carto-positron", "浅灰底图"], ["carto-voyager", "街道底图"],
  ["esri-satellite", "卫星影像"], ["osm-standard", "OpenStreetMap"],
] as const;

/** 只展示已接入三维的控制，共用状态但不挂载二维图层。 */
export default function CesiumControls() {
  const layers = useMapStore((s) => s.activeLayerIds);
  const basemap = useMapStore((s) => s.activeBasemapId);
  const stems = useMapStore((s) => s.acShowStems);
  const clouds = useMapStore((s) => s.cesiumClouds);
  const sun = useMapStore((s) => s.cesiumSun);
  const spec = cesiumImageryFor(basemap);
  return (
    <details open style={{
      position: "absolute", top: 166, left: 16, zIndex: 20, width: 270, padding: "10px 12px",
      background: "var(--bg-0)", border: "1px solid var(--border-2)", color: "var(--text-2)",
      fontFamily: "var(--font-mono)", fontSize: 12,
    }}>
      <summary style={{ cursor: "pointer", color: "var(--accent-hi)" }}>三维图层与底图</summary>
      <label style={{ display: "block", margin: "12px 0" }}>三维底图
        <select aria-label="三维底图" value={spec.id === "maptiler-satellite" ? "esri-satellite" : spec.id}
          onChange={(e) => useMapStore.getState().setActiveBasemap(e.target.value)}
          style={{ width: "100%", marginTop: 6, background: "var(--bg-1)", color: "var(--text-1)", padding: 6 }}>
          {BASEMAPS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {LAYERS.map(([id, label]) => <label key={id} style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={layers.has(id)} onChange={() => useMapStore.getState().toggleLayer(id)} />{label}
      </label>)}
      <label style={{ display: "flex", gap: 8, marginTop: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={stems} onChange={(e) => useMapStore.getState().setAcShowStems(e.target.checked)} />航空器高度线
      </label>
      <div style={{ borderTop: "1px solid var(--border-2)", margin: "12px 0 4px", paddingTop: 8, color: "var(--text-3)" }}>视效</div>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={clouds} onChange={(e) => useMapStore.getState().setCesiumClouds(e.target.checked)} />云层（拉远可见，放大消失）
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={sun} onChange={(e) => useMapStore.getState().setCesiumSun(e.target.checked)} />太阳天体
      </label>
    </details>
  );
}
