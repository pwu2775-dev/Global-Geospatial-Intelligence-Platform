/**
 * 欧盟航空统计（Eurostat）——航空页「通行量」标签内、EUROCONTROL 之后。
 *
 * 数据源：Eurostat 官方航空客货量（avia_paoc 承运旅客 / avia_gooc 装机货物，按年平均口径）。
 *
 * 口径上必须说清两件事，否则读数会被误读：
 *   · **不是实时数据**：Eurostat 官方发布存在明确滞后，顶部原样展示后端 `note`。
 *   · **缺失就是缺失**：`values` 里的 `null` 是「当年没有该口径」，不是 0；折线跳过这些
 *     点、不连线，界面绝不把它们显示成 0 旅客/0 吨。失败是「暂不可用」，与「数量为 0」是两回事。
 */

import { useEffect, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_AVIATION_TEXT } from "../../i18n/catalogs/p6bAviation";
import { fetchEurostatAviation, type EurostatAviationResponse } from "../../api/eurostatUnctad";

/** 常用欧洲国家子集（ISO 码写死，避免再拉一份国家表）。 */
const COUNTRIES = ["DE", "FR", "IT", "ES", "NL", "BE", "CH", "UK", "PL", "AT", "PT", "IE", "SE"] as const;

const KINDS = ["passengers", "freight"] as const;

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)" };

/** 年度迷你折线图（内联 SVG，不引图表库）；`null` 的点跳过、不跨缺口连线。 */
function TrendChart({ values, label }: { values: (number | null)[]; label: string }) {
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length < 2) return null;
  const W = 280, H = 40;
  const lo = Math.min(...nums), hi = Math.max(...nums), span = Math.max(1, hi - lo);
  const n = values.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (v: number) => H - 2 - ((v - lo) / span) * (H - 4);
  const segs: string[] = [];
  let cur: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) { segs.push(cur.join(" ")); cur = []; }
    } else {
      cur.push(`${x(i)},${y(v)}`);
    }
  });
  if (cur.length) segs.push(cur.join(" "));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={label}>
      {segs.map((pts, i) => (pts.includes(" ") ? (
        <polyline key={i} points={pts} fill="none" stroke="var(--accent-hi)" strokeWidth={1.4} />
      ) : null))}
    </svg>
  );
}

export default function EurostatAviationSection() {
  const t = useCatalog(P6B_AVIATION_TEXT, "p6bAviation");
  const [country, setCountry] = useState("DE");
  const [kind, setKind] = useState("passengers");
  const [data, setData] = useState<EurostatAviationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    setError(false);
    setData(null);
    fetchEurostatAviation({ country, kind }, ctl.signal)
      .then((d) => { setData(d); setLoading(false); })
      .catch((e: any) => { if (e?.code !== "ERR_CANCELED") { setError(true); setLoading(false); } });
    return () => ctl.abort();
  }, [country, kind]);

  const failed = error || Boolean(data?.error);
  const kindLabel = t(`eu.kind.${kind}`);

  const times = data?.time ?? [];
  const vals = data?.values ?? [];
  let last = -1;
  for (let i = vals.length - 1; i >= 0; i--) { if (vals[i] !== null) { last = i; break; } }
  const unitText = data?.unit_label ?? data?.unit ?? "";

  return (
    <div style={{ fontSize: 12, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
      <div className="section-label" style={{ marginBottom: 6 }}>{t("eu.title")}</div>

      {failed && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7, marginBottom: 6 }}>
          {t("eu.failed")}
        </div>
      )}

      {!failed && loading && !data && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 6 }}>{t("eu.loading")}</div>
      )}

      {!failed && data && (
        <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 6 }}>{data.note}</div>
      )}

      <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
        <select
          value={country} onChange={(e) => setCountry(e.target.value)}
          aria-label={t("eu.countryAria")} style={{ ...ctlStyle, flex: 1, minWidth: 120 }}
        >
          {COUNTRIES.map((code) => (
            <option key={code} value={code}>{t("eu.option", { name: t(`eu.country.${code}`), code })}</option>
          ))}
        </select>
        <div style={{ display: "flex", gap: 4 }}>
          {KINDS.map((k) => (
            <button
              key={k} type="button" onClick={() => setKind(k)}
              aria-pressed={kind === k}
              style={{
                ...ctlStyle, cursor: "pointer",
                color: kind === k ? "var(--text-1)" : "var(--text-3)",
                borderColor: kind === k ? "var(--accent-hi)" : "var(--border-2)",
              }}
            >{t(`eu.kind.${k}`)}</button>
          ))}
        </div>
      </div>

      {!failed && data && last >= 0 && (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 }}>
            <span style={{ ...mono, fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>
              {vals[last]!.toLocaleString()}
            </span>
            <span style={{ fontSize: 10, color: "var(--text-3)" }}>
              {t("eu.valueLine", { unit: unitText, year: times[last], kind: kindLabel })}
            </span>
          </div>
          <TrendChart values={vals} label={t("eu.chartAria")} />
        </>
      )}

      {!failed && data && last < 0 && (
        <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
          {t("eu.empty")}
        </div>
      )}

      {!failed && data && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
          {data.attribution}{t("eu.attribution")}
        </div>
      )}
    </div>
  );
}
