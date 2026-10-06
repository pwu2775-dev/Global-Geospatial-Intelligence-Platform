/**
 * Cesium 卫星图层：TLE（/space/satellites，同二维）+ satellite.js SGP4 推算，
 * PointPrimitiveCollection 放在真实轨道高度（altKm*1000，椭球高），每 1 秒更新一次并 requestRender。
 * 选中卫星（点击，或 dataStore.selected 为该卫星）时画一个轨道周期的轨迹，
 * 并按二维逻辑每秒更新 setSelectedSat 快照（详情面板用）。
 *
 * 轨迹是地固系（ECEF）轨迹：每个采样时刻的位置用该时刻的 GMST 转到地固系后连线，
 * 即"随地球自转的地面轨迹抬到轨道高度"，与二维的地面轨迹一致，不是惯性系的椭圆。
 */

import "./cesiumBase";
import { useEffect, useRef } from "react";
import {
  Cartesian3, Color, Material, PointPrimitiveCollection, PolylineCollection,
  ScreenSpaceEventHandler, ScreenSpaceEventType,
  type Cartesian2, type PointPrimitive,
} from "cesium";
import * as satellite from "satellite.js";
import apiClient from "../../api/client";
import { useCesium } from "./CesiumContext";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { claimPick, handleBlankClick, PICK_TOLERANCE } from "./cesiumPick";

// 复制自 components/MapView/SatelliteLayer.tsx（不能 import：会拉入 maplibre-gl）
const GROUP_COLOR: Record<string, string> = {
  stations: "#ff5060", weather: "#48d0ff", gnss: "#ffd040", starlink: "#a0e060",
  science: "#c060ff", geo: "#ff9030", resource: "#40e0c0", galileo: "#6090ff", beidou: "#ff70b0",
};
const DEFAULT_COLOR = "#9fb0c0";
const TICK_MS = 1000;
const ORBIT_REFRESH_MS = 30000;
const ORBIT_STEPS = 120;

interface Sat { name: string; norad: string; group: string; groupName: string; rec: any }
interface SatPickId { kind: "satellite"; norad: string; name: string }

// 复制自二维 propagate：地理坐标 + 高度(km) + 速度(km/s)
function propagate(rec: any, date: Date) {
  try {
    const pv: any = satellite.propagate(rec, date);
    if (!pv || !pv.position || typeof pv.position === "boolean") return null;
    const gmst = satellite.gstime(date);
    const geo = satellite.eciToGeodetic(pv.position, gmst);
    const lon = satellite.degreesLong(geo.longitude);
    const lat = satellite.degreesLat(geo.latitude);
    const v = pv.velocity;
    const speed = v && typeof v === "object" ? Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) : 0;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    return { lon, lat, altKm: geo.height as number, speed };
  } catch { return null; }
}

/** 一个轨道周期的地固系轨迹点（米）。 */
function orbitEcef(rec: any): Cartesian3[] {
  const periodMin = (2 * Math.PI) / rec.no;   // no: rad/min
  const now = Date.now();
  const out: Cartesian3[] = [];
  for (let i = 0; i <= ORBIT_STEPS; i++) {
    const date = new Date(now + (periodMin * 60000 * i) / ORBIT_STEPS);
    try {
      const pv: any = satellite.propagate(rec, date);
      if (!pv || !pv.position || typeof pv.position === "boolean") continue;
      const ecf: any = satellite.eciToEcf(pv.position, satellite.gstime(date));   // km
      if (![ecf.x, ecf.y, ecf.z].every(Number.isFinite)) continue;
      out.push(new Cartesian3(ecf.x * 1000, ecf.y * 1000, ecf.z * 1000));
    } catch { /* skip */ }
  }
  return out;
}

export default function CesiumSatellitesLayer() {
  const viewer = useCesium();
  const on = useMapStore((s) => s.activeLayerIds.has("space-satellites"));
  const satGroups = useMapStore((s) => s.satGroups);
  const selected = useDataStore((s) => s.selected);
  const setSelectedSat = useDataStore((s) => s.setSelectedSat);
  const selNorad = selected?.kind === "satellite" ? selected.norad : null;

  const satsRef = useRef<Sat[]>([]);
  const pointsRef = useRef<PointPrimitive[]>([]);
  const colRef = useRef<PointPrimitiveCollection | null>(null);
  const selNoradRef = useRef<string | null>(null);
  selNoradRef.current = selNorad;
  // 点集合 effect 把重建/推算函数挂在这里，供 TLE 到达与选中变化时调用
  const rebuildRef = useRef<(() => void) | null>(null);
  const tickRef = useRef<(() => void) | null>(null);

  // 1) 拉 TLE（同二维：groups 逗号拼接，超时 40s）
  useEffect(() => {
    if (!viewer || !on) { satsRef.current = []; return; }
    let alive = true;
    apiClient.get<{ satellites: any[] }>("/space/satellites", { params: { groups: satGroups.join(",") }, timeout: 40000 })
      .then((r) => {
        if (!alive) return;
        const sats: Sat[] = [];
        for (const s of r.data.satellites) {
          try {
            sats.push({ name: s.name, norad: s.norad, group: s.group, groupName: s.groupName, rec: satellite.twoline2satrec(s.l1, s.l2) });
          } catch { /* skip bad TLE */ }
        }
        satsRef.current = sats;
        rebuildRef.current?.();
      })
      .catch((e) => console.warn("satellites (cesium):", e));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer, on, satGroups]);

  // 2) 点集合 + 每秒推算 + 点击/悬停。
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    const col = viewer.scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
    colRef.current = col;

    const rebuildPoints = () => {
      col.removeAll();
      pointsRef.current = satsRef.current.map((s) => col.add({
        position: Cartesian3.ZERO,
        pixelSize: 5,
        color: Color.fromCssColorString(GROUP_COLOR[s.group] ?? DEFAULT_COLOR),
        outlineColor: Color.BLACK.withAlpha(0.5),
        outlineWidth: 1,
        show: false,   // 首次推算成功前不显示，避免都堆在球心
        id: { kind: "satellite", norad: s.norad, name: s.name } satisfies SatPickId,
      }));
      tick();
    };
    rebuildRef.current = rebuildPoints;

    const tick = () => {
      if (viewer.isDestroyed()) return;
      const date = new Date();
      const sats = satsRef.current, pts = pointsRef.current;
      const sel = selNoradRef.current;
      for (let i = 0; i < sats.length && i < pts.length; i++) {
        const s = sats[i], pt = pts[i];
        const p = propagate(s.rec, date);
        if (!p) { pt.show = false; continue; }
        pt.show = true;
        pt.position = Cartesian3.fromDegrees(p.lon, p.lat, p.altKm * 1000);
        const isSel = s.norad === sel;
        pt.pixelSize = isSel ? 10 : 5;
        pt.outlineColor = isSel ? Color.WHITE : Color.BLACK.withAlpha(0.5);
        pt.outlineWidth = isSel ? 2 : 1;
        if (isSel) {
          // 字段同二维 SatelliteLayer.setSelectedSat
          setSelectedSat({
            name: s.name, norad: s.norad, group: s.group, groupName: s.groupName,
            lat: p.lat, lon: p.lon, altKm: p.altKm, speedKms: p.speed,
            periodMin: (2 * Math.PI) / s.rec.no, inclination: (s.rec.inclo * 180) / Math.PI,
          });
        }
      }
      viewer.scene.requestRender();
    };
    tickRef.current = tick;

    rebuildPoints();
    // 页面不可见时跳过（后台标签页没人看，也不会渲染）
    const timer = setInterval(() => { if (!document.hidden) tick(); }, TICK_MS);

    const canvas = viewer.scene.canvas;
    const handler = new ScreenSpaceEventHandler(canvas);
    const pickSat = (pos: Cartesian2): SatPickId | null => {
      const p = viewer.scene.pick(pos, PICK_TOLERANCE, PICK_TOLERANCE);
      const id = p?.id as SatPickId | undefined;
      return p?.collection === col && id?.kind === "satellite" ? id : null;
    };
    handler.setInputAction((m: { position: Cartesian2 }) => {
      const hit = pickSat(m.position);
      if (!hit) { handleBlankClick(viewer, m.position); return; }
      claimPick();
      useDataStore.getState().setSelected({ kind: "satellite", norad: hit.norad, name: hit.name });
    }, ScreenSpaceEventType.LEFT_CLICK);
    let lastMove = 0;
    handler.setInputAction((m: { endPosition: Cartesian2 }) => {
      const now = performance.now();
      if (now - lastMove < 60) return;
      lastMove = now;
      canvas.style.cursor = pickSat(m.endPosition) ? "pointer" : "";
    }, ScreenSpaceEventType.MOUSE_MOVE);

    return () => {
      clearInterval(timer);
      handler.destroy();
      canvas.style.cursor = "";
      rebuildRef.current = null;
      tickRef.current = null;
      pointsRef.current = [];
      colRef.current = null;
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(col);
        viewer.scene.requestRender();
      }
      // 图层关闭：清掉详情面板里的卫星快照
      if (useDataStore.getState().selected?.kind !== "satellite") setSelectedSat(null);
    };
  }, [viewer, on, setSelectedSat]);

  // 3) 选中变化 -> 立刻刷新高亮；选中卫星画轨道（30 秒重算一次，轨迹随地球自转漂移）
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    tickRef.current?.();
    if (!selNorad) return;

    const lines = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
    const color = Color.fromCssColorString("#7fdfff").withAlpha(0.7);
    const draw = () => {
      lines.removeAll();
      const s = satsRef.current.find((x) => x.norad === selNorad);
      if (!s) return;
      const positions = orbitEcef(s.rec);
      // 每次新建材质：removeAll 会把旧线的材质一并 destroy，复用会在渲染时报 "This object was destroyed"
      if (positions.length > 1) lines.add({ positions, width: 1.5, material: Material.fromType("Color", { color }) });
      viewer.scene.requestRender();
    };
    draw();
    // TLE 可能晚于选中到达（比如 selected 来自别处），此时 draw 找不到卫星，下一轮会补上
    const timer = setInterval(() => { if (!document.hidden) draw(); }, ORBIT_REFRESH_MS);
    const retry = setTimeout(draw, 2500);
    return () => {
      clearInterval(timer);
      clearTimeout(retry);
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(lines);
        viewer.scene.requestRender();
      }
    };
  }, [viewer, on, selNorad]);

  return null;
}
