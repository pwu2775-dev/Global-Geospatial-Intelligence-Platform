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
 *
 * 界面文案走 powerSectionsUi 三语目录（渲染期 useCatalog，模块顶层不做翻译调用），
 * 数字与百分号走 Intl（随语言分组/小数位）；后端的燃料名、口径说明、时段与单位
 * 一律按数据原样渲染，不翻译。
 */

import { useEffect, useState, type ReactNode } from "react";
import EnergyTrendChart from './EnergyTrendChart';
import { useLanguage, localeTag, type Language } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { WORLD_ENERGY_SECTION_UI } from "../../i18n/catalogs/powerSectionsUi";
import {
  fetchOwidCompare, fetchOwidCountries, fetchOwidSeries, fetchWorldBankEnergy,
  fetchWorldCountries, fetchWorldEnergy,
  type OwidCompareResponse, type OwidCountry, type OwidSeriesResponse, type OwidYearRow,
  type WorldBankResponse, type WorldCountry, type WorldEnergyResponse,
} from "../../api/powerEnergy";

/** 缺值占位：语言无关，绝不渲染成 0。 */
const DASH = "—";

const COMPARE_ISOS = ["CHN", "USA", "IND"];
const WB_COUNTRIES = ["CHN", "USA", "IND", "DEU", "JPN"];
/** 指标 id 是 API 参数（数据），标签走目录键，渲染期再取译文。 */
const WB_INDICATORS = [
  { id: "EG.ELC.RNEW.ZS", key: "wbIndicatorRenewableElectricity" },
  { id: "EG.USE.PCAP.KG.OE", key: "wbIndicatorEnergyPerCapita" },
  { id: "EG.FEC.RNEW.ZS", key: "wbIndicatorRenewablesFinalEnergy" },
] as const;

// 可再生的五种燃料（OWID 每燃料的 share_energy 之和即该国一次能源里的可再生占比）
const RENEWABLE_FUELS = ["hydro", "wind", "solar", "biofuel", "other_renewables"];

export default function WorldEnergySection() {
  const tx = useCatalog(WORLD_ENERGY_SECTION_UI, "worldEnergySection");
  return (
    <Section title={tx("sectionTitle")} note={tx("sectionNote")}>
      <SourceHeading text={tx("eiaSourceHeading")} />
      <EiaInternational />
      <SourceHeading text={tx("owidSourceHeading")} />
      <OwidGlobal />
      <SourceHeading text={tx("wbSourceHeading")} />
      <WorldBankBlock />
      <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border-2)" }}>
        {tx("licenseFootnote")}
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

/** 数值：千位分组与小数位随语言（Intl），缺值给 —。 */
function fmt(v: number | null | undefined, lang: Language, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH;
  return Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString(localeTag(lang))
    : v.toLocaleString(localeTag(lang), { maximumFractionDigits: digits });
}

const percentFormats = new Map<string, Intl.NumberFormat>();

/** 占比：后端给的是 0–100 的百分数，这里走 Intl 百分比格式（随语言）。 */
function fmtPercent(v: number, lang: Language): string {
  let f = percentFormats.get(lang);
  if (!f) {
    f = new Intl.NumberFormat(localeTag(lang), { style: "percent", maximumFractionDigits: 1 });
    percentFormats.set(lang, f);
  }
  return f.format(v / 100);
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
  const lang = useLanguage();
  const tx = useCatalog(WORLD_ENERGY_SECTION_UI, "worldEnergySection");
  const [countries, setCountries] = useState<WorldCountry[]>([]);
  const [country, setCountry] = useState("CHN");
  const [activity, setActivity] = useState<"1" | "2">("1");
  const [data, setData] = useState<WorldEnergyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requestFailed, setRequestFailed] = useState(false);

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
    setRequestFailed(false);
    fetchWorldEnergy({ country, activity })
      .then((d) => { if (live) { setData(d); setLoading(false); } })
      .catch(() => {
        if (!live) return;
        // 本地失败：note 留空，渲染期用目录文案，绝不编造数值
        setRequestFailed(true);
        setData({ enabled: false, note: "" });
        setLoading(false);
      });
    return () => { live = false; };
  }, [country, activity]);

  const mix = data?.mix ?? [];
  const maxShare = Math.max(1, ...mix.map((m) => m.share_pct ?? 0));
  const primary = data?.primary_energy;

  return (
    <div>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <select
          aria-label={tx("eiaCountryAria")}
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
          {([["1", "activityProduction"], ["2", "activityConsumption"]] as const).map(([val, key]) => (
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
              {tx(key)}
            </button>
          ))}
        </div>
      </div>

      {loading && !data && <Hint text={tx("loading")} />}
      {data?.enabled === false && (
        <Hint text={data.note || (requestFailed ? tx("worldEnergyRequestFailed") : tx("dataUnavailable"))} />
      )}
      {data?.enabled && data.error && <Hint text={tx("eiaFetchFailed", { error: data.error })} />}
      {data?.enabled && !data.error && !loading && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 4 }}>
            {tx("recentYear")}<strong>{data.year ?? DASH}</strong>
            {data.activity_name && <span style={{ color: "var(--text-3)" }}> · {data.activity_name}</span>}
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
                {fmt(m.value, lang)} <span style={{ color: "var(--text-3)" }}>{m.unit}</span>
                {m.share_pct !== null && <span style={{ color: "var(--text-3)" }}> ({fmtPercent(m.share_pct, lang)})</span>}
              </span>
            </div>
          ))}
          {data.note && <Hint text={data.note} />}
          <div style={{ fontSize: 9.5, color: "var(--text-3)", margin: "8px 0 3px" }}>
            {tx("primaryEnergySeriesTitle", { unit: primary?.unit ?? "MTOE" })}
          </div>
          <EnergyTrendChart
            rows={(primary?.series ?? []).map(s => ({ period: String(s.year), value: s.value }))}
            label={tx("primaryEnergyLabel")}
            unit={primary?.unit ?? "MTOE"}
            frequency={tx("frequencyAnnual")}
          />
        </>
      )}
    </div>
  );
}

// ── OWID 全球能源 ────────────────────────────────────────────────────────────
function OwidGlobal() {
  const lang = useLanguage();
  const tx = useCatalog(WORLD_ENERGY_SECTION_UI, "worldEnergySection");
  const [countries, setCountries] = useState<OwidCountry[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [iso, setIso] = useState("CHN");
  const [series, setSeries] = useState<OwidSeriesResponse | null>(null);
  const [seriesFailed, setSeriesFailed] = useState(false);
  const [compare, setCompare] = useState<OwidCompareResponse | null>(null);
  const [compareFailed, setCompareFailed] = useState(false);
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
      .catch(() => { if (live) setListFailed(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    setSeriesFailed(false);
    fetchOwidSeries({ iso })
      .then((d) => { if (live) setSeries(d); })
      .catch(() => { if (live) { setSeries({ found: false, iso }); setSeriesFailed(true); } });
    return () => { live = false; };
  }, [iso]);

  useEffect(() => {
    let live = true;
    setCompareFailed(false);
    fetchOwidCompare({ isos: COMPARE_ISOS, year })
      .then((d) => { if (live) setCompare(d); })
      .catch(() => {
        if (!live) return;
        setCompare({ found: false, metric: "primary_energy", year, values: [] });
        setCompareFailed(true);
      });
    return () => { live = false; };
  }, [year]);

  const years = series?.years ?? [];
  const recent = years.slice(-10);

  return (
    <div>
      {(listFailed || listError) && (
        <Hint text={tx("owidListUnavailable", { error: listError ?? tx("owidUpstreamUnavailable") })} />
      )}
      <select
        aria-label={tx("owidCountryAria")}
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

      {series === null && <Hint text={tx("loading")} />}
      {seriesFailed && <Hint text={tx("owidSeriesRequestFailed")} />}
      {series?.error && <Hint text={series.error} />}
      {series && !series.error && !seriesFailed && !series.found && <Hint text={tx("owidNoRecord")} />}
      {series?.found && !series.error && (
        <>
          <div style={{ display: "flex", fontSize: 9, color: "var(--text-3)", padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
            <span style={{ width: 42 }}>{tx("colYear")}</span>
            <span style={{ flex: 1, textAlign: "right" }}>{tx("colPrimaryEnergy")}</span>
            <span style={{ width: 76, textAlign: "right" }}>{tx("colRenewableShare")}</span>
          </div>
          {recent.length === 0 && <Hint text={tx("noYearlyRecords")} />}
          {recent.map((row) => {
            const share = renewableShare(row);
            return (
              <div key={row.year} style={{ display: "flex", fontSize: 9.5, color: "var(--text-2)", padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
                <span style={{ width: 42, color: "var(--text-3)" }}>{row.year}</span>
                <span style={{ flex: 1, textAlign: "right" }}>{fmt(row.primary_energy, lang)}</span>
                <span style={{ width: 76, textAlign: "right" }}>{share === null ? DASH : fmtPercent(share, lang)}</span>
              </div>
            );
          })}
        </>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 0 4px" }}>
        <span style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("compareTitle")}</span>
        <input
          type="number"
          aria-label={tx("compareYearAria")}
          value={year}
          onChange={(e) => setYear(parseInt(e.target.value, 10) || 0)}
          style={{
            width: 64, padding: "2px 5px", fontSize: 10,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}
        />
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{COMPARE_ISOS.join(" / ")}</span>
      </div>
      {compare === null && <Hint text={tx("loading")} />}
      {compareFailed && <Hint text={tx("owidCompareRequestFailed")} />}
      {compare?.error && <Hint text={compare.error} />}
      {compare && !compare.error && !compareFailed && compare.values.length === 0 && <Hint text={tx("noCompareRecords")} />}
      {compare && !compare.error && compare.values.map((v) => (
        <div key={v.iso} style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
          <span style={{ color: "var(--text-2)" }}>{v.iso} {v.country ?? ""}</span>
          {/* 该年确实没有数据时给 —，绝不显示 0 */}
          <span style={{ color: "var(--text-1)" }}>{v.value === null ? DASH : fmt(v.value, lang)}</span>
        </div>
      ))}
      {compare && !compare.error && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{tx("compareNoValueNote")}</div>}
    </div>
  );
}

// ── World Bank 可补充指标 ────────────────────────────────────────────────────
function WorldBankBlock() {
  const lang = useLanguage();
  const tx = useCatalog(WORLD_ENERGY_SECTION_UI, "worldEnergySection");
  const [indicator, setIndicator] = useState<string>(WB_INDICATORS[0].id);
  const [data, setData] = useState<WorldBankResponse | null>(null);
  const [requestFailed, setRequestFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null);
    setRequestFailed(false);
    fetchWorldBankEnergy({ countries: WB_COUNTRIES, indicator })
      .then((d) => { if (live) setData(d); })
      .catch(() => {
        if (!live) return;
        setData({ values: [], note: "" });
        setRequestFailed(true);
      });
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
            {tx(ind.key)}
          </button>
        ))}
      </div>
      {data === null && <Hint text={tx("loading")} />}
      {data?.note && values.length === 0 && <Hint text={data.note} />}
      {data && !data.note && values.length === 0 && (
        <Hint text={requestFailed ? tx("wbRequestFailed") : tx("wbNoRecords")} />
      )}
      {values.length > 0 && (
        <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            {tx("wbMeta", {
              name: data?.indicator?.name ?? indicator,
              unit: data?.indicator?.unit ?? DASH,
            })}
          </div>
          {values.map((v) => (
            <div key={`${v.iso}-${v.year}`} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
              <span>{v.country || v.iso} <span style={{ color: "var(--text-3)" }}>{v.year}</span></span>
              <span style={{ color: "var(--text-1)" }}>{fmt(v.value, lang)} <span style={{ color: "var(--text-3)" }}>{v.unit}</span></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

