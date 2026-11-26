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
import { useCatalog } from "../../i18n/catalog";
import { P6B_AIRPORT_TYPE_KEY, P6B_AVIATION_TEXT } from "../../i18n/catalogs/p6bAviation";
import {
  browseAirports, type AirportBrowseResponse, type AirportHit, type CountryFacet,
} from "../../api/aviation";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";

const TYPE_CODES = Object.keys(P6B_AIRPORT_TYPE_KEY);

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
  const t = useCatalog(P6B_AVIATION_TEXT, "p6bAviation");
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
        placeholder={t("air.searchPlaceholder")}
        aria-label={t("air.searchAria")}
        style={{ ...ctlStyle, width: "100%", padding: "6px 8px", marginBottom: 6 }}
      />

      <div style={{ display: "flex", gap: 6, marginBottom: 5 }}>
        <select
          value={type} onChange={(e) => setType(e.target.value)}
          aria-label={t("air.typeAria")} style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">{t("air.allTypes")}</option>
          {TYPE_CODES.map((v) => <option key={v} value={v}>{t(P6B_AIRPORT_TYPE_KEY[v])}</option>)}
        </select>
        <select
          value={country} onChange={(e) => setCountry(e.target.value)}
          aria-label={t("air.countryAria")} style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">{t("air.allCountries")}</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>{c.code} · {c.count.toLocaleString()}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
          <input type="checkbox" checked={sched} onChange={(e) => setSched(e.target.checked)} />
          {t("air.scheduledOnly")}
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
          <input type="checkbox" checked={iataOnly} onChange={(e) => setIataOnly(e.target.checked)} />
          {t("air.iataOnly")}
        </label>
        {filtered && (
          <button
            onClick={reset}
            style={{
              marginLeft: "auto", padding: "3px 8px", font: "inherit", fontSize: 10, cursor: "pointer",
              background: "transparent", color: "var(--text-3)", border: "1px solid var(--border-2)",
            }}
          >
            {t("air.reset")}
          </button>
        )}
      </div>

      {state === "error" && (
        <div style={{ fontSize: 11, color: "var(--critical)" }}>{t("air.error")}</div>
      )}
      {state === "loading" && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>
          {filtered ? t("air.filtering") : t("air.loading")}
        </div>
      )}
      {state === "ok" && airports.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>
          {t("air.empty")}
        </div>
      )}
      {state === "ok" && airports.length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>
          {t("air.summary", { total: total.toLocaleString(), shown: airports.length.toLocaleString() })}
          {sortMode === "relevance" ? t("air.sortRelevance") : t("air.sortPopularity")}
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
              {[
                a.city, a.country,
                P6B_AIRPORT_TYPE_KEY[a.type ?? ""] ? t(P6B_AIRPORT_TYPE_KEY[a.type ?? ""]) : a.type,
                a.nrwy ? t("air.runways", { n: a.nrwy }) : null,
                a.elev_ft != null ? t("air.elevation", { n: Math.round(a.elev_ft * 0.3048) }) : null,
              ].filter(Boolean).join(" · ")}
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
          {more ? t("air.moreLoading") : t("air.showMore", { n: (total - airports.length).toLocaleString() })}
        </button>
      )}
      {atCap && total > airports.length && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
          {t("air.cap", { n: CAP })}
        </div>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {note && <div style={{ marginBottom: 3 }}>{note}</div>}
        {t("air.footnote")}
      </div>
    </div>
  );
}
