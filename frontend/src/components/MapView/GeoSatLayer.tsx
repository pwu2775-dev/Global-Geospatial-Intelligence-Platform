/**
 * 静止卫星云图图层（weather-geosat）：GIBS 网络墨卡托瓦片，按 10 分钟一帧做动画。
 *
 * 播放不闪的做法：把当前时间跨度内的每一帧都建成一个 raster 源+图层（放在第一个符号层之前，
 * 标注仍在上面），只有当前帧 raster-opacity=用户透明度，其余为 0，切帧只是改透明度。
 * 播放时若下一帧的瓦片还没加载完就原地等待，不会跳出空白帧。
 * 帧数 = 跨度(1/3/6h)×6，瓦片只取视野内的，浏览器 HTTP 缓存承担重复访问。
 *
 * 加载窗口（utils/geoSat.frameWindow）：播放时全部帧可见（预加载）；暂停时只有当前帧及前后各一帧可见，
 * 其余设 visibility:none——MapLibre 不会为"没有可见图层的源"请求/上传瓦片。原先不管播不播放都让全部帧
 * "可见但透明度 0"，平移一下就是最多 36 份瓦片负载，是 26 个栅格图层里最大的一块开销。
 */

import { useCallback, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { GEOSAT_LAYER_ID, currentFrames, useGeoSatStore } from "../../store/geoSatStore";
import { findProduct, frameWindow, tileUrl } from "../../utils/geoSat";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const PREFIX = "ggip-geosat-";
const srcId = (i: number) => `${PREFIX}src-${i}`;
const lyrId = (i: number) => `${PREFIX}lyr-${i}`;

function removeAll(map: maplibregl.Map) {
  const style = map.getStyle();
  for (const l of style?.layers ?? []) if (l.id.startsWith(PREFIX)) map.removeLayer(l.id);
  for (const id of Object.keys(style?.sources ?? {})) if (id.startsWith(PREFIX)) map.removeSource(id);
}

function firstSymbolId(map: maplibregl.Map): string | undefined {
  for (const l of map.getStyle()?.layers ?? []) if (l.type === "symbol") return l.id;
  return undefined;
}

export default function GeoSatLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has(GEOSAT_LAYER_ID));
  const sat = useGeoSatStore((s) => s.sat);
  const product = useGeoSatStore((s) => s.product);
  const spanH = useGeoSatStore((s) => s.spanH);
  const latest = useGeoSatStore((s) => s.latest);
  const index = useGeoSatStore((s) => s.index);
  const opacity = useGeoSatStore((s) => s.opacity);
  const playing = useGeoSatStore((s) => s.playing);
  const speedMs = useGeoSatStore((s) => s.speedMs);
  const builtKey = useRef<string>("");
  const shown = useRef<number>(-1);
  const st = useGeoSatStore.getState;

  const framesNow = () => currentFrames(st());
  const keyNow = () => `${st().sat}|${st().product}|${framesNow().join(",")}`;

  // 开启时取最新时刻（并周期刷新：每 10 分钟）
  useEffect(() => {
    if (!active) return;
    void st().loadLatest();
    const t = setInterval(() => { if (!st().playing) void st().loadLatest(); }, 10 * 60_000);
    return () => clearInterval(t);
  }, [active, st]);

  /** 当前帧透明度 = 用户值、其余 0；加载窗口外的帧隐藏（不请求瓦片）。 */
  const applyFrames = useCallback(() => {
    if (!map) return;
    const frames = framesNow();
    const idx = st().index, op = st().opacity;
    const win = frameWindow(idx, frames.length, st().playing);
    for (let i = 0; i < frames.length; i++) {
      const id = lyrId(i);
      if (!map.getLayer(id)) continue;
      const want = i === idx ? op : 0;
      if (map.getPaintProperty(id, "raster-opacity") !== want) map.setPaintProperty(id, "raster-opacity", want);
      const vis = win[i] ? "visible" : "none";
      if (map.getLayoutProperty(id, "visibility") !== vis) map.setLayoutProperty(id, "visibility", vis);
    }
    shown.current = idx;
  }, [map, st]);

  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    const on = useMapStore.getState().activeLayerIds.has(GEOSAT_LAYER_ID);
    if (!on) { if (builtKey.current) { removeAll(map); builtKey.current = ""; st().setLoadedCount(0); } return; }
    const frames = framesNow();
    const prod = findProduct(st().sat, st().product);
    if (!frames.length || !prod) return;
    const key = keyNow();
    if (builtKey.current === key && map.getSource(srcId(0))) return;
    removeAll(map);
    const before = firstSymbolId(map);
    const win = frameWindow(st().index, frames.length, st().playing);
    frames.forEach((t, i) => {
      map.addSource(srcId(i), {
        type: "raster", tiles: [tileUrl(prod, t)], tileSize: 256, maxzoom: prod.maxZoom,
        attribution: "NASA GIBS · NOAA GOES-R · JMA Himawari",
      });
      map.addLayer({
        id: lyrId(i), type: "raster", source: srcId(i),
        layout: { visibility: win[i] ? "visible" : "none" },
        paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-resampling": "linear" },
      }, before);
    });
    builtKey.current = key;
    applyFrames();
  }, [map, st, applyFrames]);

  useReconcile(map, ensure);
  useEffect(() => { ensure(); }, [active, sat, product, spanH, latest, ensure]);
  useEffect(() => { if (active) applyFrames(); }, [active, index, opacity, playing, applyFrames]);

  // 已加载帧数（节流）。只数加载窗口内的帧：窗口外的源没有可见图层、不请求瓦片，
  // isSourceLoaded 对它恒为 true，数进去会把"已加载"虚报成 100%
  useEffect(() => {
    if (!map || !active) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const count = () => {
      timer = null;
      const n = framesNow().length;
      const win = frameWindow(st().index, n, st().playing);
      let ok = 0;
      for (let i = 0; i < n; i++) if (win[i] && map.getSource(srcId(i)) && map.isSourceLoaded(srcId(i))) ok++;
      if (ok !== st().loadedCount) st().setLoadedCount(ok);
    };
    const on = () => { if (!timer) timer = setTimeout(count, 400); };
    map.on("sourcedata", on); map.on("idle", on);
    on();
    return () => { map.off("sourcedata", on); map.off("idle", on); if (timer) clearTimeout(timer); };
  }, [map, active, playing, index, st]);

  // 播放：下一帧未加载完则原地等待
  useEffect(() => {
    if (!map || !active || !playing) return;
    const t = setInterval(() => {
      const n = framesNow().length;
      if (!n) return;
      const next = (st().index + 1) % n;
      if (map.getSource(srcId(next)) && !map.isSourceLoaded(srcId(next))) return;
      st().setIndex(next);
    }, speedMs);
    return () => clearInterval(t);
  }, [map, active, playing, speedMs, st]);

  useEffect(() => () => { if (map) try { removeAll(map); } catch { /* 地图已销毁 */ } }, [map]);
  return null;
}
