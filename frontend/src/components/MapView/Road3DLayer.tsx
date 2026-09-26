/**
 * 立体路网图层（infrastructure-roads-3d）：按当前视野向 /osint/roads3d 拉取 OSM
 * 主干道路，用 deck.gl PathLayer 以真实经纬度+估算高度（桥梁/隧道 layer 标签
 * 换算，见后端 _road3d_elevation）叠加渲染，立交桥/高架在视觉上真正悬空穿插，
 * 而不是 MapLibre fill-extrusion 挤多边形近似出的效果。
 *
 * 用 deck.gl 官方支持的 MapboxOverlay(interleaved:true) 叠加在 MapLibre 之上——
 * 渲染进同一个 WebGL 上下文，与底图共享相机/深度缓冲，不是简单盖一层 DOM/Canvas。
 * 必须走 utils/deckOverlay 的共享 overlay：一张地图上有两个 interleaved overlay 会争抢
 * deck-layer-group 层位，后者 layerManager 停在 0 层、什么都不画且不报错（本图层曾因自建
 * overlay 与其它三维图层并存而整个不显示）。
 * deck.gl 体积不小，只在这个图层第一次开启时动态 import，不进主 bundle。
 *
 * 道路密度高，仅在放大到城区级别（minzoom 见 layerRequirements.ts）才加载；
 * bbox 过大后端会拒绝（/osint/roads3d 的 0.08° 上限）。
 */

import { useEffect, useRef, useCallback } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import apiClient from "../../api/client";
import { ensureDeckOverlay, setDeckLayerGroup, removeDeckLayerGroup } from "../../utils/deckOverlay";
import { buildRoadPaths, buildLaneMarkings, buildCrosswalks, realRoadWidth } from "../../utils/road3dPath";

const MINZ = 13;
const GROUP = "roads3d";
/** 车道线/人行横道只在此缩放级别及以上显示（与 Mapbox Standard 同为 z16：再远车道线只是一团噪点）。 */
export const DETAIL_MINZ = 16;

export default function Road3DLayer() {
  const map = useMap();
  const active = useMapStore((s) => s.activeLayerIds.has("infrastructure-roads-3d"));
  const activeRef = useRef(active); activeRef.current = active;
  const seq = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const pathLayerCtorRef = useRef<any>(null);
  const fcRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const laneLines = useMapStore((s) => s.roadLaneLines);
  const crosswalks = useMapStore((s) => s.roadCrosswalks);

  const renderOverlay = useCallback(() => {
    const PathLayer = pathLayerCtorRef.current;
    if (!map || !PathLayer) return;
    const fc = fcRef.current;
    const st = useMapStore.getState();
    const detail = !!map && map.getZoom() >= DETAIL_MINZ;
    const wantLanes = detail && st.roadLaneLines;
    const wantZebra = detail && st.roadCrosswalks;
    // 显示车道线/斑马线时路面必须按真实宽度（车道数×3.25m）画，否则标线会溢出示意性窄路面
    const realWidth = wantLanes || wantZebra;
    const data = fc ? buildRoadPaths(fc) : [];
    if (!data.length) { void setDeckLayerGroup(map, GROUP, []); return; }
    // 深度测试关闭 + 按高度分档的"画家算法"（2026-09-26 用户反馈倾斜视角出现黑色条纹闪烁）：
    // 贴地的 deck 几何与 MapLibre 自己写入深度缓冲的底图图层在深度上"打架"——MapLibre 对
    // 二维图层按图层序在 NDC 里做深度偏移，倾斜越大对应的世界距离越大，几厘米~几十厘米的抬升
    // 根本压不住（实测：真实 GPU 上是黑白条纹闪烁，软件渲染下贴地道路整片消失，只剩 6m 以上的高架）。
    // 所以这几层不参与深度测试，改成按高度分档从低到高依次画（隧道→地面→一层高架→…），
    // 每档内部先描边、再路面、再标线，上层桥永远盖在下层路上，标线永远盖在自己的路面上。
    const noDepth = { depthCompare: "always", depthWriteEnabled: false };
    // 深色描边（casing）+ 窄一圈的实色路面：互通立交处相邻匝道/上下行车道
    // 紧挨在一起时，纯色宽带会糊成一整片分不清界线（2026-09-04 用户反馈），
    // 加一层比路面宽、颜色更深的"底衬"能让每条道都读出独立的边缘——
    // 数字地图画路网的通用手法，不是新发明。
    const markings = [
      ...(wantLanes ? buildLaneMarkings(data) : []),
      ...(wantZebra ? buildCrosswalks(fc) : []),
    ];
    const tiers = [...new Set([...data.map((d) => d.elevation), ...markings.map((m) => m.elevation)])].sort((x, y) => x - y);
    const layers: any[] = [];
    for (const t of tiers) {
      const roads = data.filter((d) => d.elevation === t);
      if (roads.length) {
        layers.push(new PathLayer({
          id: `ggip-roads3d-casing-${t}`,
          data: roads,
          pickable: false,
          parameters: noDepth,
          widthUnits: "meters",
          widthMinPixels: 2.4,
          // 真实路宽时圆头会在每段路的端点鼓出一个大圆斑，改平头；示意窄路面仍用圆头衔接
          capRounded: !realWidth,
          jointRounded: true,
          getPath: (d: { path: [number, number, number][] }) => d.path,
          getColor: [10, 12, 18, 235] as [number, number, number, number],
          getWidth: (d: { width: number }) => (realWidth ? realRoadWidth(d as any) + 1.6 : d.width * 1.7),
        }));
        layers.push(new PathLayer({
          id: `ggip-roads3d-path-${t}`,
          data: roads,
          pickable: false,
          parameters: noDepth,
          widthUnits: "meters",
          widthMinPixels: 1.1,
          capRounded: !realWidth,
          jointRounded: true,
          getPath: (d: { path: [number, number, number][] }) => d.path,
          getColor: (d: { color: [number, number, number, number] }) => d.color,
          getWidth: (d: { width: number }) => (realWidth ? realRoadWidth(d as any) : d.width),
        }));
      }
      const marks = markings.filter((m) => m.elevation === t);
      if (marks.length) {
        layers.push(new PathLayer({
          id: `ggip-roads3d-markings-${t}`,
          data: marks,
          pickable: false,
          parameters: noDepth,
          widthUnits: "meters",
          widthMinPixels: 0.9,
          getPath: (d: { path: [number, number, number][] }) => d.path,
          getColor: (d: { kind: string }) => (d.kind === "center" ? [255, 214, 64, 245] : d.kind === "zebra" ? [255, 255, 255, 235] : [255, 255, 255, 215]),
          getWidth: (d: { kind: string }) => (d.kind === "zebra" ? 0.5 : d.kind === "center" ? 0.2 : 0.16),
        }));
      }
    }
    void setDeckLayerGroup(map, GROUP, layers);
  }, [map]);

  const setOverlayData = useCallback((fc: GeoJSON.FeatureCollection | null) => {
    fcRef.current = fc;
    renderOverlay();
  }, [renderOverlay]);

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

  // 共享 overlay 必须在地图挂载时就建好（推迟到勾选时再建会让 deck 层停在 0 层，见 deckOverlay.ts）
  useEffect(() => { if (map) void ensureDeckOverlay(map); }, [map]);

  // 开启时懒加载 PathLayer 构造器并拉数据；关闭时撤下本组图层（overlay 由 deckOverlay 共享，不在此销毁）
  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    if (active) {
      if (pathLayerCtorRef.current) fetchViewport();
      else {
        import("@deck.gl/layers").then((layers) => {
          if (cancelled) return;
          pathLayerCtorRef.current = layers.PathLayer;
          fetchViewport();
        }).catch(() => { /* deck.gl 加载失败：图层保持无内容，不阻塞其它功能 */ });
      }
    } else {
      fcRef.current = null;
      void setDeckLayerGroup(map, GROUP, []);
    }
    return () => { cancelled = true; };
  }, [map, active, fetchViewport]);

  // 设置开关变化 / 缩放跨过 z16 时重画（不重新请求数据）
  useEffect(() => { renderOverlay(); }, [laneLines, crosswalks, renderOverlay]);
  useEffect(() => {
    if (!map || !active) return;
    let was = map.getZoom() >= DETAIL_MINZ;
    const onZoom = () => {
      const now = map.getZoom() >= DETAIL_MINZ;
      if (now !== was) { was = now; renderOverlay(); }
    };
    map.on("zoom", onZoom);
    return () => { map.off("zoom", onZoom); };
  }, [map, active, renderOverlay]);

  useEffect(() => {
    if (!map || !active) return;
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      clearTimeout(debounce.current);
    };
  }, [map, active, onMoveEnd]);

  // 组件真正卸载（离开地图视图）时撤下本组图层
  useEffect(() => () => { if (map) removeDeckLayerGroup(map, GROUP); }, [map]);

  return null;
}
