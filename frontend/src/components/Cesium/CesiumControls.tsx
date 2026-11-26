import { useMapStore } from "../../store/mapStore";
import { cesiumImageryFor, DEFAULT_CESIUM_BASEMAP } from "../../utils/cesium/imagery";
import { UI_TEXT } from "./cesiumUi";
import { GRATICULE_STEPS } from "../SolarSystem/solarGraticule";
import { useCatalog } from "../../i18n/catalog";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

/** 三维图层按类分组（id 与二维一致，开关状态共用） */
const GROUPS: { titleKey: string; items: readonly (readonly [string, string])[] }[] = [
  { titleKey: "groupRealtime", items: [["aircraft", "layerAircraft"], ["aircraft-local", "layerAircraftLocal"], ["ships", "layerShips"], ["ships-local", "layerShipsLocal"], ["space-satellites", "layerSatellites"]] },
  { titleKey: "groupTerrain", items: [["terrain-3d", "layerTerrain3d"], ["osint-plateau", "layerPlateau"], ["osint-osm2world", "layerOsm2world"]] },
  { titleKey: "groupEvents", items: [["osint-quakes", "layerQuakes"], ["osint-volcanoes", "layerVolcanoes"], ["osint-air-accidents", "layerAirAccidents"], ["osint-marine-casualties", "layerMarineCasualties"], ["transport-ports", "layerPorts"], ["infrastructure-airports", "layerAirports"]] },
  { titleKey: "groupBorders", items: [["admin-countries", "layerCountries"], ["admin-eez", "layerEez"], ["osint-fires", "layerFires"], ["night-lights", "layerNightLights"], ["weather-sea-ice", "layerSeaIce"]] },
];
const BASEMAPS = [
  ["carto-dark", "Esri World Dark Gray Canvas"], ["carto-positron", "Esri World Light Gray Canvas"], ["carto-voyager", "Esri World Street Map"],
  ["esri-satellite", "EOX Sentinel-2 cloudless 2024 + Esri World Imagery"], ["osm-standard", "OpenStreetMap Standard"],
] as const;

/**
 * 图层开关共用，底图独立保存；不挂载二维图层。
 * 面板位置与太阳系工作区左侧「导览」面板一致（left 16, top 120, 宽 252）；由右上工具条的「图层与底图」开合，
 * 标题栏的「−」也可收起。本地接收机设置与太阳空间天气入口在工具条上。
 */
export default function CesiumControls({ onClose }: { onClose?: () => void }) {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const layers = useMapStore((s) => s.activeLayerIds);
  const basemap = useMapStore((s) => s.cesiumBasemapId ?? DEFAULT_CESIUM_BASEMAP);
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
    <aside className="cesium-controls" aria-label={tx("controlsAria")} style={{ ...UI_TEXT, fontSize: 13, lineHeight: 1.5 }}>
      <div className="cesium-controls-head">
        <span>{tx("controlsTitle")}</span>
        {onClose && <button type="button" onClick={onClose} aria-label={tx("controlsCollapseAria")} title={tx("controlsCollapseTitle")}>−</button>}
      </div>
      <div className="cesium-controls-body">
      <p style={{ color: "var(--text-3)", fontSize: 11, margin: "8px 0 4px" }}>{tx("controlsExperimental")}</p>
      <label style={{ display: "block", margin: "12px 0" }}>{tx("basemapLabel")}
        <select aria-label={tx("basemapAria")} value={["maptiler-satellite", "satellite-global-hd"].includes(spec.id) ? "esri-satellite" : spec.id}
          onChange={(e) => useMapStore.getState().setCesiumBasemap(e.target.value)}
          style={{ width: "100%", marginTop: 6, background: "var(--bg-1)", color: "var(--text-1)", padding: 6 }}>
          {BASEMAPS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <p style={{ fontSize: 10, color: "var(--text-3)", overflowWrap: "anywhere" }}>{spec.attribution}</p>
      {GROUPS.map((g) => (
        <details key={g.titleKey} open className="cesium-control-group">
          <summary>{tx(g.titleKey)}</summary>
          {g.items.filter(([id]) => id !== "night-lights" || !realistic).map(([id, labelKey]) => <label key={id} style={{ display: "flex", gap: 8, margin: "6px 0", cursor: "pointer" }}>
            <input type="checkbox" checked={layers.has(id)} onChange={() => useMapStore.getState().toggleLayer(id)} />{tx(labelKey)}
          </label>)}
        </details>
      ))}
      <label style={{ display: "flex", gap: 8, marginTop: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={stems} onChange={(e) => useMapStore.getState().setAcShowStems(e.target.checked)} />{tx("aircraftStems")}
      </label>
      <div style={{ borderTop: "1px solid var(--border-2)", margin: "12px 0 4px", paddingTop: 8, color: "var(--text-3)" }}>{tx("effects")}</div>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={realistic} onChange={(e) => useMapStore.getState().setCesiumRealisticLighting(e.target.checked)} />{tx("realisticLighting")}
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={nightLights} disabled={!realistic} onChange={(e) => useMapStore.getState().setCesiumNightLights(e.target.checked)} />{tx("nightLights")}
      </label>
      <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0" }}>{tx("lightingHint")}</p>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={edgeShadow} disabled={realistic} onChange={(e) => useMapStore.getState().setCesiumEdgeShadow(e.target.checked)} />{tx("edgeShadow")}
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={clouds} onChange={(e) => useMapStore.getState().setCesiumClouds(e.target.checked)} />{tx("clouds")}
      </label>
      {clouds && <p style={{ fontSize: 10, color: cloudStatus === "error" ? "var(--critical)" : "var(--text-3)", margin: "4px 0" }}>
        {cloudStatus === "ready" ? tx("cloudsReady") : cloudStatus === "error" ? tx("cloudsError") : tx("cloudsLoading")}
      </p>}
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={sun} onChange={(e) => useMapStore.getState().setCesiumSun(e.target.checked)} />{tx("sun")}
      </label>
      <div style={{ borderTop: "1px solid var(--border-2)", margin: "12px 0 4px", paddingTop: 8, color: "var(--text-3)" }}>{tx("refGrid")}</div>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={graticule} onChange={(e) => useMapStore.getState().setCesiumGraticule(e.target.checked)} />{tx("graticule")}
      </label>
      <label style={{ display: "flex", gap: 8, margin: "8px 0", alignItems: "center", cursor: graticule ? "pointer" : "default", color: graticule ? "var(--text-1)" : "var(--text-3)" }}>
        {tx("graticuleStepLabel")}
        <select aria-label={tx("graticuleStepAria")} value={graticuleStep} disabled={!graticule}
          onChange={(e) => useMapStore.getState().setCesiumGraticuleStep(Number(e.target.value))}
          style={{ background: "var(--bg-1)", color: "var(--text-1)", padding: "4px 6px" }}>
          {GRATICULE_STEPS.map((n) => <option key={n} value={n}>{n}°</option>)}
        </select>
      </label>
      <p style={{ fontSize: 10, color: "var(--text-3)", margin: "4px 0" }}>{tx("graticuleHint")}</p>
      <p style={{ fontSize: 11, color: "var(--text-3)", margin: "12px 0 0", lineHeight: 1.8, whiteSpace: "pre-line" }}>
        {tx("controlsHelp")}
      </p>
      </div>
    </aside>
  );
}
