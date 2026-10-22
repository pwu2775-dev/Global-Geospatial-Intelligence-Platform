import { createGeoid, GEOID_URL } from '../cesium/geoid';
import { decodeTerrarium, defaultTileUrl, loadTilePixels, mercatorLocate, sampleTile, TERRARIUM_URL, tileUrl, type HeightTile } from '../cesium/terrariumTerrain';
import { ahead, type FlightState } from './model';
/** Strict sampler: reuse existing tile decoding; missing tiles never become sea level. */
export function createFlightTerrain() {
  const controller = new AbortController();
  const tiles = new Map<string, Promise<HeightTile>>();
  const timed = async <T,>(run: (signal: AbortSignal) => Promise<T>) => {
    const child = new AbortController(), abort = () => child.abort();
    if (controller.signal.aborted) child.abort();
    controller.signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 15000);
    try { return await run(child.signal); } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', abort); }
  };
  let geoid: Promise<ReturnType<typeof createGeoid>> | null = null;
  const getGeoid = () => {
    if (!geoid) geoid = timed(signal => fetch(GEOID_URL, { signal }).then(r => { if (!r.ok) throw Error('高程基准不可用'); return r.arrayBuffer(); })).then(b => createGeoid(new Int16Array(b))).catch(error => { geoid = null; throw error; });
    return geoid;
  };
  const tile = (x: number, y: number) => {
    const key = `${x}/${y}`;
    let p = tiles.get(key);
    if (!p) {
      p = timed(signal => loadTilePixels(defaultTileUrl(x, y, 12), signal)).then(async primary => {
        const data = primary ?? await timed(signal => loadTilePixels(tileUrl(TERRARIUM_URL, x, y, 12), signal));
        if (!data || controller.signal.aborted || data.width !== data.height) throw Error('地形瓦片缺失');
        const source = { heights: decodeTerrarium(data.rgba, data.width, data.height), size: data.width };
        return source;
      });
      tiles.set(key, p); p.catch(() => tiles.delete(key));
      while (tiles.size > 64) tiles.delete(tiles.keys().next().value!);
    }
    return p;
  };
  const positions = async (points: { lon: number; lat: number }[], exaggeration: number, relative: number) => {
    const datum = await getGeoid(), sources = new Map<string, HeightTile>();
    if (points.some(p => Math.abs(p.lat) > 80)) throw Error('超出飞行地形范围');
    const rows = await Promise.all(points.map(async point => {
      const location = mercatorLocate(point.lon, point.lat, 12), source = await tile(location.tx, location.ty);
      sources.set(`${location.tx}/${location.ty}`, source);
      const msl = sampleTile(source, location.fx, location.fy);
      if (!Number.isFinite(msl) || msl < -12000 || msl > 10000) throw Error('地形高程无效');
      const n = datum(point.lon, point.lat), visualMsl = relative + (msl + n - relative) * exaggeration - n;
      return { ...point, msl, visualMsl };
    }));
    const surfaceAt = (point: { lon: number; lat: number }) => {
      const location = mercatorLocate(point.lon, point.lat, 12), source = sources.get(`${location.tx}/${location.ty}`);
      if (!source) return null;
      const msl = sampleTile(source, location.fx, location.fy);
      if (!Number.isFinite(msl) || msl < -12000 || msl > 10000) return null;
      const n = datum(point.lon, point.lat);
      return relative + (msl + n - relative) * exaggeration - n;
    };
    return { rows, datum, surfaceAt };
  };
  return {
    dispose: () => { controller.abort(); tiles.clear(); },
    positions,
    async corridor(state: Pick<FlightState, 'lon' | 'lat' | 'heading' | 'speed'>, exaggeration: number, relative: number) {
      // Static DEM covers turns in every direction; age and heading do not invalidate it.
      const radius = Math.max(2400, state.speed * 24), points = [{ lon: state.lon, lat: state.lat }];
      for (let ring = 1; ring <= 8; ring++) {
        const count = ring * 8;
        for (let i = 0; i < count; i++) points.push(ahead({ ...state, heading: i * 360 / count }, radius * ring / 8));
      }
      const { rows, datum, surfaceAt } = await positions(points, exaggeration, relative);
      return { rows, datum, surfaceAt, radius, max: Math.max(0, ...rows.map(r => r.visualMsl)), sampled: performance.now(), origin: { lon: state.lon, lat: state.lat, heading: state.heading }, speed: Math.max(30, state.speed) };
    },
  };
}
export type FlightTerrain = ReturnType<typeof createFlightTerrain>;
export type Corridor = Awaited<ReturnType<FlightTerrain['corridor']>>;
export function corridorValid(c: Corridor | null, state: Pick<FlightState, 'lon' | 'lat' | 'heading' | 'speed'>, _now: number) {
  if (!c) return false;
  const dlon = ((state.lon - c.origin.lon + 540) % 360) - 180;
  const distance = Math.hypot(dlon * Math.cos(state.lat * Math.PI / 180), state.lat - c.origin.lat) * 111195;
  return distance + Math.max(200, state.speed * 4) < c.radius;
}
/** Refresh well inside validated coverage, leaving time for network latency. */
export function corridorNeedsRefresh(c: Corridor, state: Pick<FlightState, 'lon' | 'lat' | 'heading' | 'speed'>) {
  return !corridorValid({ ...c, radius: c.radius * .55 }, state, 0);
}
