/**
 * 历史影像"确切拍摄日期"网格——Wayback 的发布日期只是"这批瓦片打包发布的日期"，
 * 同一批里没更新过的区域仍然沿用旧底片，实际拍摄时间可能和发布日期差好几年。
 * 参照 OSM iD 编辑器卫星影像面板的做法：按标准 slippy-map 瓦片边界切格，逐格查
 * Esri 影像元数据服务标出真实拍摄日期。仅在「历史影像·Wayback」开启时生效。
 *
 * 格子必须绑定真实经纬度瓦片边界，不能按屏幕像素平均切分——否则缩放/平移时
 * 格子本身纹丝不动，看起来像焊在屏幕上而不是画在地图上（这是第一版的教训）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useWaybackReleases } from "../../hooks/useWaybackReleases";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const MAX_TILES = 16;

// ── 标准 slippy-map 瓦片坐标换算 ──
function lonToTileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}
function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z);
}
function tileXToLon(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}
function tileYToLat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

interface TileBox {
  key: string; // z/x/y
  west: number; south: number; east: number; north: number;
}

/** 从当前地图视野挑一个瓦片缩放级别，使可见瓦片数落在合理范围内（避免缩放太大时几十上百个格子）。 */
function pickTiles(map: maplibregl.Map): TileBox[] {
  const b = map.getBounds();
  let z = Math.max(0, Math.min(21, Math.round(map.getZoom())));
  for (; z > 0; z--) {
    const x0 = lonToTileX(b.getWest(), z), x1 = lonToTileX(b.getEast(), z);
    const y0 = latToTileY(b.getNorth(), z), y1 = latToTileY(b.getSouth(), z);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= MAX_TILES) break;
  }
  const x0 = lonToTileX(b.getWest(), z), x1 = lonToTileX(b.getEast(), z);
  const y0 = latToTileY(b.getNorth(), z), y1 = latToTileY(b.getSouth(), z);
  const tiles: TileBox[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      tiles.push({
        key: `${z}/${x}/${y}`,
        west: tileXToLon(x, z), east: tileXToLon(x + 1, z),
        north: tileYToLat(y, z), south: tileYToLat(y + 1, z),
      });
    }
  }
  return tiles;
}

interface CellState {
  box: TileBox;
  left: number; top: number; width: number; height: number; // 屏幕像素，随视野实时重算
  date: string;
  loading: boolean;
}

export default function WaybackDateGrid() {
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
  const map = useMap();
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const showDates = useMapStore((s) => s.showWaybackDates);
  const releaseNum = useMapStore((s) => s.waybackReleaseNum);
  const projection = useMapStore((s) => s.projection);
  const pitch = useMapStore((s) => s.pitch);
  const bearing = useMapStore((s) => s.bearing);
  const { releases } = useWaybackReleases();
  const [cells, setCells] = useState<CellState[]>([]);
  // 按瓦片 key 缓存已查到的日期，平移回已查过的区域不用重新请求；
  // 换发布批次时数据不再有效，随 metadataUrl 变化重建。
  const dateCacheRef = useRef<Map<string, string>>(new Map());

  const enabled = activeBasemapId === "esri-wayback" && showDates;
  // 只有正俯视、不旋转、非三维地球时，瓦片的地理边界经 project() 投影出来才是
  // 一个规整矩形；有俯仰角/旋转/球体投影时同样的瓦片在屏幕上会变成梯形或直接
  // 跑到地平线外，网格会显著扭曲甚至确实的"糊在摄像机上"，故这些情况下不画。
  const geometryOk = projection === "mercator" && pitch < 1 && Math.abs(bearing) < 1;
  const active = enabled && geometryOk;
  const metadataUrl = releases.find((r) => r.releaseNum === releaseNum)?.metadataLayerUrl ?? null;

  // 仅重新投影已知瓦片到屏幕坐标——平移/缩放中高频调用，不发请求，很便宜。
  const reproject = useCallback(() => {
    if (!map) return;
    setCells((prev) => prev.map((c) => {
      const nw = map.project([c.box.west, c.box.north]);
      const se = map.project([c.box.east, c.box.south]);
      return { ...c, left: nw.x, top: nw.y, width: se.x - nw.x, height: se.y - nw.y };
    }));
  }, [map]);

  // 重新确定当前视野覆盖哪些瓦片，并对没查过的瓦片发起查询——只在移动结束后跑。
  const refresh = useCallback(() => {
    if (!map || !metadataUrl) return undefined;
    const tiles = pickTiles(map);
    const cache = dateCacheRef.current;

    setCells(tiles.map((box) => {
      const nw = map.project([box.west, box.north]);
      const se = map.project([box.east, box.south]);
      const cached = cache.get(box.key);
      return {
        box, left: nw.x, top: nw.y, width: se.x - nw.x, height: se.y - nw.y,
        date: cached ?? "", loading: cached === undefined,
      };
    }));

    const toQuery = tiles.filter((t) => !cache.has(t.key));
    if (toQuery.length === 0) return undefined;

    const b = map.getBounds();
    const mapExtent = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
    const container = map.getContainer();
    const imageDisplay = `${container.clientWidth},${container.clientHeight},96`;
    const controller = new AbortController();

    Promise.all(toQuery.map(async (box) => {
      const pointController = new AbortController();
      const onBatchAbort = () => pointController.abort();
      controller.signal.addEventListener("abort", onBatchAbort);
      const timeout = setTimeout(() => pointController.abort(), 8000);
      const lng = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      try {
        const url = `${metadataUrl}/identify?geometry=${encodeURIComponent(JSON.stringify({ x: lng, y: lat }))}` +
          `&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1` +
          `&mapExtent=${encodeURIComponent(mapExtent)}&imageDisplay=${encodeURIComponent(imageDisplay)}` +
          `&returnGeometry=false&f=json`;
        const res = await fetch(url, { signal: pointController.signal });
        const data = await res.json();
        const date: string = data?.results?.[0]?.attributes?.SRC_DATE2 ?? "";
        return { key: box.key, date };
      } catch {
        return { key: box.key, date: "" };
      } finally {
        clearTimeout(timeout);
        controller.signal.removeEventListener("abort", onBatchAbort);
      }
    })).then((results) => {
      if (controller.signal.aborted) return;
      for (const r of results) cache.set(r.key, r.date);
      setCells((prev) => prev.map((c) => {
        const hit = results.find((r) => r.key === c.box.key);
        return hit ? { ...c, date: hit.date, loading: false } : c;
      }));
    });

    return () => controller.abort();
  }, [map, metadataUrl]);

  // 发布批次变了，旧日期缓存作废。
  useEffect(() => { dateCacheRef.current.clear(); }, [metadataUrl]);

  useEffect(() => {
    if (!map || !active) return;
    let cancelRefresh: (() => void) | undefined;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const runRefresh = () => {
      cancelRefresh?.();
      cancelRefresh = refresh();
    };
    const onMoveEnd = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(runRefresh, 250);
    };
    runRefresh();
    map.on("move", reproject);   // 平移/缩放过程中格子跟手，不查数据
    map.on("moveend", onMoveEnd); // 停下来后再确定瓦片集合、补查新瓦片
    return () => {
      map.off("move", reproject);
      map.off("moveend", onMoveEnd);
      if (debounce) clearTimeout(debounce);
      cancelRefresh?.();
    };
  }, [map, active, refresh, reproject]);

  if (enabled && !geometryOk) {
    return (
      <div style={{
        position: "absolute", top: 64, left: "50%", transform: "translateX(-50%)", zIndex: 5,
        pointerEvents: "none", fontSize: 10, color: "var(--text-2)",
        background: "var(--bg-1)", border: "1px solid var(--border, #2a2a2a)", padding: "4px 10px",
      }}>
        {tx("waybackGeometryHint")}
      </div>
    );
  }

  if (!active) return null;

  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none", overflow: "hidden" }}>
      {cells.map((c) => (
        <div key={c.box.key} style={{
          position: "absolute", left: c.left, top: c.top, width: c.width, height: c.height,
          border: "1px solid rgba(68,255,136,0.28)",
          display: "flex", alignItems: "flex-end", justifyContent: "flex-start", padding: 5,
          boxSizing: "border-box",
        }}>
          <span style={{
            fontSize: 10, fontFamily: "var(--font-mono, monospace)",
            color: "var(--text-1, #e8e8e8)", background: "var(--bg-1)",
            border: "1px solid var(--border, #2a2a2a)", padding: "1px 5px", whiteSpace: "nowrap",
          }}>
            {c.loading ? tx("waybackLoading") : (c.date || tx("waybackNoData"))}
          </span>
        </div>
      ))}
    </div>
  );
}
