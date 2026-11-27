/**
 * 分析面板——人口数据区块（US Census 官方统计 vs WorldPop 全球建模）。
 *
 * 诚实口径：
 *   · US Census 是**权威官方登记数**（2020 十年普查），仅美国，需免费 key；未配置密钥时
 *     后端返回 `enabled:false`，此处原样显示 note，**绝不显示「0 人」**。人口缺失（null）
 *     显示 `—`，不写 0（0 是合法人口值）。
 *   · WorldPop 是**全球 100m 栅格的人口模型估算**（随机森林 dasymetric），**只给目录与下载
 *     链接**，不提供按经纬度取人口值；页头原样显示后端 note。
 *   · 与本项目既有人口数据（`osint-population` 为 NASA SEDAC GPW 全球栅格、城市人口为人工
 *     整理）明确区分。
 */

import { textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { useLanguage } from "../../i18n";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { POPULATION_SECTION_TEXT } from "../../i18n/catalogs/populationSectionUi";
import { localizeReconNote } from "../../i18n/catalogs/p7Recon";
import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import {
  fetchCensusStates, fetchCensusCounties,
  fetchWorldpopSubtypes, fetchWorldpopCatalog,
  type CensusStatesResponse, type CensusCountiesResponse,
  type WorldpopSubtypesResponse, type WorldpopCatalogResponse,
} from "../../api/populationAdmin";

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function fmtPop(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  return p.toLocaleString("en-US");
}

function fmtYear(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const s = String(v).trim();
  return s === "" ? "—" : s;
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

const at = (id: string) => textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);

const rowBtnStyle: React.CSSProperties = {
  display: "flex", gap: 8, alignItems: "baseline", width: "100%", textAlign: "left",
  padding: "5px 7px", font: "inherit", fontSize: 10.5, background: "transparent",
  border: "none", borderBottom: "1px solid var(--border-2)", cursor: "pointer", color: "var(--text-2)",
};

export default function PopulationSection() {
  const tx = usePanelCatalog(POPULATION_SECTION_TEXT, "populationSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const lang = useLanguage();
  // ── US Census ──────────────────────────────────────────────────────────────
  const [census, setCensus] = useState<CensusStatesResponse | null>(null);
  const [censusError, setCensusError] = useState<string | null>(null);
  const [censusLoading, setCensusLoading] = useState(true);
  const [counties, setCounties] = useState<CensusCountiesResponse | null>(null);
  const [countiesError, setCountiesError] = useState<string | null>(null);
  const [countiesLoading, setCountiesLoading] = useState(false);
  const [openState, setOpenState] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchCensusStates()
      .then((d) => { if (alive) setCensus(d); })
      .catch((e: unknown) => { if (alive) { setCensus(null); setCensusError(errText(e, at("pop.censusUnavailable"))); } })
      .finally(() => { if (alive) setCensusLoading(false); });
    return () => { alive = false; };
  }, []);

  const toggleState = (fips: string | null) => {
    if (!fips) return;
    if (openState === fips) { setOpenState(null); return; }
    setOpenState(fips);
    setCounties(null);
    setCountiesError(null);
    setCountiesLoading(true);
    fetchCensusCounties(fips)
      .then((d) => setCounties(d))
      .catch((e: unknown) => { setCounties(null); setCountiesError(errText(e, at("pop.countiesUnavailable"))); })
      .finally(() => setCountiesLoading(false));
  };

  // ── WorldPop ───────────────────────────────────────────────────────────────
  const [subtypes, setSubtypes] = useState<WorldpopSubtypesResponse | null>(null);
  const [subtypeError, setSubtypeError] = useState<string | null>(null);
  const [iso3, setIso3] = useState("");
  const [subtype, setSubtype] = useState("");
  const [catalog, setCatalog] = useState<WorldpopCatalogResponse | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [openDataset, setOpenDataset] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetchWorldpopSubtypes()
      .then((d) => { if (alive) setSubtypes(d); })
      .catch((e: unknown) => { if (alive) { setSubtypes(null); setSubtypeError(errText(e, at("pop.subtypesUnavailable"))); } });
    return () => { alive = false; };
  }, []);

  const queryCatalog = () => {
    const code = iso3.trim().toUpperCase();
    if (!code) { setCatalogError(at("pop.enterIso3")); return; }
    setCatalogLoading(true); setCatalogError(null);
    fetchWorldpopCatalog({ iso3: code, subtype: subtype || undefined })
      .then((d) => { setCatalog(d); setOpenDataset(null); })
      .catch((e: unknown) => { setCatalog(null); setCatalogError(errText(e, at("pop.catalogUnavailable"))); })
      .finally(() => setCatalogLoading(false));
  };

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Users size={12} strokeWidth={1.8} />{tx("populationDataOfficialVsGlobalModel")}
      </div>

      <Hint text={ta("pop.note")} />

      {/* US Census */}
      <div style={{ marginTop: 12, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
        <div style={{ fontSize: 11, color: "var(--text-1)", fontWeight: 700 }}>{ta("pop.censusTitle")}</div>

        {census && !census.error && !census.enabled && <Hint text={localizeReconNote(census, lang).note} />}
        {censusError && <Hint text={censusError} />}
        {censusLoading && <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>{ta("pop.loadingStates")}</div>}

        {census && census.enabled && (
          <>
            <div style={{ maxHeight: 200, overflowY: "auto", marginTop: 6, border: "1px solid var(--border-2)" }}>
              {census.states.length === 0 && (
                <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 6px" }}>{ta("pop.noStates")}</div>
              )}
              {census.states.map((s, i) => {
                const key = `${s.fips ?? "state"}-${i}`;
                const isOpen = openState === s.fips;
                return (
                  <button key={key} type="button" aria-expanded={isOpen} onClick={() => toggleState(s.fips)} style={rowBtnStyle}>
                    <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                    <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name ?? "—"}</span>
                    <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{fmtPop(s.population)}</span>
                  </button>
                );
              })}
            </div>

            {openState && (
              <div style={{ marginTop: 6, border: "1px solid var(--border-2)" }}>
                <div style={{ fontSize: 10, color: "var(--text-3)", padding: "5px 7px", borderBottom: "1px solid var(--border-2)" }}>{ta("pop.countyTitle")}</div>
                {countiesError && <Hint text={countiesError} />}
                {countiesLoading && <div style={{ fontSize: 10, color: "var(--text-3)", padding: "6px 7px" }}>{ta("pop.loadingCounties")}</div>}
                {counties && !counties.enabled && <Hint text={localizeReconNote(counties, lang).note} />}
                {counties && counties.enabled && (
                  counties.counties.length === 0
                    ? <div style={{ fontSize: 10, color: "var(--text-3)", padding: "6px 7px" }}>{ta("pop.noCounties")}</div>
                    : counties.counties.map((c, i) => (
                      <div key={`${c.fips ?? "county"}-${i}`} style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "5px 7px", fontSize: 10.5, borderBottom: "1px solid var(--border)" }}>
                        <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name ?? "—"}</span>
                        <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{fmtPop(c.population)}</span>
                      </div>
                    ))
                )}
              </div>
            )}

            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 7, lineHeight: 1.6 }}>
              {census.attribution ?? ta("pop.censusAttribution")}
              {census.note ? ` · ${localizeReconNote(census, lang).note}` : ""}
            </div>
          </>
        )}
      </div>

      {/* WorldPop */}
      <div style={{ marginTop: 12, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
        <div style={{ fontSize: 11, color: "var(--text-1)", fontWeight: 700 }}>{ta("pop.worldpopTitle")}</div>

        {catalog?.note && <Hint text={catalog.note} />}

        <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
          <input
            aria-label={ta("pop.iso3Aria")}
            value={iso3}
            onChange={(e) => setIso3(e.target.value)}
            placeholder={ta("pop.iso3Placeholder")}
            style={{ flex: 1, minWidth: 100, fontSize: 10.5, padding: "4px 6px" }}
          />
          <select
            aria-label={ta("pop.subtypeAria")}
            value={subtype}
            onChange={(e) => setSubtype(e.target.value)}
            style={{ fontSize: 10.5, padding: "3px 5px" }}
          >
            <option value="">{ta("pop.defaultSubtype")}</option>
            {(subtypes?.subtypes ?? []).filter((st) => !!st.alias).map((st) => (
              <option key={st.alias as string} value={st.alias as string}>{st.name ?? st.alias}</option>
            ))}
          </select>
          <button type="button" onClick={queryCatalog} disabled={catalogLoading}
            style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}>
            {catalogLoading ? tx("querying") : ta("pop.queryCatalog")}
          </button>
        </div>

        {subtypeError && <Hint text={subtypeError} />}
        {catalogError && <Hint text={catalogError} />}

        {catalog && (
          <>
            <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{tx("message") + " "} {ta("pop.datasetSuffix", { count: catalog.count })}</div>
            {catalog.count === 0 && (
              <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>{tx("noDatasetForSubclass")}</div>
            )}
            <div style={{ maxHeight: 240, overflowY: "auto", marginTop: 6, border: "1px solid var(--border-2)" }}>
              {catalog.datasets.map((d, i) => {
                const isOpen = openDataset === i;
                return (
                  <div key={i}>
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpenDataset(isOpen ? null : i)} style={rowBtnStyle}>
                      <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                      <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{fmtYear(d.popyear)}</span>
                      <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.title ?? "—"}</span>
                      <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-3)" }}>{d.doi ?? "—"}</span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: "5px 8px 7px", background: "var(--bg-2)", borderBottom: "1px solid var(--border-2)", fontSize: 9.5, color: "var(--text-2)", lineHeight: 1.7 }}>
                        {d.desc && <div>{d.desc}</div>}
                        <div>{ta("pop.license")}{d.license ?? "—"}</div>
                        <div>{ta("pop.format")}{d.data_format ?? "—"}</div>
                        <div>
                          {d.file_url
                            ? <a href={d.file_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{ta("pop.download")}</a>
                            : <span>{ta("pop.noLink")}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 7, lineHeight: 1.6 }}>
              {catalog.attribution ?? ta("pop.worldpopAttribution")}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
