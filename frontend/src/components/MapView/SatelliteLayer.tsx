/**
 * 在轨航天器图层 — Celestrak TLE + satellite.js (SGP4) 客户端实时推算。
 * 支持类别多选；点击显示轨道地面轨迹并在右侧详情面板显示信息。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import * as satellite from "satellite.js";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const SRC = "ggip-sats";
const LYR = "ggip-sats-layer";
const LBL = "ggip-sats-label";
const ORB_SRC = "ggip-sat-orbit";
const ORB_LYR = "ggip-sat-orbit-line";

const GROUP_COLOR: Record<string, string> = {
  stations: "#ff5060", weather: "#48d0ff", gnss: "#ffd040", starlink: "#a0e060",
  science: "#c060ff", geo: "#ff9030", resource: "#40e0c0", galileo: "#6090ff", beidou: "#ff70b0",
};

interface Sat { name: string; norad: string; group: string; groupName: string; rec: any; }

// 生成航天器标记图标（多种样式：角框/圆点/十字/环/十字准星），供 symbol 图层使用
type SatStyle = "bracket" | "dot" | "cross" | "ring" | "crosshair";
function makeIcon(style: SatStyle, color: string, sel = false) {
  const pr = 2;
  const s = sel ? 34 : 26;
  const cv = document.createElement("canvas");
  cv.width = s * pr; cv.height = s * pr;
  const ctx = cv.getContext("2d")!;
  ctx.scale(pr, pr);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = "square";
  ctx.lineWidth = sel ? 2 : 1.6;
  const c = s / 2;
  const dot = (r: number) => { ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill(); };
  if (style === "bracket") {
    const a = 2, b = s - 2, arm = s * 0.28;
    ctx.beginPath();
    ctx.moveTo(a, a + arm); ctx.lineTo(a, a); ctx.lineTo(a + arm, a);
    ctx.moveTo(b - arm, a); ctx.lineTo(b, a); ctx.lineTo(b, a + arm);
    ctx.moveTo(b, b - arm); ctx.lineTo(b, b); ctx.lineTo(b - arm, b);
    ctx.moveTo(a + arm, b); ctx.lineTo(a, b); ctx.lineTo(a, b - arm);
    ctx.stroke();
    dot(sel ? 2.2 : 1.6);
  } else if (style === "dot") {
    dot(sel ? 6 : 3.8);
    ctx.lineWidth = sel ? 1.6 : 0.7; ctx.strokeStyle = sel ? "#ffffff" : "rgba(0,0,0,0.45)";
    ctx.beginPath(); ctx.arc(c, c, sel ? 6 : 3.8, 0, Math.PI * 2); ctx.stroke();
  } else if (style === "cross") {
    const arm = sel ? s * 0.34 : s * 0.30;
    ctx.beginPath();
    ctx.moveTo(c - arm, c); ctx.lineTo(c + arm, c);
    ctx.moveTo(c, c - arm); ctx.lineTo(c, c + arm);
    ctx.stroke();
    dot(sel ? 2.2 : 1.6);
  } else if (style === "ring") {
    const r = sel ? 9 : 6;
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke();
    dot(sel ? 2.2 : 1.6);
  } else { // crosshair
    const r = sel ? 7 : 5, arm = sel ? 6 : 4;
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.moveTo(c, c - r); ctx.lineTo(c, c - r - arm);
    ctx.moveTo(c, c + r); ctx.lineTo(c, c + r + arm);
    ctx.moveTo(c - r, c); ctx.lineTo(c - r - arm, c);
    ctx.moveTo(c + r, c); ctx.lineTo(c + r + arm, c);
    ctx.stroke();
    dot(1.4);
  }
  const img = ctx.getImageData(0, 0, cv.width, cv.height);
  return { width: cv.width, height: cv.height, data: new Uint8Array(img.data.buffer), pixelRatio: pr };
}

const SAT_GROUP_KEYS = ["stations", "weather", "gnss", "starlink", "science", "geo", "resource", "galileo", "beidou"];
function iconExpr(style: string, selStyle: string): any {
  const match: any = ["match", ["get", "group"]];
  for (const g of SAT_GROUP_KEYS) { match.push(g, `sat-${style}-${g}`); }
  match.push(`sat-${style}-default`);
  return ["case", ["get", "sel"], `sat-sel-${selStyle}`, match];
}

function propagate(rec: any, date: Date) {
  try {
    const pv: any = satellite.propagate(rec, date);
    if (!pv || !pv.position || typeof pv.position === "boolean") return null;
    const gmst = satellite.gstime(date);
    const geo = satellite.eciToGeodetic(pv.position, gmst);
    const lon = satellite.degreesLong(geo.longitude);
    const lat = satellite.degreesLat(geo.latitude);
    const altKm = geo.height;
    const v = pv.velocity;
    const speed = v && typeof v === "object" ? Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) : 0;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    return { lon, lat, altKm, speed };
  } catch { return null; }
}

function orbitTrack(rec: any): number[][][] {
  // 一个轨道周期的地面轨迹，跨日界线处分段
  const periodMin = (2 * Math.PI) / rec.no; // no: rad/min
  const steps = 120;
  const now = Date.now();
  const segs: number[][][] = [];
  let cur: number[][] = [];
  let prevLon = NaN;
  for (let i = 0; i <= steps; i++) {
    const d = new Date(now + (periodMin * 60000 * i) / steps);
    const p = propagate(rec, d);
    if (!p) { if (cur.length > 1) segs.push(cur); cur = []; prevLon = NaN; continue; }
    if (!Number.isNaN(prevLon) && Math.abs(p.lon - prevLon) > 180) { if (cur.length > 1) segs.push(cur); cur = []; }
    cur.push([p.lon, p.lat]); prevLon = p.lon;
  }
  if (cur.length > 1) segs.push(cur);
  return segs;
}

export default function SatelliteLayer() {
  // 轨道地面轨迹随时间漂移，需周期重算；实现随选中目标变化，故经 ref 传递
  const orbitRef = useRef<(() => void) | null>(null);
  usePolling(() => orbitRef.current?.(), 30000, { immediate: false });
  const map = useMap();
  const on = useMapStore((s) => s.activeLayerIds.has("space-satellites"));
  const satGroups = useMapStore((s) => s.satGroups);
  const satStyle = useMapStore((s) => s.satStyle);
  const satSelStyle = useMapStore((s) => s.satSelStyle);
  const projection = useMapStore((s) => s.projection);
  const styleRef = useRef({ satStyle, satSelStyle }); styleRef.current = { satStyle, satSelStyle };
  const selected = useDataStore((s) => s.selected);
  const setSelectedSat = useDataStore((s) => s.setSelectedSat);
  const setSat3d = useDataStore((s) => s.setSat3d);
  const projRef = useRef(projection); projRef.current = projection;

  const satsRef = useRef<Sat[]>([]);
  const animRef = useRef<number>(0);
  const lastTickRef = useRef(0);
  const selRef = useRef(selected); selRef.current = selected;

  const remove = useCallback(() => {
    if (!map) return;
    for (const id of [LBL, LYR, ORB_LYR]) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of [SRC, ORB_SRC]) if (map.getSource(id)) map.removeSource(id);
  }, [map]);

  // 拉取 TLE
  useEffect(() => {
    if (!map || !on) { satsRef.current = []; remove(); setSat3d([]); return; }
    let alive = true;
    apiClient.get<{ satellites: any[] }>("/space/satellites", { params: { groups: satGroups.join(",") }, timeout: 40000 })
      .then((r) => {
        if (!alive) return;
        const sats: Sat[] = [];
        for (const s of r.data.satellites) {
          try {
            const rec = satellite.twoline2satrec(s.l1, s.l2);
            sats.push({ name: s.name, norad: s.norad, group: s.group, groupName: s.groupName, rec });
          } catch { /* skip bad TLE */ }
        }
        satsRef.current = sats;
      })
      .catch((e) => console.warn("satellites:", e));
    return () => { alive = false; };
  }, [map, on, satGroups, remove]);

  // 确保图层存在
  const ensure = useCallback(() => {
    if (!map || !styleReady(map)) return;
    if (map.getSource(SRC)) return;
    const { satStyle: ds, satSelStyle: ss } = styleRef.current;
    const reg = (name: string, img: ReturnType<typeof makeIcon>) => {
      if (!map.hasImage(name)) map.addImage(name, img as any, { pixelRatio: img.pixelRatio });
    };
    for (const [g, c] of Object.entries(GROUP_COLOR)) reg(`sat-${ds}-${g}`, makeIcon(ds, c));
    reg(`sat-${ds}-default`, makeIcon(ds, "#9fb0c0"));
    reg(`sat-sel-${ss}`, makeIcon(ss, "#ffffff", true));

    map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: LYR, type: "symbol", source: SRC,
      layout: {
        "icon-image": iconExpr(ds, ss),
        "icon-size": ["case", ["get", "sel"], 1.0, 0.72],
        "icon-allow-overlap": true, "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    });
    map.addLayer({
      id: LBL, type: "symbol", source: SRC,
      filter: ["any", ["get", "sel"], ["==", ["get", "group"], "stations"]],
      layout: {
        "text-field": ["get", "name"], "text-size": 10, "text-offset": [0, 1], "text-anchor": "top",
        "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"], "text-allow-overlap": false,
      },
      paint: { "text-color": "#cfe3f5", "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.1 },
    });
  }, [map]);

  // 动画推算
  useEffect(() => {
    if (!map || !on) { cancelAnimationFrame(animRef.current); return; }
    let running = true;
    const tick = () => {
      if (!running) return;
      const nowMs = performance.now();
      if (nowMs - lastTickRef.current > 1200) {   // 每 ~1.2s 更新一次
        lastTickRef.current = nowMs;
        ensure();
        const src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
        if (src) {
          const date = new Date();
          const sel = selRef.current;
          const selNorad = sel?.kind === "satellite" ? sel.norad : null;
          const feats: GeoJSON.Feature[] = [];
          const pts3d: ReturnType<typeof useDataStore.getState>["sat3d"] = [];
          for (const s of satsRef.current) {
            const p = propagate(s.rec, date);
            if (!p) continue;
            const isSel = s.norad === selNorad;
            const color = GROUP_COLOR[s.group] ?? "#9fb0c0";
            feats.push({
              type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] },
              properties: { name: s.name, norad: s.norad, group: s.group, color, sel: isSel },
            });
            pts3d.push({ lon: p.lon, lat: p.lat, altKm: p.altKm, color, norad: s.norad, name: s.name, sel: isSel });
            if (isSel) {
              const periodMin = (2 * Math.PI) / s.rec.no;
              const incl = (s.rec.inclo * 180) / Math.PI;
              setSelectedSat({ name: s.name, norad: s.norad, group: s.group, groupName: s.groupName,
                lat: p.lat, lon: p.lon, altKm: p.altKm, speedKms: p.speed, periodMin, inclination: incl });
            }
          }
          src.setData({ type: "FeatureCollection", features: feats });
          // 发布三维快照（deck.gl 三维地球按真实轨道高度渲染）
          setSat3d(projRef.current === "globe" ? pts3d : []);
          // 三维地球模式隐藏贴地圆点（由 deck 悬浮点接管），平面模式显示
          const vis = projRef.current === "globe" ? "none" : "visible";
          // 只在真正切换时写：每次 setLayoutProperty 都会触发 styledata，进而让全部 reconcile 回调重跑
          for (const id of [LYR, LBL]) {
            if (map.getLayer(id) && (map.getLayoutProperty(id, "visibility") ?? "visible") !== vis) {
              map.setLayoutProperty(id, "visibility", vis);
            }
          }
        }
      }
      animRef.current = requestAnimationFrame(tick);
    };
    tick();
    return () => { running = false; cancelAnimationFrame(animRef.current); };
  }, [map, on, ensure, setSelectedSat]);

  // 点击选中由 MapInteractions 统一路由（带命中容差），此处仅保证图层在样式切换后重建。
  // ensure 内部 `if (map.getSource(SRC)) return;` 已保证幂等且无 setData，
  // 交给中央调度器统一处理 map 生命周期就绪后的兜底重试。
  useReconcile(map, ensure);

  // 显示/选中样式变化 → 注册新图标并切换 icon-image
  useEffect(() => {
    if (!map || !map.getLayer(LYR)) return;
    const reg = (name: string, img: ReturnType<typeof makeIcon>) => {
      if (!map.hasImage(name)) map.addImage(name, img as any, { pixelRatio: img.pixelRatio });
    };
    for (const [g, c] of Object.entries(GROUP_COLOR)) reg(`sat-${satStyle}-${g}`, makeIcon(satStyle, c));
    reg(`sat-${satStyle}-default`, makeIcon(satStyle, "#9fb0c0"));
    reg(`sat-sel-${satSelStyle}`, makeIcon(satSelStyle, "#ffffff", true));
    try { map.setLayoutProperty(LYR, "icon-image", iconExpr(satStyle, satSelStyle)); } catch { /* */ }
  }, [map, satStyle, satSelStyle]);

  // 选中变化 → 画轨道
  useEffect(() => {
    if (!map) return;
    const drawOrbit = () => {
      if (map.getLayer(ORB_LYR)) map.removeLayer(ORB_LYR);
      if (map.getSource(ORB_SRC)) map.removeSource(ORB_SRC);
      const sel = selected;
      if (sel?.kind !== "satellite" || !styleReady(map)) return;
      const s = satsRef.current.find((x) => x.norad === sel.norad);
      if (!s) return;
      const segs = orbitTrack(s.rec);
      map.addSource(ORB_SRC, { type: "geojson", data: {
        type: "FeatureCollection",
        features: segs.map((c) => ({ type: "Feature", geometry: { type: "LineString", coordinates: c }, properties: {} })),
      } });
      map.addLayer({
        id: ORB_LYR, type: "line", source: ORB_SRC,
        layout: { "line-cap": "round" },
        paint: { "line-color": "#7fdfff", "line-width": 1.2, "line-opacity": 0.7, "line-dasharray": [2, 2] },
      });
    };
    drawOrbit();
    orbitRef.current = drawOrbit;   // 周期性更新交由 usePolling（页面不可见时暂停 SGP4 重算）
    return () => {
      orbitRef.current = null;
      if (map.getLayer(ORB_LYR)) map.removeLayer(ORB_LYR);
      if (map.getSource(ORB_SRC)) map.removeSource(ORB_SRC);
      if (selected?.kind !== "satellite") setSelectedSat(null);
    };
  }, [map, selected, setSelectedSat]);

  return null;
}
