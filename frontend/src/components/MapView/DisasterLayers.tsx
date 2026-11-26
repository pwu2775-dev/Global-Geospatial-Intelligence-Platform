/**
 * OSM 社区灾情范围图层（osint-disaster-extents）。
 *
 * 数据来自 OSM 社区的 damage:event / damage:type / damage:date 标注（2015 尼泊尔
 * 地震起形成的惯例），经后端受控 Overpass 查询转为 GeoJSON。口径必须讲清楚：
 * 这是"社区制图范围"，不是官方灾情边界；不含伤亡与损毁统计，数字类结论仍需
 * ReliefWeb / 官方通报核实——弹窗内固定展示该声明。
 *
 * 查询策略：视口对角跨度 ≤3°（后端同限）才请求；记录已拉取 bbox，视野未超出
 * 已覆盖范围时不重复请求（灾害标注稀疏，避免移动地图时连续打扰 Overpass）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import apiClient from "../../api/client";
import { esc, safeUrl } from "../../utils/html";
import { showSharedPopup, closeSharedPopup } from "../../utils/sharedPopup";
import { countFeaturesInRings } from "../../utils/spatialAnalysis";
import { layerStatus } from "../../store/layerStatusStore";
import { hasForegroundFeatureAt } from "./foregroundClickLayers";
import { styleReady } from "../../utils/styleReady";
import { syncGeoJSONData } from "../../utils/mapSourceSync";
import { currentLanguage } from "../../i18n/store";
import { fill, textOf } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], "p6aMapPopups", id, id), values ?? {});

const SRC = "ggip-disaster";
export const DISASTER_FILL = "ggip-disaster-fill";
const DISASTER_LINE = "ggip-disaster-line";
const DISASTER_PT = "ggip-disaster-pt";
export const DISASTER_PICK_LAYERS = [DISASTER_FILL, DISASTER_LINE, DISASTER_PT];
const OWNER = "disaster-osm";

const MAX_SPAN_DEG = 3.0;
const MIN_ZOOM = 7;              // 与 layerRequirements 的 minZoom 一致：灾害范围只在 zoom>=7 拉取
const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const DTYPE_ZH: Record<string, string> = {
  landslide: "disTypeLandslide",
  mudslide: "disTypeMudslide",
  debris_flow: "disTypeMudslide",
  flood: "disTypeFlood",
  earthquake: "disTypeEarthquake",
  "building_damage": "disTypeBuildingDamage",
  road_damage: "disTypeRoadDamage",
  yes: "disTypeGeneric",
};

type BBox = [number, number, number, number]; // south, west, north, east

function containsBBox(outer: BBox, inner: BBox): boolean {
  return outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
}

/** 请求框固定取视野中心 ±1.5°（满足后端 3° 跨度限制）：缩放/小幅平移后仍落在
 * 已拉取范围内，不重复请求 Overpass；全球视角下也只查中心附近一小块。 */
function clampBBox(bounds: { getSouth(): number; getWest(): number; getNorth(): number; getEast(): number }): BBox {
  const south = bounds.getSouth(), west = bounds.getWest();
  const north = bounds.getNorth(), east = bounds.getEast();
  const half = MAX_SPAN_DEG / 2;
  const latC = (south + north) / 2, lonC = (west + east) / 2;
  // 取整到 0.01°：视口中心常带浮点尾数，±1.5° 后跨度会算出 3.0000000000000036，
  // 被后端 3° 限制拒成 400；取整后跨度恒 ≤3°，缓存键也随之稳定
  const q = (v: number) => Math.round(v * 100) / 100;
  return [
    Math.max(-90, q(latC - half)),
    Math.max(-180, q(lonC - half)),
    Math.min(90, q(latC + half)),
    Math.min(180, q(lonC + half)),
  ];
}

/** 面状灾害范围内的已加载建筑数（轻量暴露参考，非损毁清单）。 */
async function buildingExposure(
  map: maplibregl.Map,
  rings: number[][][],
): Promise<{ state: "ok"; total: number } | { state: "unavailable" }> {
  const src = map.getSource("bld-src") as maplibregl.GeoJSONSource | undefined;
  if (!src || typeof src.getData !== "function") return { state: "unavailable" };
  try {
    const data = await src.getData();
    const { total } = countFeaturesInRings((data as GeoJSON.FeatureCollection).features || [], rings, "buildings", "id", "name");
    return { state: "ok", total };
  } catch {
    return { state: "unavailable" };
  }
}

export default function DisasterLayers() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-disaster-extents"));
  const [fc, setFc] = useState<GeoJSON.FeatureCollection>(EMPTY_FC);
  const fcRef = useRef(fc);
  fcRef.current = fc;
  const dataRef = useRef({ active, fc });
  dataRef.current = { active, fc };
  const fetchedBBoxRef = useRef<BBox | null>(null);
  const inflightRef = useRef<AbortController | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  // fetchForViewport 需要在自身的失败回调里安排重试，用 ref 打破自引用
  const fetchRef = useRef<() => void>(() => {});

  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (!dataRef.current.active) {
      for (const id of [DISASTER_PT, DISASTER_LINE, DISASTER_FILL]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: dataRef.current.fc });
    // 面做半透明底衬，受损路段（线）与标记点压在其上。
    // 过滤器必须包含 Multi*：灾害范围关系（multipolygon）是 MultiPolygon/MultiLineString，
    // 只匹配 Polygon/LineString 会把"主范围"整个滤掉。
    if (!map.getLayer(DISASTER_FILL)) map.addLayer({
      id: DISASTER_FILL, type: "fill", source: SRC,
      filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]],
      paint: {
        "fill-color": "#ff6a3a",
        "fill-opacity": 0.22,
      },
    } as any);
    if (!map.getLayer(DISASTER_LINE)) map.addLayer({
      id: DISASTER_LINE, type: "line", source: SRC,
      filter: ["in", ["geometry-type"], ["literal", ["LineString", "Polygon", "MultiLineString", "MultiPolygon"]]],
      paint: {
        "line-color": "#ff8a55",
        "line-width": 1.8,
        "line-opacity": 0.85,
      },
    } as any);
    if (!map.getLayer(DISASTER_PT)) map.addLayer({
      id: DISASTER_PT, type: "circle", source: SRC,
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": 6,
        "circle-color": "#ff5c3a",
        "circle-opacity": 0.7,
        "circle-stroke-color": "#ffd0c0",
        "circle-stroke-width": 1,
        "circle-stroke-opacity": 0.7,
      },
    } as any);
    const source = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    syncGeoJSONData(source, dataRef.current.fc);
  }, [map]);

  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, reconcile]);

  // ── 视口驱动的按需拉取 ──────────────────────────────────────────────────────
  const fetchForViewport = useCallback(() => {
    // 注意不要用 isStyleLoaded() 做门：图层开关是持久化的，页面刷新后组件会在
    // 样式就绪之前挂载并触发取数，若此处早退、之后又没有 moveend，就永远不取数。
    // 取数只是 axios 请求，与地图样式无关；图层/源的挂载才是 reconcile 的事。
    if (!map || !dataRef.current.active) return;
    if (map.getZoom() < MIN_ZOOM) {
      // 缩放级别过低时不请求也不渲染（口径与图层面板的前置提示一致）
      fetchedBBoxRef.current = null;
      setFc(EMPTY_FC);
      return;
    }
    const requested = clampBBox(map.getBounds());
    const prev = fetchedBBoxRef.current;
    if (prev && containsBBox(prev, requested)) return;   // 已覆盖，无需重复请求
    // 首次查询经慢镜像实测可达 50 秒以上：进行中不因平移的 moveend 中断重启，
    // 完成后若视野仍未被已拉取范围覆盖，下一次 moveend 会自动补拉
    if (inflightRef.current) return;
    const controller = new AbortController();
    inflightRef.current = controller;
    layerStatus.loading("osint-disaster-extents");
    apiClient.get("/humanitarian/osm-disaster", {
      params: { south: requested[0], west: requested[1], north: requested[2], east: requested[3] },
      signal: controller.signal,
      timeout: 120000,     // 慢镜像实测 50s+，apiClient 默认 15s 必超时
    }).then((r) => {
      if (controller.signal.aborted) return;
      fetchedBBoxRef.current = requested;
      const features: GeoJSON.Feature[] = r.data?.features ?? [];
      setFc({ type: "FeatureCollection", features });
      // 成功但为空 ≠ 静默：告诉用户信源正常，只是这里没有社区标注
      if (!features.length) {
        layerStatus.empty("osint-disaster-extents", tr("disEmpty"));
      }
    }).catch((err: unknown) => {
      // 5xx/网络错误=上游不可达，已由 axios 拦截器标红。镜像间歇 504 很常见（不动
      // 地图就不会有 moveend 重试），安排一次 10s 后的自动补拉；4xx 是确定性失败
      // （参数类错误），重试只会空转
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (controller.signal.aborted || (status != null && status < 500)) return;
      if (retryTimerRef.current != null) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        fetchRef.current();
      }, 10000);
    })
      .finally(() => { if (inflightRef.current === controller) inflightRef.current = null; });
  }, [map]);
  fetchRef.current = fetchForViewport;

  useEffect(() => {
    if (!map || !active) return;
    fetchForViewport();
    const onMoveEnd = () => fetchForViewport();
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      if (retryTimerRef.current != null) { window.clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    };
  }, [map, active, fetchForViewport]);

  useEffect(() => {
    if (!map) return;
    const source = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (source && active) source.setData(fc);
  }, [fc, map, active]);

  // ── 点击 → 灾害事件卡片 ────────────────────────────────────────────────────
  useEffect(() => {
    if (!map) return;
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      // 面是底衬性质的大面积要素：命中更具体的要素（建筑/航班等）时让位
      if (f.layer.id === DISASTER_FILL && hasForegroundFeatureAt(map, e.point)) return;
      const p = (f.properties || {}) as Record<string, string>;
      const g = f.geometry;
      const geomType = g.type;
      const lngLat = e.lngLat;

      const title = p.name || p.event || tr("disFallbackTitle");
      const dtype = tr(DTYPE_ZH[p.dtype] ?? String(p.dtype ?? ""));
      const osmUrl = p.osm_type && p.osm_id
        ? `https://www.openstreetmap.org/${p.osm_type}/${p.osm_id}` : "";

      const exposure = (async (): Promise<string> => {
        if (geomType !== "Polygon" && geomType !== "MultiPolygon") return "";
        const rings = geomType === "Polygon"
          ? [(g as GeoJSON.Polygon).coordinates[0]]
          : (g as GeoJSON.MultiPolygon).coordinates.map((poly) => poly[0]);
        const result = await buildingExposure(map, rings);
        if (result.state !== "ok") {
          return `<div class="row"><span class="label">${tr("disLabelBuildingsInRange")}</span><span class="val">${tr("disBuildingLayerOff")}</span></div>`;
        }
        return `<div class="row"><span class="label">${tr("disLabelLoadedBuildings")}</span><span class="val">${tr("disBuildingsCount", { n: result.total })}</span></div>`;
      })();

      void (async () => {
        const exposureRow = await exposure;
        showSharedPopup(map, [lngLat.lng, lngLat.lat] as [number, number], `
          <div class="ggip-popup-inner">
            <div class="popup-title">${esc(title)}</div>
            ${p.event ? `<div class="row"><span class="label">${tr("disLabelEvent")}</span><span class="val">${esc(p.event)}</span></div>` : ""}
            ${dtype ? `<div class="row"><span class="label">${tr("disLabelType")}</span><span class="val">${esc(dtype)}</span></div>` : ""}
            ${p.date ? `<div class="row"><span class="label">${tr("disLabelDate")}</span><span class="val">${esc(p.date)}</span></div>` : ""}
            ${exposureRow}
            ${p.note ? `<div style="margin-top:6px;font-size:10px;line-height:1.6;opacity:.8">${esc(p.note).slice(0, 240)}</div>` : ""}
            ${osmUrl ? `<div style="margin-top:6px"><a href="${safeUrl(osmUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:10px">${tr("disLinkOsm")}</a></div>` : ""}
            <div style="margin-top:5px;font-size:9px;line-height:1.5;opacity:.55">
              ${tr("disDisclaimer1")} ${tr("disDisclaimer2")} ${tr("disDisclaimer3")}
            </div>
          </div>`, OWNER, { offset: 10, maxWidth: "300px" });
      })();
    };

    if (!active) return;
    for (const layer of DISASTER_PICK_LAYERS) map.on("click", layer, onClick);
    return () => {
      closeSharedPopup(OWNER);
      for (const layer of DISASTER_PICK_LAYERS) {
        try { map.off("click", layer, onClick); } catch { /* */ }
      }
    };
  }, [map, active]);

  // 卸载兜底（useReconcile 的 remove 只在回调触发时执行）
  useEffect(() => {
    if (!map) return;
    return () => {
      inflightRef.current?.abort();
      if (retryTimerRef.current != null) { window.clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
      closeSharedPopup(OWNER);
      for (const id of [DISASTER_PT, DISASTER_LINE, DISASTER_FILL]) {
        try { if (map.getLayer(id)) map.removeLayer(id); } catch { /* */ }
      }
      try { if (map.getSource(SRC)) map.removeSource(SRC); } catch { /* */ }
    };
  }, [map]);

  return null;
}
