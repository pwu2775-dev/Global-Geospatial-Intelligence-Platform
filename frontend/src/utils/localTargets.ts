import type { AircraftPosition, ShipPosition } from "../types";
export const LOCAL_ADSB_LAYER = "aircraft-local";
export const LOCAL_AIS_LAYER = "ships-local";
const EMPTY: AircraftPosition[] = [];
/** Keep online data intact; merge visible inputs by actual position observation time. */
export function mergeAircraft(online: AircraftPosition[], local: AircraftPosition[], showOnline: boolean, showLocal: boolean, now = Date.now() / 1000): AircraftPosition[] {
  if (!showLocal || local.length === 0) return showOnline ? online : EMPTY;
  const merged = new Map<string, AircraftPosition>();
  if (showOnline) for (const a of online) merged.set(a.icao24, a);
  for (const a of local) {
    if (a.time_position == null || now - a.time_position > 60 || a.time_position > now + 10) continue;
    const other = merged.get(a.icao24);
    if (!other || (a.time_position ?? 0) >= (other.time_position ?? 0)) merged.set(a.icao24, a);
  }
  return [...merged.values()];
}
export function aircraftProvenance(a: AircraftPosition) {
  return { source: a.source, last_contact: a.last_contact, receiver_name: a.receiver_name,
    receiver_id: a.receiver_id, rssi: a.rssi, position_age: a.position_age,
    local_demo: a.local_demo, geometric_altitude: a.geometric_altitude,
    altitude_reference: a.altitude_reference, heading_known: a.heading != null };
}
const EMPTY_SHIPS: ShipPosition[] = [];
export function mergeShips(online: ShipPosition[], local: ShipPosition[], showOnline: boolean, showLocal: boolean, now = Date.now() / 1000): ShipPosition[] {
  if (!showLocal || local.length === 0) return showOnline ? online : EMPTY_SHIPS;
  const merged = new Map<number, ShipPosition>();
  if (showOnline) for (const ship of online) merged.set(ship.mmsi, ship);
  for (const ship of local) {
    if (!Number.isFinite(ship.ts) || now - ship.ts > 300 || ship.ts > now + 10) continue;
    const other = merged.get(ship.mmsi);
    if (!other || ship.ts >= other.ts) merged.set(ship.mmsi, ship);
  }
  return [...merged.values()];
}
