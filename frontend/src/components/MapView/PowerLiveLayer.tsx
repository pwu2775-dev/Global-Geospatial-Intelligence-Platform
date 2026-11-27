/**
 * 电力实时数据地图标注："energy-live-power" 图层。
 *
 * 只标注真正有实时数据支撑的点位：美国精选 40 个平衡区域(BA，坐标见后端
 * power.py 的 US_BAS，人工核实的近似位置) + 英国全国口径一个点。不放
 * Electricity Maps 的全球分区目录——那部分没有坐标也没有实时数值，放到
 * PowerPanel 里做纯名录展示，不在地图上编造标注。
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { usePowerStore } from "../../store/powerStore";
import { useReconcile } from "../../hooks/useReconcile";
import apiClient from "../../api/client";
import { esc } from "../../utils/html";
import { setPaintIfChanged } from "../../utils/mapSourceSync";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";
import { p7BaName, p7PowerNote } from "../../i18n/catalogs/p7Power";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const SRC = "ggip-power-live-src";
const HALO = "ggip-power-live-halo";
const POINT = "ggip-power-live-point";
export const POWER_LIVE_PICK_LAYERS = [HALO, POINT];
export const POWER_LIVE_LAYER_ID = "energy-live-power";

const UK_POINT = { id: "UK", name: "powerUkMarker", lon: -1.898, lat: 52.489 };

type PowerMarker = { id: string; name: string; lon: number; lat: number; kind: "us" | "uk" };

function emptyCollection(): GeoJSON.FeatureCollection { return { type: "FeatureCollection", features: [] }; }
function toCollection(markers: PowerMarker[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: markers.map((m) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [m.lon, m.lat] },
      properties: m,
    })),
  };
}

function removeLayer(map: maplibregl.Map) {
  for (const id of POWER_LIVE_PICK_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

/** "US:CISO" -> "CISO"，"UK" -> "UK"：与 marker 的 properties.id 对齐比较。 */
function bareId(selected: string | null): string {
  if (!selected) return "__none__";
  return selected.startsWith("US:") ? selected.slice(3) : selected;
}

export default function PowerLiveLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(POWER_LIVE_LAYER_ID));
  const activeRef = useRef(active); activeRef.current = active;
  const regions = usePowerStore((s) => s.regions);
  const setRegions = usePowerStore((s) => s.setRegions);
  const setUsData = usePowerStore((s) => s.setUsData);
  const setUkData = usePowerStore((s) => s.setUkData);
  const selected = usePowerStore((s) => s.selected);
  const setSelected = usePowerStore((s) => s.setSelected);

  // 区域清单只拉一次即可（后端本身有 24h 缓存，这里只是避免每次挂载都重新请求）。
  useEffect(() => {
    if (!active || regions.length) return;
    apiClient.get("/power/us/regions")
      .then((r) => setRegions(r.data?.regions ?? []))
      .catch(() => { /* LayerPanel 的状态点会标红，面板里各区域按需重试 */ });
  }, [active, regions.length, setRegions]);

  const markers = useMemo<PowerMarker[]>(() => [
    ...regions.map((r) => ({ ...r, kind: "us" as const })),
    { ...UK_POINT, kind: "uk" as const },
  ], [regions]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!activeRef.current) {
      try { removeLayer(map); } catch { /* 样式重置，下次 reconcile 会再清理 */ }
      return;
    }
    try {
      if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: emptyCollection() });
      const highlightId = bareId(selected);
      if (!map.getLayer(HALO)) {
        map.addLayer({
          id: HALO, type: "circle", source: SRC,
          paint: {
            "circle-radius": ["case", ["==", ["get", "id"], highlightId], 16, 9],
            "circle-color": "#3ddc84", "circle-opacity": 0.20,
          },
        } as any);
      } else {
        // 必须"有变化才写"：本回调挂在 reconcile 上，每次 setPaintProperty 都会触发
        // styledata→reconcile→再写，自激成帧率级重绘循环（多图层严重卡顿根因之一）
        setPaintIfChanged(map, HALO, "circle-radius", ["case", ["==", ["get", "id"], highlightId], 16, 9]);
      }
      if (!map.getLayer(POINT)) {
        map.addLayer({
          id: POINT, type: "circle", source: SRC,
          paint: {
            "circle-radius": ["case", ["==", ["get", "id"], highlightId], 7, 4],
            "circle-color": "#3ddc84", "circle-stroke-color": "#e8fff3", "circle-stroke-width": 1.2,
          },
        } as any);
      } else {
        setPaintIfChanged(map, POINT, "circle-radius", ["case", ["==", ["get", "id"], highlightId], 7, 4]);
      }
    } catch { /* 不依赖 isStyleLoaded，交由 reconcile 重试 */ }
  }, [map, selected]);
  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, reconcile]);

  useEffect(() => {
    if (!map || !active) return;
    const source = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    source?.setData(toCollection(markers));
  }, [map, active, markers]);

  // 点击标注：拉取该区域实时数据、写入 store（供面板同步展开）、弹出摘要 popup。
  useEffect(() => {
    if (!map || !active) return;
    const onClick = (event: maplibregl.MapLayerMouseEvent) => {
      const props = event.features?.[0]?.properties;
      if (!props) return;
      const kind = props.kind as "us" | "uk";
      const id = String(props.id);
      const rawName = String(props.name);
      const language = currentLanguage();
      const name = kind === "uk" ? tr(rawName) : p7BaName(id, language) ?? rawName;
      const noteText = (note: unknown, fallback: string) =>
        p7PowerNote(typeof note === "string" ? note : undefined, language) ?? (typeof note === "string" ? note : fallback);
      const lon = Number(props.lon), lat = Number(props.lat);
      setSelected(kind === "uk" ? "UK" : `US:${id}`);
      const popup = new maplibregl.Popup({ closeButton: true, maxWidth: "280px" })
        .setLngLat([lon, lat])
        .setHTML(`<small>${tr("powerLoading", { name: esc(name) })}</small>`)
        .addTo(map);
      if (kind === "uk") {
        apiClient.get("/power/uk").then((r) => {
          const data = r.data;
          setUkData(data);
          const top = [...(data?.generation ?? [])].sort((a: { perc: number }, b: { perc: number }) => b.perc - a.perc)[0];
          popup.setHTML(
            data?.enabled
              ? `<strong>${esc(name)}</strong><br/><small>${tr("powerCarbonIntensity", {
                v: esc(String(data.intensity?.actual ?? "—")),
                index: data.intensity?.index ? tr("powerIndexSuffix", { v: esc(String(data.intensity.index)) }) : "",
              })}`
                + (top ? `<br/>${tr("powerTopFuel", { fuel: esc(String(top.fuel)), pct: esc(String(top.perc)) })}` : "") + "</small>"
              : `<small>${esc(noteText(data?.note, tr("powerDataUnavailable")))}</small>`,
          );
        }).catch(() => popup.setHTML(`<small>${tr("powerRequestFailed")}</small>`));
      } else {
        apiClient.get("/power/us", { params: { ba: id } }).then((r) => {
          const data = r.data;
          setUsData(id, data);
          const top = [...(data?.generation ?? [])].sort((a: { value: number }, b: { value: number }) => b.value - a.value)[0];
          popup.setHTML(
            data?.enabled
              ? `<strong>${esc(name)}</strong><br/><small>${tr("powerDemand", {
                v: data.demand ? esc(String(Math.round(data.demand.value))) + " MWh" : "—",
              })}`
                + (top ? `<br/>${tr("powerTopName", { name: esc(String(top.name)), value: esc(String(Math.round(top.value))) })}` : "") + "</small>"
              : `<small>${esc(noteText(data?.note, tr("powerDataUnavailable")))}</small>`,
          );
        }).catch(() => popup.setHTML(`<small>${tr("powerRequestFailed")}</small>`));
      }
    };
    map.on("click", POINT, onClick);
    return () => { try { map.off("click", POINT, onClick); } catch { /* 样式重置 */ } };
  }, [map, active, setSelected, setUsData, setUkData]);

  useEffect(() => () => { if (map) { try { removeLayer(map); } catch { /* unmount */ } } }, [map]);

  return null;
}
