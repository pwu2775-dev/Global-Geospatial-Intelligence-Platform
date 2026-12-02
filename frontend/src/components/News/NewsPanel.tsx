/**
 * 侧栏「新闻」面板：政治 / 经济 / 冲突 / 中文分类页签 + 搜索 + 国家筛选 + 信源组开关。
 *
 * 数据全部来自后端 /api/v1/news*（后端统一抓取 RSS，前端不直连）；条目只含标题、
 * 链接、来源、时间与短摘要，点击跳原文（safeUrl），版权归各出版方。
 * 信源开关按组持久化（newsStore → localStorage）；Google News 搜索组默认关闭并
 * 常驻条款说明。国家筛选由「新闻（按国家聚合）」图层点击联动（newsStore）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Settings2, X } from "lucide-react";
import { fetchNews, fetchNewsByCountry, fetchNewsSources,
  type NewsCatalogSource, type NewsFeedResponse, type NewsItem,
  type NewsSourcesResponse } from "../../api/news";
import { safeUrl } from "../../utils/html";
import { useCatalog } from "../../i18n/catalog";
import { COUNTRY_NAMES } from "../../i18n/catalogs/countryNames";
import { textOf } from "../../i18n/catalog";
import { NEWS_PANEL_TEXT, NEWS_GROUP_TEXT_ID, NEWS_TERMS_TEXT_ID } from "../../i18n/catalogs/newsPanelUi";
import { NEWS_AI_TEXT } from "../../i18n/catalogs/newsAi";
import { useNewsStore } from "../../store/newsStore";
import { useLanguage } from "../../i18n";
import { askAi, newsPrompt } from "../../utils/askAi";
import { AiIcon } from "../common/AiIndicators";
import { isDemo } from "../../demo";
import { DEMO_TEXT, NO_DEMO_TEXT } from "../../i18n/catalogs/demo";
import { useCatalog as useDemoCatalog } from "../../i18n/catalog";
import NewsAiBrief from "./NewsAiBrief";

type Tab = "all" | "politics" | "economy" | "conflict" | "zh";
const TABS: { id: Tab; labelId: "tabAll" | "tabPolitics" | "tabEconomy" | "tabConflict" | "tabChinese" }[] = [
  { id: "all", labelId: "tabAll" },
  { id: "politics", labelId: "tabPolitics" },
  { id: "economy", labelId: "tabEconomy" },
  { id: "conflict", labelId: "tabConflict" },
  { id: "zh", labelId: "tabChinese" },
];

const TIER_COLOR: Record<number, string> = { 1: "#ff6a5e", 2: "#ffa940", 3: "#5ab0e6", 4: "#8c9bab" };

const sideWrap: React.CSSProperties = { minWidth: 0, whiteSpace: "normal" };

/** 组的默认启用：目录里该组任一源 enabled_default 即视为默认开（google_news 组默认关）。 */
function groupDefaultEnabled(sources: NewsCatalogSource[] | null, group: string): boolean {
  if (!sources) return group !== "google_news";
  const rows = sources.filter(s => s.group === group);
  return rows.length > 0 && rows.some(s => s.enabled_default);
}

export default function NewsPanel() {
  const t = useCatalog(NEWS_PANEL_TEXT, "newsPanelUi");
  const aiT = useCatalog(NEWS_AI_TEXT, "newsAi");
  const txDemo = useDemoCatalog(isDemo ? DEMO_TEXT : NO_DEMO_TEXT, "demo");
  const language = useLanguage();
  const countryFilter = useNewsStore(s => s.countryFilter);
  const setCountryFilter = useNewsStore(s => s.setCountryFilter);
  const groupsPref = useNewsStore(s => s.groups);
  const setGroups = useNewsStore(s => s.setGroups);

  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [hours, setHours] = useState(24);
  const [data, setData] = useState<NewsFeedResponse | null>(null);
  const [sources, setSources] = useState<NewsSourcesResponse | null>(null);
  const [countryNames, setCountryNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const countryAbortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(() => setTick(n => n + 1), []);

  // 组参数：用户改过开关才传 groups；全关时不再请求（后端 groups 为空会回退默认）
  const groupsParam = useMemo(() => {
    if (!groupsPref) return undefined;
    const enabled = Object.entries(groupsPref).filter(([, v]) => v).map(([k]) => k);
    return enabled.length ? enabled.join(",") : "";
  }, [groupsPref]);
  const allGroupsOff = groupsParam === "";

  const load = useCallback(() => {
    if (allGroupsOff) { setData(null); setLoading(false); setFailed(false); return; }
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setLoading(true);
    const params: Record<string, string | number> = { hours, limit: 150 };
    if (tab === "zh") params.lang = "zh";
    else if (tab !== "all") params.category = tab;
    if (q.trim()) params.q = q.trim();
    if (countryFilter) params.country = countryFilter;
    if (groupsParam) params.groups = groupsParam;
    fetchNews(params, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setData(result);
        setFailed(false);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const e = err as { name?: string } | null;
        if (e?.name === "CanceledError") return;
        setFailed(true);
        setLoading(false);
      });
  }, [allGroupsOff, countryFilter, groupsParam, hours, q, tab]);

  useEffect(() => { load(); return () => abortRef.current?.abort(); }, [load, tick]);

  // 信源目录（设置区 + 组开关默认值）；国家下拉选项来自按国家聚合（与地图图层同一接口）
  useEffect(() => {
    const controller = new AbortController();
    fetchNewsSources(controller.signal)
      .then(resp => { if (!controller.signal.aborted) setSources(resp); })
      .catch(() => { /* 设置区拿不到时只隐藏补充说明，不影响列表 */ });
    return () => controller.abort();
  }, [tick]);

  useEffect(() => {
    const controller = new AbortController();
    countryAbortRef.current = controller;
    const params: Record<string, string | number> = { hours };
    if (tab === "zh") params.lang = "zh";
    else if (tab !== "all") params.category = tab;
    if (q.trim()) params.q = q.trim();
    if (groupsParam) params.groups = groupsParam;
    fetchNewsByCountry(params, controller.signal)
      .then(resp => {
        if (controller.signal.aborted) return;
        const names: Record<string, string> = {};
        for (const f of resp.features) {
          const iso3 = f.properties.iso3;
          const row = iso3 ? COUNTRY_NAMES[iso3 as keyof typeof COUNTRY_NAMES] : undefined;
          names[f.properties.iso2] = row ? textOf(language, row, "countryNames", String(iso3)) : f.properties.iso2;
        }
        setCountryNames(names);
      })
      .catch(() => { /* 国家下拉拿不到时隐藏筛选 */ });
    return () => controller.abort();
  }, [groupsParam, hours, language, q, tab, tick]);

  const ago = (ts: number | null) => {
    if (!ts) return "";
    const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
    if (m < 1) return t("justNow");
    if (m < 60) return t("minutesAgo", { n: m });
    if (m < 1440) return t("hoursAgo", { n: Math.round(m / 60) });
    return t("daysAgo", { n: Math.round(m / 1440) });
  };

  const toggleGroup = (group: string) => {
    const current = groupsPref?.[group] ?? groupDefaultEnabled(sources?.sources ?? null, group);
    setGroups({ ...(groupsPref ?? {}), [group]: !current });
  };

  const groupIds = useMemo(() => {
    const ids = sources?.groups?.length ? sources.groups
      : ["general", "economy", "conflict", "think_tank", "official", "chinese", "japanese", "google_news"];
    return ids.filter(g => NEWS_GROUP_TEXT_ID[g]);
  }, [sources]);

  const groupCount = (group: string) => (sources?.sources ?? []).filter(s => s.group === group).length;
  const groupTermsId = (group: string) => {
    const row = (sources?.sources ?? []).find(s => s.group === group);
    return row ? NEWS_TERMS_TEXT_ID[row.terms_note_id] : undefined;
  };

  const items = data?.items ?? [];
  const failedSources = (data?.sources ?? []).filter(s => s.status === "failed");

  return <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 10, ...sideWrap }}>
    <NewsAiBrief country={countryFilter} />
    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <input
        value={q} onChange={e => setQ(e.target.value)} placeholder={t("searchPlaceholder")}
        aria-label={t("searchPlaceholder")}
        style={{ flex: 1, minWidth: 120, boxSizing: "border-box", padding: "5px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}
      />
      <select className="select" aria-label={t("hoursWindow")} value={hours}
        onChange={e => setHours(Number(e.target.value))} style={{ fontSize: 11 }}>
        <option value={6}>{t("hours6")}</option>
        <option value={24}>{t("hours24")}</option>
        <option value={72}>{t("hours72")}</option>
      </select>
      <button type="button" className="btn" onClick={refresh} aria-label={t("refresh")}
        style={{ fontSize: 11, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}>
        <RefreshCw size={12} aria-hidden />{t("refresh")}
      </button>
      <button type="button" className="btn" onClick={() => setSettingsOpen(o => !o)}
        aria-expanded={settingsOpen} aria-label={t("settingsTitle")}
        style={{ fontSize: 11, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}>
        <Settings2 size={12} aria-hidden />{settingsOpen ? t("settingsClose") : t("settingsOpen")}
      </button>
    </div>

    <div role="group" aria-label={t("title")} style={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
      {TABS.map(({ id, labelId }) => (
        <button key={id} type="button" className={`btn ${tab === id ? "active" : ""}`} aria-pressed={tab === id}
          onClick={() => setTab(id)} style={{ fontSize: 11 }}>{t(labelId)}</button>
      ))}
      {data && <span style={{ marginLeft: "auto", fontSize: 10, color: "var(--text-3)" }}>
        {t("totalLabel", { n: data.total.toLocaleString() })}
      </span>}
    </div>

    {Object.keys(countryNames).length > 0 && (
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-2)", flexWrap: "wrap" }}>
        {t("countryFilter")}
        <select className="select" aria-label={t("countryFilter")} value={countryFilter ?? ""}
          onChange={e => setCountryFilter(e.target.value || null)} style={{ fontSize: 11, maxWidth: "100%" }}>
          <option value="">{t("countryAll")}</option>
          {Object.entries(countryNames).map(([iso2, name]) => (
            <option key={iso2} value={iso2}>{name}</option>
          ))}
        </select>
        {countryFilter && (
          <button type="button" onClick={() => setCountryFilter(null)} aria-label={t("clearCountry")}
            style={{ display: "inline-flex", alignItems: "center", gap: 2, padding: "1px 6px", fontSize: 10,
              cursor: "pointer", background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)" }}>
            <X size={10} aria-hidden />{countryNames[countryFilter] ?? countryFilter}
          </button>
        )}
      </label>
    )}

    {settingsOpen && (
      <div style={{ border: "1px solid var(--border-2)", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)" }}>{t("settingsTitle")}</div>
        <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.5 }}>{t("settingsHint")}</div>
        {groupIds.map(group => {
          const enabled = groupsPref?.[group] ?? groupDefaultEnabled(sources?.sources ?? null, group);
          const termsId = groupTermsId(group);
          const isGoogle = group === "google_news";
          return (
            <div key={group} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 11 }}>
                <input type="checkbox" checked={enabled}
                  onChange={() => toggleGroup(group)} aria-label={t(NEWS_GROUP_TEXT_ID[group])} />
                <span style={sideWrap}>{t(NEWS_GROUP_TEXT_ID[group])}</span>
                <span style={{ marginLeft: "auto", fontSize: 10, color: "var(--text-3)" }}>
                  {t("groupSources", { n: groupCount(group) })}
                </span>
              </label>
              {(termsId || isGoogle) && (
                <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5, paddingLeft: 22, ...sideWrap }}>
                  {termsId ? t(termsId) : ""}
                  {isGoogle ? ` ${t("googleNewsNote")}` : ""}
                </div>
              )}
            </div>
          );
        })}
      </div>
    )}

    {loading && !failed && <div role="status" style={{ color: "var(--text-3)", fontSize: 11 }}>{t("loading")}</div>}
    {failed && <div role="alert" style={{ color: "var(--red, #ff5050)", fontSize: 11 }}>{isDemo ? txDemo("unavailableQuery") : t("failed")}</div>}
    {!loading && !failed && items.length === 0 && (
      <div style={{ color: "var(--text-3)", fontSize: 11, lineHeight: 1.7 }}>{t("empty")}</div>
    )}

    <div style={{ display: "flex", flexDirection: "column" }}>
      {items.map((it: NewsItem) => (
        <article key={it.id} style={{ padding: "7px 2px", borderBottom: "1px solid var(--border-2)", ...sideWrap }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5, flexWrap: "wrap" }}>
            <span style={{ color: TIER_COLOR[it.tier] ?? "var(--text-3)", border: `1px solid ${TIER_COLOR[it.tier] ?? "var(--border-2)"}`,
              padding: "0 4px", lineHeight: "13px", fontWeight: 700 }}
              title={t(`tierTitle${Math.min(4, Math.max(1, it.tier))}` as const)}>{t("tierBadge", { n: it.tier })}</span>
            <span style={{ color: "var(--text-2)", fontWeight: 600 }}>{it.source_name}</span>
            {it.state_affiliated && (
              <span title={t("stateMediaTitle")} style={{ color: "var(--gold, #d8a840)", border: "1px solid var(--gold, #d8a840)",
                padding: "0 4px", lineHeight: "13px", cursor: "help" }}>{t("stateMedia")}</span>
            )}
            <span style={{ marginLeft: "auto", color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{ago(it.time_ts)}</span>
          </div>
          <div style={{ margin: "3px 0 1px", fontSize: 11.5, lineHeight: 1.45 }}>
            <a href={safeUrl(it.url)} target="_blank" rel="noopener noreferrer"
              style={{ color: "var(--text-1)", fontWeight: 600, textDecoration: "none" }}>
              {it.title}
            </a>
          </div>
          {it.summary && <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.5, ...sideWrap }}>{it.summary}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 2, fontSize: 9.5, color: "var(--text-3)", flexWrap: "wrap" }}>
            {it.cluster_size > 1 && <span>{t("clusterMore", { n: it.cluster_size - 1 })}</span>}
            <a href={safeUrl(it.url)} target="_blank" rel="noopener noreferrer"
              style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--accent-hi)" }}>
              <ExternalLink size={10} aria-hidden />{t("readOriginal")}
            </a>
            {!isDemo && (
              <button type="button"
                onClick={() => askAi(newsPrompt({ title: it.title, source_name: it.source_name, url: it.url, time: it.time }, language))}
                style={{ display: "inline-flex", alignItems: "center", gap: 2, padding: 0, border: "none",
                  background: "transparent", color: "var(--accent-hi)", cursor: "pointer", fontSize: 9.5 }}>
                <AiIcon size={11} />{aiT("askAiButton")}
              </button>
            )}
          </div>
        </article>
      ))}
    </div>

    {failedSources.length > 0 && (
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
        {t("sourcesStatus")}: {failedSources.map(s => `${s.name ?? s.id} ${t(s.status === "failed" ? "sourceFailed" : s.status === "throttled" ? "sourceThrottled" : "sourceEmpty")}`).join(" · ")}
      </div>
    )}
    <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, ...sideWrap }}>{t("note")}</div>
  </div>;
}
