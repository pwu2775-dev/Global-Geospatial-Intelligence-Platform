/** 3DMR metadata points (MapLibre) plus one on-demand GLB Scenegraph. */

import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useReconcile } from "../../hooks/useReconcile";
import { esc } from "../../utils/html";
import { ensureDeckOverlay, setDeckLayerGroup, removeDeckLayerGroup } from "../../utils/deckOverlay";
import { useCatalog, textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const txAt = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

type Notice = { id: string; v?: Record<string, string | number> } | null;

const SRC = "ggip-3dmr-src";
const POINT = "ggip-3dmr-point";
const HALO = "ggip-3dmr-halo";
export const MODELS3D_PICK_LAYERS = [HALO, POINT];
const SEARCH_URL = "https://3dmr.eu/api/search/full";
const MIN_ZOOM = 10;
const GROUP_KEY = "modelrepo";

type ModelPoint = { id: string; lat: number; lon: number; title: string };

function emptyCollection(): GeoJSON.FeatureCollection { return { type: "FeatureCollection", features: [] }; }
function toCollection(models: ModelPoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: models.map((model) => ({
      type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [model.lon, model.lat] },
      properties: model,
    })),
  };
}
function haversine(a: maplibregl.LngLat, b: maplibregl.LngLat) {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians, dLon = (b.lng - a.lng) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
}

function removePoints(map: maplibregl.Map) {
  for (const id of MODELS3D_PICK_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SRC)) map.removeSource(SRC);
}

export default function ModelRepoLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("osint-3dmr"));
  const activeRef = useRef(active); activeRef.current = active;
  const ScenegraphLayerRef = useRef<any>(null);
  const requestSeq = useRef(0);
  // 模型加载与视口搜索各用各的序号：平移地图触发的 fetchViewport 不应作废在途的 GLB 下载。
  const loadSeq = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
  const [loading, setLoading] = useState<Notice>(null);
  const [searchNotice, setSearchNotice] = useState<Notice>(null);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!activeRef.current) {
      try { removePoints(map); } catch { /* Style reset; later reconcile will clean up. */ }
      return;
    }
    try {
      if (!map.getSource(SRC)) map.addSource(SRC, { type: "geojson", data: emptyCollection() });
      if (!map.getLayer(HALO)) map.addLayer({ id: HALO, type: "circle", source: SRC, minzoom: MIN_ZOOM,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 7, 17, 13], "circle-color": "#ffb23b", "circle-opacity": 0.22 } } as any);
      if (!map.getLayer(POINT)) map.addLayer({ id: POINT, type: "circle", source: SRC, minzoom: MIN_ZOOM,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 17, 6], "circle-color": "#ffb23b", "circle-stroke-color": "#fff3c4", "circle-stroke-width": 1.2 } } as any);
    } catch { /* Do not gate on isStyleLoaded; reconcile retries after style events. */ }
  }, [map]);
  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); }, [active, reconcile]);

  const clearModel = useCallback(() => {
    if (map) void setDeckLayerGroup(map, GROUP_KEY, []);
  }, [map]);

  const fetchViewport = useCallback(async () => {
    if (!map || !activeRef.current) return;
    if (map.getZoom() < MIN_ZOOM) {
      const source = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
      source?.setData(emptyCollection());
      setSearchNotice({ id: "modelZoomHint" });
      return;
    }
    const id = ++requestSeq.current;
    const bounds = map.getBounds();
    const center = map.getCenter();
    const radius = Math.min(5000, haversine(bounds.getSouthWest(), bounds.getNorthEast()) / 2);
    try {
      // Content-Type 必须是 text/plain，不能用 application/json：后者会让浏览器先发
      // CORS 预检 OPTIONS，而 3dmr.eu 不响应 OPTIONS，请求会直接 "Failed to fetch"。
      // text/plain 属于 CORS 简单请求、不触发预检，服务端照样按 JSON 解析请求体
      // （已在浏览器实测：application/json 失败，text/plain 返回 200 与正确数据）。
      // curl 不受 CORS 约束，所以这个问题只有在真实浏览器里才暴露得出来。
      const response = await fetch(SEARCH_URL, {
        method: "POST", headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ lat: center.lat, lon: center.lng, range: radius, format: ["id", "latitude", "longitude", "title"] }),
      });
      if (!response.ok) throw new Error(`3DMR search failed (${response.status})`);
      const rows: unknown = await response.json();
      const models: ModelPoint[] = Array.isArray(rows) ? rows.flatMap((row) => {
        if (!Array.isArray(row) || row.length < 4 || !Number.isFinite(Number(row[1])) || !Number.isFinite(Number(row[2]))) return [];
        return [{ id: String(row[0]), lat: Number(row[1]), lon: Number(row[2]), title: String(row[3] ?? txAt("modelUntitled")) }];
      }) : [];
      if (id === requestSeq.current) {
        (map.getSource(SRC) as maplibregl.GeoJSONSource | undefined)?.setData(toCollection(models));
        setSearchNotice(models.length ? null : { id: "modelEmpty" });
      }
    } catch {
      if (id === requestSeq.current) {
        (map.getSource(SRC) as maplibregl.GeoJSONSource | undefined)?.setData(emptyCollection());
        setSearchNotice({ id: "modelSearchFailed" });
      }
    }
  }, [map]);

  const onMoveEnd = useCallback(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { void fetchViewport(); }, 450);
  }, [fetchViewport]);

  useEffect(() => {
    if (!map || !active) return;
    map.on("moveend", onMoveEnd);
    void fetchViewport();
    return () => { map.off("moveend", onMoveEnd); clearTimeout(debounce.current); };
  }, [active, fetchViewport, map, onMoveEnd]);

  // overlay 必须在挂载时就建好（原因见 deckOverlay 模块注释）。
  useEffect(() => { if (map) void ensureDeckOverlay(map); }, [map]);

  useEffect(() => {
    if (!map || !active || ScenegraphLayerRef.current) return;
    let cancelled = false;
    import("@deck.gl/mesh-layers").then((mesh) => {
      if (cancelled) return;
      ScenegraphLayerRef.current = mesh.ScenegraphLayer;
    }).catch(() => { /* Optional GLB renderer unavailable; keep metadata points interactive. */ });
    return () => { cancelled = true; };
  }, [map, active]);

  useEffect(() => {
    if (!map || !active) return;
    const loadModel = async (event: maplibregl.MapLayerMouseEvent) => {
      const properties = event.features?.[0]?.properties;
      if (!properties) return;
      const model = { id: String(properties.id), lat: Number(properties.lat), lon: Number(properties.lon), title: String(properties.title || txAt("modelUntitled")) };
      const seq = ++loadSeq.current;
      // 竞态守卫：GLB 可能超 10 MB，下载窗口以秒计。期间再点另一个模型、
      // 关掉图层或卸载组件，都会让本次加载过期——每个 await 恢复后必须重新
      // 校验，过期就静默退出，不得再碰地图（图层/弹窗）或 loading 状态。
      const stale = () => seq !== loadSeq.current || !activeRef.current;
      clearModel(); // A GLB can exceed 10 MB: always release the previous one first.
      setLoading({ id: "modelLoading", v: { title: model.title } });
      try {
        const [info, modelResponse, loaders] = await Promise.all([
          fetch(`https://3dmr.eu/api/info/${encodeURIComponent(model.id)}`).then((r) => r.ok ? r.json() : null).catch(() => null),
          fetch(`https://3dmr.eu/api/model/${encodeURIComponent(model.id)}`),
          Promise.all([import("@loaders.gl/core"), import("@loaders.gl/gltf")]),
        ]);
        if (stale()) return;
        if (!modelResponse.ok) throw new Error(`3DMR model failed (${modelResponse.status})`);
        const ScenegraphLayer = ScenegraphLayerRef.current;
        if (!ScenegraphLayer) throw new Error("3D renderer unavailable");
        // Download and parse before mounting: this keeps the explicit loading state visible
        // throughout the potentially 10 MB transfer instead of letting ScenegraphLayer fetch silently.
        const scenegraph = await loaders[0].load(await modelResponse.arrayBuffer(), loaders[1].GLTFLoader);
        if (stale()) return;
        await setDeckLayerGroup(map, GROUP_KEY, [new ScenegraphLayer({
          id: "ggip-3dmr-scenegraph", data: [model], scenegraph,
          // glTF 约定 Y 轴朝上，而 deck.gl 的地理坐标是 Z 轴朝上；roll 取 90°
          // 才能把模型立起来，用 [0,0,0] 会让它整个横躺在地面上。
          // （实测该模型 POSITION 包围盒高 301，与埃菲尔铁塔真实 300m 吻合，
          //  说明单位本来就是米，sizeScale 保持 1 即可。）
          getPosition: (d: ModelPoint) => [d.lon, d.lat, 0], getOrientation: [0, 0, 90], pickable: false,
        })]);
        if (stale()) { // setDeckLayerGroup 内部也要等 overlay，期间过期会在注册表里重新挂回本组——撤干净
          clearModel();
          return;
        }
        // 3dmr.eu 是众包平台，title/desc/author 全是任何人都能上传的用户内容，
        // 直接拼进 setHTML 就是一个 XSS 向量——本仓库对此有明确规则：外部字段
        // 必须走 utils/html 的 esc()。
        const details = info ? [info.author, info.date, info.license].filter(Boolean).map((v) => esc(String(v))).join(" · ") : "";
        new maplibregl.Popup({ closeButton: true, maxWidth: "320px" })
          .setLngLat([model.lon, model.lat])
          .setHTML(
            `<strong>${esc(model.title)}</strong>`
            + (details ? `<br/><small>${details}</small>` : "")
            + (info?.desc ? `<br/><small>${esc(String(info.desc))}</small>` : ""),
          )
          .addTo(map);
      } catch {
        if (stale()) return; // 过期加载的失败提示属于旧目标，不弹
        clearModel();
        new maplibregl.Popup({ closeButton: true }).setLngLat([model.lon, model.lat]).setText(txAt("modelLoadFailed")).addTo(map);
      } finally {
        // 只有过期前仍是最新一次加载时才清提示：先完成的旧请求若在这里
        // 无条件 setLoading(null)，会把后一次加载的「加载中」提示提前掐掉。
        if (!stale()) setLoading(null);
      }
    };
    map.on("click", POINT, loadModel);
    return () => { try { map.off("click", POINT, loadModel); } catch { /* style reset */ } };
  }, [active, clearModel, map]);

  useEffect(() => {
    if (active) return;
    // 自增两个序号：让视口搜索与在途模型加载都作废（否则下载完成后仍会把
    // 图层和弹窗加回已关闭的图层）。
    ++requestSeq.current;
    ++loadSeq.current;
    clearModel();
    setLoading(null);
  }, [active, clearModel]);

  useEffect(() => () => {
    ++loadSeq.current; // 卸载时作废在途加载：await 恢复后不得再挂图层/弹窗
    if (map) removeDeckLayerGroup(map, GROUP_KEY);
  }, [map]);

  const notice = loading || searchNotice;
  return notice ? <div style={{ position: "absolute", top: 58, left: "50%", transform: "translateX(-50%)", zIndex: 30, padding: "8px 12px", background: "var(--bg-1)", border: "1px solid var(--border)", color: "var(--text-1)", fontSize: 12 }}>{tx(notice.id, notice.v)}</div> : null;
}
