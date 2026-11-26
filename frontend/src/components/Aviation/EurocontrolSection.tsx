/**
 * EUROCONTROL 欧洲机场每日运行量（航空页「通行量」标签内、全球通行量之后）。
 *
 * 口径上必须说清两件事，否则读数会被误读：
 *   · IFR 起降量只有部分机场提供（实测 2026 年 95 / 377 座），其余机场上游只有总量；
 *     `ifr_total === null` 是「没有该口径」，不是 0，界面显示「—」。
 *   · IFR 与总量**不是同一计量口径、不构成子集关系**：实测有部分行 IFR 反而大于总量。
 *     因此这里绝不计算 `ifr_total / total` 这样的占比、百分比或差额，只原样展示两段说明。
 */

import { useEffect, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_AVIATION_TEXT } from "../../i18n/catalogs/p6bAviation";
import {
  fetchEurocontrolTraffic, fetchEurocontrolYears,
  type EurocontrolDaily, type EurocontrolTraffic, type EurocontrolYears,
} from "../../api/eurocontrol";

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)" };

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ flex: 1, padding: "7px 6px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ ...mono, color: "var(--text-1)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
    </div>
  );
}

/** 每日航班量迷你折线图（内联 SVG，不引图表库）；样本不足两条不画。 */
function DailyChart({ daily, label }: { daily: EurocontrolDaily[]; label: string }) {
  if (daily.length < 2) return null;
  const W = 280, H = 48;
  const vals = daily.map((d) => d.total);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(1, hi - lo);
  const pts = daily
    .map((d, i) => `${(i / (daily.length - 1)) * W},${H - 3 - ((d.total - lo) / span) * (H - 6)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={pts} fill="none" stroke="var(--accent-hi)" strokeWidth={1.4} />
    </svg>
  );
}

const right: React.CSSProperties = { textAlign: "right" };
const cell: React.CSSProperties = { padding: "4px 5px", borderTop: "1px solid var(--border-2)" };

export default function EurocontrolSection() {
  const t = useCatalog(P6B_AVIATION_TEXT, "p6bAviation");
  const [years, setYears] = useState<EurocontrolYears | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [data, setData] = useState<EurocontrolTraffic | null>(null);
  const [yearsError, setYearsError] = useState(false);
  const [trafficError, setTrafficError] = useState(false);

  // 首屏取年份列表；默认选最新一年（years[0]）
  useEffect(() => {
    const ctl = new AbortController();
    fetchEurocontrolYears(ctl.signal)
      .then((y) => { setYears(y); setYear(y.years[0] ?? null); setYearsError(false); })
      .catch((e: any) => { if (e?.code !== "ERR_CANCELED") setYearsError(true); });
    return () => ctl.abort();
  }, []);

  // 年份 / 日期区间变更后重新取数
  useEffect(() => {
    if (year == null) return;
    const ctl = new AbortController();
    setTrafficError(false);
    setData(null);
    fetchEurocontrolTraffic({ year, start, end, top: 20 }, ctl.signal)
      .then((d) => { setData(d); })
      .catch((e: any) => { if (e?.code !== "ERR_CANCELED") setTrafficError(true); });
    return () => ctl.abort();
  }, [year, start, end]);

  const localSet = new Set(years?.local_years ?? []);
  const failed = trafficError || Boolean(data?.error);

  return (
    <div style={{ fontSize: 12, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
      <div className="section-label" style={{ marginBottom: 6 }}>{t("ec.title")}</div>

      {yearsError && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
          {t("ec.yearsError")}
        </div>
      )}

      {!yearsError && !years && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("ec.loadingYears")}</div>
      )}

      {years && (
        <>
          <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
            <select
              value={year ?? ""} onChange={(e) => setYear(Number(e.target.value))}
              aria-label={t("ec.yearAria")} style={{ ...ctlStyle, flex: 1, minWidth: 120 }}
            >
              {years.years.map((y) => (
                <option key={y} value={y}>{localSet.has(y) ? t("ec.localYear", { y }) : `${y}`}</option>
              ))}
            </select>
            <input
              type="date" value={start} onChange={(e) => setStart(e.target.value)}
              aria-label={t("ec.startAria")} style={ctlStyle}
            />
            <input
              type="date" value={end} onChange={(e) => setEnd(e.target.value)}
              aria-label={t("ec.endAria")} style={ctlStyle}
            />
          </div>

          {failed && (
            <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
              {t("ec.failed", { year: year ?? "" })}
            </div>
          )}

          {!failed && !data && (
            <div style={{ fontSize: 10, color: "var(--text-3)" }}>
              {t("ec.loadingData", { year: year ?? "" })}
            </div>
          )}

          {!failed && data && (
            <>
              <div style={{ display: "flex", border: "1px solid var(--border-2)", marginBottom: 4 }}>
                <Kpi value={data.totals.total.toLocaleString()} label={t("ec.kpiTotal")} />
                <Kpi value={data.days.toLocaleString()} label={t("ec.kpiDays")} />
                <Kpi value={data.airports_total.toLocaleString()} label={t("ec.kpiAirports")} />
                <Kpi value={data.airports_with_ifr.toLocaleString()} label={t("ec.kpiIfr")} />
              </div>

              <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 6 }}>
                <div>{data.ifr_note}</div>
                {data.ifr_basis_note && <div style={{ marginTop: 2 }}>{data.ifr_basis_note}</div>}
              </div>

              <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
                {data.range ? t("ec.dailyRange", { start: data.range.start, end: data.range.end }) : t("ec.daily")}
               </div>
               <DailyChart daily={data.daily} label={t("ec.chartAria")} />
               {data.daily.length < 2 && (
                 <div style={{ fontSize: 9, color: "var(--text-3)" }}>{t("ec.fewSamples")}</div>
               )}

               <div className="section-label" style={{ marginTop: 10, marginBottom: 4 }}>{t("ec.ranking", { n: data.airports.length })}</div>
              <div style={{ border: "1px solid var(--border-2)", overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                  <thead>
                    <tr style={{ color: "var(--text-3)", fontSize: 9 }}>
                      <th style={{ textAlign: "left", padding: "4px 5px", fontWeight: 500 }}>ICAO</th>
                      <th style={{ textAlign: "left", padding: "4px 5px", fontWeight: 500 }}>{t("ec.thAirport")}</th>
                      <th style={{ textAlign: "left", padding: "4px 5px", fontWeight: 500 }}>{t("ec.thCountry")}</th>
                      <th style={{ ...right, padding: "4px 5px", fontWeight: 500 }}>{t("ec.thDep")}</th>
                      <th style={{ ...right, padding: "4px 5px", fontWeight: 500 }}>{t("ec.thArr")}</th>
                      <th style={{ ...right, padding: "4px 5px", fontWeight: 500 }}>{t("ec.thTotal")}</th>
                      <th style={{ ...right, padding: "4px 5px", fontWeight: 500 }}>IFR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.airports.map((a) => (
                      <tr key={a.icao}>
                        <td style={{ ...cell, ...mono, color: "var(--accent-hi)" }}>{a.icao}</td>
                        <td
                          style={{ ...cell, color: "var(--text-1)", maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                          title={a.airport}
                        >{a.airport}</td>
                        <td style={{ ...cell, color: "var(--text-3)" }}>{a.state}</td>
                        <td style={{ ...cell, ...right, ...mono }}>{a.dep.toLocaleString()}</td>
                        <td style={{ ...cell, ...right, ...mono }}>{a.arr.toLocaleString()}</td>
                        <td style={{ ...cell, ...right, ...mono, color: "var(--text-1)", fontWeight: 600 }}>{a.total.toLocaleString()}</td>
                        {a.ifr_total === null ? (
                          <td style={{ ...cell, ...right, color: "var(--text-3)" }} title={t("ec.noIfr")}>—</td>
                        ) : (
                          <td style={{ ...cell, ...right, ...mono }}>{a.ifr_total.toLocaleString()}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
                {data.attribution}{t("ec.attribution")}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
