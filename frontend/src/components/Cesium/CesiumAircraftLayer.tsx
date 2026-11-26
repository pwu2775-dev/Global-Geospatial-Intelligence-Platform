import { useDisplayedAircraft, getDisplayedAircraft } from "../../hooks/useDisplayedTargets";
import { aircraftProvenance } from "../../utils/localTargets";
/**
 * Cesium 飞机图层：渲染 dataStore.aircraft（由 useCesiumAircraft 取数）。
 *
 * 高度：ADS-B 报告的是气压高度（相对标准气压面，近似海拔）。按海拔处理并加上 EGM96 大地水准面起伏 N
 * 换成椭球高（与地形同一基准，见 utils/cesium/geoid）；气压高度本身与真实海拔的偏差（随当地气压变化，
 * 可达数百米）仍未修正（迁移可行性文档「隐藏成本」第 1 条）。
 * 地面飞机 alt=0；开了地形后会被地表遮挡，故图元设置了近距离关闭深度测试。
 *
 * 用 BillboardCollection（不用 Entity，量级 3000）按 icao24 复用；竖直线用 PolylineCollection。
 * 朝向：alignedAxis=UNIT_Z 使图标"朝上"指向投影后的正北、与相机方位无关；
 * Billboard.rotation 逆时针为正，所以 rotation = -heading（见 utils/cesium/aircraftStyle.ts）。
 */

import "./cesiumBase";
import { useEffect, useRef, useState } from "react";
import {
  BillboardCollection, Cartesian3, Color, Material, NearFarScalar, PolylineCollection,
  ScreenSpaceEventHandler, ScreenSpaceEventType, VerticalOrigin,
  type Billboard, type Cartesian2, type Polyline,
} from "cesium";
import { useCesium } from "./CesiumContext";
import { useCesiumAircraft } from "../../hooks/useCesiumAircraft";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { AC_BANDS, aircraftBandId, headingToRotation } from "../../utils/cesium/aircraftStyle";
import { claimPick, handleBlankClick, PICK_TOLERANCE } from "./cesiumPick";
import { loadGeoid, type Geoid } from "../../utils/cesium/geoid";
import { textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

const BASE_SCALE = 0.5;
const SEL_SCALE = 0.8;
/** 近处正常大小，远处缩到 35%，避免全球视角糊成一片 */
const SCALE_BY_DISTANCE = new NearFarScalar(1e5, 1.0, 1.5e7, 0.35);
const TRANSLUCENCY_BY_DISTANCE = new NearFarScalar(2e6, 1.0, 2.5e7, 0.55);
/** 相机距图元小于此值时不做深度测试，防止地面飞机被地形/椭球吞掉 */
const DEPTH_TEST_OFF_DISTANCE = 2e4;
/** 离地低于此高度（米）不画竖直线 */
const STEM_MIN_ALT = 50;

interface AcPickId { kind: "aircraft"; icao24: string }
interface Entry { bb: Billboard; line: Polyline | null; band: string; sel: boolean }

/** 复制自 MapView.makePlaneIcon：朝北的飞机轮廓 */
function makePlaneCanvas(color: string): HTMLCanvasElement {
  const dpr = 2, S = 24;
  const cv = document.createElement("canvas");
  cv.width = S * dpr; cv.height = S * dpr;
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  ctx.translate(S / 2, S / 2);
  ctx.scale(1.35, 1.35);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(1.5, -2.5); ctx.lineTo(7, 2); ctx.lineTo(7, 3.5); ctx.lineTo(1.5, 2.5);
  ctx.lineTo(2.5, 6.5); ctx.lineTo(0, 6); ctx.lineTo(-2.5, 6.5); ctx.lineTo(-1.5, 2.5);
  ctx.lineTo(-7, 3.5); ctx.lineTo(-7, 2); ctx.lineTo(-1.5, -2.5);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 0.7; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.stroke();
  return cv;
}

export default function CesiumAircraftLayer() {
  const viewer = useCesium();
  const active = useMapStore((s) => (s.activeLayerIds.has("aircraft") || s.activeLayerIds.has("aircraft-local")));
  const acShowStems = useMapStore((s) => s.acShowStems);
  const aircraft = useDisplayedAircraft();
  const selected = useDataStore((s) => s.selected);
  const selIcao = selected?.kind === "aircraft" ? String((selected.props as any)?.icao24 ?? "") : "";

  // 取数：图层开启且 viewer 就绪才轮询
  const onlineActive = useMapStore((s) => s.activeLayerIds.has("aircraft"));
  useCesiumAircraft(viewer, onlineActive);

  // 大地水准面：加载完成前按 N=0（加载后数据同步 effect 会重跑）
  const [geoid, setGeoid] = useState<Geoid>(() => () => 0);
  useEffect(() => { let alive = true; loadGeoid().then((g) => { if (alive) setGeoid(() => g); }); return () => { alive = false; }; }, []);

  const billboardsRef = useRef<BillboardCollection | null>(null);
  const linesRef = useRef<PolylineCollection | null>(null);
  const entriesRef = useRef<Map<string, Entry>>(new Map());
  const canvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const stemColorsRef = useRef<Map<string, Color>>(new Map());

  // 集合生命周期：随 viewer / 图层开关创建与销毁
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !active) return;
    const billboards = viewer.scene.primitives.add(new BillboardCollection({ scene: viewer.scene })) as BillboardCollection;
    const lines = viewer.scene.primitives.add(new PolylineCollection()) as PolylineCollection;
    billboardsRef.current = billboards;
    linesRef.current = lines;
    const entries = entriesRef.current;
    entries.clear();
    for (const b of AC_BANDS) {
      canvasesRef.current.set(b.id, makePlaneCanvas(b.color));
      stemColorsRef.current.set(b.id, Color.fromCssColorString(b.color).withAlpha(0.45));
    }

    // 点击 / 悬停
    const canvas = viewer.scene.canvas;
    const handler = new ScreenSpaceEventHandler(canvas);
    const pickAircraft = (pos: Cartesian2): AcPickId | null => {
      const p = viewer.scene.pick(pos, PICK_TOLERANCE, PICK_TOLERANCE);
      const id = p?.id as AcPickId | undefined;
      return p?.collection === billboards && id?.kind === "aircraft" ? id : null;
    };
    handler.setInputAction((m: { position: Cartesian2 }) => {
      const hit = pickAircraft(m.position);
      if (!hit) {
        // 点其他图层的图元时由对方认领；真空白才落到位置检查器
        handleBlankClick(viewer, m.position);
        return;
      }
      const a = getDisplayedAircraft().find((x) => x.icao24 === hit.icao24);
      if (!a) return;
      claimPick();
      // 形状与 MapInteractions / Aircraft3DLayer 一致（二维 aircraftToGeoJSON 的属性集 + _lat/_lon）
      useDataStore.getState().setSelected({
        kind: "aircraft",
        props: {
          ...aircraftProvenance(a),
          icao24: a.icao24, callsign: a.callsign?.trim() || a.icao24.toUpperCase(),
          country: a.origin_country || textOf(currentLanguage(), P6A_CESIUM_CONTROLS.aircraftUnknown, "p6aCesiumControls", "aircraftUnknown"), altitude: a.altitude ?? null,
          velocity: a.velocity ?? null, heading: a.heading ?? 0,
          vertical_rate: a.vertical_rate ?? null, squawk: a.squawk || "—",
          on_ground: a.on_ground ? 1 : 0, _lat: a.latitude, _lon: a.longitude,
        },
      });
    }, ScreenSpaceEventType.LEFT_CLICK);

    let lastMove = 0;
    handler.setInputAction((m: { endPosition: Cartesian2 }) => {
      const now = performance.now();
      if (now - lastMove < 60) return;   // 节流：pick 有开销
      lastMove = now;
      canvas.style.cursor = pickAircraft(m.endPosition) ? "pointer" : "";
    }, ScreenSpaceEventType.MOUSE_MOVE);

    return () => {
      handler.destroy();
      canvas.style.cursor = "";
      entries.clear();
      canvasesRef.current.clear();
      stemColorsRef.current.clear();
      billboardsRef.current = null;
      linesRef.current = null;
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(billboards);
        viewer.scene.primitives.remove(lines);
        viewer.scene.requestRender();
      }
    };
  }, [viewer, active]);

  // 数据同步：按 icao24 复用，增量更新，删除消失的
  // （与上面的生命周期 effect 同依赖 [viewer, active]，且声明在其后，集合重建后必然紧接着重跑）
  useEffect(() => {
    const billboards = billboardsRef.current, lines = linesRef.current;
    if (!viewer || viewer.isDestroyed() || !active || !billboards || !lines) return;
    const entries = entriesRef.current;
    const seen = new Set<string>();

    for (const a of aircraft) {
      if (a.longitude == null || a.latitude == null
        || Math.abs(a.longitude) > 180 || Math.abs(a.latitude) > 90) continue;
      seen.add(a.icao24);
      const alt = a.on_ground ? 0 : Math.max(0, a.altitude ?? 0);
      // 海拔 → 椭球高：+N（与地形同一基准）
      const n = geoid(a.longitude, a.latitude);
      const height = !a.on_ground && a.geometric_altitude != null ? a.geometric_altitude : alt + n;
      const pos = Cartesian3.fromDegrees(a.longitude, a.latitude, height);
      const band = aircraftBandId(a.altitude, a.on_ground);
      const sel = a.icao24 === selIcao;
      const rotation = headingToRotation(a.heading);

      let e = entries.get(a.icao24);
      if (!e) {
        const bb = billboards.add({
          position: pos,
          alignedAxis: Cartesian3.UNIT_Z,
          rotation,
          verticalOrigin: VerticalOrigin.CENTER,
          scale: sel ? SEL_SCALE : BASE_SCALE,
          scaleByDistance: SCALE_BY_DISTANCE,
          translucencyByDistance: TRANSLUCENCY_BY_DISTANCE,
          disableDepthTestDistance: DEPTH_TEST_OFF_DISTANCE,
          id: { kind: "aircraft", icao24: a.icao24 } satisfies AcPickId,
        });
        bb.setImage(band, canvasesRef.current.get(band)!);
        e = { bb, line: null, band, sel };
        entries.set(a.icao24, e);
      } else {
        e.bb.position = pos;
        e.bb.rotation = rotation;
        if (e.band !== band) { e.bb.setImage(band, canvasesRef.current.get(band)!); e.band = band; }
        if (e.sel !== sel) { e.bb.scale = sel ? SEL_SCALE : BASE_SCALE; e.sel = sel; }
      }

      // 竖直线：地面点 -> 飞机；地面/极低飞机不画
      if (acShowStems && alt > STEM_MIN_ALT) {
        const ground = Cartesian3.fromDegrees(a.longitude, a.latitude, n);   // 海平面处
        // 每条线必须有自己的 Material：PolylineCollection.remove 会连同材质一起 destroy，
        // 共用一个材质时移除任意一条线都会让其余线渲染时报 "This object was destroyed"
        const color = stemColorsRef.current.get(band)!;
        if (!e.line) {
          e.line = lines.add({ positions: [ground, pos], width: 1, material: Material.fromType("Color", { color }) });
        } else {
          e.line.positions = [ground, pos];
          e.line.material.uniforms.color = color;
        }
      } else if (e.line) {
        lines.remove(e.line);
        e.line = null;
      }
    }

    for (const [id, e] of entries) {
      if (seen.has(id)) continue;
      billboards.remove(e.bb);
      if (e.line) lines.remove(e.line);
      entries.delete(id);
    }
    viewer.scene.requestRender();
  }, [viewer, active, aircraft, selIcao, acShowStems, geoid]);

  return null;
}
