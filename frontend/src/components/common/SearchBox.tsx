/** 地点搜索框 */

import { useState, useCallback } from "react";
import { searchPlaces } from "../../api/map";
import { useMapStore } from "../../store/mapStore";
import type { PlaceSearchResult } from "../../types";

export default function SearchBox() {
  const [query,   setQuery]   = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [isOpen,  setIsOpen]  = useState(false);
  const [loading, setLoading] = useState(false);
  const { flyTo } = useMapStore();

  const handleSearch = useCallback(async (q: string) => {
    setQuery(q);
    if (q.length < 2) { setResults([]); setIsOpen(false); return; }
    setLoading(true);
    try {
      const places = await searchPlaces(q, 6);
      setResults(places);
      setIsOpen(places.length > 0);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSelect = (place: PlaceSearchResult) => {
    flyTo(place.lat, place.lon, 12);
    setQuery(place.display_name);
    setIsOpen(false);
  };

  return (
    <div style={{ position: "relative" }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        background: "var(--bg-2)",
        border: "1px solid var(--border)",
        padding: "0 10px",
        gap: 6,
      }}>
        {/* 搜索图标 */}
        <svg width="11" height="11" viewBox="0 0 11 11" fill="none" style={{ flexShrink: 0, opacity: 0.5 }}>
          <circle cx="4.5" cy="4.5" r="3.5" stroke="var(--text-1)" strokeWidth="1.2"/>
          <line x1="7.5" y1="7.5" x2="10" y2="10" stroke="var(--text-1)" strokeWidth="1.2" strokeLinecap="square"/>
        </svg>
        <input
          type="text"
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => results.length > 0 && setIsOpen(true)}
          onBlur={() => setTimeout(() => setIsOpen(false), 200)}
          placeholder="搜索地点、城市、机场…"
          style={{
            width: "100%",
            padding: "7px 0",
            border: "none",
            background: "transparent",
            color: "var(--text-1)",
            fontSize: 12,
            outline: "none",
            letterSpacing: "0.02em",
          }}
        />
        {loading && (
          <span style={{ color: "var(--text-3)", fontSize: 11, flexShrink: 0 }}>…</span>
        )}
      </div>

      {isOpen && results.length > 0 && (
        <div style={{
          position: "absolute",
          top: "calc(100% + 2px)",
          left: 0, right: 0,
          background: "var(--bg-1)",
          border: "1px solid var(--border)",
          boxShadow: "var(--shadow)",
          overflow: "hidden",
          zIndex: 60,
          backdropFilter: "blur(20px)",
        }}>
          {results.map((place, i) => (
            <div
              key={i}
              onClick={() => handleSelect(place)}
              style={{
                padding: "7px 10px",
                cursor: "pointer",
                borderBottom: i < results.length - 1 ? "1px solid var(--border-2)" : "none",
                fontSize: 11,
                transition: "background 0.1s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <div style={{ fontWeight: 500, color: "var(--text-1)", lineHeight: 1.4 }}>
                {place.display_name}
              </div>
              {place.category && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2, letterSpacing: "0.04em" }}>
                  {place.category} · {place.lat.toFixed(4)}, {place.lon.toFixed(4)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
