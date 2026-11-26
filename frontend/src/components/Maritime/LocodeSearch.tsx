/**
 * UN/LOCODE 全球贸易地点代码检索（港口 / 机场 / 铁路场站 / 公路场站 / 内陆枢纽 /
 * 边境口岸 / 邮局 / 管道）——默认是普通区块，挂在海事页「港口」标签内、港口检索之后。
 *
 * 口径上必须说清三件事，否则结果会被误读：
 *   · 这份表里只有约 80% 的条目带坐标，机场类更低（约三分之一）；没有坐标的条目
 *     点不动也落不了图，界面逐行标出「无坐标」，绝不回退成 0,0。
 *   · 三个条件全空时后端直接返回空集合并带 `note`，前端连请求都不发，先给引导语。
 *   · 上游下载失败是「暂不可用」，与「没有匹配的代码」是两回事，不能混为一谈。
 *
 * 三语化：后端 name / code / country / note 属于数据，保留原文；
 * 数字用 Intl.NumberFormat 按语言分组；可见文案走 MARITIME_UI 目录。
 */

import { useEffect, useRef, useState } from "react";
import {
  searchLocode, type LocodeCoverage, type LocodeEntry, type LocodeFunctionFacet,
} from "../../api/locode";
import { useMapStore } from "../../store/mapStore";
import { useI18n } from "../../i18n/createI18n";
import { useCatalog } from "../../i18n/catalog";
import { MARITIME_UI, LOCODE_FN_KEY } from "../../i18n/catalogs/maritimeUi";

const PAGE = 50;

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

export default function LocodeSearch() {
  const { language } = useI18n();
  const t = useCatalog(MARITIME_UI, "maritime");
  const nf = new Intl.NumberFormat(language === "en" ? "en" : language === "ja" ? "ja-JP" : "zh-CN");

  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [fn, setFn] = useState("");
  const [country, setCountry] = useState("");

  const [entries, setEntries] = useState<LocodeEntry[]>([]);
  const [functions, setFunctions] = useState<LocodeFunctionFacet[]>([]);
  const [coverage, setCoverage] = useState<LocodeCoverage | null>(null);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<"local" | "upstream" | "">("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [more, setMore] = useState(false);
  // 条件每次变化自增；「显示更多」回来时若序号已变就丢弃，避免把旧条件的结果接上去
  const seq = useRef(0);

  // 250ms 去抖：连续敲键只发最后一次
  useEffect(() => {
    const timer = setTimeout(() => setQ(qInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [qInput]);

  const active = Boolean(q || fn || country);

  useEffect(() => {
    if (!active) {
      // 三条件全空：不发请求，回到引导态
      seq.current++;
      setState("idle");
      setEntries([]);
      setTotal(0);
      setNote("");
      return;
    }
    const mine = ++seq.current;
    const ctl = new AbortController();
    setState("loading");
    searchLocode({ q, function: fn, country, limit: PAGE, offset: 0 }, ctl.signal)
      .then((r) => {
        if (mine !== seq.current) return;
        setEntries(r.entries);
        setFunctions(r.functions);
        setCoverage(r.coverage);
        setTotal(r.total);
        setSource(r.source);
        setNote(r.note ?? "");
        setState("ok");
      })
      .catch((e: any) => {
        if (mine === seq.current && e?.code !== "ERR_CANCELED") setState("error");
      });
    return () => ctl.abort();
  }, [active, q, fn, country]);

  // 后端 facet.label 优先，缺 facet 时用三语兜底表；未知键回退 id。
  const labelOf = (id: string) => {
    const label = functions.find((f) => f.id === id)?.label;
    if (label) return label;
    const key = LOCODE_FN_KEY[id];
    return key ? t(key) : id;
  };

  const loadMore = () => {
    const mine = seq.current;
    setMore(true);
    searchLocode({ q, function: fn, country, limit: PAGE, offset: entries.length })
      .then((r) => { if (mine === seq.current) setEntries((prev) => [...prev, ...r.entries]); })
      .catch(() => { /* 失败就停在当前这页，不谎报已加载 */ })
      .finally(() => { if (mine === seq.current) setMore(false); });
  };

  const canMore = state === "ok" && entries.length > 0 && entries.length < total;
  const totalCoord = coverage ? coverage.with_coords + coverage.without_coords : 0;
  const coverageText = coverage && totalCoord > 0
    ? t("coverageText", {
        // zh 用「成」（0-10），en/ja 用百分比
        tenths: Math.round((coverage.with_coords / totalCoord) * 10),
        percent: Math.round((coverage.with_coords / totalCoord) * 100),
        withCoords: nf.format(coverage.with_coords),
        total: nf.format(totalCoord),
      })
    : "";

  return (
    <div style={{ fontSize: 12, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
      <div className="section-label" style={{ marginBottom: 6 }}>{t("locodeTitle")}</div>

      <input
        value={qInput} onChange={(e) => setQInput(e.target.value)}
        placeholder={t("locodePlaceholder")}
        aria-label={t("locodeKeywordAria")}
        style={{ ...ctlStyle, width: "100%", padding: "6px 8px", marginBottom: 6 }}
      />

      <div style={{ display: "flex", gap: 6, marginBottom: 5 }}>
        <select
          value={fn} onChange={(e) => setFn(e.target.value)}
          aria-label={t("functionAria")} style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">{t("allFunctions")}</option>
          {functions.map((f) => (
            <option key={f.id} value={f.id}>{labelOf(f.id)} ({nf.format(f.count)})</option>
          ))}
        </select>
        <input
          value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())}
          maxLength={2} placeholder={t("countryPlaceholder")} aria-label={t("countryAria")}
          style={{ ...ctlStyle, width: 84, flexShrink: 0 }}
        />
      </div>

      {state === "idle" && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>
          {t("idleGuide")}
        </div>
      )}
      {state === "error" && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
          {t("locodeUnavailable")}
        </div>
      )}
      {state === "loading" && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("searching")}</div>
      )}

      {state === "ok" && entries.length === 0 && (
        note
          ? <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7 }}>{note}</div>
          : <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>{t("noMatchingCodes")}</div>
      )}

      {state === "ok" && entries.length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>
          {t("resultCount", { total: nf.format(total), shown: nf.format(entries.length) })}
        </div>
      )}

      {entries.map((e) => {
        const locatable = e.lat !== null && e.lon !== null;
        return (
          <button
            key={e.code} type="button" disabled={!locatable}
            onClick={locatable ? () => useMapStore.getState().flyTo(e.lat as number, e.lon as number, 7) : undefined}
            title={locatable ? t("locateOnMap") : t("noCoordsFromUpstream")}
            style={{
              display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
              padding: "6px 2px", font: "inherit", fontSize: 11,
              background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
              cursor: locatable ? "pointer" : "default",
            }}
          >
            <span style={{ width: 52, flexShrink: 0, fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--accent-hi)" }}>{e.code}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {e.name || e.name_ascii || e.location}
              </span>
              <span style={{ display: "block", fontSize: 9, color: "var(--text-3)" }}>
                {e.functions.length ? e.functions.map(labelOf).join(" · ") : t("functionUnknown")}
                {e.iata ? ` · IATA ${e.iata}` : ""}
              </span>
            </span>
            <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-2)" }}>{e.country}</span>
            {!locatable && <span style={{ flexShrink: 0, fontSize: 9, color: "var(--text-3)" }}>{t("noCoords")}</span>}
          </button>
        );
      })}

      {canMore && (
        <button
          onClick={loadMore} disabled={more}
          style={{
            marginTop: 6, width: "100%", padding: "6px 4px", font: "inherit", fontSize: 10.5,
            cursor: more ? "default" : "pointer", background: "transparent",
            color: "var(--text-2)", border: "1px solid var(--border-2)",
          }}
        >
          {more ? t("loadingMore") : t("loadMore", { n: nf.format(total - entries.length) })}
        </button>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {coverageText && <div style={{ marginBottom: 3 }}>{coverageText}</div>}
        {note && state === "ok" && entries.length > 0 && <div style={{ marginBottom: 3 }}>{note}</div>}
        {source === "local" && <div>{t("sourceLocal")}</div>}
        {source === "upstream" && <div>{t("sourceUpstream")}</div>}
      </div>
    </div>
  );
}
