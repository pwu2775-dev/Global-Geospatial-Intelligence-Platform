/** 迷你趋势线：无坐标轴，仅示意最近走势；末点加实心圆标记。文案走 climateTrendsUi 三语目录。 */

import { useCatalog } from "../../../i18n/catalog";
import { CLIMATE_TRENDS_UI } from "../../../i18n/catalogs/climateTrendsUi";

export default function Sparkline({ values, width = 96, height = 26, label }: { values: number[]; width?: number; height?: number; label: string }) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v);
  const span = hi - lo || 1;
  const px = (i: number) => 2 + (i / (v.length - 1)) * (width - 4);
  const py = (val: number) => height - 3 - ((val - lo) / span) * (height - 6);
  const d = v.map((val, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(val).toFixed(1)}`).join("");
  return (
    <svg width={width} height={height} role="img" aria-label={tx("sparklineAria", { label })} style={{ display: "block", flexShrink: 0 }}>
      <path d={d} fill="none" stroke="var(--ut-s1, #3987e5)" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={px(v.length - 1)} cy={py(v[v.length - 1])} r="2.2" fill="var(--ut-s2, #d95926)" />
    </svg>
  );
}
