import { useMemo } from 'react';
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
  const points = useMemo(() => energyObservations(rows), [rows]);
  const times = useMemo(() => points?.map(r => r.period) ?? [], [points]);
  const values = useMemo(() => points?.map(r => r.value) ?? [], [points]);
  return <div className="cl-root" style={{ width: '100%', minWidth: 0, marginTop: 8 }}>
    <style>{CLIMATE_THEME_CSS}</style>
    {points == null ? <p role="alert">序列含重复报告期，未绘制混合曲线。</p> : points.filter(r => r.value != null).length < 2 ? <p>序列不足两点，无法绘制趋势。</p> :
      <MacroTrendChart times={times} values={values} label={label} unit={unit} source={`EIA · ${frequency} · 原始报告值，缺失不补零`} />}
  </div>;
}
