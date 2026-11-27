/**
 * 「能源」面板 · 油气与燃料。
 *
 * 三块内容分开取数、互不拖垮：
 *   · 价格：复用既有 `/economy/energy`（WTI/Brent/亨利港），是**价格**不是产量。
 *   · 美国化石能源快照（`/power/fuels/us`）：天然气库存/原油产量/煤炭产量，
 *     任一项带 `error` 时只在该项位置写失败原因，其余项照常显示；
 *     未配置 EIA 密钥时后端给 `enabled:false` + `note`，**原样显示**，不当空数据。
 *   · 美国原油进口来源（`/power/fuels/imports`）：国家级来源排行，数量单位千桶。
 */

import { useEffect, useState, type ReactNode } from "react";
import { useCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_POWER_TEXT } from "../../i18n/catalogs/p6bPower";
import { p7EnergySeriesName, p7EnergyUnit } from "../../i18n/catalogs/p7Economy";
import EnergyTrendChart from './EnergyTrendChart';
import {
  fetchEnergyPrices, fetchFuelImports, fetchUsFuels,
  type EnergyPricesResponse, type FuelImportsResponse, type FuelMetric, type UsFuelsResponse,
} from "../../api/powerEnergy";

export default function FuelsSection() {
  const t = useCatalog(P6B_POWER_TEXT, "p6bPower");
  return (
    <Section title={t("fuels.title")} note={t("fuels.note")}>
      <Prices />
      <UsFossilSnapshot />
      <CrudeImports />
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

function SubTitle({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 9.5, fontWeight: 600, color: "var(--text-3)", margin: "9px 0 4px" }}>{children}</div>;
}

/** 千级及以上取整加千分位；否则保留至多 `digits` 位小数；非有限数显示 `—`。 */
function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString("zh-CN")
    : v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}



// ── 价格（复用既有 /economy/energy）──────────────────────────────────────────
function Prices() {
  const t = useCatalog(P6B_POWER_TEXT, "p6bPower");
  const language = currentLanguage();
  const [data, setData] = useState<EnergyPricesResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchEnergyPrices()
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ enabled: false, prices: [], note: t("fuels.priceFail") }); });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <SubTitle>{t("fuels.pricesHeading")}</SubTitle>
      {data === null && <Hint text={t("fuels.loading")} />}
      {data?.enabled === false && <Hint text={data.note || t("fuels.priceUnavailable")} />}
      {data?.enabled && data.prices.length === 0 && <Hint text={t("fuels.noSeries")} />}
      {data?.enabled && data.prices.map((p) => (
        <div key={p.id} style={{
          display: "flex", justifyContent: "space-between", alignItems: "baseline",
          fontSize: 10.5, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
        }}>
          <span style={{ color: "var(--text-1)" }}>{p7EnergySeriesName(p.id, language) ?? p.name}</span>
          <span style={{ color: "var(--text-2)" }}>
            <strong>{fmt(p.value)}</strong> <span style={{ color: "var(--text-3)" }}>{p7EnergyUnit(p.unit, language) ?? p.unit}</span>
            <span style={{ color: "var(--text-3)", marginLeft: 6 }}>{p.date}</span>
          </span>
        </div>
      ))}
      {data?.enabled && data.prices.length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{t("fuels.priceFootnote")}</div>
      )}
    </div>
  );
}

// ── 美国化石能源快照（/power/fuels/us）───────────────────────────────────────
const FUEL_METRICS = [
  { key: "natural_gas_storage", fallbackUnit: "BCF" },
  { key: "crude_production", fallbackUnit: "MBBL" },
  { key: "coal_production", fallbackUnit: "short tons" },
] as const;

function MetricRow({ label, freq, fallbackUnit, metric }: {
  label: string; freq: string; fallbackUnit: string; metric: FuelMetric | undefined;
}) {
  const t = useCatalog(P6B_POWER_TEXT, "p6bPower");
  if (!metric) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "3px 0" }}>{t("fuels.metricNoData", { label })}</div>;
  }
  if (metric.error) {
    return (
      <div style={{ fontSize: 10, color: "var(--text-3)", padding: "3px 0" }}>
        {t("fuels.metricFail", { label, error: metric.error })}
      </div>
    );
  }
  if (!metric.latest) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "3px 0" }}>{t("fuels.metricNoData", { label })}</div>;
  }
  return (
    <div style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 2 }}>
        {t("fuels.latestPeriod", { label, freq, period: metric.latest.period })}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-1)", marginBottom: 2 }}>
        <strong>{fmt(metric.latest.value)}</strong>{" "}
        <span style={{ color: "var(--text-3)" }}>{metric.latest.units ?? fallbackUnit}</span>
      </div>
      <EnergyTrendChart rows={metric.series ?? []} label={label} unit={metric.latest.units ?? fallbackUnit} frequency={freq} />
    </div>
  );
}

function UsFossilSnapshot() {
  const t = useCatalog(P6B_POWER_TEXT, "p6bPower");
  const [data, setData] = useState<UsFuelsResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchUsFuels()
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ enabled: false, note: t("fuels.snapshotFail") }); });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <SubTitle>{t("fuels.snapshotHeading")}</SubTitle>
      {data === null && <Hint text={t("fuels.loading")} />}
      {data?.enabled === false && <Hint text={data.note || t("fuels.dataUnavailable")} />}
      {data?.enabled && FUEL_METRICS.map((m) => (
        <MetricRow key={m.key} label={t(`fuel.${m.key}.label`)} freq={t(`fuel.${m.key}.freq`)} fallbackUnit={m.fallbackUnit} metric={data[m.key]} />
      ))}
    </div>
  );
}

// ── 美国原油进口来源（/power/fuels/imports）──────────────────────────────────
function CrudeImports() {
  const t = useCatalog(P6B_POWER_TEXT, "p6bPower");
  const [data, setData] = useState<FuelImportsResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchFuelImports({ months: 12, limit: 12 })
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ enabled: false, note: t("fuels.importsFail") }); });
    return () => { live = false; };
  }, []);

  const origins = data?.origins ?? [];
  const maxShare = Math.max(1, ...origins.map((o) => o.share_pct));

  return (
    <div>
      <SubTitle>{t("fuels.importsHeading")}</SubTitle>
      {data === null && <Hint text={t("fuels.loading")} />}
      {data?.enabled === false && <Hint text={data.note || t("fuels.dataUnavailable")} />}
      {data?.enabled && data.error && <Hint text={t("fuels.importsError", { error: data.error })} />}
      {data?.enabled && !data.error && origins.length === 0 && <Hint text={t("fuels.importsEmpty")} />}
      {data?.enabled && !data.error && origins.map((o) => (
        <div key={o.origin} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5, padding: "2px 0" }}>
          <span style={{
            width: 104, flexShrink: 0, color: "var(--text-2)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }} title={o.origin}>{o.origin}</span>
          <div style={{ flex: 1, height: 6, background: "var(--border-2)", position: "relative", minWidth: 0 }}>
            <div style={{
              position: "absolute", inset: 0, width: `${Math.min(100, (o.share_pct / maxShare) * 100)}%`,
              background: "var(--accent)",
            }} />
          </div>
          <span style={{ width: 66, textAlign: "right", color: "var(--text-2)" }}>{t("fuels.kbbl", { n: fmt(o.quantity_kbbl, 0) })}</span>
          <span style={{ width: 42, textAlign: "right", color: "var(--text-3)" }}>{o.share_pct.toFixed(1)}%</span>
        </div>
      ))}
      {data?.enabled && !data.error && origins.length > 0 && (
        <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 5, paddingTop: 5, borderTop: "1px solid var(--border-2)" }}>
          {t("fuels.importsFootnote")}{data.note}
        </div>
      )}
    </div>
  );
}
