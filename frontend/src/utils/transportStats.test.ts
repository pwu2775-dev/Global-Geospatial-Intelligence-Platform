import { describe, expect, it } from "vitest";
import {
  summarizeOperators,
  summarizePorts,
  summarizeTrainSpeeds,
} from "./transportStats";

const port = (name: string, vessels: number, lon = 0, lat = 0): GeoJSON.Feature => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { portname: name, country: "Test", vessel_count_total: vessels, vessel_count_container: Math.floor(vessels / 5) },
});

describe("summarizePorts", () => {
  it("aggregates totals, top ranking and vessel-count buckets", () => {
    const features = [
      port("Rotterdam", 1500, 4.1, 51.9),
      port("Shanghai", 800, 121.8, 31.2),
      port("Singapore", 800, 103.8, 1.29),
      port("Small", 30, 0, 0),
      port("Tiny", 5, 0, 0),
    ];
    const s = summarizePorts(features)!;

    expect(s.portCount).toBe(5);
    expect(s.totalVessels).toBe(3135);
    expect(s.containerVessels).toBe(627);
    expect(s.top[0]).toMatchObject({ name: "Rotterdam", vessels: 1500 });
    expect(s.top).toHaveLength(5);
    expect(s.buckets).toEqual([
      { label: "≥1000 艘", count: 1 },
      { label: "200–999", count: 2 },
      { label: "50–199", count: 0 },
      { label: "<50 艘", count: 2 },
    ]);
  });

  it("returns null for empty or geometry-less features", () => {
    expect(summarizePorts([])).toBeNull();
    expect(summarizePorts([{ type: "Feature", properties: { vessel_count_total: 5 }, geometry: null } as unknown as GeoJSON.Feature])).toBeNull();
  });
});

describe("summarizeOperators", () => {
  it("counts vehicles per operator sorted descending, skipping blanks", () => {
    const mk = (operator: string): GeoJSON.Feature => ({
      type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { operator },
    });
    const rows = summarizeOperators([mk("GVB"), mk("GVB"), mk("RET"), mk("GVB"), mk("")]);
    expect(rows).toEqual([
      { operator: "GVB", count: 3 },
      { operator: "RET", count: 1 },
    ]);
  });
});

describe("summarizeTrainSpeeds", () => {
  it("buckets speeds and computes average", () => {
    const mk = (speed: number): GeoJSON.Feature => ({
      type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { speed },
    });
    const s = summarizeTrainSpeeds([mk(0), mk(0), mk(30), mk(80), mk(150), mk(250)])!;

    expect(s.total).toBe(6);
    expect(s.moving).toBe(4);
    expect(s.avgSpeed).toBeCloseTo(85, 5);
    expect(s.buckets).toEqual([
      { label: "静止", count: 2 },
      { label: "1–60", count: 1 },
      { label: "60–120", count: 1 },
      { label: "120–200", count: 1 },
      { label: ">200", count: 1 },
    ]);
  });

  it("returns null when no valid speeds", () => {
    expect(summarizeTrainSpeeds([{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } }])).toBeNull();
  });
});
