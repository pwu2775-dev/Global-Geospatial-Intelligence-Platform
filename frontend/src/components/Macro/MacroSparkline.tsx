/**
 * 极简内联 sparkline（与 MacroLiveSection 同视觉：无图表库、缺失点断线）。
 * 供宏观域子页（医疗/科技/教育）卡片显示年度序列迷你趋势——
 * 数据来自 /macro/series（WDI 年度序列，后端 6h 缓存），非会话内采样。
 */

export default function MacroSparkline({
  values,
  width = 96,
  height = 24,
  color = "var(--muted)",
}: {
  values: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
}) {
  const w = width, h = height;
  const segments: string[][] = [[]];
  let min = Infinity, max = -Infinity;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) { segments.push([]); continue; }
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const span = max - min || 1;
  values.forEach((v, i) => {
    if (v == null || !Number.isFinite(v)) return;
    const x = values.length > 1 ? (i / (values.length - 1)) * w : w / 2;
    segments[segments.length - 1].push(`${x},${h - 2 - ((v - min) / span) * (h - 4)}`);
  });
  const drawn = segments.filter(s => s.length > 1);
  if (!drawn.length) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" style={{ display: "block" }}>
      {drawn.map((s, i) => (
        <polyline key={i} points={s.join(" ")} fill="none" stroke={color} strokeWidth={1.4}
          strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />
      ))}
    </svg>
  );
}
