/**
 * 全球航空气象统计区块（NOAA/NWS AWC）——两处共用同一个组件：
 *   · 分析面板：以 `variant="section"` 夹在其它分析区块之间，自带区块标题；
 *   · 航空页：以 `variant="view"` 作为「气象」子页的全部内容，标题由子标签承担，不再重复。
 * 两处的读数与开关行为完全一致，只是版面不同，避免两套实现各自漂移。
 *
 * 与图层共用同一份后端快照：数据独立拉取，图层开关只控制落图，不影响这里的读数。
 * 10 分钟轮询与后端快照 TTL 对齐，不对上游造成额外压力。
 *
 * 口径上必须说清三件事，否则读数会被误读：
 *   · 飞行类别是各站的 **METAR 实测**，不是模式预报；观测时刻在机场详情里逐站显示。
 *   · 上游没给类别的站单列一项，不塞进 VFR，也不用能见度/云底自行推算。
 *   · SIGMET 取数失败时**不得**把危险区显示成 0——那会被读成"当前没有危险区"。
 */

import { fill, textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { useLanguage } from "../../i18n";
import { AVIATION_WEATHER_SECTION_TEXT } from "../../i18n/catalogs/aviationWeatherSectionUi";
import { useCallback, useState } from "react";
import { Plane } from "lucide-react";
import { fetchAviationSummary, type AviationSummary } from "../../api/aviation";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import {
  FLIGHT_CATEGORIES, FLIGHT_CATEGORY_COLORS, categoryName, hazardColor, hazardName,
} from "../../utils/aviationWeather";

const POLL_MS = 600000;          // 与后端 METAR/SIGMET 快照 TTL（600s）对齐
const at = (id: string, values?: Record<string, string | number>) => {
  const raw = textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);
  return values ? fill(raw, values) : raw;
};

const VISIBLE_AIRPORTS = 15;
/** 筛选状态下最多列出多少座；再多就提示补充条件，而不是把 DOM 撑爆。 */
const MAX_FILTERED = 200;

function Hint({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 10, lineHeight: 1.6, color: "var(--elevated)",
      borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6,
    }}>
      {text}
    </div>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "7px 6px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
    </div>
  );
}

function BarRow({ label, value, max, color }: { label: string; value: number; max: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0", fontSize: 9 }}>
      <span
        style={{ width: 104, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-2)", flexShrink: 0 }}
        title={label}
      >
        {label}
      </span>
      <div style={{ flex: 1, height: 8, background: "var(--bg-2)", border: "1px solid var(--border-2)", minWidth: 0 }}>
        <div style={{
          width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`,
          height: "100%", background: color ?? "var(--accent)", opacity: 0.8,
        }} />
      </div>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flexShrink: 0 }}>
        {value.toLocaleString()}
      </span>
    </div>
  );
}

export default function AviationWeatherSection(
  { variant = "section" }: { variant?: "section" | "view" },
) {
  const tx = usePanelCatalog(AVIATION_WEATHER_SECTION_TEXT, "aviationWeatherSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const language = useLanguage();
  const flyTo = useMapStore((s) => s.flyTo);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const metarLayerOn = useMapStore((s) => s.activeLayerIds.has("weather-aviation-metar"));
  const sigmetLayerOn = useMapStore((s) => s.activeLayerIds.has("weather-aviation-sigmet"));
  const [data, setData] = useState<AviationSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState("");

  const load = useCallback(() => {
    fetchAviationSummary()
      .then((d) => { setData(d); setError(null); })
      .catch((e: any) => {
        const status = e?.response?.status;
        setError(status
          ? at("aw.statusFail", { status })
          : at("aw.unreachable"));
      });
  }, []);

  usePolling(load, POLL_MS);

  const categoryRows = FLIGHT_CATEGORIES.map((c) => ({ c, n: data?.by_category?.[c] ?? 0 }));
  const categorized = categoryRows.reduce((sum, r) => sum + r.n, 0);
  const maxCategory = Math.max(1, ...categoryRows.map((r) => r.n));
  const hazards = data?.hazards ?? [];
  const maxHazard = Math.max(1, ...hazards.map((h) => h.count));
  const lowVis = data?.low_visibility_airports ?? [];
  // 一个输入框同时按报站代码与类别筛（如 "CY" 或 "LIFR"），比再摆两个下拉更省地方
  const fterm = filter.trim().toLowerCase();
  const matched = fterm
    ? lowVis.filter((a) =>
        a.station.toLowerCase().includes(fterm)
        || a.flight_category.toLowerCase().includes(fterm))
    : lowVis;
  const shownAirports = fterm
    ? matched.slice(0, MAX_FILTERED)
    : (showAll ? lowVis : lowVis.slice(0, VISIBLE_AIRPORTS));

  return (
    <>
      {/* 分析面板里本区块夹在多个区块之间，需要自己的标题；
          航空页里它已经是「气象」子页的全部内容，再顶一个标题就重复了。 */}
      {variant === "section" && (
        <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 14 }}>
          <Plane size={12} strokeWidth={1.8} />{ta("aw.title")}
        </div>
      )}

      {/* 读数与图层开关互不依赖：图层没开也能看统计，开关只控制落图。 */}
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0", marginTop: variant === "view" ? 0 : 4 }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--text-1)" }}>{ta("aw.showMetar")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{ta("aw.metarSource")}</div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input
            type="checkbox"
            aria-label={ta("aw.showMetar")}
            checked={metarLayerOn}
            onChange={() => toggleLayer("weather-aviation-metar")}
          />
          <span className="toggle-slider" />
        </div>
      </label>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0" }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--text-1)" }}>{ta("aw.showSigmet")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{ta("aw.sigmetSource")}</div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input
            type="checkbox"
            aria-label={ta("aw.showSigmet")}
            checked={sigmetLayerOn}
            onChange={() => toggleLayer("weather-aviation-sigmet")}
          />
          <span className="toggle-slider" />
        </div>
      </label>

      {error && <Hint text={error} />}

      {data && (
        <>
          <div style={{ display: "flex", border: "1px solid var(--border-2)", marginTop: 6 }}>
            <Kpi value={data.total_stations.toLocaleString()} label={ta("aw.kpiStations")} />
            <Kpi value={categorized.toLocaleString()} label={tx("messageGivenCategory")} />
            <Kpi value={(data.uncategorized ?? 0).toLocaleString()} label={tx("messageNoCategoryGiven")} />
            <Kpi
              value={data.sigmets_error ? "—" : (data.sigmets?.count ?? 0).toLocaleString()}
              label={tx("messageActiveSigmet")}
            />
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>{tx("messageFlightCategoryDistributionObserved")}</div>
          {categoryRows.map(({ c, n }) => (
            <BarRow
              key={c}
              label={`${c} ${categoryName(c, language)}`}
              value={n}
              max={maxCategory}
              color={FLIGHT_CATEGORY_COLORS[c]}
            />
          ))}
          {(data.uncategorized ?? 0) > 0 && (
            <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.5, marginTop: 3 }}>
              {tx("messageAlso") + " "} {ta("aw.uncategorizedSuffix", { count: data.uncategorized.toLocaleString() })}
            </div>
          )}

          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>{tx("messageSigmetDangerAreaTypeDistribution")}</div>
          {data.sigmets_error ? (
            <Hint text={`${data.sigmets_error}${ta("aw.sigmetErrorSuffix")}`} />
          ) : hazards.length === 0 ? (
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("messageUpstreamIsCurrentlyNotReturningActive")}</div>
          ) : (
            hazards.map((h) => (
              <BarRow key={h.hazard} label={`${hazardName(h.hazard)} ${h.hazard}`} value={h.count} max={maxHazard} color={hazardColor(h.hazard)} />
            ))
          )}

          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>
            {tx("messageIfrLifrAirportsBasedOnVisibility") + " "} {lowVis.length.toLocaleString()} {" " + tx("messageAirports")}
            {fterm ? tx("messageMatchingAirports", { v1: String(matched.length.toLocaleString()) }) : ""}）
          </div>
          {lowVis.length === 0 ? (
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("messageThereAreNoIfrLifrReports")}</div>
          ) : (
            <>
              <input
                value={filter} onChange={(e) => setFilter(e.target.value)}
                placeholder={tx("filterReportingStationsIcaoOrCategory")}
                aria-label={tx("filterIfrLifrReportingStations")}
                style={{
                  width: "100%", boxSizing: "border-box", padding: "4px 6px", marginBottom: 4,
                  fontSize: 10, background: "var(--bg-2)", color: "var(--text-1)",
                  border: "1px solid var(--border-2)", outline: "none",
                }}
              />
              {shownAirports.length === 0 ? (
                <div style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("noMatchingStationsFound")}{filter}{tx("message")}</div>
              ) : (
                <div style={{ border: "1px solid var(--border-2)", maxHeight: 180, overflowY: "auto" }}>
                  {shownAirports.map((a) => (
                    <button
                      key={a.station}
                      onClick={() => flyTo(a.lat, a.lon, 9)}
                      title={tx("locateOnMap")}
                      style={{
                        display: "flex", alignItems: "center", gap: 6, width: "100%", textAlign: "left",
                        padding: "4px 6px", font: "inherit", fontSize: 9, cursor: "pointer",
                        background: "transparent", color: "var(--text-2)", border: "none",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <span style={{
                        fontFamily: "var(--font-mono)", fontWeight: 700, color: "#0a0f0c",
                        background: FLIGHT_CATEGORY_COLORS[a.flight_category as "IFR" | "LIFR"] ?? "var(--text-faint)",
                        padding: "0 4px", flexShrink: 0,
                      }}>
                        {a.flight_category}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flexShrink: 0 }}>{a.station}</span>
                      {/* 能见度与云底都要给：类别由两者任一触发，只给能见度时
                          「IFR 且能见度 15 英里」看起来像 bug（实测有 57 座如此，云底才是原因） */}
                      <span style={{ color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {a.visibility != null ? tx("visibility", { v1: String(a.visibility) }) : tx("visibilityNotReported")}
                        {" · "}
                        {a.ceiling_ft != null ? tx("cloudBase", { v1: String(a.ceiling_ft) }) : tx("cloudBaseNotReported")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {!fterm && lowVis.length > VISIBLE_AIRPORTS && (
            <button
              onClick={() => setShowAll((v) => !v)}
              style={{
                marginTop: 4, padding: "4px 6px", width: "100%", font: "inherit", fontSize: 9,
                cursor: "pointer", background: "transparent", color: "var(--text-3)",
                border: "1px solid var(--border-2)",
              }}
            >
              {showAll ? tx("showFirst", { v1: String(VISIBLE_AIRPORTS) }) : tx("showRest", { v1: String((lowVis.length - VISIBLE_AIRPORTS).toLocaleString()) })}
            </button>
          )}
          {fterm && matched.length > MAX_FILTERED && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
              {tx("tooManyMatches") + " "} {MAX_FILTERED} {" " + tx("tooManyMatchesEnd")}
            </div>
          )}

          <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border)" }}>
            {tx("flightCategoryExplanation")}
            <div style={{ marginTop: 4 }}>
              <a href="https://aviationweather.gov/data/api/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>
                {tx("dataSource")}
              </a>
            </div>
          </div>
        </>
      )}
    </>
  );
}
