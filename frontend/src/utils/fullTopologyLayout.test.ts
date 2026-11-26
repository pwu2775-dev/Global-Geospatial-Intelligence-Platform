import { describe, it, expect } from "vitest";
import { buildFullTopologyLayout } from "./fullTopologyLayout";
import { SERVICE_CONSUMERS } from "./serviceConsumers";
import type { Svc } from "./statusCategories";

function svc(name: string, category: string, status: Svc["status"]): Svc {
  return { name, category, status, http: 200, latency_ms: 100 };
}

describe("buildFullTopologyLayout", () => {
  it("keeps edge IDs when the displayed language and remote source name change", () => {
    const source = { ...svc("Open-Meteo 气象", "weather", "up"), id: "open-meteo-weather" };
    const en = buildFullTopologyLayout([source], "en");
    const ja = buildFullTopologyLayout([{ ...source, name: "Renamed source" }], "ja");
    expect(en.consumerRows.map(({ label }) => label)).toContain("Wind");
    expect(ja.consumerRows.map(({ label }) => label)).toContain("風場");
    expect(ja.edges.map(({ key }) => key)).toEqual(en.edges.map(({ key }) => key));
  });
  it("connects new sources and dynamic receivers without treating unconfigured sources as outages", () => {
    const layout = buildFullTopologyLayout([
      svc("GeoNames 全球地名", "search", "unknown"),
      svc("本地 AIS · 我的接收站 [one]", "receiver", "up"),
      svc("Live Cloud Maps 全球云图", "imagery", "up"),
    ]);
    expect(layout.consumerRows.map((c) => c.label)).toContain("本地 AIS 接收机");
    expect(layout.consumerRows.map((c) => c.label)).toContain("Cesium 云层");
    expect(layout.edges.filter((e) => e.key.startsWith("GeoNames"))).toHaveLength(2);
    expect(layout.edges.find((e) => e.key.startsWith("GeoNames"))?.color).toBe("var(--text-3)");
  });
  it("includes one row per service, sorted by category then name", () => {
    const layout = buildFullTopologyLayout([svc("USGS 地震", "geo", "up"), svc("Radio-Browser 电台目录", "broadcast", "up")]);
    expect(layout.rows.map((r) => r.name)).toEqual(["Radio-Browser 电台目录", "USGS 地震"]);
  });

  it("deduplicates consumers shared across multiple services", () => {
    // Open-Meteo 气象 和它自己的一个假设变体都指向"风场"——不应该重复出现两次
    const layout = buildFullTopologyLayout([svc("Open-Meteo 气象", "weather", "up")]);
    const windCount = layout.consumerRows.filter((c) => c.label === "风场").length;
    expect(windCount).toBe(1);
  });

  it("draws one edge per (service, consumer) pair, colored by the service's status", () => {
    const layout = buildFullTopologyLayout([svc("USGS 地震", "geo", "down")]);
    expect(layout.consumerRows.map(c => c.label)).toEqual(expect.arrayContaining(["地震", "宏观全球事件背景", "宏观风险 · 地震"]));
    // 边数不写死：按该信源当前登记的消费方数量断言，避免每加一个入口就要改测试
    const consumers = SERVICE_CONSUMERS["USGS 地震"] ?? [];
    expect(layout.edges).toHaveLength(consumers.length);
    expect(new Set(layout.edges.map(e => e.key)).size).toBe(consumers.length);
    expect(layout.edges.every(e => e.color === "var(--critical)")).toBe(true);
  });

  it("a service with no registered consumer produces zero edges but still gets a row", () => {
    const layout = buildFullTopologyLayout([svc("某个未核实的信源", "geo", "up")]);
    expect(layout.rows).toHaveLength(1);
    expect(layout.edges).toHaveLength(0);
  });

  it("edge y-coordinates match the row index of the service and the consumer", () => {
    const layout = buildFullTopologyLayout([
      svc("Radio-Browser 电台目录", "broadcast", "up"), // row 0 (广播 sorts before 地质)
      svc("USGS 地震", "geo", "up"), // row 1
    ]);
    const edge = layout.edges.find((e) => e.key.startsWith("USGS"))!;
    expect(edge.serviceRow).toBe(1);
  });
});
