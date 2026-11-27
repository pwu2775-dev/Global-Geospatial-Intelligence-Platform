import { Globe2 } from "lucide-react";
import { useState } from "react";
import type { MacroCountry } from "../../api/macro";
import { textOf, useCatalog } from "../../i18n/catalog";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { currentLanguage } from "../../i18n/store";
import type { Language } from "../../i18n/types";
const INDEX_UNIT = P6B_POWER_MACRO_TEXT.unitIndex["zh-CN"];
const word = (lang: Language, id: string) => textOf(lang, P6B_POWER_MACRO_TEXT[id], "p6bPowerMacro", id);
export const developmentValue = (value: number | null | undefined, unit = "") => value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("zh-CN", { minimumFractionDigits: unit.includes(INDEX_UNIT) && !unit.includes("100") ? 3 : 0, maximumFractionDigits: unit.includes(INDEX_UNIT) ? 3 : 2 });
export function Flag({ country, alt }: { country: MacroCountry; alt?: string }) {
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
  const [missingFlag, setMissingFlag] = useState<string | null>(null);
  return country.flag && missingFlag !== country.flag
    ? <img className="flag" src={`/media/macro/flag-${country.flag}.svg`} alt={alt ?? tp("flagAlt", { name: country.name })} onError={() => setMissingFlag(country.flag)} />
    : <Globe2 size="1.35em" aria-label={alt ?? country.name} />;
}
export function formatMetric(v: number | null | undefined, unit: string, language: Language = currentLanguage()): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (unit === "%" || unit === "‰") return v.toLocaleString(language, { maximumFractionDigits: 2 }) + unit;
  if (language !== "zh-CN") return v.toLocaleString(language, { notation: "compact", maximumFractionDigits: 2 });
  const magnitude = Math.abs(v);
  if (magnitude >= 1e12) return (v / 1e12).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + word(language, "magnitudeTrillion");
  if (magnitude >= 1e8) return (v / 1e8).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + word(language, "magnitudeHundredMillion");
  if (magnitude >= 1e4) return (v / 1e4).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + word(language, "magnitudeTenThousand");
  return v.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
}
export function TrendLine({ values, times, color = "var(--blue)", label, large = false }: { values: (number | null)[]; times: string[]; color?: string; label: string; large?: boolean }) {
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (nums.length < 2) return <div className="macro-message">{tp("trendTooFewPoints")}</div>;
  const w = large ? 1100 : 380, h = large ? 320 : 115, min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const segments: string[][] = [[]];
  values.forEach((v, i) => { if (v == null || !Number.isFinite(v)) segments.push([]); else segments[segments.length - 1].push(`${20 + i / Math.max(1, values.length - 1) * (w - 40)},${h - 30 - (v - min) / span * (h - 65)}`); });
  return <svg className="chart" viewBox={`0 0 ${w} ${h}`} style={large ? { height: "clamp(260px,calc(28 * var(--zvw)),580px)" } : undefined} role="img" aria-label={label}>
    {[0, 1, 2, 3].map(i => <line key={i} className="chart-grid" x1={20} y1={20 + i * (h - 50) / 3} x2={w - 20} y2={20 + i * (h - 50) / 3} />)}
    {segments.filter(s => s.length > 1).map((s, i) => <polyline key={i} points={s.join(" ")} fill="none" stroke={color} strokeWidth={large ? 2.5 : 1.8} />)}
    <text x={20} y={h - 5}>{times[0]}</text><text x={w - 20} y={h - 5} textAnchor="end">{times[times.length - 1]}</text>
    <text x={25} y={14}>{formatMetric(max, "")}</text>
  </svg>;
}
export function macroCsvCell(value: unknown): string {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
export function exportMacro(name: string, rows: unknown[][]) {
  const csv = "\uFEFF" + rows.map(row => row.map(macroCsvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
