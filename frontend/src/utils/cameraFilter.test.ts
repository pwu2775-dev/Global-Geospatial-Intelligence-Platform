import { describe, it, expect } from "vitest";
import { parseCctvFeatureCollection, filterCameras } from "./cameraFilter";

function fc(features: unknown[]) {
  return { type: "FeatureCollection", features, meta: {} };
}

describe("parseCctvFeatureCollection", () => {
  it("extracts lat/lon and snapshot fields", () => {
    const out = parseCctvFeatureCollection(fc([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [-0.1, 51.5] },
        properties: { kind: "snapshot", name: "Test Cam", feed_url: "https://x/a.jpg", source: "TfL 伦敦", city: "London" },
      },
    ]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      kind: "snapshot", name: "Test Cam", lon: -0.1, lat: 51.5,
      feed_url: "https://x/a.jpg", source: "TfL 伦敦", city: "London",
    });
    expect(out[0].id).toBeTruthy();
  });

  it("extracts live fields including video_id/platform/country", () => {
    const out = parseCctvFeatureCollection(fc([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [-73.9855, 40.758] },
        properties: {
          kind: "live", name: "纽约·时代广场", city: "New York", country: "USA",
          source: "EarthCam", platform: "youtube", video_id: "z-jYdOIKcTQ",
        },
      },
    ]));
    expect(out[0]).toMatchObject({
      kind: "live", video_id: "z-jYdOIKcTQ", platform: "youtube", country: "USA",
    });
  });

  it("assigns stable, distinct ids per feature", () => {
    const out = parseCctvFeatureCollection(fc([
      { type: "Feature", geometry: { type: "Point", coordinates: [1, 1] },
        properties: { kind: "snapshot", name: "A", source: "S1", city: "C1" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [2, 2] },
        properties: { kind: "snapshot", name: "A", source: "S1", city: "C1" } },
    ]));
    expect(out[0].id).not.toBe(out[1].id);
  });

  it("skips features with missing/invalid point geometry", () => {
    const out = parseCctvFeatureCollection(fc([
      { type: "Feature", geometry: { type: "Point", coordinates: [1, 1] },
        properties: { kind: "snapshot", name: "OK", source: "S", city: "C" } },
      { type: "Feature", geometry: null, properties: { kind: "snapshot", name: "Bad" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [null, 1] }, properties: { kind: "snapshot", name: "Bad2" } },
    ]));
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("OK");
  });
});

const SAMPLE = parseCctvFeatureCollection(fc([
  { type: "Feature", geometry: { type: "Point", coordinates: [-73.98, 40.75] },
    properties: { kind: "live", name: "纽约·时代广场", city: "New York", country: "USA", source: "EarthCam", platform: "youtube", video_id: "abc" } },
  { type: "Feature", geometry: { type: "Point", coordinates: [139.7, 35.66] },
    properties: { kind: "live", name: "东京·涩谷十字路口", city: "Tokyo", country: "Japan", source: "FNN Prime Online", platform: "youtube", video_id: "def" } },
  { type: "Feature", geometry: { type: "Point", coordinates: [-0.1, 51.5] },
    properties: { kind: "snapshot", name: "London Cam 1", city: "London", source: "TfL 伦敦", feed_url: "https://x/1.jpg" } },
  { type: "Feature", geometry: { type: "Point", coordinates: [-0.2, 51.6] },
    properties: { kind: "snapshot", name: "London Cam 2", city: "London", source: "TfL 伦敦", feed_url: "https://x/2.jpg" } },
  { type: "Feature", geometry: { type: "Point", coordinates: [4.9, 52.4] },
    properties: { kind: "snapshot", name: "NL Cam", city: "Netherlands", source: "RWS 荷兰", feed_url: "https://x/3.jpg" } },
]));

describe("filterCameras", () => {
  it("filters by kind", () => {
    expect(filterCameras(SAMPLE, { kind: "live" })).toHaveLength(2);
    expect(filterCameras(SAMPLE, { kind: "snapshot" })).toHaveLength(3);
    expect(filterCameras(SAMPLE, { kind: "all" })).toHaveLength(5);
  });

  it("filters by source within a kind", () => {
    const r = filterCameras(SAMPLE, { kind: "snapshot", source: "TfL 伦敦" });
    expect(r).toHaveLength(2);
    expect(r.every((c) => c.source === "TfL 伦敦")).toBe(true);
  });

  it("filters by case-insensitive query across name/city/source/country", () => {
    expect(filterCameras(SAMPLE, { query: "tokyo" })).toHaveLength(1);
    expect(filterCameras(SAMPLE, { query: "涩谷" })).toHaveLength(1);
    expect(filterCameras(SAMPLE, { query: "EARTHCAM" })).toHaveLength(1);
    expect(filterCameras(SAMPLE, { query: "usa" })).toHaveLength(1);
    expect(filterCameras(SAMPLE, { query: "no-such-thing" })).toHaveLength(0);
  });

  it("combines kind + source + query", () => {
    const r = filterCameras(SAMPLE, { kind: "snapshot", source: "TfL 伦敦", query: "cam 2" });
    expect(r).toHaveLength(1);
    expect(r[0].name).toBe("London Cam 2");
  });

  it("returns all cameras unfiltered when no options given", () => {
    expect(filterCameras(SAMPLE, {})).toHaveLength(5);
  });
});
