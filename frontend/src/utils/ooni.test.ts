import { describe, expect, it } from "vitest";
import { countryCodeOfFeature, joinOoniCountries } from "./ooni";
import type { OoniCountrySummary } from "../api/ooni";

const feature = (properties: Record<string, unknown>): GeoJSON.Feature<GeoJSON.Polygon> => ({
  type: "Feature",
  properties,
  geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
});

const summary = (cc: string, valid = 120): OoniCountrySummary => ({
  probe_cc: cc,
  ok_count: valid - 20,
  anomaly_count: 15,
  confirmed_count: 5,
  failure_count: 3,
  measurement_count: valid + 3,
  valid_count: valid,
  anomaly_rate: 20 / valid,
  confirmed_rate: 5 / valid,
  failure_rate: 3 / (valid + 3),
  sample_sufficient: valid >= 100,
});

describe("OONI country geometry join", () => {
  it("prefers ISO alpha-2 fields and rejects Natural Earth -99 placeholders", () => {
    expect(countryCodeOfFeature(feature({ ISO_A2: "IR", WB_A2: "XX" }))).toBe("IR");
    expect(countryCodeOfFeature(feature({ ISO_A2: "-99", WB_A2: "XK" }))).toBe("XK");
    expect(countryCodeOfFeature(feature({ ISO_A2: "-99", WB_A2: "-99" }))).toBeNull();
  });

  it("joins statistics without mutating boundary input", () => {
    const boundary = feature({ ISO_A2: "IR", NAME_ZH: "伊朗" });
    const boundaries: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [boundary] };

    const joined = joinOoniCountries(boundaries, [summary("IR")]);

    expect(joined.features[0].properties).toMatchObject({
      ISO_A2: "IR", ooni_has_data: true, ooni_valid_count: 120,
      ooni_sample_sufficient: true,
    });
    expect(boundary.properties).toEqual({ ISO_A2: "IR", NAME_ZH: "伊朗" });
  });

  it("marks countries with no data and preserves low-sample state", () => {
    const boundaries: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [feature({ ISO_A2: "IR" }), feature({ ISO_A2: "DE" })],
    };

    const joined = joinOoniCountries(boundaries, [summary("IR", 99)]);

    expect(joined.features[0].properties?.ooni_sample_sufficient).toBe(false);
    expect(joined.features[1].properties?.ooni_has_data).toBe(false);
  });
});
