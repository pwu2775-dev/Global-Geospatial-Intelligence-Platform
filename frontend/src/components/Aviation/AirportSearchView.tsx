/**
 * 机场浏览：默认直接列出全球前 50 座（按「热门」启发式排序），不用先输入关键词；
 * 支持关键词与多维筛选，列表底部可继续加载。
 *
 * **「热门」不是客流排名**：OurAirports 里没有旅客量/起降量字段，排序只依据
 * 该数据集真实存在的元数据（是否有定期航班 > 是否有 IATA 代码 > 机场等级 > 跑道数）。
 * 具体口径由后端随响应下发，这里原样展示，不简化成"最繁忙机场"。
 * 输入关键词后后端改用相关度排序，界面也会如实标出当前用的是哪种排序。
 */

import { useEffect, useRef, useState } from "react";
import {
  browseAirports, type AirportBrowseResponse, type AirportHit, type CountryFacet,
} from "../../api/aviation";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";

const TYPE_ZH: Record<string, string> = {
  large_airport: "大型机场", medium_airport: "中型机场", small_airport: "小型机场",
  heliport: "直升机场", seaplane_base: "水上机场",
};

/** 每页笔数；与后端 limit 上限（200）分开，避免一次要太多。 */
const PAGE = 50;
/** 客户端累计上限：再多就该用筛选缩小范围，而不是无限往下翻。 */
const CAP = 500;

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

export default function AirportSearchView() {
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [country, setCountry] = useState("");
  const [sched, setSched] = useState(false);
  const [iataOnly, setIataOnly] = useState(false);

  const [airports, setAirports] = useState<AirportHit[]>([]);
  const [countries, setCountries] = useState<CountryFacet[]>([]);
  const [total, setTotal] = useState(0);
  const [sortMode, setSortMode] = useState<AirportBrowseResponse["sort"]>("popularity");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [more, setMore] = useState(false);

  const flyTo = useMapStore((s) => s.flyTo);
  const setSelected = useDataStore((s) => s.setSelected);
  // 每次条件变化自增；"加载更多"回来时若序号已变就丢弃，避免把旧条件的结果接上去
  const seq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 250);
    return () => clearTimeout(t);
  }, [qInput]);

  useEffect(() => {
    const mine = ++seq.current;
    const ctl = new AbortController();
    setState("loading");
    browseAirports(
      { q, type, country, sched, iata_only: iataOnly, limit: PAGE, offset: 0 },
      ctl.signal,
    )
      .then((r) => {
        if (mine !== seq.current) return;
        setAirports(r.airports);
        setCountries(r.countries);
        setTotal(r.total);
        setSortMode(r.sort);
        setNote(r.popularity_note);
        setState("ok");
      })
      .catch((e) => {
        if (mine === seq.current && e?.code !== "ERR_CANCELED") setState("error");
      });
    return () => ctl.abort();
  }, [q, type, country, sched, iataOnly]);

  const loadMore = () => {
    const mine = seq.current;
    setMore(true);
    browseAirports({ q, type, country, sched, iata_only: iataOnly, limit: PAGE, offset: airports.length })
      .then((r) => {
        if (mine !== seq.current) return;
        setAirports((prev) => [...prev, ...r.airports]);
      })
      .catch(() => { /* 失败就停在当前这页，不谎报已加载 */ })
      .finally(() => { if (mine === seq.current) setMore(false); });
  };

  const open = (a: AirportHit) => {
    flyTo(a.lat, a.lon, 12);
    const { lon, lat, ...props } = a;
    setSelected({ kind: "airport", props: { ...props, _lon: lon, _lat: lat } });
  };

  const filtered = Boolean(q.length >= 2 || type || country || sched || iataOnly);
  const reset = () => {
    setQInput(""); setQ(""); setType(""); setCountry(""); setSched(false); setIataOnly(false);
  };
  const atCap = airports.length >= CAP;
  const canMore = airports.length > 0 && airports.length < total && !atCap;

  return (
    <div style={{ fontSize: 12 }}>
      <input
        value={qInput} onChange={(e) => setQInput(e.target.value)}
        placeholder="ICAO / IATA / 机场名 / 城市（英文）…"
        aria-label="机场关键词"
        style={{ ...ctlStyle, width: "100%", padding: "6px 8px", marginBottom: 6 }}
      />

      <div style={{ display: "flex", gap: 6, marginBottom: 5 }}>
        <select
          value={type} onChange={(e) => setType(e.target.value)}
          aria-label="机场类型" style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">全部类型</option>
          {Object.entries(TYPE_ZH).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <select
          value={country} onChange={(e) => setCountry(e.target.value)}
          aria-label="国家或地区" style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">全部国家/地区</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>{c.code} · {c.count.toLocaleString()}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
          <input type="checkbox" checked={sched} onChange={(e) => setSched(e.target.checked)} />
          仅定期航班
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
          <input type="checkbox" checked={iataOnly} onChange={(e) => setIataOnly(e.target.checked)} />
          仅有 IATA 代码
        </label>
        {filtered && (
          <button
            onClick={reset}
            style={{
              marginLeft: "auto", padding: "3px 8px", font: "inherit", fontSize: 10, cursor: "pointer",
              background: "transparent", color: "var(--text-3)", border: "1px solid var(--border-2)",
            }}
          >
            重置
          </button>
        )}
      </div>

      {state === "error" && (
        <div style={{ fontSize: 11, color: "var(--critical)" }}>机场数据暂不可用，请稍后重试。</div>
      )}
      {state === "loading" && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>
          {filtered ? "筛选中…" : "加载全球主要机场…"}
        </div>
      )}
      {state === "ok" && airports.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>
          没有符合当前条件的机场。数据为英文名称，关键词可用 ICAO / IATA 代码、英文机场名或城市名
          （如 Beijing、PEK、ZBAA）；也可以放宽类型或国家筛选。
        </div>
      )}
      {state === "ok" && airports.length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>
          共 {total.toLocaleString()} 座，已显示 {airports.length.toLocaleString()} 座 ·
          {sortMode === "relevance" ? "按相关度排序" : "按「热门」排序（非客流排名）"}
        </div>
      )}

      {airports.map((a) => (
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

      {canMore && (
        <button
          onClick={loadMore} disabled={more}
          style={{
            marginTop: 6, width: "100%", padding: "6px 4px", font: "inherit", fontSize: 10.5,
            cursor: more ? "default" : "pointer", background: "transparent",
            color: "var(--text-2)", border: "1px solid var(--border-2)",
          }}
        >
          {more ? "加载中…" : `显示更多（还有 ${(total - airports.length).toLocaleString()} 座）`}
        </button>
      )}
      {atCap && total > airports.length && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
          已加载 {CAP} 座。继续往下翻意义不大，建议用上面的类型、国家或关键词缩小范围。
        </div>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {note && <div style={{ marginBottom: 3 }}>{note}</div>}
        数据：OurAirports（公有领域，约 7 万座，含直升机场与已关闭）。点击结果飞到机场并打开详情（含跑道与实测航空气象）。
      </div>
    </div>
  );
}
