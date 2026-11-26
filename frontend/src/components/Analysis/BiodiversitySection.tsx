/**
 * 分析面板——生物多样性观测（GBIF）区块。
 *
 * GBIF 是**开放观测记录的聚合库**：覆盖与采样存在强烈的**地理与机构偏差**，它
 * **不代表某物种的完整分布**，也**不能**当作「某地没有该物种」的证据。页头原样显示
 * 后端 `note`。`count == -1` 表示上游未做精确计数，显示为「记录数未知」，**绝不改成 0**。
 * 无坐标的记录标「无坐标」且点击不飞（**不回落 (0,0)**）。
 */

import { textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { BIODIVERSITY_SECTION_TEXT } from "../../i18n/catalogs/biodiversitySectionUi";
import { useState } from "react";
import { Leaf } from "lucide-react";
import {
  fetchGbifSearch, fetchGbifSpecies,
  type GbifSpeciesMatch, type GbifSearchResponse, type GbifSearchParams,
} from "../../api/naturalObservations";
import { useMapStore } from "../../store/mapStore";

const COUNTRIES = ["CN", "US", "GB", "DE", "FR", "JP", "AU", "BR"] as const;
const COUNTRY_KEY: Record<string, string> = {
  CN: "bio.country.cn", US: "bio.country.us", GB: "bio.country.gb", DE: "bio.country.de", FR: "bio.country.fr",
  JP: "bio.country.jp", AU: "bio.country.au", BR: "bio.country.br",
};
const at = (id: string) => textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);

const RADIUS_KM = 50;
const MAX_ROWS = 50;

function fmt(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

export default function BiodiversitySection() {
  const tx = usePanelCatalog(BIODIVERSITY_SECTION_TEXT, "biodiversitySectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const [name, setName] = useState("");
  const [match, setMatch] = useState<GbifSpeciesMatch | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchLoading, setMatchLoading] = useState(false);
  const [country, setCountry] = useState("");
  const [useCenter, setUseCenter] = useState(false);
  const [data, setData] = useState<GbifSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<number | string | null>(null);

  const matchSpecies = () => {
    const query = name.trim();
    if (!query) { setMatchError(at("bio.enterName")); return; }
    setMatchLoading(true);
    setMatchError(null);
    fetchGbifSpecies(query)
      .then((m) => setMatch(m))
      .catch((e: unknown) => { setMatch(null); setMatchError(errText(e, at("bio.matchUnavailable"))); })
      .finally(() => setMatchLoading(false));
  };

  const search = () => {
    const query = name.trim();
    const taxonKey = match?.taxonKey ?? null;
    if (taxonKey === null && !query) { setError(at("bio.enterNameOrMatch")); return; }
    const params: GbifSearchParams = { limit: MAX_ROWS };
    if (taxonKey !== null) params.taxon_key = taxonKey;
    else params.q = query;
    if (country) params.country = country;
    if (useCenter) {
      const { latitude, longitude } = useMapStore.getState();
      params.lat = latitude;
      params.lon = longitude;
      params.radius_km = RADIUS_KM;
    }
    setLoading(true);
    setError(null);
    fetchGbifSearch(params)
      .then((d) => setData(d))
      .catch((e: unknown) => { setData(null); setError(errText(e, at("bio.fetchFailed"))); })
      .finally(() => setLoading(false));
  };

  const countText = data
    ? data.count === -1 ? ta("bio.countUnknownDetailed")
      : data.count === null || data.count === undefined ? ta("bio.countUnknown")
        : ta("bio.hits", { count: data.count.toLocaleString("zh-CN") })
    : "";

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Leaf size={12} strokeWidth={1.8} />{ta("bio.title")}
      </div>

      {data?.note && (
        <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
          {data.note}
        </div>
      )}

      <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
        <input
          aria-label={ta("bio.nameAria")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={ta("bio.namePlaceholder")}
          style={{ flex: 1, fontSize: 10.5, padding: "4px 6px", minWidth: 0 }}
        />
        <button type="button" onClick={matchSpecies} disabled={matchLoading}
          style={{ fontSize: 10, padding: "4px 8px", cursor: "pointer", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
          {matchLoading ? ta("bio.matchLoading") : ta("bio.matchButton")}
        </button>
      </div>

      {matchError && <div style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>{matchError}</div>}
      {match && (
        <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 5, lineHeight: 1.6 }}>
          {ta("bio.matchPrefix")}<strong style={{ color: "var(--text-1)" }}>{match.name ?? "—"}</strong>
          {" · "}rank {match.rank ?? "—"}
          {" · "}kingdom {match.kingdom ?? "—"}
          {" · "}taxonKey <span style={{ fontFamily: "var(--font-mono)" }}>{match.taxonKey ?? "—"}</span>
           {ta("bio.confidence")}{fmt(match.confidence, 0)}
          {match.matchType ? `（${match.matchType}）` : ""}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <label style={{ fontSize: 10, color: "var(--text-3)" }}>
           {ta("bio.country")}
           <select aria-label={ta("bio.countryAria")} value={country} onChange={(e) => setCountry(e.target.value)}
             style={{ marginLeft: 4, fontSize: 10, padding: "2px 4px" }}>
             <option value="">{tx("all")}</option>
             {COUNTRIES.map((v) => <option key={v} value={v}>{ta("bio.countryOption", { label: ta(COUNTRY_KEY[v]), code: v })}</option>)}
           </select>
        </label>
        <label style={{ fontSize: 10, color: "var(--text-3)", display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
          <input type="checkbox" checked={useCenter} onChange={(e) => setUseCenter(e.target.checked)} />
           {ta("bio.useCenter", { radius: RADIUS_KM })}
        </label>
        <button type="button" onClick={search} disabled={loading}
          style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}>
          {loading ? tx("searching") : ta("bio.searchRecords")}
        </button>
      </div>

      {error && <div style={{ fontSize: 10.5, color: "var(--critical)", marginTop: 6 }}>{error}</div>}

      {data && !error && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-2)", margin: "8px 0 4px" }}>{countText}</div>
          <div style={{ maxHeight: 320, overflowY: "auto", border: "1px solid var(--border-2)" }}>
            {data.results.slice(0, MAX_ROWS).map((o, i) => {
              const locatable = o.lat !== null && o.lon !== null;
              const key = o.key ?? `row-${i}`;
              const isOpen = expanded === key;
              return (
                <div key={key}>
                  <button type="button" aria-expanded={isOpen}
                    onClick={() => {
                      setExpanded(isOpen ? null : key);
                      if (!isOpen && locatable) useMapStore.getState().flyTo(o.lat as number, o.lon as number, 6);
                    }}
                    style={{
                      display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
                      padding: "5px 7px", font: "inherit", fontSize: 10.5,
                      background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
                      cursor: "pointer", color: "var(--text-2)",
                    }}>
                    <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                    <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {o.scientificName ?? "—"}
                    </span>
                    <span style={{ flexShrink: 0, color: "var(--text-3)" }}>{o.country ?? "—"}</span>
                    <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)" }}>
                      {locatable ? `(${fmt(o.lat)}, ${fmt(o.lon)})` : tx("noCoordinates")}
                    </span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: "5px 8px 7px", background: "var(--bg-2, #10161f)", borderBottom: "1px solid var(--border-2)", fontSize: 9.5, color: "var(--text-2)", lineHeight: 1.7 }}>
                      <div>rank：{o.rank ?? "—"}</div>
                      <div>kingdom：{o.kingdom ?? "—"}</div>
                      <div>family：{o.family ?? "—"}</div>
                      <div>basisOfRecord：{o.basisOfRecord ?? "—"}</div>
                      <div>eventDate：{o.eventDate ?? "—"}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {data?.attribution || ta("bio.attribution")}
      </div>
    </div>
  );
}
