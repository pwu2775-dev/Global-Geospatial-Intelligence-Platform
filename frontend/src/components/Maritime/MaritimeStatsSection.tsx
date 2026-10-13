/**
 * 欧洲港口统计与班轮连通性——海事页「统计」标签。
 *
 * 两块并列、口径独立，各自标题 + 署名，**不混口径**：
 *   a) Eurostat 海运货物（mar_go_aa，千吨，年度）：官方发布滞后，note 里写清；
 *   b) UNCTAD 班轮航运连通性指数（US.LSCI 经济体 / US.PLSCI 港口，季度）：全系列以
 *      **2023 Q1 = 100** 为基准，界面必须明确标出。
 *
 * 底线：`values` 里的 `null` 是「该年度/季度上游没有值」，不是 0，界面显示 `—`、折线跳过
 * 不连线；失败是「暂不可用」，绝不渲染成 0。
 */

import { useEffect, useState } from "react";
import TransportSourceExtensions from "../common/TransportSourceExtensions";
import {
  fetchEurostatMaritime, fetchUnctadLsci, fetchUnctadPlsci,
  type EurostatMaritimeResponse, type UnctadResponse,
} from "../../api/eurostatUnctad";

const DIRECTIONS: readonly [string, string][] = [["TOTAL", "合计"], ["IN", "进港"], ["OUT", "出港"]];
const QUICK = ["DE", "NL", "BE", "ES", "IT"] as const;

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const blockTitle: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: "var(--text-1)", marginBottom: 6 };

function fmtInt(v: number | null): string {
  return v === null ? "—" : v.toLocaleString(undefined, { maximumFractionDigits: 0 });
}
function fmtIdx(v: number | null): string {
  return v === null ? "—" : v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 迷你折线图（内联 SVG，不引图表库）；`null` 的点跳过、不跨缺口连线。 */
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

/** (a) Eurostat 海运货物吞吐。 */
function EurostatMaritimeBlock() {
  const [country, setCountry] = useState("DE");
  const [direct, setDirect] = useState("TOTAL");
  const [data, setData] = useState<EurostatMaritimeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    setError(false);
    setData(null);
    fetchEurostatMaritime({ country: country.trim() || undefined, direct }, ctl.signal)
      .then((d) => { setData(d); setLoading(false); })
      .catch((e: any) => { if (e?.code !== "ERR_CANCELED") { setError(true); setLoading(false); } });
    return () => ctl.abort();
  }, [country, direct]);

  const failed = error || Boolean(data?.error);
  const times = data?.time ?? [];
  const vals = data?.values ?? [];
  let last = -1;
  for (let i = vals.length - 1; i >= 0; i--) { if (vals[i] !== null) { last = i; break; } }

  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={blockTitle}>Eurostat 海运货物吞吐</div>

      <input
        value={country} onChange={(e) => setCountry(e.target.value)}
        placeholder="国家 / 港口代码，如 DE、BE_0BE001" aria-label="海运国家或港口代码"
        style={{ ...ctlStyle, width: "100%", padding: "6px 8px", marginBottom: 5 }}
      />
      <div style={{ display: "flex", gap: 4, marginBottom: 5, flexWrap: "wrap" }}>
        {QUICK.map((c) => (
          <button
            key={c} type="button" onClick={() => setCountry(c)}
            aria-pressed={country === c}
            style={{
              ...ctlStyle, cursor: "pointer",
              color: country === c ? "var(--text-1)" : "var(--text-3)",
              borderColor: country === c ? "var(--accent-hi)" : "var(--border-2)",
            }}
          >{c}</button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        {DIRECTIONS.map(([d, label]) => (
          <button
            key={d} type="button" onClick={() => setDirect(d)}
            aria-pressed={direct === d}
            style={{
              ...ctlStyle, cursor: "pointer", flex: 1,
              color: direct === d ? "var(--text-1)" : "var(--text-3)",
              borderColor: direct === d ? "var(--accent-hi)" : "var(--border-2)",
            }}
          >{label}</button>
        ))}
      </div>

      {failed && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
          Eurostat 海运数据暂不可用：可能是上游接口失败或网络受限；这不表示吞吐为 0。
        </div>
      )}
      {!failed && loading && !data && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>加载 Eurostat 海运数据…</div>
      )}

      {!failed && data && (
        <>
          {last >= 0 ? (
            <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 }}>
              <span style={{ ...mono, fontSize: 15, fontWeight: 700, color: "var(--text-1)" }}>{fmtInt(vals[last])}</span>
              <span style={{ fontSize: 10, color: "var(--text-3)" }}>{data.unit_label} · {times[last]} 年</span>
            </div>
          ) : (
            <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
              上游暂无可展示的年度值（缺失年份不会以 0 显示）。
            </div>
          )}
          <TrendChart values={vals} label="海运年度趋势" />
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>{data.note}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>{data.attribution}</div>
        </>
      )}
    </div>
  );
}

/** (b) UNCTAD 班轮航运连通性指数（LSCI 经济体 / PLSCI 港口）。 */
function UnctadBlock() {
  const [entity, setEntity] = useState<"lsci" | "plsci">("lsci");
  const [codes, setCodes] = useState<{ lsci: string; plsci: string }>({ lsci: "008", plsci: "AEAJM" });
  const [data, setData] = useState<UnctadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const code = entity === "lsci" ? codes.lsci : codes.plsci;

  useEffect(() => {
    const ctl = new AbortController();
    const trimmed = code.trim();
    if (!trimmed) {
      setData(null); setError(false); setLoading(false);
      return () => ctl.abort();
    }
    setLoading(true);
    setError(false);
    setData(null);
    const req = entity === "lsci"
      ? fetchUnctadLsci({ country: trimmed }, ctl.signal)
      : fetchUnctadPlsci({ port: trimmed }, ctl.signal);
    req.then((d) => { setData(d); setLoading(false); })
      .catch((e: any) => { if (e?.code !== "ERR_CANCELED") { setError(true); setLoading(false); } });
    return () => ctl.abort();
  }, [entity, code]);

  const failed = error || Boolean(data?.error);
  const series = data?.series?.[0];
  const times = series?.time ?? [];
  const vals = series?.values ?? [];
  const recent = times
    .map((t, i) => ({ t, v: vals[i] ?? null }))
    .slice(Math.max(0, times.length - 4));

  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={blockTitle}>UNCTAD 班轮航运连通性指数</div>

      <div style={{ display: "flex", gap: 4, marginBottom: 5 }}>
        {([["lsci", "国家 LSCI"], ["plsci", "港口 PLSCI"]] as const).map(([e, label]) => (
          <button
            key={e} type="button" onClick={() => setEntity(e)}
            aria-pressed={entity === e}
            style={{
              ...ctlStyle, cursor: "pointer", flex: 1,
              color: entity === e ? "var(--text-1)" : "var(--text-3)",
              borderColor: entity === e ? "var(--accent-hi)" : "var(--border-2)",
            }}
          >{label}</button>
        ))}
      </div>

      <input
        value={code} onChange={(ev) => setCodes((c) => ({ ...c, [entity]: ev.target.value }))}
        placeholder={entity === "lsci" ? "UN M49 数字码，如 008（阿尔巴尼亚）" : "UNCTAD 港码，如 AEAJM（阿联酋 阿治曼）"}
        aria-label="实体代码"
        style={{ ...ctlStyle, width: "100%", padding: "6px 8px", marginBottom: 6 }}
      />

      <div style={{ fontSize: 9, color: "var(--text-2)", marginBottom: 5 }}>
        基准：2023 Q1 = 100（官方口径，全系列按此缩放）
      </div>

      {failed && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
          UNCTAD 连通性指数暂不可用：可能是上游接口失败或网络受限；这不表示指数为 0。
        </div>
      )}
      {!failed && !code.trim() && (
        <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7 }}>请输入实体代码开始查询。</div>
      )}
      {!failed && loading && !data && code.trim() && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>加载连通性指数…</div>
      )}

      {!failed && data && !series && (
        <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>上游暂无该实体的指数序列。</div>
      )}

      {!failed && data && series && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-1)", marginBottom: 4 }}>
            {series.label ? `${series.label}（${series.code}）` : series.code}
          </div>
          <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
            {recent.map(({ t, v }) => (
              <div key={t} style={{ flex: 1, border: "1px solid var(--border-2)", padding: "4px 3px", textAlign: "center", minWidth: 0 }}>
                <div style={{ ...mono, fontSize: 12, fontWeight: 700, color: "var(--text-1)" }}>{fmtIdx(v)}</div>
                <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 2 }}>{t}</div>
              </div>
            ))}
          </div>
          <TrendChart values={vals} label="连通性季度趋势" />
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>{data.unit_label}；{data.note}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>{data.attribution}</div>
        </>
      )}
    </div>
  );
}

export default function MaritimeStatsSection() {
  return (
    <div style={{ fontSize: 12 }}>
      <div className="section-label" style={{ marginBottom: 6 }}>欧洲港口统计与班轮连通性</div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <EurostatMaritimeBlock />
        <UnctadBlock />
      </div>
      <TransportSourceExtensions mode="port" />
      <TransportSourceExtensions mode="unctad" />
    </div>
  );
}
