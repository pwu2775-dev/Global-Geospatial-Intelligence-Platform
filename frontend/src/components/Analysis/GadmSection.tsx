/**
 * 分析面板——全球行政区划区块（GADM v4.1）。
 *
 * 诚实口径：GADM 边界系**第三方整理**，**不构成官方领土主张**；页头原样显示后端 `note`。
 * 边界名称按层级从属性字段逐级回退取第一个非空（`NAME_{level}` → `COUNTRY` →
 * `NL_NAME_{level}` → `GID_{level}`）；都没有时显示占位，不臆造。
 */

import { fill, textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { GADM_SECTION_TEXT } from "../../i18n/catalogs/gadmSectionUi";
import { useEffect, useState } from "react";
import { Map } from "lucide-react";
import {
  fetchGadmCountries, fetchGadmRegion,
  type GadmCountriesResponse, type GadmRegionResponse,
} from "../../api/populationAdmin";
import { useMapStore } from "../../store/mapStore";

const LEVELS = [0, 1, 2, 3];
const LEVEL_KEY: Record<number, string> = { 0: "gd.level.0", 1: "gd.level.1", 2: "gd.level.2", 3: "gd.level.3" };
const at = (id: string, values?: Record<string, string | number>) => {
  const raw = textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);
  return values ? fill(raw, values) : raw;
};

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

/** 逐级回退取边界名称（第一个非空）。 */
function featureName(props: Record<string, unknown> | null, level: number): string | null {
  if (!props) return null;
  const candidates = [`NAME_${level}`, "COUNTRY", `NL_NAME_${level}`, `GID_${level}`];
  for (const key of candidates) {
    const value = props[key];
    if (value !== null && value !== undefined && String(value).trim() !== "") return String(value);
  }
  return null;
}

/** 取 geometry 的任一坐标点（用于 flyTo）。 */
function firstCoord(geometry: GeoJSON.Geometry | null): [number, number] | null {
  if (!geometry) return null;
  const visit = (value: unknown): [number, number] | null => {
    if (!Array.isArray(value)) return null;
    if (typeof value[0] === "number" && typeof value[1] === "number") return [value[0], value[1]];
    for (const item of value) {
      const found = visit(item);
      if (found) return found;
    }
    return null;
  };
  return visit((geometry as { coordinates?: unknown }).coordinates);
}

export default function GadmSection() {
  const tx = usePanelCatalog(GADM_SECTION_TEXT, "gadmSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const [countries, setCountries] = useState<GadmCountriesResponse | null>(null);
  const [countriesError, setCountriesError] = useState<string | null>(null);
  const [iso3, setIso3] = useState("");
  const [level, setLevel] = useState(0);
  const [region, setRegion] = useState<GadmRegionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchGadmCountries()
      .then((d) => { if (alive) setCountries(d); })
      .catch((e: unknown) => { if (alive) { setCountries(null); setCountriesError(errText(e, at("gd.countriesUnavailable"))); } });
    return () => { alive = false; };
  }, []);

  const load = (code: string, lvl: number) => {
    setLoading(true); setError(null);
    fetchGadmRegion({ iso3: code, level: lvl })
      .then((d) => setRegion(d))
      .catch((e: unknown) => { setRegion(null); setError(errText(e, at("gd.boundaryUnavailable"))); })
      .finally(() => setLoading(false));
  };

  const chooseCountry = (code: string) => {
    setIso3(code);
    setRegion(null);
    if (code) load(code, level);
  };

  const chooseLevel = (lvl: number) => {
    setLevel(lvl);
    if (iso3) load(iso3, lvl);
  };

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Map size={12} strokeWidth={1.8} />{tx("globalAdministrativeBoundaries")}
      </div>

      {region?.note && <Hint text={region.note} />}

      <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
        <select
          aria-label={tx("gadmCountry")}
          value={iso3}
          onChange={(e) => chooseCountry(e.target.value)}
          style={{ flex: 1, minWidth: 120, fontSize: 10.5, padding: "3px 5px" }}
        >
          <option value="">{tx("selectCountry")}</option>
          {(countries?.countries ?? []).map((c) => (
            <option key={c.iso3} value={c.iso3}>{c.name_zh}（{c.iso3}）</option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
        {LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            aria-pressed={level === lvl}
            onClick={() => chooseLevel(lvl)}
            style={{
              flex: 1, padding: "5px 4px", fontSize: 10.5, cursor: "pointer",
              fontWeight: level === lvl ? 700 : 400,
              border: `1px solid ${level === lvl ? "var(--accent)" : "var(--border-2)"}`,
              background: level === lvl ? "var(--accent-dim)" : "transparent",
              color: level === lvl ? "var(--accent-hi)" : "var(--text-2)",
            }}
          >
            {lvl} {ta(LEVEL_KEY[lvl])}
          </button>
        ))}
      </div>

      {countriesError && <Hint text={countriesError} />}
      {error && <Hint text={error} />}
      {loading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>{tx("loadingBoundary")}</div>}

      {!loading && region && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>
            {region.iso3} · level {region.level}{tx("totalBoundaries") + " "} {region.count} {" " + tx("messageBoundariesClickTheNameToLocate")}
          </div>
          <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6, border: "1px solid var(--border-2)" }}>
            {region.features.length === 0 && (
              <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 6px" }}>{tx("noBoundariesReturned")}</div>
            )}
            {region.features.map((feature, i) => {
              const name = featureName(feature.properties as Record<string, unknown> | null, region.level) ?? at("gd.fallbackBoundary", { n: i + 1 });
              const coord = firstCoord(feature.geometry);
              return (
                <button
                  key={`${(feature.properties as Record<string, unknown> | null)?.GID_0 ?? "g"}-${i}`}
                  type="button"
                  title={coord ? tx("locateOnMap") : tx("noCoordinates")}
                  onClick={() => { if (coord) useMapStore.getState().flyTo(coord[1], coord[0], 6); }}
                  style={{
                    display: "flex", alignItems: "baseline", width: "100%", textAlign: "left",
                    padding: "5px 7px", font: "inherit", fontSize: 10.5, background: "transparent",
                    border: "none", borderBottom: "1px solid var(--border-2)",
                    cursor: coord ? "pointer" : "default", color: "var(--text-2)",
                  }}
                >
                  <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                  <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-3)" }}>
                    {coord ? `${coord[0].toFixed(2)}, ${coord[1].toFixed(2)}` : tx("noCoordinates")}
                  </span>
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 7, lineHeight: 1.6 }}>
            {region.attribution ?? tx("messageGadmGlobalAdministrativeAreasDatabaseV4")}
          </div>
        </>
      )}
    </div>
  );
}
