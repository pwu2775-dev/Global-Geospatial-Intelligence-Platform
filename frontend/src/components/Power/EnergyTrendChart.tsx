import { useMemo } from 'react';
import { useCatalog } from '../../i18n/catalog';
import { P6B_POWER_TEXT } from '../../i18n/catalogs/p6bPower';
import { MacroTrendChart } from '../Macro/MacroCharts';
import { CLIMATE_THEME_CSS } from '../Climate/charts/common';

export function energyObservations(rows: { period: string; value: number | null }[]) {
  const sorted = [...rows].sort((a, b) => a.period.localeCompare(b.period));
  if (new Set(sorted.map(r => r.period)).size !== sorted.length) return null;
  return sorted.map(r => ({ ...r, value: r.value != null && Number.isFinite(r.value) ? r.value : null }));
}

export default function EnergyTrendChart({ rows, label, unit, frequency }: {
  rows: { period: string; value: number | null }[]; label: string; unit: string; frequency: string;
}) {
  const t = useCatalog(P6B_POWER_TEXT, "p6bPower");
  const points = useMemo(() => energyObservations(rows), [rows]);
  const times = useMemo(() => points?.map(r => r.period) ?? [], [points]);
  const values = useMemo(() => points?.map(r => r.value) ?? [], [points]);
  return <div className="cl-root" style={{ width: '100%', minWidth: 0, marginTop: 8 }}>
    <style>{CLIMATE_THEME_CSS}</style>
    {points == null ? <p role="alert">{t("trend.dupPeriod")}</p> : points.filter(r => r.value != null).length < 2 ? <p>{t("trend.tooFew")}</p> :
      <MacroTrendChart times={times} values={values} label={label} unit={unit} source={t("trend.source", { freq: frequency })} />}
  </div>;
}
