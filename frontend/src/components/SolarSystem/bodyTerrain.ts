/**
 * 月球 LOLA、火星 MOLA 的 float32 网格 → Cesium 高度图地形。
 * 网格由后端 /space/solar-system/terrain/{body} 提供：北在上、小端、米。
 * 16 点/度只能表现盆地和大撞击坑。高度按真实米数贴到参考球面上。
 */
import { CustomHeightmapTerrainProvider, Ellipsoid, GeographicTilingScheme, HeightmapTerrainData } from "cesium";
import apiClient from "../../api/client";
import { geoTileRect } from "../../utils/cesium/terrariumTerrain";
import { textOf, fill } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


export const BODY_TERRAIN_EXAGGERATION = 1;
export const BODY_TERRAIN_MAX_LEVEL = 6;
const SAMPLES = 65;

type MeshHost = HeightmapTerrainData & {
  _createMeshSync?: (options: object) => unknown;
  createMesh: (options: object) => Promise<unknown> | undefined;
};


export interface ElevationGrid {
  body: "moon" | "mars";
  width: number;
  height: number;
  samplesPerDegree: number;
  westEdgeDeg: number;
  northEdgeDeg: number;
  meters: Float32Array;
  minM: number | null;
  maxM: number | null;
  sourceName: string;
  verticalDatum: string;
}

interface TerrainMeta {
  body: string;
  width: number;
  height: number;
  samples_per_degree: number;
  west_edge_deg: number;
  north_edge_deg: number;
  dtype: string;
  endian: string;
  min_m: number | null;
  max_m: number | null;
  source_name: string;
  vertical_datum: string;
}

function terrainUrl(body: "moon" | "mars", meta = false): string {
  const base = (apiClient.defaults?.baseURL as string | undefined) ?? "/api/v1";
  return `${base.replace(/\/$/, "")}/space/solar-system/terrain/${body}${meta ? "/meta" : ""}`;
}

/** 双线性取样。经度在 ±180° 接缝处环绕，纬度夹到最外一行。 */
export function sampleElevation(grid: ElevationGrid, lonDeg: number, latDeg: number): number {
  const { width, height, samplesPerDegree, meters } = grid;
  const lon = ((lonDeg + 180) % 360 + 360) % 360 - 180;
  let x = (lon - grid.westEdgeDeg) * samplesPerDegree - 0.5;
  x = ((x % width) + width) % width;
  const y = Math.min(height - 1, Math.max(0, (grid.northEdgeDeg - latDeg) * samplesPerDegree - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % width;
  const y1 = Math.min(y0 + 1, height - 1);
  const ax = x - x0;
  const ay = y - y0;
  const at = (col: number, row: number) => meters[row * width + col];
  const top = at(x0, y0) * (1 - ax) + at(x1, y0) * ax;
  const bot = at(x0, y1) * (1 - ax) + at(x1, y1) * ax;
  return top * (1 - ay) + bot * ay;
}

/** 一张经纬度瓦片的高度图：第 0 行在北，与地球 Terrarium 地形同一约定。 */
export function heightsForBodyTile(grid: ElevationGrid, x: number, y: number, level: number, samples = SAMPLES): Float32Array {
  const rect = geoTileRect(x, y, level);
  const spanLon = rect.east - rect.west;
  const spanLat = rect.north - rect.south;
  const n = samples - 1;
  const out = new Float32Array(samples * samples);
  for (let row = 0; row < samples; row++) {
    const lat = rect.north - (row / n) * spanLat;
    for (let col = 0; col < samples; col++) {
      out[row * samples + col] = sampleElevation(grid, rect.west + (col / n) * spanLon, lat);
    }
  }
  return out;
}

export function createBodyTerrainProvider(grid: ElevationGrid, ellipsoid: Ellipsoid): CustomHeightmapTerrainProvider {
  const provider = new CustomHeightmapTerrainProvider({
    width: SAMPLES,
    height: SAMPLES,
    tilingScheme: new GeographicTilingScheme({ ellipsoid, numberOfLevelZeroTilesX: 2, numberOfLevelZeroTilesY: 1 }),
    credit: grid.sourceName,
    callback: (x, y, level) => heightsForBodyTile(grid, x, y, level),
  });
  provider.getTileDataAvailable = (_x: number, _y: number, level: number) => level <= BODY_TERRAIN_MAX_LEVEL;
  // 同步网格兼容仅作用于本 provider 生成的数据，绝不修改 Cesium 全局 prototype。
  const request=provider.requestTileGeometry.bind(provider);
  provider.requestTileGeometry=(...args)=>{
    const pending=request(...args);
    if(!pending)return undefined;
    return pending.then(data=>{
      const mesh=data as MeshHost;
      if(mesh._createMeshSync)mesh.createMesh=options=>Promise.resolve(mesh._createMeshSync!(options));
      return data;
    });
  };
  return provider;
}

const cache = new Map<"moon" | "mars", Promise<ElevationGrid>>();

export function loadBodyElevation(body: "moon" | "mars"): Promise<ElevationGrid> {
  const hit = cache.get(body);
  if (hit) return hit;
  const pending = fetch(terrainUrl(body, true))
    .then((res) => { if (!res.ok) throw new Error(fill(textOf(currentLanguage(), P6C_SOLAR_DATA.bodyTerrainMetaError, "p6cSolarData", "bodyTerrainMetaError"), { status: String(res.status) })); return res.json() as Promise<TerrainMeta>; })
    .then(async (meta) => {
      if (meta.dtype !== "float32" || meta.endian !== "little" || meta.body !== body) throw new Error(textOf(currentLanguage(), P6C_SOLAR_DATA.bodyTerrainFormatError, "p6cSolarData", "bodyTerrainFormatError"));
      const bytes = meta.width * meta.height * 4;
      const res = await fetch(terrainUrl(body));
      if (!res.ok) throw new Error(fill(textOf(currentLanguage(), P6C_SOLAR_DATA.bodyTerrainGridError, "p6cSolarData", "bodyTerrainGridError"), { status: String(res.status) }));
      const buffer = await res.arrayBuffer();
      if (buffer.byteLength !== bytes) throw new Error(fill(textOf(currentLanguage(), P6C_SOLAR_DATA.bodyTerrainLengthError, "p6cSolarData", "bodyTerrainLengthError"), { got: String(buffer.byteLength), expected: String(bytes) }));
      return {
        body,
        width: meta.width,
        height: meta.height,
        samplesPerDegree: meta.samples_per_degree,
        westEdgeDeg: meta.west_edge_deg,
        northEdgeDeg: meta.north_edge_deg,
        meters: new Float32Array(buffer),
        minM: meta.min_m,
        maxM: meta.max_m,
        sourceName: meta.source_name,
        verticalDatum: meta.vertical_datum,
      };
    });
  pending.catch(() => cache.delete(body));
  cache.set(body, pending);
  return pending;
}
