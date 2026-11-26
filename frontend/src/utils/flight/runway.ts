import { textOf } from '../../i18n/catalog';
import { P6D_FLIGHT_TEXT } from '../../i18n/catalogs/p6dFlight';
import { currentLanguage } from '../../i18n/store';
import { ahead, clamp, degrees, initialFlight, PRESETS, radians, stepFlight, wrapLongitude, type AircraftPreset, type FlightInput, type FlightState } from './model';
const runwayText = (id: 'runwayOverrun' | 'touchdownUnsafe') => textOf(currentLanguage(), P6D_FLIGHT_TEXT[id], "p6dFlight", id);
export interface RunwayRecord { le: string; he: string; closed: boolean; surface: string | null; width_ft: number | null; length_ft: number | null; [key: string]: unknown }
export interface Runway { airport: string; label: string; start: { lon: number; lat: number; elevation: number | null }; end: { lon: number; lat: number; elevation: number | null }; heading: number; bearing: number; length: number; width: number; displaced: number; oppositeDisplaced: number; thresholdApproximate: boolean }
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const headingDifference = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
export function runwayOption(row: RunwayRecord, end: 'le' | 'he', airport: string): Runway | null {
  const other = end === 'le' ? 'he' : 'le';
  if (row.closed || !finite(row.width_ft) || row.width_ft <= 0 || /water/i.test(row.surface ?? '')) return null;
  const lon = row[`${end}_longitude_deg`], lat = row[`${end}_latitude_deg`], endLon = row[`${other}_longitude_deg`], endLat = row[`${other}_latitude_deg`], heading = row[`${end}_heading_degT`];
  if (![lon, lat, endLon, endLat, heading].every(finite) || Math.abs(Number(lat)) > 75 || Math.abs(Number(endLat)) > 75 || Math.abs(Number(lon)) > 180 || Math.abs(Number(endLon)) > 180 || Number(heading) < 0 || Number(heading) > 360) return null;
  const east = radians(wrapLongitude(Number(endLon) - Number(lon))) * 6371000 * Math.cos(radians((Number(lat) + Number(endLat)) / 2)), north = radians(Number(endLat) - Number(lat)) * 6371000;
  const length = Math.hypot(east, north), bearing = (degrees(Math.atan2(east, north)) + 360) % 360;
  if (length < 200 || length > 8000 || row.width_ft * .3048 < 5 || row.width_ft * .3048 > 200 || headingDifference(bearing, Number(heading)) > 15) return null;
  const displaced = row[`${end}_displaced_threshold_ft`], opposite = row[`${other}_displaced_threshold_ft`];
  const a = finite(displaced) && displaced >= 0 ? displaced * .3048 : 0, b = finite(opposite) && opposite >= 0 ? opposite * .3048 : 0;
  if (a + b >= length - 100) return null;
  return { airport, label: `${airport} ${row[end]}`, start: { lon: Number(lon), lat: Number(lat), elevation: finite(row[`${end}_elevation_ft`]) ? Number(row[`${end}_elevation_ft`]) * .3048 : null }, end: { lon: Number(endLon), lat: Number(endLat), elevation: finite(row[`${other}_elevation_ft`]) ? Number(row[`${other}_elevation_ft`]) * .3048 : null },
    heading: Number(heading) % 360, bearing, length, width: row.width_ft * .3048, displaced: a, oppositeDisplaced: b, thresholdApproximate: !finite(displaced) || !finite(opposite) };
}
export function runwayPosition(point: { lon: number; lat: number }, runway: Runway) {
  const east = radians(wrapLongitude(point.lon - runway.start.lon)) * 6371000 * Math.cos(radians((runway.start.lat + runway.end.lat) / 2));
  const north = radians(point.lat - runway.start.lat) * 6371000, angle = radians(runway.bearing);
  return { along: east * Math.sin(angle) + north * Math.cos(angle), cross: east * Math.cos(angle) - north * Math.sin(angle) };
}
export const pilotHeight = (preset: AircraftPreset) => preset === 'prop' ? 2 : 3.5;
export function initialGround(runway: Runway, preset: AircraftPreset, surface: (along: number) => number): FlightState {
  const point = ahead({ ...runway.start, heading: runway.bearing }, 20);
  return { ...initialFlight(point.lon, point.lat, surface(20) + pilotHeight(preset), runway.heading, preset), speed: 0, pitch: 0, throttle: 0, ground: true, gear: true, flaps: 0, brake: false, incident: undefined };
}
export function nearRunway(point: { lon: number; lat: number }, runway: Runway) {
  const p = runwayPosition(point, runway);
  return p.along > -2000 && p.along < runway.length + 500 && Math.abs(p.cross) < Math.max(100, runway.width * 3);
}
export function runwayStep(s: FlightState, input: FlightInput, preset: AircraftPreset, runway: Runway, surface: (along: number) => number, dt: number): FlightState {
  if (s.incident) return s;
  const p = PRESETS[preset];
  if (s.ground) {
    const throttle = clamp(s.throttle + clamp(input.throttle, -1, 1) * dt * .25, 0, 1), brake = !!input.brake;
    const drag = .5 * 1.225 * s.speed ** 2 * p.wing * (p.cd + .012 + .08 * (s.flaps ?? 0));
    const speed = Math.max(0, s.speed + (p.thrust * throttle / p.mass - drag / p.mass - .025 * 9.80665 - (brake ? .5 * 9.80665 : 0)) * dt);
    const steering = clamp(input.rudder + input.roll * .65, -1, 1);
    const heading = (s.heading + degrees(steering * .4 / (1 + speed / 15) * dt) + 360) % 360;
    const point = ahead({ ...s, heading }, speed * dt), next = runwayPosition(point, runway);
    if (Math.abs(next.cross) > runway.width / 2 || next.along > runway.length || next.along < 0) return { ...s, speed, throttle, incident: runwayText('runwayOverrun') };
    const pitch = clamp(s.pitch + input.pitch * .18 * dt, 0, radians(12));
    const rho = 1.225 * Math.exp(-Math.max(-500, surface(next.along)) / 8500);
    const cl = Math.min(1.5 + .5 * (s.flaps ?? 0), .2 + 5 * pitch + .65 * (s.flaps ?? 0));
    const lift = .5 * rho * speed ** 2 * p.wing * cl;
    const airborne = !brake && pitch > radians(2) && lift > p.mass * 9.80665 * 1.03;
    const climb = airborne ? speed * .025 : 0;
    return { ...s, ...point, altitude: surface(next.along) + pilotHeight(preset) + climb * dt, speed, heading, throttle, pitch, roll: 0, gamma: airborne ? .025 : 0, climb, ground: !airborne, gear: true, brake, stall: false };
  }
  const next = stepFlight(s, input, preset, dt), q = runwayPosition(next, runway), floor = surface(q.along) + pilotHeight(preset);
  if (q.along < -200 || q.along > runway.length + 200 || Math.abs(q.cross) > Math.max(runway.width, 50) || next.altitude > floor) return next;
  const usable = q.along >= runway.displaced && q.along <= runway.length - runway.oppositeDisplaced && Math.abs(q.cross) <= runway.width / 2;
  const aligned = headingDifference(next.heading, runway.heading) <= 15;
  const safe = usable && aligned && next.gear !== false && next.climb <= 0 && next.climb >= -(preset === 'prop' ? 3 : 5) && Math.abs(degrees(next.roll)) <= 10 && degrees(next.pitch) >= -3 && degrees(next.pitch) <= 12;
  if (!safe) return { ...next, incident: runwayText('touchdownUnsafe') };
  return { ...next, altitude: floor, ground: true, climb: 0, gamma: 0, roll: 0, pitch: 0, pitchRate: 0, rollRate: 0, stall: false, brake: !!input.brake };
}
