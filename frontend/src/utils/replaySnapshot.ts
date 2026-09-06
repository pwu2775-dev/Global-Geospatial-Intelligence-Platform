/** 把「历史轨迹回放」快照条目转换成地图图层已经在用的 AircraftPosition
 *  形状——这样 MapView 里渲染实时航班的同一段代码原样复用，回放不需要
 *  新建任何图层。录制器不保存 origin_country/vertical_rate/squawk/on_ground
 *  这类字段，留空/false，不编造。 */

import type { ReplaySnapshotItem } from "../api/aircraft";
import type { ShipReplaySnapshotItem } from "../api/ships";
import type { AircraftPosition, ShipPosition } from "../types";

export function snapshotToAircraft(items: ReplaySnapshotItem[]): AircraftPosition[] {
  return items.map((item): AircraftPosition => ({
    icao24: item.icao24,
    callsign: item.callsign,
    origin_country: null,
    longitude: item.lon,
    latitude: item.lat,
    altitude: item.altitude,
    velocity: item.velocity,
    heading: item.heading,
    vertical_rate: null,
    on_ground: false,
    squawk: null,
    time_position: item.ts,
    last_contact: new Date(item.ts * 1000).toISOString(),
    source: "replay",
  }));
}

/** 同上，船舶版本——ship_type 录制器不保存原始数值代码，只保存已归类的
 *  type_name，留空不编造。 */
export function snapshotToShips(items: ShipReplaySnapshotItem[]): ShipPosition[] {
  return items.map((item): ShipPosition => ({
    mmsi: item.mmsi,
    name: item.name,
    longitude: item.lon,
    latitude: item.lat,
    sog: item.sog,
    cog: item.cog,
    heading: item.heading,
    ship_type: null,
    type_name: item.type_name,
    ts: item.ts,
  }));
}
