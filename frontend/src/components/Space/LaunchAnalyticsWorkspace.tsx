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
  fromYearSeries, labelOf,
  type LaunchSeries, type LaunchStatsPayload, type YearSeries,
} from "../../utils/launchStats";
import "./launchAnalytics.css";

const geom = makePanelGeom(1120, 780, 45);

interface SiteRow { id: string; name_zh: string; count: number; success: number }

/** 运营方所属国 → 发射场所在国代码，用于把两种口径叠加到同一张图（仅主要国家）。 */
const NATION_TO_SITE_COUNTRY: Record<string, string> = {
  "美国": "USA", "俄罗斯/苏联": "Russia", "中国": "China", "欧洲": "French Guiana",
  "日本": "Japan", "印度": "India", "韩国": "South Korea", "伊朗": "Iran",
  "以色列": "Israel", "澳大利亚/英国": "Australia",
};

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
    }).catch(() => { if (!cancelled) setError("统计聚合或发射场索引加载失败，请确认历史发射档案快照可用"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [excludeMega]);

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
          id: "ll2-recent", label: "近 30 天发射（LL2 实时）", unit: "次",
          color: SERIES_COLORS[7], source: SOURCES.ll2,
          points: [...counts.entries()].map(([t, v]) => ({ t, v })),
        });
      })
      .catch(() => {
        if (!cancelled) setLl2Error("LL2 免费层限流或暂不可达，本次未接入该源；曲线仍使用本地档案快照");
      });
    return () => { cancelled = true; };
  }, [sources.ll2, payload]);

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
      fromYearSeries(id, label, ys, field, years, source, color, from, to);
    const total = payload.total["全部发射"];
    const gov = payload.by_provider_type["government"];
    const com = payload.by_provider_type["commercial"];
    const rankFrom = (rows: { id: string; name: string; count: number; success: number; rate: number | null }[],
                      dim?: string, unit = "次"): BarItem[] => rows.slice(0, 12).map((r, i) => ({
      key: r.id, label: dim ? labelOf(dim, r.id, payload) : r.name,
      value: unit === "%" ? (r.rate ?? 0) : r.count,
      valueText: unit === "%" ? `${r.rate ?? "—"}%` : `${r.count.toLocaleString("zh-CN")} 次`,
      color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
      detail: `${r.name} · 成功 ${r.success} · 成功率 ${r.rate ?? "—"}%`,
    }));
    const siteRank: BarItem[] = sources.sites
      ? siteRows.slice(0, 12).map((s, i) => ({
        key: s.id, label: s.name_zh, value: s.count,
        valueText: `${s.count.toLocaleString("zh-CN")} 次`,
        color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
        detail: `${s.id} · 成功 ${s.success} 次`,
      }))
      : rankFrom(payload.rankings.site_country, "site_country");
    const kpis = [
      { label: "档案发射总数", value: payload.meta.rows.toLocaleString("zh-CN"), sub: `1957–${payload.meta.year_max}` },
      { label: "整体成功率", value: `${total.success_rate ?? "—"}%`, sub: "成功 / 全部发射" },
      { label: "覆盖年份", value: `${years.length}`, sub: `${years[0]} – ${years[years.length - 1]}` },
      { label: "发射场 / 国家口径", value: `${siteRows.length || "—"} / ${Object.keys(payload.by_nation).length}`, sub: "发射场数 / 归类国家数" },
    ];

    if (tab === "overview") {
      const primary = [
        mk("total-all", "全部发射", total, "all", SERIES_COLORS[0]),
        mk("total-success", "成功", total, "success", SERIES_COLORS[1]),
        mk("total-failure", "失败", total, "failure", SERIES_COLORS[2]),
        mk("total-partial", "部分失败", total, "partial", SERIES_COLORS[3]),
      ];
      if (sources.ll2 && ll2) primary.push(ll2);
      return {
        primary, primaryLabel: "全球逐年发射次数",
        secondary: gov && com ? [
          mk("gov", "政府/公共部门", gov, "all", SERIES_COLORS[1]),
          mk("com", "商业运营方", com, "all", SERIES_COLORS[4]),
        ] : [],
        secondaryLabel: "政府 vs 商业发射趋势",
        rank: siteRank, rankLabel: "发射场累计发射次数 TOP 12",
        kpis, selectable: [],
        note: "「全部发射」含失败与部分失败；LL2 实时源只覆盖近 30 天，与全历史档案口径不同，"
          + "叠加时仅用于近期对照，不代表两套目录可相加。",
      };
    }

    if (tab === "nations" || tab === "success") {
      const matrix = dimension === "provider" ? payload.by_provider
        : dimension === "siteCountry" ? payload.by_site_country : payload.by_nation;
      const label = (id: string) => dimension === "provider" ? id
        : labelOf(dimension === "siteCountry" ? "site_country" : "nation", id, payload);
      const rateMode = tab === "success";
      const primary: LaunchSeries[] = [
        ...(rateMode ? [mk("total-rate", "全球成功率", total, "rate", SERIES_COLORS[0])] : []),
        ...selected.flatMap((id, i) => matrix[id]
          ? [mk(`${id}-main`, label(id), matrix[id], rateMode ? "rate" : "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length])]
          : []),
      ];
      if (!rateMode && sources.siteCountry && dimension !== "siteCountry") {
        selected.forEach((id, i) => {
          const code = NATION_TO_SITE_COUNTRY[id];
          const ys = code ? payload.by_site_country[code] : null;
          if (ys) primary.push(mk(`${code}-site`, `${label(id)}（发射场口径）`, ys, "all",
            SERIES_COLORS[(i + 5) % SERIES_COLORS.length], SOURCES.siteCountry));
        });
      }
      if (sources.ll2 && ll2 && !rateMode) primary.push(ll2);
      const secondary = rateMode
        ? [mk("fail", "失败次数", total, "failure", SERIES_COLORS[1]),
           mk("partial", "部分失败次数", total, "partial", SERIES_COLORS[2])]
        : selected.flatMap((id, i) => matrix[id]
          ? [mk(`${id}-rate`, `${label(id)} 成功率`, matrix[id], "rate", SERIES_COLORS[(i + 1) % SERIES_COLORS.length])]
          : []);
      const rows = payload.rankings[dimension === "provider" ? "provider"
        : dimension === "siteCountry" ? "site_country" : "nation"] ?? [];
      return {
        primary, primaryLabel: rateMode ? "逐年发射成功率" : "各国 / 各组织逐年发射次数",
        secondary, secondaryLabel: rateMode ? "逐年失败与部分失败次数" : "所选实体逐年成功率",
        rank: rateMode
          ? rankFrom([...rows].filter((r) => r.count >= 20).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0)), undefined, "%")
          : rankFrom(rows, dimension === "provider" ? undefined : dimension === "siteCountry" ? "site_country" : undefined),
        rankLabel: rateMode ? "成功率 TOP 12（样本 ≥ 20 次）" : "累计发射次数 TOP 12",
        kpis, selectable: topKeys(matrix, 14).map((id) => ({ id, label: label(id) })),
        note: "「国家」按运营方所属国/集团归类；勾选「发射场口径」可把同一档案按发射场所在国"
          + "重算的序列叠加对比，两者定义不同、不可相加。成功率 = 成功次数 / 全部发射。",
      };
    }

    if (tab === "types") {
      const matrix = dimension === "orbit" ? payload.by_orbit : payload.by_mission_type;
      const label = (id: string) => labelOf(dimension === "orbit" ? "orbit" : "mission_type", id, payload);
      const primary = selected.flatMap((id, i) => matrix[id]
        ? [mk(`${id}-type`, label(id), matrix[id], "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length])]
        : []);
      const other = dimension === "orbit" ? payload.by_mission_type : payload.by_orbit;
      const secondary = topKeys(other, 3).map((id, i) =>
        mk(`${id}-other`, labelOf(dimension === "orbit" ? "mission_type" : "orbit", id, payload),
          other[id], "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length]));
      const rows = payload.rankings[dimension === "orbit" ? "orbit" : "mission_type"] ?? [];
      return {
        primary, primaryLabel: dimension === "orbit" ? "各目标轨道逐年发射次数" : "各任务类型逐年发射次数",
        secondary, secondaryLabel: dimension === "orbit" ? "主要任务类型趋势（对照）" : "主要目标轨道趋势（对照）",
        rank: rankFrom(rows, dimension === "orbit" ? "orbit" : "mission_type"),
        rankLabel: "累计次数 TOP 12", kpis,
        selectable: topKeys(matrix, 14).map((id) => ({ id, label: label(id) })),
        note: "任务类型与目标轨道来自 Launch Library 2 的任务标注；「政府/机密」等大类占比高，"
          + "不等同于载荷的物理分类。未标注项单独成类，不并入其它类别。",
      };
    }

    // topics：载人 / 探月 / 探火 / 行星与深空
    const keys = Object.keys(payload.topics);
    const primary = keys.map((k, i) => mk(`topic-${k}`, payload.topics[k].label,
      payload.topics[k].series, "all", SERIES_COLORS[(i + 1) % SERIES_COLORS.length]));
    const secondary = keys.map((k, i) => mk(`topic-rate-${k}`, `${payload.topics[k].label} 成功率`,
      payload.topics[k].series, "rate", SERIES_COLORS[(i + 1) % SERIES_COLORS.length]));
    return {
      primary, primaryLabel: "载人航天与深空探测逐年发射次数",
      secondary, secondaryLabel: "各专题逐年成功率",
      rank: keys.map((k, i) => ({
        key: k, label: payload.topics[k].label, value: payload.topics[k].series.total,
        valueText: `${payload.topics[k].series.total} 次 · ${payload.topics[k].series.success_rate ?? "—"}%`,
        color: SERIES_COLORS[(i + 1) % SERIES_COLORS.length],
        detail: `${payload.topics[k].label} · 成功 ${payload.topics[k].series.success.reduce((a, b) => a + b, 0)} 次`,
      })),
      rankLabel: "专题累计发射次数与成功率", kpis, selectable: [],
      note: "专题按任务类型、目标轨道与任务名关键词识别，专题之间允许重叠（如 Apollo 11"
        + " 同时计入载人航天与探月），不等于各航天机构的官方任务分类；关键词口径见后端 launch_stats.py。",
    };
  }, [payload, siteRows, tab, dimension, selected, sources, from, to, indexed, ll2]);

  const activeSources = useMemo(() => [
    SOURCES.archive,
    ...(sources.siteCountry ? [SOURCES.siteCountry] : []),
    ...(sources.ll2 && ll2 ? [SOURCES.ll2] : []),
    ...(sources.sites ? [SOURCES.sites] : []),
  ], [sources, ll2]);

  const primaryAligned = useMemo(() => alignSeries(view?.primary ?? [], { indexed, from, to }), [view, indexed, from, to]);
  const secondaryAligned = useMemo(() => alignSeries(view?.secondary ?? [], { indexed: false, from, to }), [view, from, to]);
  const sourceText = activeSources.map((s) => s.short).join(" + ");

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
    downloadCsv(alignedCsv(primaryAligned, activeSources), `ggip-launch-stats-${tab}.csv`);
  };

  const topicEvents = useMemo(() => {
    if (!payload || tab !== "topics") return [];
    return Object.entries(payload.topics)
      .flatMap(([k, t]) => t.events.slice(0, 15).map((e) => ({ ...e, topic: t.label, key: `${k}-${e.date_utc}-${e.mission}` })))
      .sort((a, b) => b.date_utc.localeCompare(a.date_utc)).slice(0, 40);
  }, [payload, tab]);

  return (
    <div className="la-root cl-root"><style>{CLIMATE_THEME_CSS}</style>
      <div className="la-toolbar">
        <SubTabs tabs={ANALYTICS_TABS} value={tab} onChange={switchTab} />
      </div>
      <div className="la-toolbar">
        {(tab === "nations" || tab === "success") && (
          <label>口径
            <select aria-label="统计口径" value={dimension} onChange={(e) => setDimension(e.target.value as Dimension)}>
              <option value="nation">运营方所属国/集团</option>
              <option value="siteCountry">发射场所在国</option>
              <option value="provider">运营机构</option>
            </select>
          </label>
        )}
        {tab === "types" && (
          <label>维度
            <select aria-label="任务维度" value={dimension} onChange={(e) => setDimension(e.target.value as Dimension)}>
              <option value="mission">任务类型</option>
              <option value="orbit">目标轨道</option>
            </select>
          </label>
        )}
        <label>年代
          <select aria-label="年代范围" value={decade} onChange={(e) => pickDecade(e.target.value)}>
            {DECADES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </label>
        <button aria-pressed={indexed} onClick={() => setIndexed((v) => !v)} title="把各序列按首个共同非零年份归一为 100，便于比较量级不同的对象">
          共同基期 = 100
        </button>
        <button aria-pressed={smooth} onClick={() => setSmooth((v) => !v)}
          title="在原始折线与平滑曲线（Catmull-Rom，仍经过每个数据点）之间切换">
          {smooth ? "平滑曲线" : "原始折线"}
        </button>
        <button aria-pressed={excludeMega} onClick={() => setExcludeMega(!excludeMega)}
          title="星链等巨型星座近年约占总发射 1/3，剔除后可观察其余活动的真实趋势；两种口径分别缓存，切换即时">
          剔除巨型星座（星链等）
        </button>
        <button onClick={exportMain} disabled={!primaryAligned.lines.length}>导出当前曲线 CSV</button>
      </div>
      <div className="la-toolbar">
        <span style={{ color: "var(--ut-muted)", fontSize: 10.5 }}>已接入数据源</span>
        {Object.entries(SOURCES).map(([id, s]) => (
          <button key={id} aria-pressed={!!sources[id]} disabled={id === "archive"}
            title={s.name + (s.note ? ` · ${s.note}` : "")}
            onClick={() => toggleSource(id)}
            style={{ opacity: id === "archive" ? 1 : undefined }}>
            {s.short}{sources[id] ? " ✓" : " ＋"}
          </button>
        ))}
      </div>
      {view?.selectable.length ? (
        <div className="la-toolbar" aria-label="叠加对比对象">
          <span style={{ color: "var(--ut-muted)", fontSize: 10.5 }}>叠加对比（最多 5 条）</span>
          {view.selectable.map((o) => (
            <button key={o.id} aria-pressed={selected.includes(o.id)} title={o.id} onClick={() => toggleSelected(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="la-scroll">
        {loading && <div className="la-empty" role="status">正在聚合历史发射统计…</div>}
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
                <span key={s.id} className="la-source-chip la-source-on" title={`${s.name} · ${s.note ?? ""}`}>
                  {s.short}
                </span>
              ))}
              <span style={{ color: "var(--ut-muted)", fontSize: 9.5 }}>
                快照 {payload.meta.snapshot_date} · {payload.meta.data_source === "local-data" ? "本地数据页副本" : "仓库内置快照"} · {payload.meta.license}
                {payload.meta.exclude_mega ? ` · 已剔除巨型星座 ${payload.meta.mega_total} 次（含 ${payload.meta.rows_effective} 次）` : ` · 含巨型星座 ${payload.meta.mega_total} 次`}
              </span>
            </div>

            {ll2Error && <div className="la-alert" role="alert">{ll2Error}</div>}
            {primaryAligned.rejected.length > 0 && (
              <div className="la-alert" role="alert">
                单位不一致、未加入曲线：{primaryAligned.rejected.map((r) => `${r.label}（${r.unit}）`).join("、")}。
                本图单位为 {primaryAligned.unit}；成功率请切到「成功率」专题查看。
              </div>
            )}

            <div className="la-grid" style={gridH ? { gridAutoRows: `${gridH}px` } : undefined}>
              <div className="la-card">
                {primaryAligned.lines.length ? (
                  <MacroTrendChart
                    times={primaryAligned.times} values={primaryAligned.values}
                    additionalSeries={primaryAligned.additionalSeries}
                    primaryName={`${primaryAligned.lines[0].name} · ${primaryAligned.lines[0].source.short}`}
                    label={view.primaryLabel} unit={primaryAligned.unit} large smooth={smooth} fill={fillOn}
                    source={`${sourceText} · ${primaryAligned.basePeriod ? `共同基期 ${primaryAligned.basePeriod}=100` : "原始值"} · 缺失不补零`}
                  />
                ) : <div className="la-empty">请在上方选择要叠加的对比对象。</div>}
              </div>
              <div className="la-card">
                <BarRanking title={view.rankLabel} items={view.rank} valueHead="累计次数" fill={fillOn}
                  source={{ name: sources.sites ? SOURCES.sites.name : SOURCES.archive.name,
                    url: SOURCES.archive.url, fetchedAt: payload.meta.snapshot_date }}
                  footNote={`${payload.meta.license} · 数据源：${sourceText}`} />
              </div>
              {secondaryAligned.lines.length > 0 && (
                <div className="la-card">
                  <MacroTrendChart
                    times={secondaryAligned.times} values={secondaryAligned.values}
                    additionalSeries={secondaryAligned.additionalSeries}
                    primaryName={`${secondaryAligned.lines[0].name} · ${secondaryAligned.lines[0].source.short}`}
                    label={view.secondaryLabel} unit={secondaryAligned.unit} smooth={smooth} fill={fillOn}
                    source={`${sourceText} · 缺失不补零`} />
                </div>
              )}
            </div>

            {tab === "topics" && (
              <>
                <div className="la-section-title">专题任务清单（各专题最近 15 条，合并按时间倒序）</div>
                <div className="la-events">
                  <table>
                    <thead><tr><th>时间 UTC</th><th>专题</th><th>任务 / 载荷</th><th>运载火箭</th><th>发射场</th><th>结果</th><th>维基</th></tr></thead>
                    <tbody>{topicEvents.map((e) => (
                      <tr key={e.key}>
                        <td>{e.date_utc}</td><td>{e.topic}</td><td>{e.mission || "—"}</td>
                        <td>{e.rocket || "—"}</td><td>{e.site}</td><td>{e.outcome_zh}</td>
                        <td>{e.wikipedia ? <a href={e.wikipedia} target="_blank" rel="noreferrer">↗</a> : "—"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}

            <p className="la-note">
              {view.note}<br />
              <SourceNote name={payload.meta.source} url={payload.meta.source_url}
                fetchedAt={payload.meta.snapshot_date} extra={`${payload.meta.attribution} · 曲线与表格使用同一份对齐结果，可导出长表 CSV`} />
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default function LaunchAnalyticsWorkspace() {
  const open = useLaunchAnalyticsStore((s) => s.open);
  if (!open) return null;
  return (
    <FloatingPanel title="航天发射统计与分析 · 1957 至今" ariaLabel="航天发射统计与分析工作区"
      geom={geom} minW={520} minH={460} onClose={() => useLaunchAnalyticsStore.getState().close()}>
      {(contentSize) => (
        <Content panelW={contentSize?.w ?? null} panelH={contentSize?.h ?? null} />
      )}
    </FloatingPanel>
  );
}
