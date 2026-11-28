/**
 * 事故记录检索（航空事故 / 海难共用）：数据来自 Wikidata 里有人整理过的知名事故，
 * 不是官方事故数据库——页内写明覆盖范围。点击结果飞到事发点并打开对应的地图图层。
 */

import { useEffect, useMemo, useState } from "react";
import { fetchAccidents, type AccidentCollection, type AccidentFeature, type AccidentKind } from "../../api/aviation";
import { EMPTY_QUERY, filterAccidents, type AccidentSort } from "../../utils/accidentSearch";
import { useMapStore } from "../../store/mapStore";
import { safeUrl } from "../../utils/html";
import { textOf, useCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_COMMON } from "../../i18n/catalogs/p6aCommon";

const at = (id: string) => textOf(currentLanguage(), P6A_COMMON[id], "p6aCommon", id);

export const ACCIDENT_LAYER: Record<AccidentKind, string> = {
  aviation: "osint-air-accidents",
  maritime: "osint-marine-casualties",
};

const LABEL: Record<AccidentKind, { noun: string; hint: string }> = {
  aviation: { noun: "accidentSearchNounAviation", hint: "accidentSearchHintAviation" },
  maritime: { noun: "accidentSearchNounMaritime", hint: "accidentSearchHintMaritime" },
};

const field = { padding: "5px 6px", fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" } as const;

export default function AccidentSearchView({ kind }: { kind: AccidentKind }) {
  const tx = useCatalog(P6A_COMMON, "p6aCommon");
  const [data, setData] = useState<AccidentCollection | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [minDeaths, setMinDeaths] = useState(0);
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [sort, setSort] = useState<AccidentSort>("deaths");
  const flyTo = useMapStore((s) => s.flyTo);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const layerId = ACCIDENT_LAYER[kind];

  useEffect(() => {
    let alive = true;
    setData(null); setErr(null);
    fetchAccidents(kind).then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setErr(e?.response?.data?.error || e?.message || at("accidentSearchLoadFailed")); });
    return () => { alive = false; };
  }, [kind]);

  const num = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Number(s) : null);
  const list = useMemo(
    () => (data ? filterAccidents(data.features, { ...EMPTY_QUERY, q, minDeaths, yearFrom: num(yearFrom), yearTo: num(yearTo) }, sort, 100) : []),
    [data, q, minDeaths, yearFrom, yearTo, sort],
  );

  const open = (f: AccidentFeature) => {
    const [lon, lat] = f.geometry.coordinates;
    if (!activeLayerIds.has(layerId)) toggleLayer(layerId);
    flyTo(lat, lon, 8);
  };

  if (err && !data) return <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{tx("accidentSearchUnavailable", { noun: tx(LABEL[kind].noun), error: err })}</div>;
  if (!data) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>{tx("accidentSearchLoading", { noun: tx(LABEL[kind].noun) })}</div>;

  return (
    <div style={{ fontSize: 12 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("accidentSearchPlaceholder", { hint: tx(LABEL[kind].hint) })}
        style={{ ...field, width: "100%", boxSizing: "border-box", marginBottom: 6 }} />
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: 6, marginBottom: 6 }}>
        <select value={minDeaths} onChange={(e) => setMinDeaths(Number(e.target.value))} style={field} aria-label={tx("accidentSearchAriaMinDeaths")}>
          <option value={0}>{tx("accidentSearchAnyDeaths")}</option>
          {[10, 50, 100, 300].map((n) => <option key={n} value={n}>{tx("accidentSearchDeathsAtLeast", { n })}</option>)}
        </select>
        <input value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} placeholder={tx("accidentSearchYearFrom")} inputMode="numeric" style={field} aria-label={tx("accidentSearchYearFrom")} />
        <input value={yearTo} onChange={(e) => setYearTo(e.target.value)} placeholder={tx("accidentSearchYearTo")} inputMode="numeric" style={field} aria-label={tx("accidentSearchYearTo")} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, fontSize: 10, color: "var(--text-3)" }}>
        <span>{tx("accidentSearchSummary", { total: data.features.length.toLocaleString(), matched: list.length.toLocaleString(), more: list.length === 100 ? tx("accidentSearchFirst100") : "" })}</span>
        <span>
          {tx("accidentSearchSortLabel")}
          {(["deaths", "recent"] as const).map((s) => (
            <button key={s} onClick={() => setSort(s)} style={{ marginLeft: 4, padding: "1px 6px", fontSize: 10, cursor: "pointer", border: "1px solid var(--border-2)",
              background: sort === s ? "var(--accent-dim)" : "transparent", color: sort === s ? "var(--accent-hi)" : "var(--text-2)" }}>
              {s === "deaths" ? tx("accidentSearchSortDeaths") : tx("accidentSearchSortTime")}
            </button>
          ))}
        </span>
      </div>
      {list.length === 0 && <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 2px" }}>{tx("accidentSearchEmpty")}</div>}
      {list.map((f) => {
        const p = f.properties;
        return (
          <div key={p.qid} onClick={() => open(f)} style={{ padding: "6px 2px", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600 }}>{p.name}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, color: p.deaths != null ? "var(--critical)" : "var(--text-3)", flexShrink: 0 }}>
                {p.deaths != null ? tx("accidentSearchDeathsCount", { n: p.deaths.toLocaleString() }) : "—"}
              </span>
            </div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>
              {p.date ?? tx("accidentSearchDateUnknown")} ·{" "}
              <a href={safeUrl(p.url)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: "var(--accent)" }}>Wikidata {p.qid}</a>
            </div>
          </div>
        );
      })}
      <div style={{ fontSize: 9, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 10, lineHeight: 1.6 }}>
        {data.attribution ?? "Wikidata（CC0）"}
        {data.stale ? tx("accidentSearchStale") : ""}
      </div>
    </div>
  );
}
