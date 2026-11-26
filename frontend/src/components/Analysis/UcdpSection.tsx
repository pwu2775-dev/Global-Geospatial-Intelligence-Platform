/**
 * 分析面板——武装冲突事件区块（UCDP GED v24.1）。
 *
 * 诚实口径：页头**原样显示**后端 `summary.note`——UCDP 只收录**达到死亡阈值**
 * （每年 ≥25 例死亡）的冲突，故「事件数」不等于全部暴力事件数；死亡数是 UCDP
 * **估计**（best/low/high）且**可能随版本修订**，不是确切死亡人数；坐标为发生地
 * **近似**位置，where_prec 数字越大精度越低。
 *
 * 缺失即缺失：`best`/`high`/`low`/`where_prec`/经纬度为 `null` 时显示 `—`，**绝不写 0**。
 * 检索失败是「暂不可用」，与「命中 0 条」是两回事，绝不用空列表冒充「没有冲突数据」。
 */

import { fill, textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { UCDP_SECTION_TEXT } from "../../i18n/catalogs/ucdpSectionUi";
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import {
  fetchUcdpSummary, fetchUcdpFacets, fetchUcdpSearch,
  type UcdpEvent, type UcdpSearchParams, type UcdpSummaryResponse, type UcdpFacetsResponse,
} from "../../api/ucdp";
import { useMapStore } from "../../store/mapStore";

const PAGE = 50;
const MAX_ROWS = 200;

const TYPE_OPTIONS = ["", "1", "2", "3"];
const TYPE_KEY: Record<string, string> = {
  "": "uc.type.all", 1: "uc.type.1", 2: "uc.type.2", 3: "uc.type.3",
};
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

/** 死亡数：`null` → `—`，**绝不写 0**。 */
function fmtDeaths(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : v.toLocaleString("en-US");
}

/** best 降序（`null` 排最后）。后端已排序，这里再兜一层以防乱序传入。 */
function sortByBest(rows: UcdpEvent[]): UcdpEvent[] {
  const rank = (v: number | null) => (v === null ? -1 : v);
  return [...rows].sort((a, b) => rank(b.best) - rank(a.best));
}

const rowBtnStyle: React.CSSProperties = {
  display: "flex", gap: 8, alignItems: "baseline", width: "100%", textAlign: "left",
  padding: "5px 7px", font: "inherit", fontSize: 10.5, background: "transparent",
  border: "none", borderBottom: "1px solid var(--border-2)", cursor: "pointer", color: "var(--text-2)",
};

export default function UcdpSection() {
  const tx = usePanelCatalog(UCDP_SECTION_TEXT, "ucdpSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const [summary, setSummary] = useState<UcdpSummaryResponse | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [facets, setFacets] = useState<UcdpFacetsResponse | null>(null);
  const [attribution, setAttribution] = useState<string>("");

  const [country, setCountry] = useState("");
  const [year, setYear] = useState("");
  const [type, setType] = useState("");

  const [items, setItems] = useState<UcdpEvent[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchUcdpSummary()
      .then((d) => {
        if (!alive) return;
        if (d.error) { setSummary(null); setSummaryError(d.error); return; }
        setSummary(d);
        if (d.attribution) setAttribution(d.attribution);
      })
      .catch((e: unknown) => { if (alive) { setSummary(null); setSummaryError(errText(e, at("uc.dataUnavailable"))); } });
    fetchUcdpFacets()
      .then((d) => { if (alive && !d.error) { setFacets(d); if (d.attribution) setAttribution((prev) => prev || d.attribution || ""); } })
      .catch(() => { if (alive) setFacets(null); });
    return () => { alive = false; };
  }, []);

  const runSearch = (offset: number) => {
    setLoading(true);
    setError(null);
    setSearched(true);
    const params: UcdpSearchParams = { limit: PAGE, offset };
    if (country) params.country = country;
    if (year.trim()) params.year = year.trim();
    if (type) params.type = type;
    fetchUcdpSearch(params)
      .then((d) => {
        if (d.attribution) setAttribution(d.attribution);
        if (d.error) {
          if (offset === 0) setItems([]);
          setTotal(null);
          setError(d.error);
          return;
        }
        const page = sortByBest(d.items ?? []);
        setTotal(d.total ?? 0);
        setItems((prev) => (offset === 0 ? page : [...prev, ...page]).slice(0, MAX_ROWS));
        setExpanded(null);
      })
      .catch((e: unknown) => {
        if (offset === 0) setItems([]);
        setTotal(null);
        setError(errText(e, at("uc.dataUnavailable")));
      })
      .finally(() => setLoading(false));
  };

  const byType = summary?.by_type ?? [];
  const maxEvents = byType.reduce((max, b) => Math.max(max, b.events), 0) || 1;
  const canLoadMore = !error && total !== null && items.length < total && items.length < MAX_ROWS;

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <TriangleAlert size={12} strokeWidth={1.8} />{tx("armedConflictEvents")}
      </div>

      {summary?.note && <Hint text={summary.note} />}

      {/* ── 总览 ─────────────────────────────────────────────────────────── */}
      {summaryError && <Hint text={summaryError} />}
      {summary && (
        <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 14, fontWeight: 700 }}>
                {summary.total_events.toLocaleString("en-US")}
              </div>
              <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{ta("uc.totalEvents")}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 14, fontWeight: 700 }}>
                {fmtDeaths(summary.total_best_deaths)}
              </div>
              <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{ta("uc.bestDeaths")}</div>
            </div>
          </div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.55 }}>
            {ta("uc.summaryNote")}
            {summary.year_range ? ta("uc.yearRange", { start: summary.year_range.start, end: summary.year_range.end, countries: summary.countries }) : ""}
          </div>

          <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 6 }}>
            {byType.map((bucket) => (
              <div key={bucket.type} style={{ marginTop: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-2)" }}>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{bucket.label || tx("typeV1", { v1: String(bucket.type) })}</span>
                  <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>
                    {bucket.events.toLocaleString("en-US")} {" " + tx("eventBullet") + " "} {fmtDeaths(bucket.deaths)} {" " + tx("deaths")}
                  </span>
                </div>
                <div style={{ height: 6, background: "var(--bg-3, #0b0f14)", marginTop: 2 }}>
                  <div style={{ width: `${(bucket.events / maxEvents) * 100}%`, height: "100%", background: "var(--accent)" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 检索 ─────────────────────────────────────────────────────────── */}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, marginBottom: 3 }}>{tx("searchEventsDescending")}</div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        <select
          aria-label={tx("ucdpCountry")}
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          style={{ flex: 1, minWidth: 110, fontSize: 10, padding: "3px 4px" }}
        >
          <option value="">{ta("uc.allCountries")}</option>
          {(facets?.countries ?? []).map((c) => (
            <option key={`${c.country}-${c.country_id}`} value={c.country}>{c.country}</option>
          ))}
        </select>
        <input
          aria-label={tx("ucdpYear")}
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder={tx("yearExample")}
          style={{ width: 92, fontSize: 10, padding: "3px 5px" }}
        />
        <select
          aria-label={tx("ucdpConflictType")}
          value={type}
          onChange={(e) => setType(e.target.value)}
          style={{ flex: 1, minWidth: 130, fontSize: 10, padding: "3px 4px" }}
        >
          {TYPE_OPTIONS.map((value) => <option key={value} value={value}>{ta(TYPE_KEY[value])}</option>)}
        </select>
        <button
          type="button"
          onClick={() => runSearch(0)}
          disabled={loading}
          style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}
        >
          {loading ? tx("searching") : ta("uc.query")}
        </button>
      </div>

      {error && <Hint text={error} />}

      {!error && searched && total !== null && (
        <div style={{ fontSize: 10, color: "var(--text-2)", margin: "8px 0 4px" }}>
          {tx("message") + " "} {total.toLocaleString("en-US")} {" " + tx("entries")}{items.length < total ? tx("showingFirstV1", { v1: String(items.length) }) : ""}。
        </div>
      )}

      {!error && items.length > 0 && (
        <div style={{ maxHeight: 320, overflowY: "auto", border: "1px solid var(--border-2)" }}>
          {items.map((event) => {
            const locatable = event.lat !== null && event.lon !== null;
            const isOpen = expanded === event.id;
            const dateText = event.date_start ? event.date_start.slice(0, 10) : "—";
            return (
              <div key={event.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    const next = isOpen ? null : event.id;
                    setExpanded(next);
                    if (next && locatable) useMapStore.getState().flyTo(event.lat as number, event.lon as number, 6);
                  }}
                  style={rowBtnStyle}
                >
                  <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                  <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {tx("eventDetails", { v1: String(dateText), v2: String(event.country || "—"), v3: String(fmtDeaths(event.best)), v4: String(event.type_label || "—") })}
                  </span>
                  {!locatable && <span style={{ flexShrink: 0, color: "var(--text-3)", fontSize: 9 }}>{tx("noCoordinates")}</span>}
                </button>
                {isOpen && (
                  <div style={{ padding: "5px 8px 7px", background: "var(--bg-2)", borderBottom: "1px solid var(--border-2)", fontSize: 9.5, color: "var(--text-2)", lineHeight: 1.7 }}>
                    <div>{(event.side_a || "—")} ↔ {(event.side_b || "—")}</div>
                    <div>{tx("conflictLabel")}{event.conflict_name || "—"}</div>
                    <div>{tx("deathsEstimateBest") + " "} {fmtDeaths(event.best)} · high {fmtDeaths(event.high)} · low {fmtDeaths(event.low)}</div>
                    <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>
                      {tx("coordinatePrecision") + " "} {event.where_prec === null ? "—" : event.where_prec}{tx("coordinatePrecisionExplanation")}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!error && searched && total === 0 && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>{tx("noEventsFound")}</div>
      )}

      {canLoadMore && (
        <button
          type="button"
          onClick={() => runSearch(items.length)}
          disabled={loading}
          style={{ width: "100%", marginTop: 6, padding: "5px 4px", fontSize: 10.5, cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}
        >
          {loading ? tx("loading") : tx("showMore")}
        </button>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {attribution || tx("ucdpGedVersion")}
      </div>
    </div>
  );
}
