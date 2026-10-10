/**
 * 「能源」面板 · 全球能源结构（年度）。
 *
 * 三个数据源并列，**必须分开标注来源与口径**，不可混为一谈：
 *   · EIA 国际能源统计（`/power/world/*`）：某国五类一次能源构成 + 一次能源总量。
 *     五类构成单位为 quadrillion Btu、总量单位为 MTOE，口径不同，**原样显示后端 note**。
 *   · OWID 全球能源（`/power/world/owid/*`，免密钥）：逐年一次能源消费与可再生占比 +
 *     跨国对比；该年无值即 `null`，显示 `—` 而**不是 0**。
 *   · World Bank（`/power/world/wb`，免密钥）：可再生发电占比 / 人均能源使用 /
 *     可再生占最终能源消费，三个指标小切换。
 */

import { useEffect, useState, type ReactNode } from "react";
import {
  fetchOwidCompare, fetchOwidCountries, fetchOwidSeries, fetchWorldBankEnergy,
  fetchWorldCountries, fetchWorldEnergy,
  type OwidCompareResponse, type OwidCountry, type OwidSeriesResponse, type OwidYearRow,
  type WorldBankResponse, type WorldCountry, type WorldEnergyResponse,
} from "../../api/powerEnergy";

const COMPARE_ISOS = ["CHN", "USA", "IND"];
const WB_COUNTRIES = ["CHN", "USA", "IND", "DEU", "JPN"];
const WB_INDICATORS = [
  { id: "EG.ELC.RNEW.ZS", label: "可再生发电占比" },
  { id: "EG.USE.PCAP.KG.OE", label: "人均能源使用" },
  { id: "EG.FEC.RNEW.ZS", label: "可再生占最终能源消费" },
] as const;

// 可再生的五种燃料（OWID 每燃料的 share_energy 之和即该国一次能源里的可再生占比）
const RENEWABLE_FUELS = ["hydro", "wind", "solar", "biofuel", "other_renewables"];

export default function WorldEnergySection() {
  return (
    <Section title="全球能源结构（年度）" note="EIA · OWID · World Bank">
      <SourceHeading text="EIA 国际能源统计 · 需 EIA 密钥 · 年度" />
      <EiaInternational />
      <SourceHeading text="OWID 全球能源 · 免密钥 · 年度 · CC BY 4.0" />
      <OwidGlobal />
      <SourceHeading text="World Bank 可补充指标 · 免密钥" />
      <WorldBankBlock />
      <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border-2)" }}>
        来源与许可：EIA 国际能源统计（美国联邦政府公开统计）· Our World in Data 全球能源（CC BY 4.0）· World Bank Open Data。
        三者为不同口径的独立统计，年度与单位各不相同，请勿跨来源直接相减或换算。
      </div>
    </Section>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)" }}>{title}</span>
        {note && <span style={{ fontSize: 9, color: "var(--text-3)" }}>{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 10, lineHeight: 1.6, color: "var(--text-3)",
      borderLeft: "2px solid var(--border-2)", paddingLeft: 6, margin: "5px 0",
    }}>
      {text}
    </div>
  );
}

function SourceHeading({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 9.5, fontWeight: 700, color: "var(--text-2)", margin: "10px 0 4px",
      paddingBottom: 2, borderBottom: "1px solid var(--border-2)",
    }}>
      {text}
    </div>
  );
}

function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString("zh-CN")
    : v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

function Sparkline({ values, height = 36 }: { values: number[]; height?: number }) {
  const pts = values.filter((v) => Number.isFinite(v));
  if (pts.length < 2) {
    return <div style={{ fontSize: 9, color: "var(--text-3)", padding: "4px 0" }}>序列不足两点，无法绘制趋势</div>;
  }
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const width = 160;
  const step = width / (pts.length - 1);
  const points = pts
    .map((v, i) => `${(i * step).toFixed(2)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(2)}`)
    .join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="趋势"
      style={{ display: "block", maxWidth: "100%" }}>
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth={1.4} />
    </svg>
  );
}

/** 某年一次能源里可再生燃料占比之和；任一项缺值都按缺失处理，不拿 0 顶替。 */
function renewableShare(row: OwidYearRow): number | null {
  if (!row.mix) return null;
  let sum = 0;
  let any = false;
  for (const fuel of RENEWABLE_FUELS) {
    const v = row.mix[fuel]?.share_energy;
    if (v !== null && v !== undefined) { sum += v; any = true; }
  }
  return any ? sum : null;
}

// ── EIA 国际能源统计 ─────────────────────────────────────────────────────────
function EiaInternational() {
  const [countries, setCountries] = useState<WorldCountry[]>([]);
  const [country, setCountry] = useState("CHN");
  const [activity, setActivity] = useState<"1" | "2">("1");
  const [data, setData] = useState<WorldEnergyResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    fetchWorldCountries()
      .then((d) => {
        if (!live) return;
        const list = d.countries ?? [];
        setCountries(list);
        setCountry((cur) => (list.some((c) => c.id === cur) ? cur : (list[0]?.id ?? cur)));
      })
      .catch(() => { /* 下拉保持空态，正文仍可显示失败说明 */ });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    fetchWorldEnergy({ country, activity })
      .then((d) => { if (live) { setData(d); setLoading(false); } })
      .catch(() => { if (live) { setData({ enabled: false, note: "全球能源结构请求失败，请稍后重试" }); setLoading(false); } });
    return () => { live = false; };
  }, [country, activity]);

  const mix = data?.mix ?? [];
  const maxShare = Math.max(1, ...mix.map((m) => m.share_pct ?? 0));
  const primary = data?.primary_energy;

  return (
    <div>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <select
          aria-label="EIA 国家"
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          style={{
            flex: 1, minWidth: 0, padding: "4px 6px", fontSize: 11,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}
        >
          {countries.length === 0 && <option value={country}>{country}</option>}
          {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div style={{ display: "flex", flexShrink: 0 }}>
          {([["1", "生产"], ["2", "消费"]] as const).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setActivity(val)}
              aria-pressed={activity === val}
              style={{
                padding: "4px 9px", font: "inherit", fontSize: 10, cursor: "pointer",
                background: activity === val ? "var(--accent-dim)" : "transparent",
                color: activity === val ? "var(--accent-hi)" : "var(--text-2)",
                border: "1px solid var(--border-2)",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading && !data && <Hint text="加载中…" />}
      {data?.enabled === false && <Hint text={data.note || "数据不可用"} />}
      {data?.enabled && data.error && <Hint text={`EIA 国际能源取数失败：${data.error}`} />}
      {data?.enabled && !data.error && !loading && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 4 }}>
            最近年份：<strong>{data.year ?? "—"}</strong>
            <span style={{ color: "var(--text-3)" }}> · {data.activity_name}</span>
          </div>
          {mix.map((m) => (
            <div key={m.fuel} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5, padding: "2px 0" }}>
              <span style={{ width: 84, flexShrink: 0, color: "var(--text-3)" }}>{m.label}</span>
              <div style={{ flex: 1, height: 6, background: "var(--border-2)", position: "relative", minWidth: 0 }}>
                <div style={{
                  position: "absolute", inset: 0,
                  width: `${m.share_pct === null ? 0 : Math.min(100, (m.share_pct / maxShare) * 100)}%`,
                  background: "var(--accent)",
                }} />
              </div>
              <span style={{ width: 118, textAlign: "right", color: "var(--text-2)" }}>
                {fmt(m.value)} <span style={{ color: "var(--text-3)" }}>{m.unit}</span>
                {m.share_pct !== null && <span style={{ color: "var(--text-3)" }}> ({m.share_pct.toFixed(1)}%)</span>}
              </span>
            </div>
          ))}
          {data.note && <Hint text={data.note} />}
          <div style={{ fontSize: 9.5, color: "var(--text-3)", margin: "8px 0 3px" }}>
            一次能源总量序列（{primary?.unit ?? "MTOE"}）
          </div>
          <Sparkline values={(primary?.series ?? []).map((s) => s.value)} />
        </>
      )}
    </div>
  );
}

// ── OWID 全球能源 ────────────────────────────────────────────────────────────
function OwidGlobal() {
  const [countries, setCountries] = useState<OwidCountry[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [iso, setIso] = useState("CHN");
  const [series, setSeries] = useState<OwidSeriesResponse | null>(null);
  const [compare, setCompare] = useState<OwidCompareResponse | null>(null);
  const [year, setYear] = useState(2022);

  useEffect(() => {
    let live = true;
    fetchOwidCountries()
      .then((d) => {
        if (!live) return;
        const list = d.countries ?? [];
        setCountries(list);
        if (d.error) setListError(d.error);
        setIso((cur) => (list.some((c) => c.iso === cur) ? cur : (list[0]?.iso ?? cur)));
      })
      .catch(() => { if (live) setListError("OWID 上游/本地数据不可用"); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    fetchOwidSeries({ iso })
      .then((d) => { if (live) setSeries(d); })
      .catch(() => { if (live) setSeries({ found: false, iso, error: "OWID 序列请求失败，请稍后重试" }); });
    return () => { live = false; };
  }, [iso]);

  useEffect(() => {
    let live = true;
    fetchOwidCompare({ isos: COMPARE_ISOS, year })
      .then((d) => { if (live) setCompare(d); })
      .catch(() => { if (live) setCompare({ found: false, metric: "primary_energy", year, values: [], error: "OWID 对比请求失败，请稍后重试" }); });
    return () => { live = false; };
  }, [year]);

  const years = series?.years ?? [];
  const recent = years.slice(-10);

  return (
    <div>
      {listError && <Hint text={`OWID 国家清单不可用：${listError}`} />}
      <select
        aria-label="OWID 国家"
        value={iso}
        onChange={(e) => setIso(e.target.value)}
        style={{
          width: "100%", boxSizing: "border-box", padding: "4px 6px", marginBottom: 6, fontSize: 11,
          background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
        }}
      >
        {countries.length === 0 && <option value={iso}>{iso}</option>}
        {countries.map((c) => <option key={c.iso} value={c.iso}>{c.country}</option>)}
      </select>

      {series === null && <Hint text="加载中…" />}
      {series?.error && <Hint text={series.error} />}
      {series && !series.error && !series.found && <Hint text="该 ISO 在 OWID 数据集中无记录。" />}
      {series?.found && !series.error && (
        <>
          <div style={{ display: "flex", fontSize: 9, color: "var(--text-3)", padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
            <span style={{ width: 42 }}>年份</span>
            <span style={{ flex: 1, textAlign: "right" }}>一次能源消费 (TWh)</span>
            <span style={{ width: 76, textAlign: "right" }}>可再生占比</span>
          </div>
          {recent.length === 0 && <Hint text="该区间内暂无逐年记录。" />}
          {recent.map((row) => {
            const share = renewableShare(row);
            return (
              <div key={row.year} style={{ display: "flex", fontSize: 9.5, color: "var(--text-2)", padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
                <span style={{ width: 42, color: "var(--text-3)" }}>{row.year}</span>
                <span style={{ flex: 1, textAlign: "right" }}>{fmt(row.primary_energy)}</span>
                <span style={{ width: 76, textAlign: "right" }}>{share === null ? "—" : `${share.toFixed(1)}%`}</span>
              </div>
            );
          })}
        </>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 0 4px" }}>
        <span style={{ fontSize: 9.5, color: "var(--text-3)" }}>跨国对比</span>
        <input
          type="number"
          aria-label="对比年份"
          value={year}
          onChange={(e) => setYear(parseInt(e.target.value, 10) || 0)}
          style={{
            width: 64, padding: "2px 5px", fontSize: 10,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}
        />
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{COMPARE_ISOS.join(" / ")}</span>
      </div>
      {compare === null && <Hint text="加载中…" />}
      {compare?.error && <Hint text={compare.error} />}
      {compare && !compare.error && compare.values.length === 0 && <Hint text="该年份无对比记录。" />}
      {compare && !compare.error && compare.values.map((v) => (
        <div key={v.iso} style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
          <span style={{ color: "var(--text-2)" }}>{v.iso} {v.country ?? ""}</span>
          {/* 该年确实没有数据时给 —，绝不显示 0 */}
          <span style={{ color: "var(--text-1)" }}>{v.value === null ? "—" : fmt(v.value)}</span>
        </div>
      ))}
      {compare && !compare.error && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>该年无值的国家显示 —（不回退到相邻年份）。</div>}
    </div>
  );
}

// ── World Bank 可补充指标 ────────────────────────────────────────────────────
function WorldBankBlock() {
  const [indicator, setIndicator] = useState<string>(WB_INDICATORS[0].id);
  const [data, setData] = useState<WorldBankResponse | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    fetchWorldBankEnergy({ countries: WB_COUNTRIES, indicator })
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ values: [], note: "World Bank 请求失败，请稍后重试" }); });
    return () => { live = false; };
  }, [indicator]);

  const values = data?.values ?? [];

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
        {WB_INDICATORS.map((ind) => (
          <button
            key={ind.id}
            onClick={() => setIndicator(ind.id)}
            aria-pressed={indicator === ind.id}
            style={{
              padding: "3px 7px", font: "inherit", fontSize: 9.5, cursor: "pointer",
              background: indicator === ind.id ? "var(--accent-dim)" : "transparent",
              color: indicator === ind.id ? "var(--accent-hi)" : "var(--text-3)",
              border: "1px solid var(--border-2)",
            }}
          >
            {ind.label}
          </button>
        ))}
      </div>
      {data === null && <Hint text="加载中…" />}
      {data?.note && values.length === 0 && <Hint text={data.note} />}
      {data && !data.note && values.length === 0 && <Hint text="该指标暂无可用记录。" />}
      {values.length > 0 && (
        <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            {data?.indicator?.name ?? indicator}（单位：{data?.indicator?.unit ?? "—"}，各行为最近可得年份）
          </div>
          {values.map((v) => (
            <div key={`${v.iso}-${v.year}`} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
              <span>{v.country || v.iso} <span style={{ color: "var(--text-3)" }}>{v.year}</span></span>
              <span style={{ color: "var(--text-1)" }}>{fmt(v.value)} <span style={{ color: "var(--text-3)" }}>{v.unit}</span></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
