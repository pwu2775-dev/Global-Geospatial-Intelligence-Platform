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

  // ── id 的稳定性：归档历史、UI 展开态都要靠它跨请求指向同一台相机 ──────────────
  // 原实现是 `${kind}:${i}:${lon}:${lat}`，i 为遍历序号——上游换序、或某个源失败
  // 掉出列表导致后面全体前移时，同一台相机就会拿到不同的 id。

  it("相机 id 与列表顺序无关（上游换序后仍是同一台相机）", () => {
    const camA = { type: "Feature", geometry: { type: "Point", coordinates: [-0.10, 51.50] },
      properties: { kind: "snapshot", name: "Cam A", source: "TfL 伦敦", city: "London" } };
    const camB = { type: "Feature", geometry: { type: "Point", coordinates: [-0.20, 51.60] },
      properties: { kind: "snapshot", name: "Cam B", source: "TfL 伦敦", city: "London" } };

    const first = parseCctvFeatureCollection(fc([camA, camB]));
    const reordered = parseCctvFeatureCollection(fc([camB, camA]));

    const idOf = (list: typeof first, name: string) => list.find((c) => c.name === name)!.id;
    expect(idOf(reordered, "Cam A")).toBe(idOf(first, "Cam A"));
    expect(idOf(reordered, "Cam B")).toBe(idOf(first, "Cam B"));
  });

  it("前面某个源整体掉线、后续相机前移时，id 不变", () => {
    const rows = [1, 2, 3, 4, 5].map((n) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [100 + n, 20 + n] },
      properties: { kind: "snapshot", name: `Cam ${n}`, source: "ODOT 俄勒冈", city: "Oregon" },
    }));
    const all = parseCctvFeatureCollection(fc(rows));
    // 第 1、2 台掉线（源不可达），Cam 3 的序号从 3 变成 1
    const shifted = parseCctvFeatureCollection(fc(rows.slice(2)));
    expect(shifted.find((c) => c.name === "Cam 3")!.id).toBe(all.find((c) => c.name === "Cam 3")!.id);
  });

  it("同名同源但坐标不同 → 不同 id；同坐标同名但源不同 → 不同 id", () => {
    const base = { kind: "snapshot", name: "路口", source: "Caltrans 加州", city: "LA" };
    const out = parseCctvFeatureCollection(fc([
      { type: "Feature", geometry: { type: "Point", coordinates: [-118.1, 34.1] }, properties: base },
      { type: "Feature", geometry: { type: "Point", coordinates: [-118.2, 34.1] }, properties: base },
      { type: "Feature", geometry: { type: "Point", coordinates: [-118.1, 34.1] },
        properties: { ...base, source: "运输署 香港" } },
    ]));
    expect(new Set(out.map((c) => c.id)).size).toBe(3);
  });

  it("直播与快照即使坐标相同也不撞 id", () => {
    const at = { type: "Feature" as const, geometry: { type: "Point", coordinates: [10, 20] } };
    const out = parseCctvFeatureCollection(fc([
      { ...at, properties: { kind: "snapshot", name: "同点", source: "S", city: "C" } },
      { ...at, properties: { kind: "live", name: "同点", source: "S", city: "C", platform: "youtube", video_id: "x" } },
    ]));
    expect(out[0].id).not.toBe(out[1].id);
  });

  it("坐标浮点尾数抖动不会换 id（按 5 位小数归一）", () => {
    const mk = (lon: number) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [lon, 51.5] },
      properties: { kind: "snapshot", name: "Cam", source: "TfL 伦敦", city: "London" },
    });
    const a = parseCctvFeatureCollection(fc([mk(-0.100000001)]));
    const b = parseCctvFeatureCollection(fc([mk(-0.100000004)]));
    expect(a[0].id).toBe(b[0].id);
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
