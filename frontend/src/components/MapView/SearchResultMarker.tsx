/**
 * 地点搜索命中标记 — 飞过去/拉伸镜头之后，地图上必须有一个我们自己画的
 * 标记点，否则用户在一堆同名的底图城市标签里根本认不出真正命中的是哪个点。
 *
 * 只在选中搜索结果时出现（mapStore.searchMarker），清空搜索框时消失。
 * 一次性入场动画，不做常驻循环——数据点闪烁应该表达状态变化，不是装饰。
 */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc } from "../../utils/html";

function buildMarkerEl(label: string): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "transform: translate(-50%, -100%); pointer-events: none;";
  // label 来自 Nominatim display_name（世界可写第三方数据），走 esc() 再拼 innerHTML。
  el.innerHTML = `
    <div style="display:flex; flex-direction:column; align-items:center; animation: ggipFadeUp 0.3s ease;">
      <svg width="22" height="28" viewBox="0 0 22 28" fill="none">
        <path d="M11 27C11 27 20 17.5 20 11C20 5.5 16 1 11 1C6 1 2 5.5 2 11C2 17.5 11 27 11 27Z"
          fill="rgba(6,12,20,0.92)" stroke="var(--accent-hi, #44ff88)" stroke-width="1.4"/>
        <circle cx="11" cy="11" r="3.5" fill="var(--accent-hi, #44ff88)"/>
      </svg>
      <span style="display:inline-block; margin-top:2px; padding:1px 5px; font-size:9px; font-family:var(--font-mono,monospace);
        color:var(--text-1,#e8e8e8); background:rgba(6,12,20,0.92); border:1px solid var(--border,#2a2a2a);
        white-space:nowrap; max-width:160px; overflow:hidden; text-overflow:ellipsis;">${esc(label)}</span>
    </div>
  `;
  return el;
}

export default function SearchResultMarker() {
  const map = useMap();
  const marker = useMapStore((s) => s.searchMarker);
  const mlMarkerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    mlMarkerRef.current?.remove();
    mlMarkerRef.current = null;
    if (!map || !marker) return;

    const el = buildMarkerEl(marker.label);
    const m = new maplibregl.Marker({ element: el, anchor: "bottom" })
      .setLngLat([marker.lon, marker.lat])
      .addTo(map);
    mlMarkerRef.current = m;

    return () => { m.remove(); mlMarkerRef.current = null; };
  }, [map, marker]);

  return null;
}
