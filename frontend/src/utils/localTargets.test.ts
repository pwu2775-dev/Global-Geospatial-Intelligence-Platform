import { expect, it } from "vitest";
import { mergeAircraft, mergeShips } from "./localTargets";
import type { AircraftPosition } from "../types";

const plane = (icao24: string, source: string, time_position: number): AircraftPosition => ({ icao24, source, time_position, longitude: 113, latitude: 22, altitude: 1000, velocity: 0, heading: 0, vertical_rate: 0, on_ground: false, squawk: null, callsign: null, origin_country: null, last_contact: null });
it("按观测时间去重，关闭一个来源不影响另一个来源", () => {
  const now = 1000;
  const online = [plane("abc123", "online", 998), plane("abc124", "online", 999)];
  const local = [plane("abc123", "local-sdr", 999), plane("abc125", "local-sdr", 920)];
  expect(mergeAircraft(online, local, true, true, now).map(x => x.source)).toEqual(["local-sdr", "online"]);
  expect(mergeAircraft(online, local, true, false, now)).toBe(online);
  expect(mergeAircraft(online, [], true, true, now)).toBe(online);
  expect(mergeAircraft(online, local, false, true, now).map(x => x.icao24)).toEqual(["abc123"]);
  expect(mergeAircraft(online, local, false, false, now)).toEqual([]);
  expect(mergeAircraft([plane("abc123", "online", 1000)], local, true, true, now)[0].source).toBe("online");
});
it("AIS 按 MMSI 与位置时间去重，过期位置不因静态消息保留", () => {
  const ship = (ts: number, source: string) => ({ mmsi: 999000001, name: "test", latitude: 22, longitude: 113, sog: 0, cog: 0, heading: null, ship_type: null, type_name: "未知", ts, source });
  expect(mergeShips([ship(990, "online")], [ship(999, "local")], true, true, 1000)[0].source).toBe("local");
  expect(mergeShips([], [ship(699, "local")], false, true, 1000)).toEqual([]);
  expect(mergeShips([], [ship(999, "local")], false, false, 1000)).toEqual([]);
});
