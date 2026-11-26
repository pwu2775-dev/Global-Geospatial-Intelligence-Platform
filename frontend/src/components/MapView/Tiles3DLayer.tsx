/** Japan PLATEAU and Central-European OSM2World 3D Tiles overlays. */

import { useCallback, useEffect, useRef, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { BANNER } from "../../i18n/catalogs/banner";
import { useNotice } from "../../hooks/useNotice";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { ensureDeckOverlay, setDeckLayerGroup, removeDeckLayerGroup } from "../../utils/deckOverlay";

const GROUP_KEY = "tiles3d";
const JAPAN ={ west: 122, south: 20, east: 154, north: 46 };
const CENTRAL_EUROPE = { west: 5.6, south: 45.1, east: 16.9, north: 55.8 };
const OSM2WORLD_TILESET = "https://tiles.osm2world.org/glb/tileset.json";

// PLATEAU 只挂这一个全国聚合 tileset，而不是按目录逐条挂。
// 实测 /models3d/plateau/catalog?type_en=bldg 返回 755 条：同一个都道府县同时存在
// 多个 LOD × 多个年份 × 有无贴图的版本（東京都一个县就有 21 条）。逐条挂会让同一栋
// 楼被多个版本同时渲染、互相穿插并成倍吃性能。改用官方的 all-*-latest 聚合条目：
// 实测该 tileset.json 约 140KB、root 下 441 个 children、覆盖全日本，deck.gl 自身
// 按视锥剔除只下载视野内的子瓦片，一个图层即可。后端 catalog 端点保留给"切换
// LOD/纹理/年份"这类高级选择，默认路径不依赖它（也就不受它是否可用影响）。
const PLATEAU_TILESET =
  "https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/all-bldg-lod1-texture-latest/tileset.json";

function overlaps(bounds: maplibregl.LngLatBounds, area: typeof JAPAN) {
  return bounds.getEast() >= area.west && bounds.getWest() <= area.east &&
    bounds.getNorth() >= area.south && bounds.getSouth() <= area.north;
}

export default function Tiles3DLayer() {
  const map = useMap();
  const plateauActive = useMapStore((s) => s.activeLayerIds.has("osint-plateau"));
  const osm2worldActive = useMapStore((s) => s.activeLayerIds.has("osint-osm2world"));
  const configRef = useRef({ plateauActive, osm2worldActive });
  configRef.current = { plateauActive, osm2worldActive };
  const Tile3DLayerRef = useRef<any>(null);
  const Tiles3DLoaderRef = useRef<any>(null);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const [failure, setFailure] = useState<{ source: string; msg: string } | null>(null);

  const updateLayers = useCallback(() => {
    const mapInstance = map;
    const Tile3DLayer = Tile3DLayerRef.current;
    const Tiles3DLoader = Tiles3DLoaderRef.current;
    if (!mapInstance || !Tile3DLayer || !Tiles3DLoader) return;
    const bounds = mapInstance.getBounds();
    const config = configRef.current;
    const layers: any[] = [];

    // 三维瓦片是远端数据，加载失败必须让用户看得见，不能静默留一张空地图。
    const onTilesetError = (source: string) => (error: unknown) => {
      setFailure({ source, msg: error instanceof Error ? error.message : String(error) });
    };

    if (config.osm2worldActive && overlaps(bounds, CENTRAL_EUROPE)) {
      layers.push(new Tile3DLayer({
        id: "ggip-osm2world-3dtiles", data: OSM2WORLD_TILESET, loader: Tiles3DLoader,
        pickable: false,
        onTilesetError: onTilesetError("OSM2World"),
        onTileError: onTilesetError("OSM2World"),
      }));
    }
    if (config.plateauActive && overlaps(bounds, JAPAN)) {
      layers.push(new Tile3DLayer({
        id: "ggip-plateau-3dtiles", data: PLATEAU_TILESET, loader: Tiles3DLoader,
        pickable: false,
        onTilesetError: onTilesetError("PLATEAU"),
        onTileError: onTilesetError("PLATEAU"),
      }));
    }
    if (layers.length) setFailure(null);
    void setDeckLayerGroup(mapInstance, GROUP_KEY, layers);
  }, [map]);

  const onMoveEnd = useCallback(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(updateLayers, 350);
  }, [updateLayers]);

  // overlay 必须在组件挂载时就建好（原因见 deckOverlay 模块注释：推迟到勾选时
  // 再建会让 deck 永远不渲染）。deck.gl 的重量级模块仍按需懒加载。
  useEffect(() => { if (map) void ensureDeckOverlay(map); }, [map]);

  const anyActive = plateauActive || osm2worldActive;
  useEffect(() => {
    if (!map || !anyActive || Tile3DLayerRef.current) return;
    let cancelled = false;
    Promise.all([import("@deck.gl/geo-layers"), import("@loaders.gl/3d-tiles")])
      .then(([geoLayers, tiles]) => {
        if (cancelled) return;
        Tile3DLayerRef.current = geoLayers.Tile3DLayer;
        Tiles3DLoaderRef.current = tiles.Tiles3DLoader;
        updateLayers();
      })
      .catch(() => { /* Optional 3D rendering failed to load; leave map usable. */ });
    return () => { cancelled = true; };
  }, [map, anyActive, updateLayers]);

  useEffect(() => {
    if (!map) return;
    map.on("moveend", onMoveEnd);
    return () => { map.off("moveend", onMoveEnd); clearTimeout(debounce.current); };
  }, [map, onMoveEnd]);

  useEffect(() => { updateLayers(); }, [plateauActive, osm2worldActive, updateLayers]);

  useEffect(() => () => {
    if (map) removeDeckLayerGroup(map, GROUP_KEY);
  }, [map]);

  // 加载失败提示统一走右下角通知横幅
  const tb = useCatalog(BANNER, "banner");
  useNotice("tiles3d-failure", failure ? tb("tiles3dFailed", failure) : null, { tone: "warn" });
  return null;
}
