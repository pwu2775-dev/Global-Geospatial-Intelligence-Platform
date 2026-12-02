import { textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { GEO_NAMES_SECTION_TEXT } from "../../i18n/catalogs/geoNamesSectionUi";
import { useState } from "react";
import { Globe2, Search } from "lucide-react";
import { findNearbyGeoNames, getGeoNamesFeature, searchGeoNames, type GeoNamesPlace, type GeoNamesResponse } from "../../api/geonames";
import { useMap } from "../MapView/MapView";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";

type Mode = "search" | "nearby";
const CLASSES = ["", "A", "H", "L", "P", "R", "S", "T", "V"];
const CLASS_KEY: Record<string, string> = {
  "": "gn.class.all", A: "gn.class.admin", H: "gn.class.water", L: "gn.class.locality",
  P: "gn.class.populated", R: "gn.class.road", S: "gn.class.facility",
  T: "gn.class.terrain", V: "gn.class.vegetation",
};
const compact = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 });
const at = (id: string) => textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);

function errorMessage(error: unknown): string {
  // 演示模式读不到快照（GeoNames 需要密钥/实时后端）：不叫用户重试
  if (isDemo) return demoText("unavailableQuery") ?? "";
  const err = error as { response?: { data?: { error?: string } }; message?: string };
  return err.response?.data?.error || err.message || at("gn.errorFallback");
}

function locationLabel(place: GeoNamesPlace): string {
  return [place.admin_name, place.country_name || place.country_code].filter(Boolean).join(" · ");
}

function ResultRow({ place, onLocate, onDetails }: {
  place: GeoNamesPlace; onLocate: (place: GeoNamesPlace) => void; onDetails: (place: GeoNamesPlace) => void;
}) {
  const tx = usePanelCatalog(GEO_NAMES_SECTION_TEXT, "geoNamesSectionUi");
  const mapped = place.latitude != null && place.longitude != null;
  return (
    <div style={{ borderBottom: "1px solid var(--border-2)", padding: "6px 7px", fontSize: 10 }}>
      <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
        <button type="button" onClick={() => mapped && onLocate(place)} disabled={!mapped}
          style={{ flex: 1, minWidth: 0, padding: 0, textAlign: "left", background: "none", border: 0, color: "var(--text-1)", cursor: mapped ? "pointer" : "default", font: "inherit" }}>
          <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{place.name || place.toponym_name || tx("unnamedLocation")}</span>
          <span style={{ display: "block", color: "var(--text-3)", marginTop: 2 }}>{locationLabel(place) || tx("geographicReferenceRecord")}</span>
        </button>
        <button type="button" onClick={() => onDetails(place)} title={tx("viewGeoNamesDetails")}
          style={{ padding: "3px 6px", background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)", cursor: "pointer", fontSize: 9 }}>{tx("details")}</button>
      </div>
      <div style={{ display: "flex", gap: 9, flexWrap: "wrap", color: "var(--text-3)", fontSize: 9, marginTop: 4, fontFamily: "var(--font-mono)" }}>
        <span>{place.feature_class || "—"}{place.feature_code ? ` · ${place.feature_code}` : ""}</span>
        {place.population != null && <span>{tx("populationReference") + " "} {compact.format(place.population)}</span>}
        {mapped && <span>{place.latitude!.toFixed(4)}, {place.longitude!.toFixed(4)}</span>}
        {!mapped && <span>{tx("noCoordinates")}</span>}
      </div>
    </div>
  );
}

export default function GeoNamesSection() {
  const tx = usePanelCatalog(GEO_NAMES_SECTION_TEXT, "geoNamesSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const map = useMap();
  const [mode, setMode] = useState<Mode>("search");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [featureClass, setFeatureClass] = useState("");
  const [results, setResults] = useState<GeoNamesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<GeoNamesPlace | null>(null);

  const showError = (reason: unknown) => setError(errorMessage(reason));
  const runSearch = async (startRow = 0) => {
    if (query.trim().length < 2) { setError(at("gn.enterQuery")); return; }
    setLoading(true); setError(""); setDetail(null);
    try {
      const response = await searchGeoNames({
        q: query.trim(), limit: 10, startRow, country: country || undefined,
        featureClass: featureClass || undefined, language: "local",
      });
      if (!response.enabled) {
        setResults(null);
        setError(response.note || at("gn.configureKey"));
      } else {
        setResults(startRow && results ? { ...response, results: [...results.results, ...response.results] } : response);
      }
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setLoading(false); }
  };

  const runNearby = async () => {
    if (!map) { setError(at("gn.mapNotReady")); return; }
    const center = map.getCenter();
    setLoading(true); setError(""); setDetail(null);
    try {
      const response = await findNearbyGeoNames({ lat: center.lat, lon: center.lng, radius_km: 10, limit: 10, language: "local" });
      if (!response.enabled) {
        setResults(null);
        setError(response.note || at("gn.configureKey"));
      } else {
        setResults(response);
      }
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setLoading(false); }
  };

  const showDetails = async (place: GeoNamesPlace) => {
    setDetail(null); setError(""); setLoading(true);
    try {
      const response = await getGeoNamesFeature(place.geoname_id);
      if (!response.enabled) setError(response.note || at("gn.configureKey"));
      else if (response.feature) setDetail(response.feature);
      else setError(response.note || at("gn.noDetails"));
    } catch (reason) { showError(reason); }
    finally { setLoading(false); }
  };

  const locate = (place: GeoNamesPlace) => {
    if (place.latitude == null || place.longitude == null || !map) return;
    map.flyTo({ center: [place.longitude, place.latitude], zoom: Math.max(map.getZoom(), 9), duration: 800 });
  };

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Globe2 size={12} strokeWidth={1.8} />{tx("geonamesGlobalNames")}
      </div>
      <div style={{ fontSize: 9.5, lineHeight: 1.6, color: "var(--text-3)", marginTop: 4 }}>
        {tx("geographicCatalogue")}
      </div>
      <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
        {(["search", "nearby"] as const).map((value) => {
          const active = mode === value;
          return <button key={value} type="button" onClick={() => { setMode(value); setResults(null); setDetail(null); setError(""); }}
            style={{ flex: 1, padding: "5px 4px", border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`, background: active ? "var(--accent-dim)" : "transparent", color: active ? "var(--accent-hi)" : "var(--text-2)", cursor: "pointer", fontSize: 10 }}>
            {value === "search" ? tx("nameSearch") : tx("nearMapCenter")}
          </button>;
        })}
      </div>
      {mode === "search" ? (
        <>
          <div style={{ display: "flex", gap: 4, marginTop: 7 }}>
            <input aria-label={tx("geonamesKeyword")} value={query} onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") void runSearch(); }}
              placeholder={tx("geographicFeatures")} maxLength={120}
              style={{ flex: 1, minWidth: 0, fontSize: 10, padding: "4px 6px" }} />
            <button type="button" onClick={() => void runSearch()} disabled={loading}
              style={{ display: "flex", alignItems: "center", gap: 3, padding: "4px 7px", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)", cursor: "pointer", fontSize: 10 }}>
              <Search size={11} />{tx("searchButton")}
            </button>
          </div>
          <div style={{ display: "flex", gap: 4, marginTop: 5 }}>
            <input aria-label={tx("geonamesCountryCode")} value={country} onChange={(event) => setCountry(event.target.value.toUpperCase().slice(0, 2))}
              placeholder={tx("countryCodeExample")} maxLength={2} style={{ width: 115, fontSize: 9.5, padding: "3px 5px" }} />
            <select aria-label={tx("geonamesFeatureType")} value={featureClass} onChange={(event) => setFeatureClass(event.target.value)}
              style={{ flex: 1, minWidth: 0, fontSize: 9.5, padding: "3px 5px" }}>
              {CLASSES.map((value) => <option key={value} value={value}>{ta(CLASS_KEY[value])}</option>)}
            </select>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => void runNearby()} disabled={loading}
          style={{ width: "100%", marginTop: 7, padding: "5px 7px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 10 }}>
          {tx("searchNearby")}
        </button>
      )}
      {loading && <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 6 }}>{tx("geonamesQuerying")}</div>}
      {error && <div role="alert" style={{ fontSize: 9.5, color: "var(--red, #d05030)", marginTop: 6 }}>{error}</div>}
      {results && (
        <div style={{ marginTop: 7 }}>
          <div style={{ fontSize: 9.5, color: "var(--text-2)" }}>
            {results.count ? tx("searchResults", { v1: String(results.total_results ?? results.count), v2: String(results.count) }) : tx("geonamesNotFound")}
          </div>
          {results.count > 0 && <div style={{ maxHeight: 230, overflowY: "auto", marginTop: 4, borderTop: "1px solid var(--border-2)" }}>
            {results.results.map((place) => <ResultRow key={place.geoname_id} place={place} onLocate={locate} onDetails={showDetails} />)}
          </div>}
          {results.next_start_row != null && <button type="button" onClick={() => void runSearch(results.next_start_row!)} disabled={loading}
            style={{ marginTop: 5, padding: "4px 8px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9.5 }}>{tx("loadMore")}</button>}
          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 4 }}>{results.attribution}</div>
        </div>
      )}
      {detail && <div style={{ marginTop: 7, padding: "7px 8px", border: "1px solid var(--border-2)", background: "var(--bg-2)", fontSize: 9.5, lineHeight: 1.7 }}>
        <div style={{ color: "var(--text-1)", fontWeight: 700 }}>{detail.name || detail.toponym_name || tx("locationDetails")}</div>
        <div style={{ color: "var(--text-3)" }}>{[detail.admin_name, detail.country_name].filter(Boolean).join(" · ")}</div>
        <div>{tx("feature")}{detail.feature_class || "—"}{detail.feature_code ? ` / ${detail.feature_code}` : ""} · ID {detail.geoname_id}</div>
        <div>{tx("populationReference2")}{detail.population == null ? "—" : compact.format(detail.population)} {" " + tx("elevation")}{detail.elevation_m == null ? "—" : `${detail.elevation_m} m`}</div>
        {detail.timezone && <div>{tx("timeZone")}{detail.timezone}{detail.timezone_offset != null ? ` · UTC${detail.timezone_offset >= 0 ? "+" : ""}${detail.timezone_offset}` : ""}</div>}
        {detail.latitude != null && detail.longitude != null && <button type="button" onClick={() => locate(detail)} style={{ marginTop: 4, padding: "3px 6px", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 9 }}>{tx("locateMap")}</button>}
        <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 4 }}>{results?.attribution}</div>
      </div>}
      {!results && !error && <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 6 }}>{tx("geonamesDatabase")}</div>}
    </div>
  );
}
