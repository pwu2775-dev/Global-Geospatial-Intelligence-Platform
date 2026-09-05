/**
 * 立体路网图层（infrastructure-roads-3d）：按当前视野向 /osint/roads3d 拉取 OSM
 * 主干道路，用 deck.gl PathLayer 以真实经纬度+估算高度（桥梁/隧道 layer 标签
 * 换算，见后端 _road3d_elevation）叠加渲染，立交桥/高架在视觉上真正悬空穿插，
 * 而不是 MapLibre fill-extrusion 挤多边形近似出的效果。
 *
 * 用 deck.gl 官方支持的 MapboxOverlay(interleaved:true) 叠加在 MapLibre 之上——
 * 渲染进同一个 WebGL 上下文，与底图共享相机/深度缓冲，不是简单盖一层 DOM/Canvas。
 * deck.gl 体积不小，只在这个图层第一次开启时动态 import，不进主 bundle。
 *
 * 道路密度高，仅在放大到城区级别（minzoom 见 layerRequirements.ts）才加载；
 * bbox 过大后端会拒绝（/osint/roads3d 的 0.08° 上限）。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { buildRoadPaths } from "../../utils/road3dPath";

const MINZ = 13;

export default function Road3DLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("infrastructure-roads-3d"));
  const activeRef = useRef(active); activeRef.current = active;
  const seq = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  // MapboxOverlay 实例只建一次，开关切换只改它的 layers（避免反复增删 WebGL 上下文）
  const overlayRef = useRef<any>(null);
  const pathLayerCtorRef = useRef<any>(null);

  const setOverlayData = useCallback((fc: GeoJSON.FeatureCollection | null) => {
    const overlay = overlayRef.current;
    const PathLayer = pathLayerCtorRef.current;
    if (!overlay || !PathLayer) return;
    const data = fc ? buildRoadPaths(fc) : [];
    if (!data.length) { overlay.setProps({ layers: [] }); return; }
    const getPath = (d: { path: [number, number, number][] }) => d.path;
    // 深色描边（casing）+ 窄一圈的实色路面：互通立交处相邻匝道/上下行车道
    // 紧挨在一起时，纯色宽带会糊成一整片分不清界线（2026-09-04 用户反馈），
    // 加一层比路面宽、颜色更深的"底衬"能让每条道都读出独立的边缘——
    // 数字地图画路网的通用手法，不是新发明。
    const casing = new PathLayer({
      id: "ggip-roads3d-casing",
      data,
      pickable: false,
      widthUnits: "meters",
      widthMinPixels: 2.4,
      capRounded: true,
      jointRounded: true,
      getPath,
      getColor: [10, 12, 18, 235] as [number, number, number, number],
      getWidth: (d: { width: number }) => d.width * 1.7,
    });
    const surface = new PathLayer({
      id: "ggip-roads3d-path",
      data,
      pickable: false,
      widthUnits: "meters",
      widthMinPixels: 1.1,
      capRounded: true,
      jointRounded: true,
      getPath,
      getColor: (d: { color: [number, number, number, number] }) => d.color,
      getWidth: (d: { width: number }) => d.width,
    });
    overlay.setProps({ layers: [casing, surface] });
  }, []);

  const fetchViewport = useCallback(() => {
    if (!map) return;
    if (map.getZoom() < MINZ) { setOverlayData(null); return; }
    const b = map.getBounds();
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
    const id = ++seq.current;
    // Overpass 对密集城区（立交桥/高架数据量大）可能要 15s 以上才回——后端给了
    // 60s 耐心（httpx timeout=60），前端默认 15s 会先于后端超时把请求掐掉，
    // 图层直接显示"请求超时"而实际数据可能几秒后才姗姗来迟（2026-09-04 用户
    // 反馈：三藩市 I-280/US-101 立交实测复现）。单独放宽这一个请求的超时。
    apiClient.get("/osint/roads3d", { params: { bbox }, timeout: 45000 })
      .then((r) => { if (id === seq.current) setOverlayData(r.data ?? null); })
      .catch(() => { /* 静默失败，图层错误状态由 axios 拦截器统一标红 */ });
  }, [map, setOverlayData]);

  const onMoveEnd = useCallback(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(fetchViewport, 550);
  }, [fetchViewport]);

  // 结构性：建 overlay（懒加载 deck.gl）、装/卸 map control；幂等，可安全重复调用
  useEffect(() => {
    if (!map) return;
    let cancelled = false;

    if (active && !overlayRef.current) {
      Promise.all([import("@deck.gl/mapbox"), import("@deck.gl/layers")]).then(([mb, layers]) => {
        if (cancelled || !map) return;
        pathLayerCtorRef.current = layers.PathLayer;
        const overlay = new mb.MapboxOverlay({ interleaved: true, layers: [] });
        overlayRef.current = overlay;
        map.addControl(overlay as unknown as maplibregl.IControl);
        fetchViewport();
      }).catch(() => { /* deck.gl 加载失败：图层保持无内容，不阻塞其它功能 */ });
    } else if (!active && overlayRef.current) {
      setOverlayData(null);
    }

    return () => { cancelled = true; };
  }, [map, active, fetchViewport, setOverlayData]);

  useEffect(() => {
    if (!map || !active) return;
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      clearTimeout(debounce.current);
    };
  }, [map, active, onMoveEnd]);

  // 组件真正卸载（离开地图视图）时才彻底移除 control，日常开关只清空数据
  useEffect(() => {
    return () => {
      if (map && overlayRef.current) {
        try { map.removeControl(overlayRef.current as unknown as maplibregl.IControl); } catch { /* */ }
      }
      overlayRef.current = null;
    };
  }, [map]);

  return null;
}
