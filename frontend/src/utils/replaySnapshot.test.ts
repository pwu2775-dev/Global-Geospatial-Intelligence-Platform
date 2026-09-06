import { describe, expect, it } from "vitest";
import { snapshotToAircraft, snapshotToShips } from "./replaySnapshot";
import type { ReplaySnapshotItem } from "../api/aircraft";
import type { ShipReplaySnapshotItem } from "../api/ships";

describe("snapshotToAircraft", () => {
  it("maps a replay snapshot item onto the AircraftPosition shape used by the map layer", () => {
    const item: ReplaySnapshotItem = {
      icao24: "abc123", lon: 120.5, lat: 30.1, altitude: 9500,
      heading: 270, callsign: "CCA123", velocity: 230, ts: 1_700_000_000,
    };
    const [pos] = snapshotToAircraft([item]);
    expect(pos.icao24).toBe("abc123");
    expect(pos.longitude).toBe(120.5);
    expect(pos.latitude).toBe(30.1);
    expect(pos.altitude).toBe(9500);
    expect(pos.heading).toBe(270);
    expect(pos.callsign).toBe("CCA123");
    expect(pos.velocity).toBe(230);
    expect(pos.source).toBe("replay");
    expect(pos.time_position).toBe(1_700_000_000);
    expect(pos.last_contact).toBe(new Date(1_700_000_000 * 1000).toISOString());
  });

  it("maps an empty snapshot to an empty list", () => {
    expect(snapshotToAircraft([])).toEqual([]);
  });
});

describe("snapshotToShips", () => {
  it("maps a replay snapshot item onto the ShipPosition shape used by the map layer", () => {
    const item: ShipReplaySnapshotItem = {
      mmsi: 111222333, lon: 121.4, lat: 31.2, ts: 1_700_000_000,
      heading: 88, cog: 90, sog: 14.5, name: "MSC OSCAR", type_name: "货船",
    };
    const [pos] = snapshotToShips([item]);
    expect(pos.mmsi).toBe(111222333);
    expect(pos.longitude).toBe(121.4);
    expect(pos.latitude).toBe(31.2);
    expect(pos.heading).toBe(88);
    expect(pos.cog).toBe(90);
    expect(pos.sog).toBe(14.5);
    expect(pos.name).toBe("MSC OSCAR");
    expect(pos.type_name).toBe("货船");
    expect(pos.ts).toBe(1_700_000_000);
  });

  it("maps an empty snapshot to an empty list", () => {
    expect(snapshotToShips([])).toEqual([]);
  });
});
