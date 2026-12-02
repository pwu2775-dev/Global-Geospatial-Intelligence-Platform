/** Agent 研判标注：原生 GeoJSON 图层，绝不把不可信标注文本当作指令执行。 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import apiClient from "../../api/client";
import { useAgentFocusStore } from "../../store/agentFocusStore";
import { esc, safeUrl } from "../../utils/html";
import { closeSharedPopup, showSharedPopup } from "../../utils/sharedPopup";
import { useReconcile } from "../../hooks/useReconcile";
import { useMap } from "./MapView";
import {
  readFocusMessage,
  shouldAutoFollow,
  splitAgentAnnotations,
  type AgentFocus,
  type AgentFocusLayers,
} from "./agentFocusUtils";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";
import { isDemo } from "../../demo";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], "p6aMapLayers", id);
  return v ? fill(s, v) : s;
};

const SOURCE_POINT = "ggip-agent-focus-point";
const SOURCE_LINE = "ggip-agent-focus-line";
const SOURCE_POLYGON = "ggip-agent-focus-polygon";
const LAYER_POINT_HALO = "ggip-agent-focus-point-halo";
const LAYER_POINT = "ggip-agent-focus-point";
const LAYER_LINE = "ggip-agent-focus-line";
const LAYER_POLYGON_FILL = "ggip-agent-focus-polygon-fill";
const LAYER_POLYGON_OUTLINE = "ggip-agent-focus-polygon-outline";
const POPUP_OWNER = "agent-focus";
const WS_BASE = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws`;

const EMPTY_LAYERS: AgentFocusLayers = {
  points: { type: "FeatureCollection", features: [] },
  lines: { type: "FeatureCollection", features: [] },
  polygons: { type: "FeatureCollection", features: [] },
};

type FocusResponse = { focus: AgentFocus | null };

/** WebSocket 断线后的重连间隔。后端 --reload 在开发时很频繁，不能一断永失联。 */
const WS_RETRY_MS = 5000;

function focusErrorMessage(error: unknown): string {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === "string" ? detail : tx("focusErrorUnavailable");
}

function mapColor(variable: "--accent-hi" | "--accent-dim"): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}

function renderProperties(properties: Record<string, unknown>): string {
  const entries = Object.entries(properties).slice(0, 50);
  if (!entries.length) return `<div class="row"><span class="label">${tx("focusProperties")}</span><span class="val">—</span></div>`;
  return entries.map(([key, value]) => {
    if (/^(?:url|uri|href|link|source_url)$/i.test(key)) {
      const href = safeUrl(value);
      return `<div class="row"><span class="label">${esc(key, "")}</span><span class="val"><a href="${href}" target="_blank" rel="noopener noreferrer">${esc(value)}</a></span></div>`;
    }
    return `<div class="row"><span class="label">${esc(key, "")}</span><span class="val">${esc(value)}</span></div>`;
  }).join("");
}

function flyToFocus(map: maplibregl.Map, focus: AgentFocus) {
  // 相机缓动是由渲染循环驱动的：底图样式没加载出来时，动画会一直停在起点
  // （isMoving 恒为 true 而 center 纹丝不动），表现成"自动跟随没生效"。
  // 本项目底图不可用是真实会发生的状态（见 MapTiler 密钥失效的历史问题），
  // 所以这种时候直接瞬移——宁可少一段动画，也不能让 Agent 推来的聚焦落空。
  const duration = map.isStyleLoaded() ? 1000 : 0;
  if (focus.bbox) {
    map.fitBounds([[focus.bbox[0], focus.bbox[1]], [focus.bbox[2], focus.bbox[3]]], {
      padding: 80, duration, essential: true,
    });
  } else if (focus.center) {
    map.flyTo({ center: focus.center, zoom: focus.zoom ?? map.getZoom(), duration, essential: true });
  }
}

export default function AgentFocusLayer() {
  const map = useMap();
  const focus = useAgentFocusStore((state) => state.focus);
  const layerEnabled = useAgentFocusStore((state) => state.layerEnabled);
  const autoFollow = useAgentFocusStore((state) => state.autoFollow);
  const locateRequest = useAgentFocusStore((state) => state.locateRequest);
  const setFocus = useAgentFocusStore((state) => state.setFocus);
  const setChannelStatus = useAgentFocusStore((state) => state.setChannelStatus);
  const data = useMemo(() => splitAgentAnnotations(focus?.annotations), [focus?.annotations]);
  const dataRef = useRef<AgentFocusLayers>(EMPTY_LAYERS);
  const seenFocusRef = useRef<AgentFocus | null>(null);
  const autoFollowRef = useRef(autoFollow);
  autoFollowRef.current = autoFollow;

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [LAYER_POINT, LAYER_POINT_HALO, LAYER_LINE, LAYER_POLYGON_OUTLINE, LAYER_POLYGON_FILL]) {
      if (map.getLayer(id)) map.removeLayer(id);
    }
    for (const id of [SOURCE_POINT, SOURCE_LINE, SOURCE_POLYGON]) {
      if (map.getSource(id)) map.removeSource(id);
    }
  }, [map]);

  // 不以 isStyleLoaded() 为门：样式/瓦片流式变化时直接尝试，失败交给调度器下次自愈。
  const reconcile = useCallback(() => {
    if (!map) return;
    // 没有标注时也不挂源：3 个空 geojson 源同样要每帧参与瓦片覆盖计算与三维地形纹理准备
    const d = dataRef.current;
    const empty = !d.points.features.length && !d.lines.features.length && !d.polygons.features.length;
    if (!layerEnabled || empty) { remove(); return; }
    try {
      if (!map.getSource(SOURCE_POINT)) map.addSource(SOURCE_POINT, { type: "geojson", data: dataRef.current.points });
      if (!map.getSource(SOURCE_LINE)) map.addSource(SOURCE_LINE, { type: "geojson", data: dataRef.current.lines });
      if (!map.getSource(SOURCE_POLYGON)) map.addSource(SOURCE_POLYGON, { type: "geojson", data: dataRef.current.polygons });

      const accent = mapColor("--accent-hi");
      const accentDim = mapColor("--accent-dim");
      if (!map.getLayer(LAYER_POLYGON_FILL)) map.addLayer({
        id: LAYER_POLYGON_FILL, type: "fill", source: SOURCE_POLYGON,
        paint: { "fill-color": accentDim, "fill-opacity": 0.8 },
      });
      if (!map.getLayer(LAYER_POLYGON_OUTLINE)) map.addLayer({
        id: LAYER_POLYGON_OUTLINE, type: "line", source: SOURCE_POLYGON,
        paint: { "line-color": accent, "line-width": 2, "line-dasharray": [2, 1], "line-opacity": 0.95 },
      });
      if (!map.getLayer(LAYER_LINE)) map.addLayer({
        id: LAYER_LINE, type: "line", source: SOURCE_LINE,
        paint: { "line-color": accent, "line-width": 2.5, "line-dasharray": [2, 1], "line-opacity": 0.95 },
      });
      if (!map.getLayer(LAYER_POINT_HALO)) map.addLayer({
        id: LAYER_POINT_HALO, type: "circle", source: SOURCE_POINT,
        paint: { "circle-radius": 10, "circle-color": accentDim, "circle-stroke-color": accent, "circle-stroke-width": 1.5 },
      });
      if (!map.getLayer(LAYER_POINT)) map.addLayer({
        id: LAYER_POINT, type: "circle", source: SOURCE_POINT,
        paint: { "circle-radius": 3.5, "circle-color": accent, "circle-stroke-color": accent, "circle-stroke-width": 1 },
      });
    } catch {
      // MapLibre 正处于样式替换时会拒绝操作；useReconcile 将在下一个生命周期事件重试。
    }
  }, [layerEnabled, map, remove]);

  const syncData = useCallback(() => {
    if (!map || !layerEnabled) return;
    reconcile();
    try {
      (map.getSource(SOURCE_POINT) as maplibregl.GeoJSONSource | undefined)?.setData(dataRef.current.points);
      (map.getSource(SOURCE_LINE) as maplibregl.GeoJSONSource | undefined)?.setData(dataRef.current.lines);
      (map.getSource(SOURCE_POLYGON) as maplibregl.GeoJSONSource | undefined)?.setData(dataRef.current.polygons);
    } catch {
      // 样式切换中的 source 可能已被清空，交由下一次 reconcile 恢复。
    }
  }, [layerEnabled, map, reconcile]);

  useReconcile(map, reconcile);

  useEffect(() => {
    dataRef.current = data;
    syncData();
  }, [data, syncData]);

  useEffect(() => {
    if (layerEnabled) syncData();
    else remove();
  }, [layerEnabled, remove, syncData]);

  useEffect(() => {
    if (!map || focus === seenFocusRef.current) return;
    seenFocusRef.current = focus;
    if (shouldAutoFollow(autoFollowRef.current, focus)) flyToFocus(map, focus!);
  }, [focus, map]);

  useEffect(() => {
    if (map && locateRequest) flyToFocus(map, locateRequest.focus);
  }, [locateRequest, map]);

  useEffect(() => {
    // 演示模式不提供 MCP：不建焦点通道，也不去读 /mcp/focus
    if (isDemo) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    const loadFocus = async () => {
      try {
        const { data: response } = await apiClient.get<FocusResponse>("/mcp/focus");
        if (disposed) return;
        setFocus(response && typeof response.focus === "object" ? response.focus : null);
        setChannelStatus(true);
      } catch (error) {
        if (!disposed) setChannelStatus(false, focusErrorMessage(error));
      }
    };

    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = async () => {
      await loadFocus();
      if (disposed) return;
      try {
        socket = new WebSocket(`${WS_BASE}/mcp/focus`);
        socket.onmessage = (event) => {
          try {
            const focus = readFocusMessage(event.data);
            if (focus === undefined) return; // 首包 connected 之类的控制消息，忽略。
            setFocus(focus);
            setChannelStatus(true);
          } catch {
            // 非 JSON 推送无法安全解释为焦点数据，忽略。
          }
        };
        socket.onerror = () => {
          if (!disposed) setChannelStatus(false, tx("focusChannelDown"));
        };
        // 后端重启（开发时的 --reload 尤其频繁）或网络抖动都会断开连接。不重连
        // 的话，面板会永远停在最后一条聚焦上且毫无提示——用户以为 Agent 没动作，
        // 实际是通道断了。重连时会重新拉一次当前聚焦，补齐断线期间错过的状态。
        socket.onclose = () => {
          if (disposed) return;
          setChannelStatus(false, tx("focusReconnecting"));
          retryTimer = setTimeout(() => { void connect(); }, WS_RETRY_MS);
        };
      } catch {
        if (!disposed) setChannelStatus(false, tx("focusChannelDown"));
      }
    };

    void connect();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [setChannelStatus, setFocus]);

  useEffect(() => {
    if (!map) return;
    const onClick = (event: maplibregl.MapMouseEvent) => {
      const layers = [LAYER_POINT, LAYER_LINE, LAYER_POLYGON_FILL].filter((id) => !!map.getLayer(id));
      if (!layers.length) return;
      const feature = map.queryRenderedFeatures(event.point, { layers })[0];
      if (!feature) return;
      const properties = feature.properties && typeof feature.properties === "object" ? feature.properties : {};
      showSharedPopup(map, event.lngLat, `
        <div class="ggip-popup-inner">
          <div class="popup-title">${tx("focusPopupTitle")}</div>
          <div style="margin:3px 0 6px;font-size:9px;line-height:1.45;opacity:.75">${tx("focusPopupDisclaimer")}</div>
          ${renderProperties(properties)}
        </div>`, POPUP_OWNER, { offset: 10, maxWidth: "280px" });
    };
    map.on("click", onClick);
    return () => { map.off("click", onClick); closeSharedPopup(POPUP_OWNER); };
  }, [map]);

  useEffect(() => () => { remove(); closeSharedPopup(POPUP_OWNER); }, [remove]);

  return null;
}
