import { describe, it, expect } from "vitest";
import { localizedServiceConsumers, SERVICE_CONSUMERS, SERVICE_TOPOLOGY } from "./serviceConsumers";
import { incompleteIds } from "../i18n/catalog";
import { SERVICE_CONSUMER_TEXT } from "../i18n/catalogs/serviceConsumers";
import { STATUS_SOURCE_NAMES } from "../i18n/catalogs/statusSources";

describe("SERVICE_CONSUMERS", () => {
  it("links every public source by its stable ID and supplies all three consumer labels", () => {
    expect(Object.keys(SERVICE_TOPOLOGY).sort()).toEqual(
      Object.keys(STATUS_SOURCE_NAMES).filter((id) => id !== "local-adsb" && id !== "local-ais").sort(),
    );
    expect(incompleteIds(SERVICE_CONSUMER_TEXT)).toEqual([]);
    for (const [id, entry] of Object.entries(SERVICE_TOPOLOGY)) {
      for (const language of ["en", "ja"] as const) {
        const localized = localizedServiceConsumers({ id }, language);
        expect(localized.map((consumer) => consumer.id), `${id}:${language}`).toEqual(entry.consumers.map((consumer) => consumer.id));
      }
    }
  });
  it("every entry lists at least one downstream consumer", () => {
    for (const [name, consumers] of Object.entries(SERVICE_CONSUMERS)) {
      expect(consumers.length, `${name} should list at least one consumer`).toBeGreaterThan(0);
    }
  });

  it("every consumer has a non-empty label and a recognized kind", () => {
    const kinds = new Set(["layer", "basemap", "panel", "tool"]);
    for (const consumers of Object.values(SERVICE_CONSUMERS)) {
      for (const c of consumers) {
        expect(c.label.length).toBeGreaterThan(0);
        expect(kinds.has(c.kind)).toBe(true);
      }
    }
  });

  it("spot-check: USGS earthquakes feeds the earthquake layer", () => {
    expect(SERVICE_CONSUMERS["USGS 地震"]).toContainEqual({ label: "地震", kind: "layer" });
  });

  it("spot-check: a weather-grid source fans out to multiple weather layers", () => {
    const consumers = SERVICE_CONSUMERS["Open-Meteo 气象"];
    const labels = consumers.map((c) => c.label);
    expect(labels).toContain("风场");
    expect(labels).toContain("温度");
  });
});

it('registers the solar catalog, observations, archive and irradiation consumers', () => {
  for (const name of ['NASA DONKI 太阳事件','NOAA SWPC 太阳活动周期','NOAA SWPC 实时太阳风','NOAA SWPC 实时太阳磁场','NASA OMNI 历史太阳风','NASA POWER 日辐照']) {
    expect(SERVICE_CONSUMERS[name].some(c=>c.kind==='panel')).toBe(true);
  }
});
