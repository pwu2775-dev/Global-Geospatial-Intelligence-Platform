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
import { fetchEurostatAviation, type EurostatAviationResponse } from "../../api/eurostatUnctad";

/** 常用欧洲国家子集（ISO 码写死，避免再拉一份国家表）。 */
const COUNTRIES: readonly [string, string][] = [
  ["DE", "德国"], ["FR", "法国"], ["IT", "意大利"], ["ES", "西班牙"], ["NL", "荷兰"],
  ["BE", "比利时"], ["CH", "瑞士"], ["UK", "英国"], ["PL", "波兰"], ["AT", "奥地利"],
  ["PT", "葡萄牙"], ["IE", "爱尔兰"], ["SE", "瑞典"],
];

const KINDS: readonly [string, string][] = [["passengers", "旅客"], ["freight", "货运"]];

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)" };

/** 年度迷你折线图（内联 SVG，不引图表库）；`null` 的点跳过、不跨缺口连线。 */
function TrendChart({ values }: { values: (number | null)[] }) {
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
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label="航空年度趋势">
      {segs.map((pts, i) => (pts.includes(" ") ? (
        <polyline key={i} points={pts} fill="none" stroke="var(--accent-hi)" strokeWidth={1.4} />
      ) : null))}
    </svg>
  );
}

export default function EurostatAviationSection() {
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
  const kindLabel = KINDS.find(([k]) => k === kind)?.[1] ?? kind;

  const times = data?.time ?? [];
  const vals = data?.values ?? [];
  let last = -1;
  for (let i = vals.length - 1; i >= 0; i--) { if (vals[i] !== null) { last = i; break; } }
  const unitText = data?.unit_label ?? data?.unit ?? "";

  return (
    <div style={{ fontSize: 12, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
      <div className="section-label" style={{ marginBottom: 6 }}>欧盟航空统计（Eurostat）</div>

      {failed && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7, marginBottom: 6 }}>
          Eurostat 航空统计暂不可用：可能是上游接口失败或网络受限；这不表示没有旅客/货运。
        </div>
      )}

      {!failed && loading && !data && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 6 }}>加载 Eurostat 航空统计…</div>
      )}

      {!failed && data && (
        <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 6 }}>{data.note}</div>
      )}

      <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
        <select
          value={country} onChange={(e) => setCountry(e.target.value)}
          aria-label="国家" style={{ ...ctlStyle, flex: 1, minWidth: 120 }}
        >
          {COUNTRIES.map(([code, name]) => (
            <option key={code} value={code}>{name}（{code}）</option>
          ))}
        </select>
        <div style={{ display: "flex", gap: 4 }}>
          {KINDS.map(([k, label]) => (
            <button
              key={k} type="button" onClick={() => setKind(k)}
              aria-pressed={kind === k}
              style={{
                ...ctlStyle, cursor: "pointer",
                color: kind === k ? "var(--text-1)" : "var(--text-3)",
                borderColor: kind === k ? "var(--accent-hi)" : "var(--border-2)",
              }}
            >{label}</button>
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
              {unitText} · {times[last]} 年 · {kindLabel}
            </span>
          </div>
          <TrendChart values={vals} />
        </>
      )}

      {!failed && data && last < 0 && (
        <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
          上游暂无可展示的年度值（缺失的年份不会以 0 显示）。
        </div>
      )}

      {!failed && data && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
          {data.attribution}。Eurostat 发布存在滞后，并非实时。
        </div>
      )}
    </div>
  );
}
