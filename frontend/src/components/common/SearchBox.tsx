/** 地点搜索框 */

import { useEffect, useRef, useState } from "react";
import { searchPlaces } from "../../api/map";
import { useMapStore } from "../../store/mapStore";
import type { PlaceSearchResult } from "../../types";

export default function SearchBox() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const flyTo = useMapStore((s) => s.flyTo);

  useEffect(() => {
    const trimmed = query.trim();
    const generation = ++generationRef.current;
    abortRef.current?.abort();
    if (trimmed.length < 2) {
      setResults([]); setIsOpen(false); setLoading(false); setError("");
      return;
    }

    const timer = window.setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true); setError(""); setIsOpen(true);
      try {
        const places = await searchPlaces(trimmed, 6, controller.signal);
        if (generation !== generationRef.current || controller.signal.aborted) return;
        setResults(places);
      } catch (err: any) {
        if (generation !== generationRef.current || err?.code === "ERR_CANCELED") return;
        setResults([]); setError("搜索失败，请稍后重试");
      } finally {
        if (generation === generationRef.current) setLoading(false);
      }
    }, 300);

    return () => { window.clearTimeout(timer); abortRef.current?.abort(); };
  }, [query]);

  const handleSelect = (place: PlaceSearchResult) => {
    flyTo(place.lat, place.lon, 12);
    setQuery(place.display_name);
    setIsOpen(false);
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
          aria-label="搜索地点、城市或机场"
          aria-expanded={isOpen}
          aria-controls="place-search-results"
          aria-autocomplete="list"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => query.trim().length >= 2 && setIsOpen(true)}
          onKeyDown={(e) => { if (e.key === "Escape") setIsOpen(false); }}
          placeholder="搜索地点、城市、机场…"
          style={{ width: "100%", padding: "7px 0", border: "none", background: "transparent", color: "var(--text-1)", fontSize: 12, outline: "none", letterSpacing: "0.02em" }}
        />
        {loading && <span style={{ color: "var(--text-3)", fontSize: 11, flexShrink: 0 }}>…</span>}
      </div>

      {isOpen && (
        <div id="place-search-results" role="listbox" style={{ position: "absolute", top: "calc(100% + 2px)", left: 0, right: 0, background: "var(--bg-1)", border: "1px solid var(--border)", boxShadow: "var(--shadow)", overflow: "hidden", zIndex: 60, backdropFilter: "blur(20px)" }}>
          {error && <div style={{ padding: "8px 10px", color: "var(--red)", fontSize: 11 }}>{error}</div>}
          {!loading && !error && results.length === 0 && <div style={{ padding: "8px 10px", color: "var(--text-3)", fontSize: 11 }}>未找到匹配地点</div>}
          {results.map((place, i) => (
            <button
              type="button" role="option" aria-selected="false" key={`${place.lat}:${place.lon}:${i}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(place)}
              style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", cursor: "pointer", border: "none", borderBottom: i < results.length - 1 ? "1px solid var(--border-2)" : "none", background: "transparent", fontSize: 11, color: "inherit" }}
            >
              <div style={{ fontWeight: 500, color: "var(--text-1)", lineHeight: 1.4 }}>{place.display_name}</div>
              {place.category && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2, letterSpacing: "0.04em" }}>{place.category} · {place.lat.toFixed(4)}, {place.lon.toFixed(4)}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
