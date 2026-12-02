/** 地点搜索框——支持坐标直接定位、当前视图内检索、多语言结果、键盘导航。 */

import { useEffect, useMemo, useRef, useState } from "react";
import { searchHistoricalPlaces, searchPlaces, searchPlacesAll } from "../../api/map";
import type { SearchAllResult } from "../../types";
import { useMapStore } from "../../store/mapStore";
import { useMap } from "../MapView/MapView";
import { parseCoordinateQuery, type ParsedCoordinate } from "../../utils/coordinateSearch";
import { preferredSearchLanguages } from "../../utils/searchLanguage";
import { resultTypeLabel, highlightMatches } from "../../utils/searchResultFormat";
import type { PlaceSearchResult } from "../../types";
import { OHM_BASEMAP_ID, yearFromOhmDate } from "../../utils/openHistoricalMap";
import { useI18n } from "../../i18n";
import { formatDecimal } from "../../i18n/format";
import { isDemo } from "../../demo";
import { DEMO_TEXT, NO_DEMO_TEXT } from "../../i18n/catalogs/demo";
import { useCatalog } from "../../i18n/catalog";

/** bbox 跨度小于此值（约 2.2 km）时按 POI 处理，飞过去而不是拉伸镜头去适配它。 */
const TRIVIAL_BBOX_SPAN_DEG = 0.02;

const SOURCE_OPTIONS = [
  { id: "auto", label: "search.sourceAuto" },
  { id: "nominatim", label: "Nominatim (OSM)" },
  { id: "photon", label: "Photon (OSM)" },
  { id: "geonames", label: "GeoNames" },
  { id: "opencage", label: "OpenCage" },
  { id: "ohm", label: "search.sourceOhm" },
] as const;

type SourceId = (typeof SOURCE_OPTIONS)[number]["id"];

type Row =
  | { kind: "coord"; data: ParsedCoordinate }
  | { kind: "place"; data: PlaceSearchResult };

function HighlightedText({ text, query }: { text: string; query: string }) {
  const segs = highlightMatches(text, query);
  return (
    <>
      {segs.map((s, i) =>
        s.matched ? (
          <span key={i} style={{ background: "var(--accent-dim)", color: "var(--accent-hi)" }}>{s.text}</span>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

export default function SearchBox() {
  const { t, language } = useI18n();
  const txDemo = useCatalog(isDemo ? DEMO_TEXT : NO_DEMO_TEXT, "demo");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [scopeToView, setScopeToView] = useState(false);
  const [searchSource, setSearchSource] = useState<SourceId>("auto");
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);
  const map = useMap();

  const coordResult = useMemo(() => parseCoordinateQuery(query), [query]);

  useEffect(() => {
    const trimmed = query.trim();
    const generation = ++generationRef.current;
    abortRef.current?.abort();

    // 坐标结果是本地同步算出的，不该等 300ms debounce 才可见。
    if (coordResult) setIsOpen(true);

    if (trimmed.length < 2) {
      setResults([]); setLoading(false); setError("");
      if (!coordResult) setIsOpen(false);
      // 搜索框清空即视为"不再关注某个搜索结果"，地图上的命中标记一并撤下。
      if (!trimmed) setSearchMarker(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true); setError(""); setIsOpen(true);
      try {
        const b = map?.getBounds();
        const viewbox: [number, number, number, number] | undefined = b
          ? [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
          : undefined;
        
        let places: PlaceSearchResult[];
        if (searchSource === "auto") {
          const response = await searchPlacesAll(trimmed, {
            limit: 8,
            signal: controller.signal,
            language: preferredSearchLanguages(),
            viewbox,
            bounded: scopeToView,
          });
          if (generation !== generationRef.current || controller.signal.aborted) return;
          // Convert SearchAllResult[] to PlaceSearchResult[] (adding source field)
          places = response.results.map((r: SearchAllResult) => ({
            display_name: r.display_name,
            lat: r.latitude,
            lon: r.longitude,
            category: r.category,
            place_type: r.place_type,
            importance: r.importance,
            bbox: r.bbox,
            is_disaster: !!r.hazard_tags,
            hazard_tags: r.hazard_tags,
            source: r.source,
          }));
        } else if (searchSource === "ohm") {
          places = (await searchHistoricalPlaces(trimmed, {
            limit: 8, signal: controller.signal, language: preferredSearchLanguages(), viewbox, bounded: scopeToView,
          })).map((p) => ({ ...p, source: "ohm" }));
        } else {
          places = await searchPlaces(trimmed, {
            limit: 8,
            signal: controller.signal,
            language: preferredSearchLanguages(),
            viewbox,
            bounded: scopeToView,
            sources: searchSource,
          });
        }
        if (generation !== generationRef.current || controller.signal.aborted) return;
        setResults(places);
      } catch (err: any) {
        if (generation !== generationRef.current || err?.code === "ERR_CANCELED") return;
        setResults([]);
        // 演示模式读不到快照：不叫用户重试，说明在线演示不提供此查询
        setError(isDemo ? "demo.unavailableQuery" : "search.failRetry");
      } finally {
        if (generation === generationRef.current) setLoading(false);
      }
    }, 300);

    return () => { window.clearTimeout(timer); abortRef.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, scopeToView, searchSource]);

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    if (coordResult) out.push({ kind: "coord", data: coordResult });
    for (const r of results) out.push({ kind: "place", data: r });
    return out;
  }, [coordResult, results]);

  // 结果集变化时把高亮项重置到列表开头（而不是保留旧下标，指向错位的新结果）。
  useEffect(() => { setActiveIndex(rows.length ? 0 : -1); }, [rows.length, coordResult?.lat, coordResult?.lon]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const el = listRef.current?.querySelector(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const selectCoord = (c: ParsedCoordinate) => {
    flyTo(c.lat, c.lon, 14);
    setSearchMarker({ lat: c.lat, lon: c.lon, label: c.label });
    setQuery(c.label);
    setIsOpen(false);
  };

  const selectPlace = (place: PlaceSearchResult) => {
    // 必须在飞行结束后才启用灾害图层：否则 DisasterLayers 会在旧视口发请求，
    // moveend 到达时又会被在途请求挡住，最终只留下陈旧 bbox 的结果。
    const enableDisasterAfterMove = () => {
      const store = useMapStore.getState();
      if (!place.is_disaster || store.activeLayerIds.has("osint-disaster-extents")) return;
      store.toggleLayer("osint-disaster-extents");
    };
    if (place.is_disaster && map) map.once("moveend", enableDisasterAfterMove);
    if (place.bbox && map) {
      const [minLat, maxLat, minLon, maxLon] = place.bbox;
      const span = Math.max(maxLat - minLat, maxLon - minLon);
      if (span > TRIVIAL_BBOX_SPAN_DEG) {
        map.fitBounds([[minLon, minLat], [maxLon, maxLat]], { padding: 60, duration: 1600, maxZoom: 16 });
      } else {
        flyTo(place.lat, place.lon, 14);
      }
    } else {
      flyTo(place.lat, place.lon, 12);
    }
    // 极少数地图实现可能不发 moveend（例如没有可执行的动画）；此时仍保证开启，
    // 但真实 MapLibre 飞行路径只会在上方的 moveend 回调开启。
    if (place.is_disaster && !map) enableDisasterAfterMove();
    // 结果分布在一堆同名的底图城市标签里，飞过去/拉伸镜头之后如果什么都不画，
    // 用户根本认不出真正命中的是哪个点——地图上必须留一个我们自己画的标记。
    setSearchMarker({ lat: place.lat, lon: place.lon, label: place.display_name });
    // 历史检索结果：切到 OpenHistoricalMap 底图，并把年份跳到该要素存在的年代（取有效期起点，缺失则取终点）。
    if (place.source === "ohm") {
      const [start, end] = (place.period ?? "").split("–");
      const year = yearFromOhmDate(start) ?? yearFromOhmDate(end);
      const store = useMapStore.getState();
      if (year) store.setHistoricalMapYear(year);
      store.setActiveBasemap(OHM_BASEMAP_ID);
    }
    setQuery(place.display_name);
    setIsOpen(false);
  };

  const selectRow = (row: Row) => (row.kind === "coord" ? selectCoord(row.data) : selectPlace(row.data));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { setIsOpen(false); return; }
    if (!rows.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex((i) => (i + 1) % rows.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex((i) => (i <= 0 ? rows.length - 1 : i - 1));
    } else if (e.key === "Home" && isOpen) {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End" && isOpen) {
      e.preventDefault();
      setActiveIndex(rows.length - 1);
    } else if (e.key === "Enter") {
      const target = activeIndex >= 0 ? rows[activeIndex] : rows.length === 1 ? rows[0] : undefined;
      if (target) { e.preventDefault(); selectRow(target); }
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", background: "var(--bg-2)", border: "1px solid var(--border)", padding: "0 10px", gap: 6 }}>
        <svg width="11" height="11" viewBox="0 0 11 11" fill="none" style={{ flexShrink: 0, opacity: 0.5 }} aria-hidden>
          <circle cx="4.5" cy="4.5" r="3.5" stroke="var(--text-1)" strokeWidth="1.2"/>
          <line x1="7.5" y1="7.5" x2="10" y2="10" stroke="var(--text-1)" strokeWidth="1.2" strokeLinecap="square"/>
        </svg>
        <input
          type="text"
          role="combobox"
          aria-label={t("search.ariaLabel")}
          aria-expanded={isOpen}
          aria-controls="place-search-results"
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `place-search-option-${activeIndex}` : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => (query.trim().length >= 2 || coordResult) && setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={t("search.placeholder")}
          style={{ width: "100%", padding: "7px 0", border: "none", background: "transparent", color: "var(--text-1)", fontSize: 12, outline: "none", letterSpacing: "0.02em" }}
        />
        {loading && <span style={{ color: "var(--text-3)", fontSize: 11, flexShrink: 0 }}>…</span>}
        <select
          value={searchSource}
          onChange={(e) => setSearchSource(e.target.value as SourceId)}
          title={t("search.sourceTitle")}
          style={{
            flexShrink: 0,
            fontSize: 9,
            padding: "3px 6px",
            cursor: "pointer",
            border: "1px solid var(--border-2)",
            background: "var(--bg-2)",
            color: "var(--text-1)",
            borderRadius: 3,
          }}
        >
          {SOURCE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {t(opt.label as "search.sourceAuto")}
            </option>
          ))}
        </select>
        <button
          type="button"
          title={t("search.scopeTitle")}
          aria-pressed={scopeToView}
          onClick={() => setScopeToView((v) => !v)}
          style={{
            flexShrink: 0, fontSize: 9, padding: "3px 6px", cursor: "pointer", letterSpacing: "0.02em",
            border: `1px solid ${scopeToView ? "var(--accent-hi)" : "var(--border-2)"}`,
            background: scopeToView ? "var(--accent-dim)" : "transparent",
            color: scopeToView ? "var(--accent-hi)" : "var(--text-3)",
          }}
        >
          {t("search.scopeView")}
        </button>
      </div>

      {isOpen && (
        <div id="place-search-results" role="listbox" ref={listRef} style={{ position: "absolute", top: "calc(100% + 2px)", left: 0, right: 0, background: "var(--bg-1)", border: "1px solid var(--border)", boxShadow: "var(--shadow)", overflow: "auto", maxHeight: 320, zIndex: 60, backdropFilter: "blur(20px)" }}>
          {error && <div style={{ padding: "8px 10px", color: "var(--red)", fontSize: 11 }}>{isDemo ? txDemo("unavailableQuery") : t(error as "search.failRetry")}</div>}
          {!loading && !error && rows.length === 0 && <div style={{ padding: "8px 10px", color: "var(--text-3)", fontSize: 11 }}>{t("search.noResults")}</div>}

          {rows.map((row, i) => {
            const active = i === activeIndex;
            const optionStyle: React.CSSProperties = {
              display: "block", width: "100%", textAlign: "left", padding: "7px 10px", cursor: "pointer",
              border: "none", borderBottom: i < rows.length - 1 ? "1px solid var(--border-2)" : "none",
              background: active ? "var(--bg-2)" : "transparent", fontSize: 11, color: "inherit",
            };
            if (row.kind === "coord") {
              return (
                <button
                  key="coord" type="button" role="option" id={`place-search-option-${i}`}
                  aria-selected={active} data-idx={i}
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectRow(row)}
                  style={optionStyle}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden style={{ flexShrink: 0, opacity: 0.7 }}>
                      <circle cx="5" cy="5" r="3.2" stroke="var(--accent-hi)" strokeWidth="1"/>
                      <line x1="5" y1="0" x2="5" y2="1.8" stroke="var(--accent-hi)" strokeWidth="1"/>
                      <line x1="5" y1="8.2" x2="5" y2="10" stroke="var(--accent-hi)" strokeWidth="1"/>
                      <line x1="0" y1="5" x2="1.8" y2="5" stroke="var(--accent-hi)" strokeWidth="1"/>
                      <line x1="8.2" y1="5" x2="10" y2="5" stroke="var(--accent-hi)" strokeWidth="1"/>
                    </svg>
                    <div style={{ fontWeight: 500, color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>{row.data.label}</div>
                  </div>
                  <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2, letterSpacing: "0.04em" }}>{t("search.coordDetected")}</div>
                </button>
              );
            }
            const place = row.data;
            return (
              <button
                key={`${place.lat}:${place.lon}:${i}`} type="button" role="option" id={`place-search-option-${i}`}
                aria-selected={active} data-idx={i}
                onMouseEnter={() => setActiveIndex(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectRow(row)}
                style={optionStyle}
              >
                <div style={{ fontWeight: 500, color: "var(--text-1)", lineHeight: 1.4 }}>
                  <HighlightedText text={place.display_name} query={query} />
                </div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2, letterSpacing: "0.04em" }}>
                  {resultTypeLabel(place.place_type, place.category, language)} · {formatDecimal(place.lat, language, 4)}, {formatDecimal(place.lon, language, 4)}
                  {place.source && (
                    <span
                      style={{
                        marginLeft: 6,
                        padding: "1px 4px",
                        border: "1px solid var(--border-2)",
                        borderRadius: 3,
                        fontSize: 8,
                        color: "var(--text-2)",
                        background: "var(--bg-2)",
                      }}
                    >
                      {place.source}
                    </span>
                  )}
                  {place.period && <span style={{ marginLeft: 6, color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{t("search.periodPrefix")} {place.period}</span>}
                  {place.is_disaster && <span style={{ marginLeft: 6, color: "var(--high)", border: "1px solid #9b4b32", padding: "1px 3px" }}>{t("search.disasterTag")}</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
