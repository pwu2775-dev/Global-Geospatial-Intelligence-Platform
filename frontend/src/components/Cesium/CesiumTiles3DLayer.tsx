/**
 * Cesium 三维瓦片（原型）：PLATEAU（日本全国 LOD1 建筑）与 OSM2World（中欧）。
 * 与二维 MapView/Tiles3DLayer 同源同 id，但 Cesium 原生支持 3D Tiles，不需要 deck.gl。
 * 不使用 Cesium ion。
 */

import { useEffect, useState } from "react";
import { Cartesian3, Cartographic, Cesium3DTileset, Math as CMath, Matrix4, type Viewer } from "cesium";
import { loadGeoid, type Geoid } from "../../utils/cesium/geoid";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import { useLayerStatusStore } from "../../store/layerStatusStore";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

/** 以下 id 与 URL 均复制自 components/MapView/Tiles3DLayer.tsx:12,21-22,31-32 */
const OSM2WORLD_TILESET = "https://tiles.osm2world.org/glb/tileset.json";
const PLATEAU_TILESET =
  "https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/all-bldg-lod1-texture-latest/tileset.json";

interface TilesetSpec { layerId: string; label: string; url: string }
const PLATEAU: TilesetSpec = { layerId: "osint-plateau", label: "PLATEAU", url: PLATEAU_TILESET };
const OSM2WORLD: TilesetSpec = { layerId: "osint-osm2world", label: "OSM2World", url: OSM2WORLD_TILESET };

/** 屏幕空间误差：Cesium 默认 16；城市建筑瓦片数量大，保持 16 在清晰度与请求量间折中 */
const MAX_SSE = 16;
/** 单个 tileset 的内存预算（默认 512MB+512MB 溢出，对双 tileset 过大） */
const CACHE_BYTES = 256 * 1024 * 1024;
const CACHE_OVERFLOW_BYTES = 256 * 1024 * 1024;

/**
 * 高程基准：PLATEAU / OSM2World 的高度是椭球高。开着三维地形时，地形已换算成椭球高（海拔 + 大地水准面起伏 N，
 * 见 utils/cesium/geoid），建筑自然落地；关掉地形时地表就是椭球面，比真实海平面低 N（东京约 37 m），
 * 建筑会悬空 N——此时把整个 tileset 沿其中心的竖直方向下移 N。一个 tileset 只能用一个值
 * （取包围球中心处的 N；PLATEAU 覆盖全日本，各地 N 约 25–45 m，残差约 ±10 m）。
 */
function applyDatumOffset(ts: Cesium3DTileset, terrainOn: boolean, geoid: Geoid) {
  const center = ts.boundingSphere.center;
  const carto = Cartographic.fromCartesian(center);
  if (terrainOn || !carto) { ts.modelMatrix = Matrix4.IDENTITY.clone(); return; }
  const n = geoid(CMath.toDegrees(carto.longitude), CMath.toDegrees(carto.latitude));
  const up = Cartesian3.normalize(center, new Cartesian3());
  ts.modelMatrix = Matrix4.fromTranslation(Cartesian3.multiplyByScalar(up, -n, up));
}

/** 开关一个 tileset；异步加载与开关/卸载竞态时丢弃过期结果并销毁。 */
function useTileset(viewer: Viewer | null, spec: TilesetSpec) {
  const on = useMapStore((s) => s.activeLayerIds.has(spec.layerId));
  const terrainOn = useMapStore((s) => s.activeLayerIds.has("terrain-3d"));
  const [tileset, setTileset] = useState<Cesium3DTileset | null>(null);
  const [geoid, setGeoid] = useState<Geoid | null>(null);
  useEffect(() => { let alive = true; loadGeoid().then((g) => { if (alive) setGeoid(() => g); }); return () => { alive = false; }; }, []);

  // 地形开关或数据就绪时更新基准偏移
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !tileset || tileset.isDestroyed() || !geoid) return;
    applyDatumOffset(tileset, terrainOn, geoid);
    viewer.scene.requestRender();
  }, [viewer, tileset, terrainOn, geoid]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    const status = useLayerStatusStore.getState();
    let cancelled = false;
    let tileset: Cesium3DTileset | null = null;
    status.markLoading(spec.layerId);

    const tx = (id: string, v: Record<string, string | number>) => fill(textOf(currentLanguage(), P6A_CESIUM_CONTROLS[id], "p6aCesiumControls", id), v);
    Cesium3DTileset.fromUrl(spec.url, {
      maximumScreenSpaceError: MAX_SSE,
      cacheBytes: CACHE_BYTES,
      maximumCacheOverflowBytes: CACHE_OVERFLOW_BYTES,
    }).then((ts) => {
      // 加载期间已关闭/卸载/换了 viewer：丢弃并销毁，避免泄漏与重复叠加
      if (cancelled || viewer.isDestroyed()) { if (!ts.isDestroyed()) ts.destroy(); return; }
      tileset = ts;
      // 单个子瓦片失败（404/解码）：与二维 onTileError 一样让用户看见
      ts.tileFailed.addEventListener((e: { message?: string }) => {
        const fallback = textOf(currentLanguage(), P6A_CESIUM_CONTROLS.aircraftUnknown, "p6aCesiumControls", "aircraftUnknown");
        useLayerStatusStore.getState().markError(spec.layerId, tx("tiles3dLoadFailed", { label: spec.label, error: e?.message ?? fallback }));
      });
      viewer.scene.primitives.add(ts);
      setTileset(ts);
      useLayerStatusStore.getState().markOk(spec.layerId);
      viewer.scene.requestRender();
    }).catch((err: unknown) => {
      if (cancelled) return;
      const fallback = textOf(currentLanguage(), P6A_CESIUM_CONTROLS.aircraftUnknown, "p6aCesiumControls", "aircraftUnknown");
      useLayerStatusStore.getState().markError(
        spec.layerId, tx("tiles3dLoadFailed", { label: spec.label, error: err instanceof Error ? err.message : String(err || fallback) }));
    });

    return () => {
      cancelled = true;
      setTileset(null);
      useLayerStatusStore.getState().clear(spec.layerId);
      if (tileset && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(tileset); // PrimitiveCollection 默认移除即销毁
        viewer.scene.requestRender();
      }
    };
  }, [viewer, on, spec]);
}

export default function CesiumTiles3DLayer() {
  const viewer = useCesium();
  useTileset(viewer, PLATEAU);
  useTileset(viewer, OSM2WORLD);
  return null;
}
