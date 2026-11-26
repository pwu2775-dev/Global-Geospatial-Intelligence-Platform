/**
 * 航天发射统计的「多数据源对齐」工具：把任意条 LaunchSeries 拼到同一条曲线 / 同一张表。
 *
 * 项目既定口径（Macro/MacroDataViews.tsx 的 SeriesView）：
 *  - 报告期取并集，缺失补 null 断线，**绝不补零**；
 *  - 单位不一致的信源不入图，单独列出原因（不静默丢弃）；
 *  - 「共同基期 = 100」用于量级不同的序列对比；百分比本身不再归一化；
 *  - 表格 / CSV 与曲线用同一份对齐结果，避免两处口径分叉。
 *
 * 输出直接喂给 MacroTrendChart（times/values/additionalSeries）与 ChartFrame 的
 * DataTable / CSV 导出，图表外框、坐标轴、图例、tooltip 一律复用现成组件。
 */

import { YEAR_COLORS } from "../components/Climate/charts/common";
import { textOf, type Trio } from "../i18n/catalog";
import {
  LAUNCH_SOURCE_NAME_TEXT, LAUNCH_SOURCE_SHORT_TEXT, LAUNCH_SOURCE_NOTE_TEXT, LAUNCH_STATS_WORDS,
} from "../i18n/catalogs/launchAnalyticsUi";

/** 语言（i18n types 的 Language 子集；纯工具不引 React，用字面量联合）。 */
export type LaunchLang = "zh-CN" | "en" | "ja";

function lt(lang: LaunchLang, table: Record<string, Trio>, ns: string, id: string, zh: string): string {
  return textOf(lang, table[id], ns, id, zh);
}

/** 按语言取数据源对象的三语字段（name / note 是后端快照外的界面文案）。 */
export function sourceName(s: LaunchSource, lang: LaunchLang = "zh-CN"): string {
  return lt(lang, LAUNCH_SOURCE_NAME_TEXT, "launchAnalytics", s.id, s.name);
}
export function sourceNote(s: LaunchSource, lang: LaunchLang = "zh-CN"): string {
  return s.note == null ? "" : lt(lang, LAUNCH_SOURCE_NOTE_TEXT, "launchAnalytics", s.id, s.note);
}
export function sourceShort(s: LaunchSource, lang: LaunchLang = "zh-CN"): string {
  return lt(lang, LAUNCH_SOURCE_SHORT_TEXT, "launchAnalytics", s.id, s.short);
}

export interface YearSeries {
  all: number[]; success: number[]; failure: number[]; partial: number[];
  rate: (number | null)[]; total: number; success_rate: number | null;
}
export interface RankRow { id: string; name: string; count: number; success: number; rate: number | null }
export interface TopicEvent {
  date_utc: string; mission: string; provider: string; rocket: string;
  site: string; outcome_zh: string; wikipedia: string;
}
export interface LaunchStatsPayload {
  meta: {
    rows: number; snapshot_date: string; data_source: string; dataset_id: string;
    source: string; source_url: string; license: string; attribution: string;
    year_min: number; year_max: number; note: string;
    exclude_mega: boolean; mega_total: number; rows_effective: number;
  };
  years: string[];
  total: Record<string, YearSeries>;
  by_nation: Record<string, YearSeries>;
  by_site_country: Record<string, YearSeries>;
  by_provider: Record<string, YearSeries>;
  by_provider_all: RankRow[];
  by_mission_type: Record<string, YearSeries>;
  by_orbit: Record<string, YearSeries>;
  by_provider_type: Record<string, YearSeries>;
  topics: Record<string, { label: string; series: YearSeries; events: TopicEvent[] }>;
  labels: { mission_type: Record<string, string>; orbit: Record<string, string>; site_country: Record<string, string> };
  rankings: Record<string, RankRow[]>;
}

export interface LaunchSource {
  id: string; name: string; short: string; url?: string | null; note?: string;
}
export interface LaunchSeries {
  id: string; label: string; unit: string; color: string;
  source: LaunchSource;
  points: { t: string; v: number | null }[];
}
export interface AlignedLine {
  code: string; name: string; source: LaunchSource; values: (number | null)[];
}
export interface AlignResult {
  times: string[];
  values: (number | null)[];
  additionalSeries: { code: string; name: string; values: (number | null)[]; color: string }[];
  lines: AlignedLine[];
  rejected: { label: string; unit: string }[];
  unit: string;
  basePeriod: string | null;
  table: { head: string[]; rows: (string | number)[][] };
}

/** 序列配色：先取气候面板的 YEAR_COLORS，再补 4 色，最多 10 条同图。 */
export const SERIES_COLORS = [
  "var(--ut-s1)", ...YEAR_COLORS, "#7f9cff", "#d8a33a", "#4db6ac", "#c07ad6",
];

export const SOURCES: Record<string, LaunchSource> = {
  archive: {
    id: "archive", name: "mcval.org / Zenodo 历史发射档案（LL2+CelesTrak+GCAT+Wikidata）",
    short: "档案快照", url: "https://mcval.org/launches/data",
    note: "CC BY 4.0 · 本地静态快照，低频更新",
  },
  siteCountry: {
    id: "siteCountry", name: "同一档案 · 按发射场所在国口径（对比用，不等于发射国）",
    short: "发射场口径", url: "https://mcval.org/launches/data",
    note: "同一份档案的另一归类口径，可与「运营方所属国」同图对比",
  },
  ll2: {
    id: "ll2", name: "Launch Library 2（The Space Devs）实时近期发射",
    short: "LL2 实时", url: "https://thespacedevs.com/llapi",
    note: "仅最近 30 天、免费层 15 次/小时；与全历史档案口径不同，只作近期对照",
  },
  sites: {
    id: "sites", name: "发射场索引 /space/launch-archive/sites",
    short: "发射场索引", url: "https://mcval.org/launches/data",
    note: "51 个发射场的累计次数 / 成功率，用于排名图",
  },
};

export function labelOf(dim: string, id: string, payload: LaunchStatsPayload): string {
  const labels = payload.labels as unknown as Record<string, Record<string, string>>;
  return labels[dim]?.[id] ?? id;
}

/** 把后端 YearSeries 切成 LaunchSeries（按年份区间裁剪，缺失年份保留 null）。 */
export function fromYearSeries(
  id: string, label: string, series: YearSeries, field: keyof YearSeries,
  years: string[], source: LaunchSource, color: string, from?: string, to?: string,
  lang: LaunchLang = "zh-CN",
): LaunchSeries {
  const arr = series[field] as (number | null)[];
  const unit = field === "rate" ? lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "unitPercent", "%") : lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "unitTimes", "次");
  return {
    id, label, unit, color, source,
    points: years
      .filter((t) => (!from || t >= from) && (!to || t <= to))
      .map((t) => ({ t, v: arr[years.indexOf(t)] ?? null })),
  };
}

export interface AlignOptions { indexed?: boolean; from?: string; to?: string }

export function alignSeries(series: LaunchSeries[], opts: AlignOptions = {}, lang: LaunchLang = "zh-CN"): AlignResult {
  const unitTimes = lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "unitTimes", "次");
  const unitIndex = lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "unitIndex", "指数");
  const primary = series[0];
  const unit = primary?.unit ?? unitTimes;
  const accepted = series.filter((s) => s.unit === unit);
  const rejected = series.filter((s) => s.unit !== unit).map((s) => ({ label: s.label, unit: s.unit }));
  const allTimes = [...new Set(accepted.flatMap((s) => s.points.map((p) => p.t)))].sort();
  const times = allTimes.filter((t) => (!opts.from || t >= opts.from) && (!opts.to || t <= opts.to));
  let lines: AlignedLine[] = accepted.map((s) => {
    const lookup = new Map(s.points.map((p) => [p.t, p.v]));
    return { code: s.id, name: s.label, source: s.source, values: times.map((t) => lookup.get(t) ?? null) };
  });

  let outUnit = unit;
  let basePeriod: string | null = null;
  if (opts.indexed && unit !== "%" && lines.length) {
    const base = times.findIndex((_, i) => lines.every((l) => l.values[i] != null && l.values[i]! > 0));
    if (base >= 0) {
      lines = lines.map((l) => ({
        ...l,
        values: l.values.map((v) => v == null ? null : Math.round((v / l.values[base]!) * 1000) / 10),
      }));
      outUnit = unitIndex;
      basePeriod = times[base];
    }
  }

  const values = lines[0]?.values ?? [];
  const missingWord = lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "missing", "缺失");
  const additionalSeries = lines.slice(1).map((l, i) => ({
    code: l.code, name: `${l.name} · ${sourceShort(l.source, lang)}`,
    values: l.values, color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
  }));
  const fmt = (v: number | null) => v == null ? missingWord : `${v.toLocaleString(lang)} ${outUnit}`;
  const table = {
    head: [lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "headPeriod", "报告期"),
      ...lines.map((l) => `${l.name} · ${sourceShort(l.source, lang)}（${outUnit}）`)],
    rows: [...times].reverse().map((t) => {
      const i = times.indexOf(t);
      return [t, ...lines.map((l) => fmt(l.values[i]))];
    }),
  };
  return { times, values, additionalSeries, lines, rejected, unit: outUnit, basePeriod, table };
}

/** 对齐结果导出成长表 CSV：报告期 / 序列 / 值 / 单位 / 数据源 / 口径说明（表头与备注随语言）。 */
export function alignedCsv(result: AlignResult, sources: LaunchSource[], lang: LaunchLang = "zh-CN"): string {
  const head = [
    lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "headPeriod", "报告期"),
    lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvHeadSeries", "序列"),
    lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvHeadValue", "数值"),
    lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvHeadUnit", "单位"),
    lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvHeadSource", "数据源"),
    lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvHeadBasis", "口径说明"),
  ];
  const rows: (string | number)[][] = [];
  result.times.forEach((t, i) => {
    result.lines.forEach((l) => {
      const v = l.values[i];
      rows.push([t, l.name, v == null ? "" : v, result.unit, sourceName(l.source, lang), sourceNote(l.source, lang)]);
    });
  });
  const meta = [
    [`# ${lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvTitle", "GGIP 航天发射统计导出")}`],
    [result.basePeriod
      ? `# ${lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvBasePeriod", "共同基期={{base}} 单位={{unit}}").replace("{{base}}", result.basePeriod).replace("{{unit}}", result.unit)}`
      : `# ${lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvNotNormalized", "共同基期=未归一化 单位={{unit}}").replace("{{unit}}", result.unit)}`],
    [`# ${lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvSources", "已接入数据源：{{sources}}").replace("{{sources}}", sources.map((s) => sourceName(s, lang)).join(" | "))}`],
    [`# ${lt(lang, LAUNCH_STATS_WORDS, "launchAnalytics", "csvNullNote", "缺失期导出为空值，不按零填充")}`],
  ];
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [...meta, head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}

export function downloadCsv(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 年代区间：显示名在 i18n/catalogs/launchAnalyticsUi.ts 的 LAUNCH_DECADE_TEXT，渲染期按 id 查。 */
export const DECADES: { id: string; from?: string; to?: string }[] = [
  { id: "all" },
  { id: "race", from: "1957", to: "1969" },
  { id: "70s", from: "1970", to: "1979" },
  { id: "80s", from: "1980", to: "1989" },
  { id: "90s", from: "1990", to: "1999" },
  { id: "00s", from: "2000", to: "2009" },
  { id: "10s", from: "2010", to: "2019" },
  { id: "20s", from: "2020", to: "2099" },
  { id: "recent", from: "2011", to: "2099" },
];
