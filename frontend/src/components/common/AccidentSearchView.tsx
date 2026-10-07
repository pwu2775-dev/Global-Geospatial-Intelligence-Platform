/**
 * 事故记录检索（航空事故 / 海难共用）：数据来自 Wikidata 里有人整理过的知名事故，
 * 不是官方事故数据库——页内写明覆盖范围。点击结果飞到事发点并打开对应的地图图层。
 */

import { useEffect, useMemo, useState } from "react";
import { fetchAccidents, type AccidentCollection, type AccidentFeature, type AccidentKind } from "../../api/aviation";
import { EMPTY_QUERY, filterAccidents, type AccidentSort } from "../../utils/accidentSearch";
import { useMapStore } from "../../store/mapStore";
import { safeUrl } from "../../utils/html";

export const ACCIDENT_LAYER: Record<AccidentKind, string> = {
  aviation: "osint-air-accidents",
  maritime: "osint-marine-casualties",
};

const LABEL: Record<AccidentKind, { noun: string; hint: string }> = {
  aviation: { noun: "航空事故", hint: "如 日本航空 / 空難 / Tenerife" },
  maritime: { noun: "海难", hint: "如 泰坦尼克 / 沉没 / 渡轮" },
};

const field = { padding: "5px 6px", fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" } as const;

export default function AccidentSearchView({ kind }: { kind: AccidentKind }) {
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
      .catch((e) => { if (alive) setErr(e?.response?.data?.error || e?.message || "加载失败"); });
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

  if (err && !data) return <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{LABEL[kind].noun}数据暂不可用：{err}</div>;
  if (!data) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>加载{LABEL[kind].noun}记录…（首次约 10 秒）</div>;

  return (
    <div style={{ fontSize: 12 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`按名称检索，${LABEL[kind].hint}…`}
        style={{ ...field, width: "100%", boxSizing: "border-box", marginBottom: 6 }} />
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: 6, marginBottom: 6 }}>
        <select value={minDeaths} onChange={(e) => setMinDeaths(Number(e.target.value))} style={field} aria-label="最少遇难人数">
          <option value={0}>遇难不限</option>
          {[10, 50, 100, 300].map((n) => <option key={n} value={n}>≥ {n} 人</option>)}
        </select>
        <input value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} placeholder="起始年" inputMode="numeric" style={field} aria-label="起始年" />
        <input value={yearTo} onChange={(e) => setYearTo(e.target.value)} placeholder="截止年" inputMode="numeric" style={field} aria-label="截止年" />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, fontSize: 10, color: "var(--text-3)" }}>
        <span>共 {data.features.length.toLocaleString()} 条，匹配 {list.length.toLocaleString()}{list.length === 100 ? "+（显示前 100）" : ""}</span>
        <span>
          排序：
          {(["deaths", "recent"] as const).map((s) => (
            <button key={s} onClick={() => setSort(s)} style={{ marginLeft: 4, padding: "1px 6px", fontSize: 10, cursor: "pointer", border: "1px solid var(--border-2)",
              background: sort === s ? "var(--accent-dim)" : "transparent", color: sort === s ? "var(--accent-hi)" : "var(--text-2)" }}>
              {s === "deaths" ? "遇难人数" : "时间"}
            </button>
          ))}
        </span>
      </div>
      {list.length === 0 && <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 2px" }}>没有符合条件的记录。</div>}
      {list.map((f) => {
        const p = f.properties;
        return (
          <div key={p.qid} onClick={() => open(f)} style={{ padding: "6px 2px", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600 }}>{p.name}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, color: p.deaths != null ? "var(--critical)" : "var(--text-3)", flexShrink: 0 }}>
                {p.deaths != null ? `${p.deaths.toLocaleString()} 人` : "—"}
              </span>
            </div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>
              {p.date ?? "日期不详"} ·{" "}
              <a href={safeUrl(p.url)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: "var(--accent)" }}>Wikidata {p.qid}</a>
            </div>
          </div>
        );
      })}
      <div style={{ fontSize: 9, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 10, lineHeight: 1.6 }}>
        {data.attribution ?? "Wikidata（CC0）"}
        {data.stale ? " 上游暂不可用，当前为旧缓存。" : ""}
      </div>
    </div>
  );
}
