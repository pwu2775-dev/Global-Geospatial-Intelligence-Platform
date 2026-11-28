/**
 * 航天发射「统计与分析」浮窗工作台。
 *
 * 图表全部复用项目标准组件：MacroTrendChart（多序列叠加 + 图表/数据表切换 +
 * 刷选 + tooltip）、BarRanking（TOP 排名）、ChartFrame 的 --ut-* 配色令牌；
 * 不引入任何第三方图表库。多数据源接入同一曲线/表格由 utils/launchStats.ts 的
 * alignSeries 完成：报告期并集对齐、缺失补 null 不补零、单位不一致拒绝入图、
 * 共同基期=100 归一化，导出的 CSV 与曲线同源。
 *
 * 数据源：本地历史发射档案快照（mcval/Zenodo，CC BY 4.0）、同一档案的
 * 「发射场所在国」对比口径、发射场索引，以及可选的 LL2 实时近期链路。
 *
 * 多语言：界面文案全部走 LAUNCH_ANALYTICS_TEXT 三语目录；后端返回的原始内容
 * （任务名、attribution、license、site 名、topics 事件）保留为数据不做中文字符串
 * 匹配；已知枚举（任务类型 / 目标轨道 / 国家 / 结果 / 专题标签）用「后端中文值 →
 * 译名」映射表，未知值原样展示。数字随语言走 Intl。
 */

import { useEffect, useMemo, useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { MacroTrendChart } from "../Macro/MacroCharts";
import BarRanking, { type BarItem } from "../Climate/charts/BarRanking";
import { CLIMATE_THEME_CSS, SourceNote } from "../Climate/charts/common";
import SubTabs from "../common/SubTabs";
import apiClient from "../../api/client";
import {
  ANALYTICS_TABS, useLaunchAnalyticsStore, type AnalyticsTab,
} from "../../store/launchAnalyticsStore";
import {
  DECADES, SERIES_COLORS, SOURCES, alignSeries, alignedCsv, downloadCsv,
  fromYearSeries, labelOf, sourceName, sourceNote, sourceShort,
  type LaunchLang, type LaunchSeries, type LaunchStatsPayload, type YearSeries,
} from "../../utils/launchStats";
import { useCatalog, type Trio } from "../../i18n/catalog";
import { useLanguage } from "../../i18n/createI18n";import {
  LAUNCH_ANALYTICS_TEXT, LAUNCH_STATS_WORDS,
  LAUNCH_TAB_TEXT, LAUNCH_DECADE_TEXT,
  LAUNCH_MISSION_TYPE_TEXT, LAUNCH_ORBIT_TEXT,
  LAUNCH_SITE_COUNTRY_TEXT, LAUNCH_NATION_TEXT,
  LAUNCH_OUTCOME_TEXT, LAUNCH_TOPIC_TEXT,
} from "../../i18n/catalogs/launchAnalyticsUi";
import "./launchAnalytics.css";

const geom = makePanelGeom(1120, 780, 45);

interface SiteRow { id: string; name_zh: string; count: number; success: number }

// 契约：键与 backend/app/services/launch_stats.py 的 PROVIDER_NATION 输出的
// 中文国名保持一致（"朝鲜"/"巴西" 有意未列——仅叠加主要国家口径）；后端改词
// 需同步，否则对应国家不再叠加到发射场口径（回落为普通国家曲线）。
/** 运营方所属国 → 发射场所在国代码，用于把两种口径叠加到同一张图（仅主要国家）。 */
const NATION_TO_SITE_COUNTRY: Record<string, string> = {
  "美国": "USA", "俄罗斯/苏联": "Russia", "中国": "China", "欧洲": "French Guiana",
  "日本": "Japan", "印度": "India", "韩国": "South Korea", "伊朗": "Iran",
  "以色列": "Israel", "澳大利亚/英国": "Australia",
};

// 契约：与 backend/app/services/launch_stats.py 的 total_matrix 顶层键保持一致
// （硬编码中文 "全部发射"），后端改词需同步——落空时 KPI 成功率显示为缺失值。
const TOTAL_KEY = "全部发射";

type Dimension = "nation" | "siteCountry" | "provider" | "mission" | "orbit";

interface View {
  primary: LaunchSeries[];
  secondary: LaunchSeries[];
  primaryLabel: string;
  secondaryLabel: string;
  rank: BarItem[];
  rankLabel: string;
  kpis: { label: string; value: string; sub: string }[];
  selectable: { id: string; label: string }[];
  note: string;
}

function topKeys(matrix: Record<string, YearSeries>, limit: number): string[] {
  return Object.entries(matrix).sort((a, b) => b[1].total - a[1].total).slice(0, limit).map(([k]) => k);
}

function defaults(tab: AnalyticsTab, p: LaunchStatsPayload, dim: Dimension): string[] {
  if (tab === "nations" || tab === "success") {
    const matrix = dim === "provider" ? p.by_provider : dim === "siteCountry" ? p.by_site_country : p.by_nation;
    return topKeys(matrix, 4);
  }
  if (tab === "types") return topKeys(dim === "orbit" ? p.by_orbit : p.by_mission_type, 4);
  if (tab === "topics") return Object.keys(p.topics);
  return [];
}

function Content({ panelW, panelH }: { panelW: number | null; panelH: number | null }) {
  const { tab, setTab, excludeMega, setExcludeMega } = useLaunchAnalyticsStore();
  const tx = useCatalog(LAUNCH_ANALYTICS_TEXT, "launchAnalytics");
  const stx = useCatalog(LAUNCH_STATS_WORDS, "launchAnalytics");
  const language = useLanguage() as LaunchLang;
  // 已知后端中文枚举 → 三语译名；未知值原样保留（是数据不是界面文案）
  const etx = (table: Record<string, Trio>, zh: string): string =>
    language === "zh-CN" ? zh : table[zh]?.[language] ?? zh;
  const [payload, setPayload] = useState<LaunchStatsPayload | null>(null);
  const [siteRows, setSiteRows] = useState<SiteRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dimension, setDimension] = useState<Dimension>("nation");
  const [selected, setSelected] = useState<string[]>([]);
  const [sources, setSources] = useState<Record<string, boolean>>({
    archive: true, siteCountry: false, ll2: false, sites: true,
  });
  const [decade, setDecade] = useState("all");
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState<string | undefined>();
  const [indexed, setIndexed] = useState(false);
  const [ll2, setLl2] = useState<LaunchSeries | null>(null);
  const [ll2Error, setLl2Error] = useState("");
  const [smooth, setSmooth] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiClient.get<LaunchStatsPayload>("/space/launch-archive/stats",
        { params: { exclude_mega: excludeMega }, timeout: 60000 }),
      apiClient.get<{ sites: SiteRow[] }>("/space/launch-archive/sites", { timeout: 30000 }),
    ]).then(([stats, sites]) => {
      if (cancelled) return;
      setPayload(stats.data);
      setSiteRows(sites.data.sites ?? []);
    }).catch(() => { if (!cancelled) setError(tx("errorMsg")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [excludeMega, tx]);

  // LL2 实时近期链路按需接入：失败不影响主图，如实标注未接入
  useEffect(() => {
    if (!sources.ll2 || !payload) { setLl2(null); setLl2Error(""); return; }
    let cancelled = false;
    setLl2Error("");
    apiClient.get<{ features: { properties: { net: string | null } }[] }>(
      "/space/launches", { params: { kind: "previous", days: 30 }, timeout: 30000 })
      .then((r) => {
        if (cancelled) return;
        const counts = new Map<string, number>();
        for (const f of r.data.features ?? []) {
          const y = (f.properties.net ?? "").slice(0, 4);
          if (/^\d{4}$/.test(y)) counts.set(y, (counts.get(y) ?? 0) + 1);
        }
        setLl2({
          id: "ll2-recent", label: tx("ll2Label"), unit: stx("unitTimes"),
          color: SERIES_COLORS[7], source: SOURCES.ll2,
          points: [...counts.entries()].map(([t, v]) => ({ t, v })),
        });
      })
      .catch(() => {
        if (!cancelled) setLl2Error(tx("ll2Error"));
      });
    return () => { cancelled = true; };
  }, [sources.ll2, payload, tx, stx]);

  useEffect(() => { if (payload) setSelected(defaults(tab, payload, dimension)); }, [tab, payload, dimension]);

  const switchTab = (t: AnalyticsTab) => {
    setTab(t);
    setDimension(t === "types" ? "mission" : "nation");
    setIndexed(false);
  };
  const pickDecade = (id: string) => {
    setDecade(id);
    const d = DECADES.find((x) => x.id === id);
    setFrom(d?.from); setTo(d?.to);
  };
  const toggleSource = (id: string) => setSources((s) => ({ ...s, [id]: !s[id] }));
  const toggleSelected = (id: string) => setSelected((cur) => cur.includes(id)
    ? cur.filter((x) => x !== id)
    : (cur.length >= 5 ? [...cur.slice(1), id] : [...cur, id]));

  const view: View | null = useMemo(() => {
    if (!payload) return null;
    const years = payload.years;
    const mk = (id: string, label: string, ys: YearSeries, field: keyof YearSeries,
                color: string, source = SOURCES.archive) =>
      fromYearSeries(id, label, ys, field, years, source, color, from, to, language);
    const total = payload.total[TOTAL_KEY];
    const gov = payload.by_provider_type["government"];
    const com = payload.by_provider_type["commercial"];
    const unitTimes = stx("unitTimes");
    const rankFrom = (rows: { id: string; name: string; count: number; success: number; rate: number | null }[],
                      dim?: string, unit = unitTimes): BarItem[] => rows.slice(0, 12).map((r, i) => ({
      key: r.id, label: dim ? etx(dim === "site_country" ? LAUNCH_SITE_COUNTRY_TEXT
        : dim === "orbit" ? LAUNCH_ORBIT_TEXT : LAUNCH_MISSION_TYPE_TEXT, labelOf(dim, r.id, payload)) : etx(LAUNCH_NATION_TEXT, r.name),
      value: unit === "%" ? (r.rate ?? 0) : r.count,
      valueText: unit === "%" ? `${r.rate ?? stx("missing")}%` : tx("countTimes", { n: r.count.toLocaleString(language) }),
      color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
      detail: tx("rankDetail", { name: r.name, success: r.success.toLocaleString(language), rate: r.rate ?? stx("missing") }),
    }));
    const siteRank: BarItem[] = sources.sites
      ? siteRows.slice(0, 12).map((s, i) => ({
        key: s.id, label: s.name_zh, value: s.count,
        valueText: tx("countTimes", { n: s.count.toLocaleString(language) }),
        color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
        detail: tx("rankDetailSite", { name: s.id, success: s.success.toLocaleString(language) }),
      }))
      : rankFrom(payload.rankings.site_country, "site_country");
    const kpis = [
      { label: tx("kpiTotalLabel"), value: payload.meta.rows.toLocaleString(language), sub: tx("kpiTotalSub", { max: payload.meta.year_max }) },
      { label: tx("kpiRateLabel"), value: `${total.success_rate ?? stx("missing")}%`, sub: tx("kpiRateSub") },
      { label: tx("kpiYearsLabel"), value: `${years.length}`, sub: `${years[0]} – ${years[years.length - 1]}` },
      { label: tx("kpiSitesLabel"), value: `${siteRows.length || stx("missing")} / ${Object.keys(payload.by_nation).length}`, sub: tx("kpiSitesSub") },
    ];

    if (tab === "overview") {
      const primary = [
        mk("total-all", tx("seriesAll"), total, "all", SERIES_COLORS[0]),
        mk("total-success", tx("seriesSuccess"), total, "success", SERIES_COLORS[1]),
        mk("total-failure", tx("seriesFailure"), total, "failure", SERIES_COLORS[2]),
        mk("total-partial", tx("seriesPartial"), total, "partial", SERIES_COLORS[3]),
      ];
      if (sources.ll2 && ll2) primary.push(ll2);
      return {
        primary, primaryLabel: tx("ovPrimary"),
        secondary: gov && com ? [
          mk("gov", tx("seriesGov"), gov, "all", SERIES_COLORS[1]),
          mk("com", tx("seriesCom"), com, "all", SERIES_COLORS[4]),
        ] : [],
        secondaryLabel: tx("ovSecondary"),
        rank: siteRank, rankLabel: tx("ovRank"),
        kpis, selectable: [],
        note: tx("ovNote"),
      };
    }

    if (tab === "nations" || tab === "success") {
      const matrix = dimension === "provider" ? payload.by_provider
        : dimension === "siteCountry" ? payload.by_site_country : payload.by_nation;
      const label = (id: string) => dimension === "provider" ? id
        : dimension === "siteCountry" ? etx(LAUNCH_SITE_COUNTRY_TEXT, labelOf("site_country", id, payload))
        : etx(LAUNCH_NATION_TEXT, id);
      const rateMode = tab === "success";
      const primary: LaunchSeries[] = [
        ...(rateMode ? [mk("total-rate", tx("seriesGlobalRate"), total, "rate", SERIES_COLORS[0])] : []),
        ...selected.flatMap((id, i) => matrix[id]
          ? [mk(`${id}-main`, label(id), matrix[id], rateMode ? "rate" : "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length])]
          : []),
      ];
      if (!rateMode && sources.siteCountry && dimension !== "siteCountry") {
        selected.forEach((id, i) => {
          const code = NATION_TO_SITE_COUNTRY[id];
          const ys = code ? payload.by_site_country[code] : null;
          if (ys) primary.push(mk(`${code}-site`, tx("siteBasisSuffix", { name: label(id) }), ys, "all",
            SERIES_COLORS[(i + 5) % SERIES_COLORS.length], SOURCES.siteCountry));
        });
      }
      if (sources.ll2 && ll2 && !rateMode) primary.push(ll2);
      const secondary = rateMode
        ? [mk("fail", tx("seriesFailCount"), total, "failure", SERIES_COLORS[1]),
           mk("partial", tx("seriesPartialCount"), total, "partial", SERIES_COLORS[2])]
        : selected.flatMap((id, i) => matrix[id]
          ? [mk(`${id}-rate`, tx("rateOf", { name: label(id) }), matrix[id], "rate", SERIES_COLORS[(i + 1) % SERIES_COLORS.length])]
          : []);
      const rows = payload.rankings[dimension === "provider" ? "provider"
        : dimension === "siteCountry" ? "site_country" : "nation"] ?? [];
      return {
        primary, primaryLabel: rateMode ? tx("natPrimaryRate") : tx("natPrimary"),
        secondary, secondaryLabel: rateMode ? tx("natSecondaryRate") : tx("natSecondary"),
        rank: rateMode
          ? rankFrom([...rows].filter((r) => r.count >= 20).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0)), undefined, "%")
          : rankFrom(rows, dimension === "provider" ? undefined : dimension === "siteCountry" ? "site_country" : undefined),
        rankLabel: rateMode ? tx("natRankRate") : tx("natRank"),
        kpis, selectable: topKeys(matrix, 14).map((id) => ({ id, label: label(id) })),
        note: tx("natNote"),
      };
    }

    if (tab === "types") {
      const matrix = dimension === "orbit" ? payload.by_orbit : payload.by_mission_type;
      const label = (id: string) => etx(dimension === "orbit" ? LAUNCH_ORBIT_TEXT : LAUNCH_MISSION_TYPE_TEXT,
        labelOf(dimension === "orbit" ? "orbit" : "mission_type", id, payload));
      const primary = selected.flatMap((id, i) => matrix[id]
        ? [mk(`${id}-type`, label(id), matrix[id], "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length])]
        : []);
      const other = dimension === "orbit" ? payload.by_mission_type : payload.by_orbit;
      const secondary = topKeys(other, 3).map((id, i) =>
        mk(`${id}-other`, etx(dimension === "orbit" ? LAUNCH_MISSION_TYPE_TEXT : LAUNCH_ORBIT_TEXT,
          labelOf(dimension === "orbit" ? "mission_type" : "orbit", id, payload)),
          other[id], "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length]));
      const rows = payload.rankings[dimension === "orbit" ? "orbit" : "mission_type"] ?? [];
      return {
        primary, primaryLabel: dimension === "orbit" ? tx("typPrimaryOrbit") : tx("typPrimaryMission"),
        secondary, secondaryLabel: dimension === "orbit" ? tx("typSecondaryOrbit") : tx("typSecondaryMission"),
        rank: rankFrom(rows, dimension === "orbit" ? "orbit" : "mission_type"),
        rankLabel: tx("typRank"), kpis,
        selectable: topKeys(matrix, 14).map((id) => ({ id, label: label(id) })),
        note: tx("typNote"),
      };
    }

    // topics：载人 / 探月 / 探火 / 行星与深空（专题标签是已知后端枚举，其余保留原文）
    const keys = Object.keys(payload.topics);
    const primary = keys.map((k, i) => mk(`topic-${k}`, etx(LAUNCH_TOPIC_TEXT, payload.topics[k].label),
      payload.topics[k].series, "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length]));
    const secondary = keys.map((k, i) => mk(`topic-rate-${k}`, tx("rateOf", { name: etx(LAUNCH_TOPIC_TEXT, payload.topics[k].label) }),
      payload.topics[k].series, "rate", SERIES_COLORS[(i + 1) % SERIES_COLORS.length]));
    return {
      primary, primaryLabel: tx("topPrimary"),
      secondary, secondaryLabel: tx("topSecondary"),
      rank: keys.map((k, i) => ({
        key: k, label: etx(LAUNCH_TOPIC_TEXT, payload.topics[k].label), value: payload.topics[k].series.total,
        valueText: tx("countTimes", { n: payload.topics[k].series.total.toLocaleString(language) })
          + ` · ${payload.topics[k].series.success_rate ?? stx("missing")}%`,
        color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
        detail: tx("rankDetail", {
          name: payload.topics[k].label,
          success: payload.topics[k].series.success.reduce((a, b) => a + b, 0).toLocaleString(language),
          rate: payload.topics[k].series.success_rate ?? stx("missing"),
        }),
      })),
      rankLabel: tx("topRank"), kpis, selectable: [],
      note: tx("topNote"),
    };
  }, [payload, siteRows, tab, dimension, selected, sources, from, to, indexed, ll2, language, tx, stx]);

  const activeSources = useMemo(() => [
    SOURCES.archive,
    ...(sources.siteCountry ? [SOURCES.siteCountry] : []),
    ...(sources.ll2 && ll2 ? [SOURCES.ll2] : []),
    ...(sources.sites ? [SOURCES.sites] : []),
  ], [sources, ll2]);

  const primaryAligned = useMemo(() => alignSeries(view?.primary ?? [], { indexed, from, to }, language), [view, indexed, from, to, language]);
  const secondaryAligned = useMemo(() => alignSeries(view?.secondary ?? [], { indexed: false, from, to }, language), [view, from, to, language]);
  const sourceText = activeSources.map((s) => sourceShort(s, language)).join(" + ");

  // ── 等高布局：行高只由浮窗尺寸决定，绝不参考卡片内容高度 ──────────────────
  // 否则"SVG 撑高卡片 → ChartFrame 量到更高 → SVG 再撑高"会正反馈把窗口顶爆。
  const cardCount = 1 + 1 + (view?.secondary.length ? 1 : 0);
  const cols = panelW ? Math.max(1, Math.min(cardCount, Math.floor((panelW - 30) / 350))) : 1;
  const rows = Math.max(1, Math.ceil(cardCount / cols));
  // 顶部固定区估算：页签 + 两行工具条 + 数据源行 + 可选对比行 + KPI + 脚注
  const headH = 40 + 34 + 30 + 30 + (view?.selectable.length ? 32 : 0) + 70 + 80;
  const gridH = panelH ? Math.max(300, Math.min(640, Math.round((panelH - headH) / rows))) : null;
  const fillOn = gridH != null;

  const exportMain = () => {
    if (!primaryAligned.lines.length) return;
    downloadCsv(alignedCsv(primaryAligned, activeSources, language), `ggip-launch-stats-${tab}.csv`);
  };

  const topicEvents = useMemo(() => {
    if (!payload || tab !== "topics") return [];
    return Object.entries(payload.topics)
      .flatMap(([k, t]) => t.events.slice(0, 15).map((e) => ({ ...e, topic: etx(LAUNCH_TOPIC_TEXT, t.label), key: `${k}-${e.date_utc}-${e.mission}` })))
      .sort((a, b) => b.date_utc.localeCompare(a.date_utc)).slice(0, 40);
  }, [payload, tab, language]);

  const tabs = ANALYTICS_TABS.map((id) => [id, etx(LAUNCH_TAB_TEXT, id)] as [AnalyticsTab, string]);

  return (
    <div className="la-root cl-root"><style>{CLIMATE_THEME_CSS}</style>
      <div className="la-toolbar">
        <SubTabs tabs={tabs} value={tab} onChange={switchTab} />
      </div>
      <div className="la-toolbar">
        {(tab === "nations" || tab === "success") && (
          <label>{tx("dimLabel")}
            <select aria-label={tx("dimAria")} value={dimension} onChange={(e) => setDimension(e.target.value as Dimension)}>
              <option value="nation">{tx("dimNation")}</option>
              <option value="siteCountry">{tx("dimSiteCountry")}</option>
              <option value="provider">{tx("dimProvider")}</option>
            </select>
          </label>
        )}
        {tab === "types" && (
          <label>{tx("typesDimLabel")}
            <select aria-label={tx("typesDimAria")} value={dimension} onChange={(e) => setDimension(e.target.value as Dimension)}>
              <option value="mission">{tx("dimMission")}</option>
              <option value="orbit">{tx("dimOrbit")}</option>
            </select>
          </label>
        )}
        <label>{tx("decadeLabel")}
          <select aria-label={tx("decadeAria")} value={decade} onChange={(e) => pickDecade(e.target.value)}>
            {DECADES.map((d) => <option key={d.id} value={d.id}>{etx(LAUNCH_DECADE_TEXT, d.id)}</option>)}
          </select>
        </label>
        <button aria-pressed={indexed} onClick={() => setIndexed((v) => !v)} title={tx("indexTitle")}>
          {tx("indexBtn")}
        </button>
        <button aria-pressed={smooth} onClick={() => setSmooth((v) => !v)}
          title={tx("smoothTitle")}>
          {smooth ? tx("smoothOn") : tx("smoothOff")}
        </button>
        <button aria-pressed={excludeMega} onClick={() => setExcludeMega(!excludeMega)}
          title={tx("megaTitle")}>
          {tx("megaBtn")}
        </button>
        <button onClick={exportMain} disabled={!primaryAligned.lines.length}>{tx("exportCsvBtn")}</button>
      </div>
      <div className="la-toolbar">
        <span style={{ color: "var(--ut-muted)", fontSize: 10.5 }}>{tx("sourcesHeadline")}</span>
        {Object.entries(SOURCES).map(([id, s]) => (
          <button key={id} aria-pressed={!!sources[id]} disabled={id === "archive"}
            title={sourceName(s, language) + (sourceNote(s, language) ? ` · ${sourceNote(s, language)}` : "")}
            onClick={() => toggleSource(id)}
            style={{ opacity: id === "archive" ? 1 : undefined }}>
            {sourceShort(s, language)}{sources[id] ? tx("checkMark") : tx("plusMark")}
          </button>
        ))}
      </div>
      {view?.selectable.length ? (
        <div className="la-toolbar" aria-label={tx("compareAria")}>
          <span style={{ color: "var(--ut-muted)", fontSize: 10.5 }}>{tx("compareHeadline")}</span>
          {view.selectable.map((o) => (
            <button key={o.id} aria-pressed={selected.includes(o.id)} title={o.id} onClick={() => toggleSelected(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="la-scroll">
        {loading && <div className="la-empty" role="status">{tx("loadingMsg")}</div>}
        {error && <div className="la-empty" role="alert">{error}</div>}
        {!loading && !error && payload && view && (
          <>
            <div className="la-kpis">
              {view.kpis.map((k) => (
                <div className="la-kpi" key={k.label}>
                  <div className="la-kpi-label">{k.label}</div>
                  <div className="la-kpi-value">{k.value}</div>
                  <div className="la-kpi-sub">{k.sub}</div>
                </div>
              ))}
            </div>

            <div className="la-sources">
              {activeSources.map((s) => (
                <span key={s.id} className="la-source-chip la-source-on" title={`${sourceName(s, language)} · ${sourceNote(s, language)}`}>
                  {sourceShort(s, language)}
                </span>
              ))}
              <span style={{ color: "var(--ut-muted)", fontSize: 9.5 }}>
                {tx("snapshotWord")} {payload.meta.snapshot_date} · {payload.meta.data_source === "local-data" ? tx("localCopy") : tx("repoSnapshot")} · {payload.meta.license}
                {payload.meta.exclude_mega
                  ? ` · ${tx("excludedMega", { mega: payload.meta.mega_total.toLocaleString(language), rows: payload.meta.rows_effective.toLocaleString(language) })}`
                  : ` · ${tx("includedMega", { mega: payload.meta.mega_total.toLocaleString(language) })}`}
              </span>
            </div>

            {ll2Error && <div className="la-alert" role="alert">{ll2Error}</div>}
            {primaryAligned.rejected.length > 0 && (
              <div className="la-alert" role="alert">
                {tx("unitMismatch", { labels: primaryAligned.rejected.map((r) => `${r.label}（${r.unit}）`).join(language === "zh-CN" ? "、" : ", ") })}
                {tx("unitMismatchHint", { unit: primaryAligned.unit })}
              </div>
            )}

            <div className="la-grid" style={gridH ? { gridAutoRows: `${gridH}px` } : undefined}>
              <div className="la-card">
                {primaryAligned.lines.length ? (
                  <MacroTrendChart
                    times={primaryAligned.times} values={primaryAligned.values}
                    additionalSeries={primaryAligned.additionalSeries}
                    primaryName={`${primaryAligned.lines[0].name} · ${sourceShort(primaryAligned.lines[0].source, language)}`}
                    label={view.primaryLabel} unit={primaryAligned.unit} large smooth={smooth} fill={fillOn}
                    source={`${sourceText} · ${primaryAligned.basePeriod ? tx("basePeriod", { period: primaryAligned.basePeriod }) : tx("rawValues")} · ${tx("missingNoFill")}`}
                  />
                ) : <div className="la-empty">{tx("selectPrompt")}</div>}
              </div>
              <div className="la-card">
                <BarRanking title={view.rankLabel} items={view.rank} valueHead={tx("rankValueHead")} fill={fillOn}
                  source={{ name: sources.sites ? sourceName(SOURCES.sites, language) : sourceName(SOURCES.archive, language),
                    url: SOURCES.archive.url, fetchedAt: payload.meta.snapshot_date }}
                  footNote={tx("csvFoot", { license: payload.meta.license, sources: sourceText })} />
              </div>
              {secondaryAligned.lines.length > 0 && (
                <div className="la-card">
                  <MacroTrendChart
                    times={secondaryAligned.times} values={secondaryAligned.values}
                    additionalSeries={secondaryAligned.additionalSeries}
                    primaryName={`${secondaryAligned.lines[0].name} · ${sourceShort(secondaryAligned.lines[0].source, language)}`}
                    label={view.secondaryLabel} unit={secondaryAligned.unit} smooth={smooth} fill={fillOn}
                    source={`${sourceText} · ${tx("missingNoFill")}`} />
                </div>
              )}
            </div>

            {tab === "topics" && (
              <>
                <div className="la-section-title">{tx("topicSectionTitle")}</div>
                <div className="la-events">
                  <table>
                    <thead><tr><th>{tx("thTime")}</th><th>{tx("thTopic")}</th><th>{tx("thMission")}</th><th>{tx("thRocket")}</th><th>{tx("thSite")}</th><th>{tx("thResult")}</th><th>{tx("thWiki")}</th></tr></thead>
                    <tbody>{topicEvents.map((e) => (
                      <tr key={e.key}>
                        <td>{e.date_utc}</td><td>{e.topic}</td><td>{e.mission || tx("dash")}</td>
                        <td>{e.rocket || tx("dash")}</td><td>{e.site}</td><td>{etx(LAUNCH_OUTCOME_TEXT, e.outcome_zh)}</td>
                        <td>{e.wikipedia ? <a href={e.wikipedia} target="_blank" rel="noreferrer">↗</a> : tx("dash")}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}

            <p className="la-note">
              {view.note}<br />
              <SourceNote name={payload.meta.source} url={payload.meta.source_url}
                fetchedAt={payload.meta.snapshot_date} extra={`${payload.meta.attribution} · ${tx("csvSameSource")}`} />
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default function LaunchAnalyticsWorkspace() {
  const open = useLaunchAnalyticsStore((s) => s.open);
  const tx = useCatalog(LAUNCH_ANALYTICS_TEXT, "launchAnalytics");
  if (!open) return null;
  return (
    <FloatingPanel title={tx("panelTitle")} ariaLabel={tx("panelAria")}
      geom={geom} minW={520} minH={460} onClose={() => useLaunchAnalyticsStore.getState().close()}>
      {(contentSize) => (
        <Content panelW={contentSize?.w ?? null} panelH={contentSize?.h ?? null} />
      )}
    </FloatingPanel>
  );
}
