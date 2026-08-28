/** Pure helpers for joining OONI country aggregates onto Natural Earth polygons. */

import type { OoniCountrySummary } from "../api/ooni";

const ISO_FIELDS = ["ISO_A2", "WB_A2", "POSTAL", "iso_a2", "wb_a2"];

export function countryCodeOfFeature(feature: GeoJSON.Feature): string | null {
  const properties = feature.properties || {};
  for (const field of ISO_FIELDS) {
    const value = properties[field];
    if (typeof value === "string" && /^[A-Za-z]{2}$/.test(value)) return value.toUpperCase();
  }
  return null;
}

export function joinOoniCountries(
  boundaries: GeoJSON.FeatureCollection,
  summaries: OoniCountrySummary[],
): GeoJSON.FeatureCollection {
  const byCode = new Map(summaries.map((row) => [row.probe_cc.toUpperCase(), row]));
  return {
    type: "FeatureCollection",
    features: boundaries.features.map((feature) => {
      const code = countryCodeOfFeature(feature);
      const row = code ? byCode.get(code) : undefined;
      return {
        ...feature,
        properties: {
          ...(feature.properties || {}),
          ooni_cc: code,
          ooni_has_data: Boolean(row),
          ooni_ok_count: row?.ok_count ?? 0,
          ooni_anomaly_count: row?.anomaly_count ?? 0,
          ooni_confirmed_count: row?.confirmed_count ?? 0,
          ooni_failure_count: row?.failure_count ?? 0,
          ooni_measurement_count: row?.measurement_count ?? 0,
          ooni_valid_count: row?.valid_count ?? 0,
          ooni_anomaly_rate: row?.anomaly_rate ?? -1,
          ooni_confirmed_rate: row?.confirmed_rate ?? -1,
          ooni_failure_rate: row?.failure_rate ?? -1,
          ooni_sample_sufficient: row?.sample_sufficient ?? false,
        },
      };
    }),
  };
}
