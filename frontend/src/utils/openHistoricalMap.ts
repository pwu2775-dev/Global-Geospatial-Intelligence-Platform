import type { ExpressionSpecification, FilterSpecification, Map } from "maplibre-gl";

export const OHM_BASEMAP_ID = "openhistoricalmap";
export const OHM_STYLE_URL = "https://www.openhistoricalmap.org/map-styles/main/main.json";
export const OHM_SOURCE_URL = "https://www.openhistoricalmap.org/";
const YEAR_STATE = "ggip-ohm-year";

function dateBound(bound: "start" | "end", fallback: number): ExpressionSpecification {
  const field = `${bound}_date`;
  return ["coalesce", ["get", `${bound}_decdate`], [
    "case", ["has", field],
    ["to-number", ["slice", ["to-string", ["get", field]], 0, 4], fallback],
    fallback,
  ]];
}

export function historicalYearFilter(original?: FilterSpecification): FilterSpecification {
  // Decimal dates retain precision within the year. The year prefix covers
  // features with only a string date, and absent bounds remain open.
  return [
    "all",
    ...(original ? [original] : []),
    ["<", dateBound("start", -99999), ["+", ["number", ["global-state", YEAR_STATE]], 1]],
    [">=", dateBound("end", 99999), ["number", ["global-state", YEAR_STATE]]],
  ] as FilterSpecification;
}

export function setHistoricalYear(map: Map, year: number) {
  if (map.getSource("ohm")) map.setGlobalStateProperty(YEAR_STATE, year);
}

export function filterHistoricalStyle(map: Map, year: number) {
  if (!map.getSource("ohm")) return;
  setHistoricalYear(map, year);
  for (const layer of map.getStyle().layers) {
    if ("source" in layer && layer.source === "ohm") {
      map.setFilter(layer.id, historicalYearFilter(layer.filter));
    }
  }
}
