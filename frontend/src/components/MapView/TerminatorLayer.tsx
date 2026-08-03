/** 晨昏线 / 昼夜分界（晨昏区）图层。按真实太阳位置计算,每分钟更新。 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";

const SRC = "ggip-terminator";
const FILL = "ggip-terminator-fill";
const LINE = "ggip-terminator-line";

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

function julian(date: number) { return date / 86400000 + 2440587.5; }
function gmst(j: number) { const d = j - 2451545.0; return (18.697374558 + 24.06570982441908 * d) % 24; }
function sunEquatorial(j: number) {
  const n = j - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * D2R;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) * R2D;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) * R2D;
  return { ra, dec };
}

/** 计算夜半球多边形 + 晨昏线坐标。 */
function computeTerminator(now: number): { night: number[][]; line: number[][] } {
  const j = julian(now);
  const { ra, dec } = sunEquatorial(j);
  const gst = gmst(j);
  const line: number[][] = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    const ha = (gst * 15 + lon - ra) * D2R;       // 时角
    const lat = Math.atan(-Math.cos(ha) / Math.tan(dec * D2R)) * R2D;
    line.push([lon, lat]);
  }
  // 夜半球：太阳直射北半球(dec>0)时南极处于黑夜
  const darkPole = dec > 0 ? -90 : 90;
  const night = [...line, [180, darkPole], [-180, darkPole], line[0]];
  return { night, line };
}

export default function TerminatorLayer() {
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("env-terminator"));
  const onRef = useRef(on); onRef.current = on;

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!onRef.current) {
      if (map.getLayer(LINE)) map.removeLayer(LINE);
      if (map.getLayer(FILL)) map.removeLayer(FILL);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.isStyleLoaded()) return;
    const { night, line } = computeTerminator(Date.now());
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { k: "night" }, geometry: { type: "Polygon", coordinates: [night] } },
        { type: "Feature", properties: { k: "line" }, geometry: { type: "LineString", coordinates: line } },
      ],
    };
    const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) { src.setData(fc); return; }
    map.addSource(SRC, { type: "geojson", data: fc });
    map.addLayer({
      id: FILL, type: "fill", source: SRC, filter: ["==", ["get", "k"], "night"],
      paint: { "fill-color": "#000022", "fill-opacity": 0.32 },
    });
    map.addLayer({
      id: LINE, type: "line", source: SRC, filter: ["==", ["get", "k"], "line"],
      paint: { "line-color": "#ffd060", "line-width": 1, "line-opacity": 0.5, "line-dasharray": [3, 2] },
    });
  }, [map]);

  // 每分钟更新太阳位置；页面不可见时暂停（回到前台若已过期会立即补算）
  usePolling(reconcile, 60_000, { enabled: !!map, immediate: false });

  useEffect(() => {
    if (!map) return;
    reconcile();
    // 故意不加 idle 兜底：reconcile 在 source 已存在时无条件 setData（重算太阳位置），
    // 若加 idle 会形成刷新死循环；周期性更新已由上方 usePolling(60s) 承担。
    map.on("styledata", reconcile);
    return () => {
      map.off("styledata", reconcile);
      if (map.getLayer(LINE)) map.removeLayer(LINE);
      if (map.getLayer(FILL)) map.removeLayer(FILL);
      if (map.getSource(SRC)) map.removeSource(SRC);
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [on, reconcile]);

  return null;
}
