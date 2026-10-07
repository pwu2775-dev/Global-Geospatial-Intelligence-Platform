/** 机场检索：ICAO / IATA / 机场名 / 城市（OurAirports 英文数据）。点击结果飞到机场并打开机场详情。 */

import { useEffect, useState } from "react";
import { searchAirports, type AirportHit } from "../../api/aviation";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";

const TYPE_ZH: Record<string, string> = {
  large_airport: "大型机场", medium_airport: "中型机场", small_airport: "小型机场",
  heliport: "直升机场", seaplane_base: "水上机场", closed: "已关闭", balloonport: "气球场",
};

export default function AirportSearchView() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<AirportHit[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const flyTo = useMapStore((s) => s.flyTo);
  const setSelected = useDataStore((s) => s.setSelected);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); setState("idle"); return; }
    setState("loading");
    const ctl = new AbortController();
    const t = setTimeout(() => {
      searchAirports(term, ctl.signal).then((r) => { setHits(r); setState("idle"); })
        .catch((e) => { if (!ctl.signal.aborted && e?.code !== "ERR_CANCELED") setState("error"); });
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  const open = (a: AirportHit) => {
    flyTo(a.lat, a.lon, 12);
    const { lon, lat, ...props } = a;
    setSelected({ kind: "airport", props: { ...props, _lon: lon, _lat: lat } });
  };

  return (
    <div style={{ fontSize: 12 }}>
      <input
        value={q} onChange={(e) => setQ(e.target.value)} placeholder="ICAO / IATA / 机场名 / 城市（英文）…"
        style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", marginBottom: 6, fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}
      />
      {state === "error" && <div style={{ fontSize: 11, color: "var(--critical)" }}>机场数据暂不可用，请稍后重试。</div>}
      {state === "loading" && <div style={{ fontSize: 10, color: "var(--text-3)" }}>检索中…</div>}
      {state === "idle" && q.trim().length >= 2 && hits.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>未找到「{q}」。数据为英文名称，请用 ICAO / IATA 代码、英文机场名或城市名（如 Beijing、PEK、ZBAA）。</div>
      )}
      {hits.map((a) => (
        <div key={a.ident} onClick={() => open(a)} style={{ display: "flex", gap: 8, padding: "6px 2px", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
          <div style={{ width: 54, flexShrink: 0, fontFamily: "var(--font-mono)" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-hi)" }}>{a.iata || a.ident}</div>
            {a.iata && <div style={{ fontSize: 9, color: "var(--text-3)" }}>{a.ident}</div>}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.name}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>
              {[a.city, a.country, TYPE_ZH[a.type ?? ""] ?? a.type, a.nrwy ? `${a.nrwy} 条跑道` : null, a.elev_ft != null ? `海拔 ${Math.round(a.elev_ft * 0.3048)} m` : null].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>
      ))}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        数据：OurAirports（公有领域，约 7 万座，含直升机场与已关闭）。点击结果飞到机场并打开详情（含跑道）。
      </div>
    </div>
  );
}
