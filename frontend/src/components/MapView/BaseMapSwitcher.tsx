/** 底图切换器 */

import { useMapStore } from "../../store/mapStore";

const MAPTILER_KEY = ((import.meta as any).env?.VITE_MAPTILER_API_KEY ?? "").trim();

const BASEMAPS = [
  { id: "carto-dark",     name: "暗色矢量" },
  { id: "carto-positron", name: "亮色矢量" },
  { id: "carto-voyager",  name: "巡游矢量" },
  // MapTiler 高质量底图（有密钥时优先），否则回退 Esri 栅格
  ...(MAPTILER_KEY
    ? [
        { id: "maptiler-satellite", name: "卫星影像 HD" },
        { id: "maptiler-terrain",   name: "地形晕渲 HD" },
      ]
    : [
        { id: "esri-satellite", name: "卫星影像" },
        { id: "esri-terrain",   name: "地形晕渲" },
      ]),
  // 无需密钥的额外高质量卫星源
  { id: "eox-s2cloudless", name: "卫星影像·无云合成" },   // Sentinel-2，~10m，全球无云年度合成
  { id: "gibs-truecolor",  name: "卫星影像·近实时" },     // NASA GIBS，含真实云层，逐日更新
  { id: "bing-satellite",  name: "卫星影像·Bing" },       // Microsoft，需 BING_MAPS_API_KEY
  { id: "osm-standard",   name: "OpenStreetMap" },
];

export default function BaseMapSwitcher() {
  const { activeBasemapId, setActiveBasemap } = useMapStore();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      {BASEMAPS.map((bm) => {
        const active = activeBasemapId === bm.id;
        return (
          <button
            key={bm.id}
            onClick={() => setActiveBasemap(bm.id)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "6px 9px",
              border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
              cursor: "pointer",
              fontSize: 11,
              fontWeight: active ? 700 : 400,
              background: active ? "var(--accent-dim)" : "transparent",
              color: active ? "var(--accent-hi)" : "var(--text-2)",
              textAlign: "left",
              transition: "all 0.1s",
              letterSpacing: "0.02em",
            }}
          >
            <span>{bm.name}</span>
            {active && (
              <span style={{ fontSize: 9, color: "var(--accent)", letterSpacing: "0.08em" }}>激活</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
