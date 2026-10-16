import { ahead, wrapLongitude, type FlightState } from './model';
type Point = { lon: number; lat: number };
type Surface = (point: Point) => number | null;
/** Current/next swept segment stops on contact; forecast terrain only warns. */
export function assessTerrain(previous: FlightState, next: FlightState, surface: Surface, eyeHeight: number) {
  const lonDelta = wrapLongitude(next.lon - previous.lon);
  const distance = Math.hypot(lonDelta * Math.cos(next.lat * Math.PI / 180), next.lat - previous.lat) * 111195;
  const steps = Math.max(1, Math.min(64, Math.ceil(distance / 25)));
  let clearance = Infinity;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, point = { lon: wrapLongitude(previous.lon + lonDelta * t), lat: previous.lat + (next.lat - previous.lat) * t };
    const ground = surface(point);
    if (ground == null || !Number.isFinite(ground)) return { status: 'unknown' as const, clearance: null };
    const gap = previous.altitude + (next.altitude - previous.altitude) * t - Math.max(0, ground);
    clearance = Math.min(clearance, gap);
    if (gap <= eyeHeight - .5) return { status: 'collision' as const, clearance };
  }
  let warning = clearance < 80;
  for (const seconds of [.5, 1, 2, 3]) {
    const point = ahead(next, next.speed * Math.cos(next.gamma) * seconds), ground = surface(point);
    if (ground != null && Number.isFinite(ground) && next.altitude + next.climb * seconds - Math.max(0, ground) < 80) warning = true;
  }
  return { status: warning ? 'warning' as const : 'clear' as const, clearance };
}
