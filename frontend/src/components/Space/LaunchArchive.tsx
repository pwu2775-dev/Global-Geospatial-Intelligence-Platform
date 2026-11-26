/**
 * 航天面板「历史档案」分区 —— 1957 年至今的全球轨道发射静态档案。
 *
 * 数据源与 /space/launches（LL2 实时近期发射）不同：这里读后端本地快照
 * （mcval.org / Zenodo，LL2 + CelesTrak + GCAT + Wikidata 整合，CC BY 4.0），
 * 不产生上游请求、不受 LL2 15 次/小时限流，可按任意发射场 / 年份 / 结果 /
 * 关键词长期回溯。历史数据不追求实时，需要补近月发射时手动跑更新脚本即可。
 *
 * 图片：构建期用 MediaWiki 批量接口预取主图 URL 落地本地索引（任务/载荷 →
 * 火箭型号 → 发射场逐级兜底），运行时零维基请求；个别仍无图的显示文字占位。
 * 维基「YYYY in spaceflight」年度条目作为延伸阅读入口。
 */

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, MapPin, Search } from "lucide-react";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { LAUNCH_SITES, type LaunchSite } from "../../utils/launchSites";
import { useCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n/createI18n";
import {
  ARCHIVE_SITE_TEXT, LAUNCH_ARCHIVE_TEXT, OUTCOME_TEXT,
} from "../../i18n/catalogs/launchArchiveUi";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";

export interface ArchiveLaunch {
  id: string; date_utc: string; year: number; cospar: string;
  rocket: string; provider: string; provider_type: string;
  site: string; site_zh: string; site_country: string; pad: string;
  outcome: string; outcome_zh: string;
  mission: string; mission_type: string; orbit: string; payloads: string;
  wikipedia: string; wiki_slug: string | null; webcast: string;
  image: string | null; image_title: string | null;
  lat: number | null; lon: number | null;
}

interface ArchiveSite {
  id: string; name_zh: string; country: string; lat: number | null; lon: number | null;
  count: number; success: number; failure: number; first: string; last: string;
}
interface ArchiveMeta {
  rows: number; sites: number; first: string; last: string;
  year_min: number; year_max: number; snapshot_date: string;
  source: string; source_url: string; license: string; attribution: string;
  update_command: string; media_command: string;
  images: number; media_generated: string | null;
}
interface ArchiveResp {
  items: ArchiveLaunch[]; total: number; offset: number; limit: number;
  stats: {
    total: number; success: number; failure: number; partial: number;
    success_rate: number | null; first_year: number | null; last_year: number | null;
    sites: number;
  };
  meta?: ArchiveMeta;
}

const API_BASE = apiClient.defaults.baseURL ?? "/api/v1";
const PAGE_SIZE = 30;
/** 年代筛选：label 为稳定 id（渲染期经 LAUNCH_ARCHIVE_TEXT 解析），from/to 参与查询。 */
const DECADES: { id: string; label: string; from?: number; to?: number }[] = [
  { id: "all", label: "decadeAll" },
  { id: "space-race", label: "1957–69", from: 1957, to: 1969 },
  { id: "70s", label: "decade70s", from: 1970, to: 1979 },
  { id: "80s", label: "decade80s", from: 1980, to: 1989 },
  { id: "90s", label: "decade90s", from: 1990, to: 1999 },
  { id: "00s", label: "decade00s", from: 2000, to: 2009 },
  { id: "10s", label: "decade10s", from: 2010, to: 2019 },
  { id: "20s", label: "decade20s", from: 2020, to: 2099 },
];
/** 结果筛选：label 同为稳定 id（渲染期经 OUTCOME_TEXT 解析）。 */
const OUTCOMES = [
  { id: "", label: "outcomeAll" },
  { id: "success", label: "outcomeSuccess" },
  { id: "failure", label: "outcomeFailure" },
  { id: "partial failure", label: "outcomePartial" },
];

const OUTCOME_COLOR: Record<string, string> = {
  success: "var(--info)", failure: "var(--critical)", "partial failure": "var(--high)",
};

/** 档案 site 名 → 发射场卡片（用于取 Commons 精选实景照做兜底图） */
function siteCard(site: string): LaunchSite | undefined {
  const alias: Record<string, string> = {
    "Kennedy Space Center": "Kennedy Space Center LC-39A",
    "Cape Canaveral Space Force Station": "Cape Canaveral SLC-40",
    "Vandenberg Space Force Base": "Vandenberg SFB SLC-4E",
    "Rocket Lab Launch Complex 1, Mahia": "Rocket Lab Launch Complex 1",
  };
  const key = alias[site] ?? site;
  return LAUNCH_SITES.find((s) => s.nameEn === key || s.nameEn === site);
}

function chipStyle(sel: boolean): React.CSSProperties {
  return {
    padding: "3px 8px", cursor: "pointer", fontSize: 10, whiteSpace: "nowrap",
    border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
    background: sel ? "var(--accent-dim)" : "transparent",
    color: sel ? "var(--accent-hi)" : "var(--text-3)",
  };
}

/** 单条发射的主图：构建期预取的维基主图 → 发射场 Commons 精选照 → 占位。
 *  运行时不再访问 Wikipedia（本机 REST 会被 403），图片 URL 由后端本地索引给出。 */
function LaunchMedia({ item, tx }: { item: ArchiveLaunch; tx: (id: string, values?: Record<string, string | number>) => string }) {
  const [idx, setIdx] = useState(0);
  const sources = useMemo(() => {
    const chain: string[] = [];
    if (item.image) chain.push(item.image);
    const card = siteCard(item.site);
    if (card?.bgFile) {
      chain.push(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(card.bgFile)}?width=720`);
      chain.push(`${API_BASE}/space/launch-site/logo?file=${encodeURIComponent(card.bgFile)}`);
    }
    return chain;
  }, [item.image, item.site]);

  useEffect(() => { setIdx(0); }, [sources]);

  const src = sources[idx];
  return (
    <div style={{ marginBottom: 8 }}>
      {src ? (
        <img src={src} alt={item.mission || item.rocket} referrerPolicy="no-referrer"
          style={{ width: "100%", maxHeight: 168, objectFit: "cover", display: "block", border: "1px solid var(--border)" }}
          onError={() => setIdx((i) => i + 1)} />
      ) : (
        <div style={{ height: 76, border: "1px solid var(--border)", background: "var(--bg-2)",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: "var(--text-3)", fontSize: 10 }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 18, color: "var(--accent-hi)" }}>{item.date_utc.slice(0, 4)}</span>
          <span>{tx("imageFallback", { name: item.mission || item.rocket })}</span>
        </div>
      )}
      {src && item.image_title && (
        <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 3 }}>
          {tx("imageCredit", { title: item.image_title })}
        </div>
      )}
    </div>
  );
}

export default function LaunchArchive({ requestedSite, onSiteConsumed }: {
  requestedSite?: string | null; onSiteConsumed?: () => void;
}) {
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);
  const tx = useCatalog(LAUNCH_ARCHIVE_TEXT, "launchArchive");
  const txOutcome = useCatalog(OUTCOME_TEXT, "launchArchive");
  const txSpace = useCatalog(P6C_SPACE, "p6cSpace");
  const { language } = useI18n();

  /** 已知枚举/发射场 → 当前语言译名；未知原样返回。 */
  const outcomeText = (v: string) => OUTCOME_TEXT[v] ? txOutcome(v) : (v || "");
  const siteText = (id: string, zhName: string): string => {
    const row = ARCHIVE_SITE_TEXT[id];
    if (!row) return language === "zh-CN" && zhName && zhName !== id ? zhName : id;
    return row[language] || id;
  };
  /** 数字按语言格式化（千分位等）。 */
  const num = (n: number | null | undefined): string =>
    n == null ? "—" : n.toLocaleString(language);

  const [sites, setSites] = useState<ArchiveSite[]>([]);
  const [meta, setMeta] = useState<ArchiveMeta | null>(null);
  const [site, setSite] = useState("");
  const [decade, setDecade] = useState("all");
  const [yearFrom, setYearFrom] = useState<number | undefined>();
  const [yearTo, setYearTo] = useState<number | undefined>();
  const [outcome, setOutcome] = useState("");
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<ArchiveResp | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 发射场卡片「查看本场全部历史发射」→ 切页签并预置场筛选；消费后复位避免重复触发
  useEffect(() => {
    if (!requestedSite) return;
    setSite(requestedSite);
    setDecade("all"); setYearFrom(undefined); setYearTo(undefined);
    setOutcome(""); setQuery(""); setDebouncedQ("");
    setPage(0); setExpanded(null);
    onSiteConsumed?.();
  }, [requestedSite, onSiteConsumed]);

  useEffect(() => {
    let cancelled = false;
    apiClient.get<{ sites: ArchiveSite[]; meta: ArchiveMeta }>("/space/launch-archive/sites")
      .then((r) => { if (!cancelled) { setSites(r.data.sites ?? []); setMeta(r.data.meta ?? null); } })
      .catch(() => { if (!cancelled) setError(tx("errSitesIndex")); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(query.trim()), 280);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => { setPage(0); setExpanded(null); }, [site, yearFrom, yearTo, outcome, debouncedQ, order]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError("");
    const params: Record<string, string | number> = {
      limit: PAGE_SIZE, offset: page * PAGE_SIZE, order,
    };
    if (site) params.site = site;                 // 卡片 nameEn 由后端归一
    if (yearFrom) params.year_from = yearFrom;
    if (yearTo) params.year_to = yearTo;
    if (outcome) params.outcome = outcome;
    if (debouncedQ) params.q = debouncedQ;
    apiClient.get<ArchiveResp>("/space/launch-archive", { params })
      .then((r) => { if (!cancelled) { setData(r.data); if (r.data.meta) setMeta(r.data.meta); } })
      .catch(() => { if (!cancelled) setError(tx("errArchive")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [site, yearFrom, yearTo, outcome, debouncedQ, order, page]);

  const stats = data?.stats;
  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;
  const activeSite = useMemo(() => sites.find((s) => s.id === site) ?? null, [sites, site]);

  const pickDecade = (id: string) => {
    setDecade(id);
    const d = DECADES.find((x) => x.id === id);
    setYearFrom(d?.from); setYearTo(d?.to);
  };

  const locate = (it: ArchiveLaunch) => {
    if (it.lat == null || it.lon == null) return;
    flyTo(it.lat, it.lon, 9);
    setSearchMarker({ lat: it.lat, lon: it.lon, label: siteText(it.site, it.site_zh) });
  };

  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7, marginBottom: 9 }}>
        {tx("introTitle")} · <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>
          {meta ? tx("archiveCounts", { rows: num(meta.rows), sites: num(meta.sites) }) : "—"}</span>
        {meta && ` · ${meta.first.slice(0, 10)} → ${meta.snapshot_date}`}
        。{tx("introTail")}
      </div>

      {/* 命中统计 */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4, marginBottom: 9 }}>
        {[
          { label: tx("kpiHitLaunches"), value: stats ? num(stats.total) : "—" },
          { label: tx("kpiSuccessRate"), value: stats?.success_rate != null ? `${stats.success_rate.toLocaleString(language)}%` : "—" },
          { label: tx("kpiYearSpan"), value: stats?.first_year ? (stats.first_year === stats.last_year ? `${stats.first_year}` : `${stats.first_year}–${String(stats.last_year).slice(2)}`) : "—" },
          { label: tx("kpiSitesInvolved"), value: stats ? num(stats.sites) : "—" },
        ].map((c) => (
          <div key={c.label} style={{ border: "1px solid var(--border)", padding: "6px 5px", background: "var(--bg-2)" }}>
            <div className="section-label" style={{ fontSize: 8.5, marginBottom: 3 }}>{c.label}</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 13, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* 发射场筛选（按发射次数降序，中文名优先） */}
      <select value={site} onChange={(e) => setSite(e.target.value)}
        style={{ width: "100%", boxSizing: "border-box", padding: "6px 7px", marginBottom: 6, fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}>
        <option value="">{tx("allSitesOption", { n: num(meta?.sites ?? sites.length) })}</option>
        {sites.map((s) => (
          <option key={s.id} value={s.id}>{s.name_zh === s.id ? siteText(s.id, s.name_zh) : `${siteText(s.id, s.name_zh)} · ${s.id}`}（{num(s.count)}）</option>
        ))}
      </select>

      {/* 年代快捷 */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
        {DECADES.map((d) => (
          <button key={d.id} onClick={() => pickDecade(d.id)} style={chipStyle(decade === d.id)}>
            {/^\d/.test(d.label) ? d.label : tx(d.label)}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 5, marginBottom: 6 }}>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)}
          style={{ flex: 1, minWidth: 0, padding: "5px 6px", fontSize: 10.5, background: "var(--bg-2)",
            color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}>
          {OUTCOMES.map((o) => <option key={o.id} value={o.id}>{/^[a-z]/.test(o.id) ? txOutcome(o.id) : tx(o.label)}</option>)}
        </select>
        <button onClick={() => setOrder((o) => (o === "desc" ? "asc" : "desc"))} style={chipStyle(false)}>
          {order === "desc" ? tx("sortNewest") : tx("sortOldest")}
        </button>
      </div>

      <div style={{ position: "relative", marginBottom: 8 }}>
        <Search size={12} style={{ position: "absolute", left: 7, top: 8, color: "var(--text-3)" }} />
        <input value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder={tx("searchPlaceholder")}
          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px 6px 24px", fontSize: 11,
            background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
      </div>

      {activeSite && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.7, marginBottom: 6, padding: "5px 7px",
          border: "1px solid var(--border)", background: "var(--bg-2)" }}>
          {tx("siteSummary", {
            name: siteText(activeSite.id, activeSite.name_zh), country: activeSite.country,
            count: num(activeSite.count), success: num(activeSite.success), failure: num(activeSite.failure),
            first: activeSite.first.slice(0, 10), last: activeSite.last.slice(0, 10),
          })}
        </div>
      )}

      {loading && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{tx("loading")}</div>}
      {error && <div style={{ fontSize: 11, color: "var(--red)" }}>{error}</div>}

      {!loading && !error && data && (
        <>
          <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
            <span>{tx("recordsTitle")}</span>
            <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
              {data.total ? `${num(page * PAGE_SIZE + 1)}–${num(Math.min((page + 1) * PAGE_SIZE, data.total))} / ${num(data.total)}` : "0"}
            </span>
          </div>

          {data.items.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-3)", padding: "10px 2px", lineHeight: 1.7 }}>
              {tx("emptyState")}
            </div>
          )}

          {data.items.map((it) => {
            const key = it.id || `${it.date_utc}-${it.mission}`;
            const isOpen = expanded === key;
            const color = OUTCOME_COLOR[it.outcome] ?? "var(--text-3)";
            return (
              <div key={key} style={{ borderBottom: "1px solid var(--border-2)" }}>
                <div onClick={() => setExpanded(isOpen ? null : key)}
                  style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 2px", cursor: "pointer" }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: color }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600,
                      whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {it.mission || it.rocket || tx("missingMission")}
                    </div>
                    <div style={{ fontSize: 9, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {[it.rocket, siteText(it.site, it.site_zh), it.pad].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)" }}>{it.date_utc.slice(0, 10)}</div>
                    <div style={{ fontSize: 8.5, color }}>{outcomeText(it.outcome_zh) || outcomeText(it.outcome) || it.outcome_zh}</div>
                  </div>
                </div>

                {isOpen && (
                  <div style={{ padding: "2px 2px 11px" }}>
                    <LaunchMedia item={it} tx={tx} />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3px 8px", fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.75 }}>
                      <div>{tx("launchTime")}：<span style={{ fontFamily: "var(--font-mono)" }}>{it.date_utc} UTC</span></div>
                      <div>{tx("result")}：<span style={{ color }}>{outcomeText(it.outcome)}</span></div>
                      <div>{tx("rocket")}：{it.rocket || "—"}</div>
                      <div>{tx("operator")}：{it.provider || "—"}{it.provider_type ? `（${it.provider_type === "government" ? tx("operatorGov") : tx("operatorComm")}）` : ""}</div>
                      <div>{tx("missionType")}：{it.mission_type || "—"}</div>
                      <div>{tx("orbit")}：{it.orbit || "—"}</div>
                      <div>{tx("pad")}：{it.pad || "—"}</div>
                      <div>COSPAR：{it.cospar || "—"}</div>
                      <div>{tx("siteName")}：{siteText(it.site, it.site_zh)}</div>
                      <div>{tx("payloads")}：{it.payloads || "0"}</div>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 9 }}>
                      {it.lat != null && it.lon != null && (
                        <button onClick={() => locate(it)} style={{ display: "flex", alignItems: "center", gap: 4,
                          padding: "4px 8px", fontSize: 10, cursor: "pointer", border: "1px solid var(--accent)",
                          background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
                          <MapPin size={11} />{tx("locateSite")}
                        </button>
                      )}
                      <button onClick={() => setSite(it.site)} style={chipStyle(false)}>{tx("filterThisSite")}</button>
                      <a href={`https://en.wikipedia.org/wiki/${it.year}_in_spaceflight`} target="_blank" rel="noopener noreferrer"
                        style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 10,
                          textDecoration: "none", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                        {tx("yearWiki", { year: it.year })} <ExternalLink size={10} />
                      </a>
                      {it.wikipedia && (
                        <a href={it.wikipedia} target="_blank" rel="noopener noreferrer"
                          style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 10,
                            textDecoration: "none", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                          {tx("missionWiki")} <ExternalLink size={10} />
                        </a>
                      )}
                      {it.webcast && (
                        <a href={it.webcast} target="_blank" rel="noopener noreferrer"
                          style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 10,
                            textDecoration: "none", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                          {tx("webcast")} <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {totalPages > 1 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 10 }}>
              <button disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}
                style={{ ...chipStyle(false), opacity: page === 0 ? 0.4 : 1 }}>{tx("prevPage")}</button>
              <span style={{ fontSize: 10, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
                {page + 1} / {totalPages}
              </span>
              <button disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}
                style={{ ...chipStyle(false), opacity: page + 1 >= totalPages ? 0.4 : 1 }}>{tx("nextPage")}</button>
            </div>
          )}
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 11, lineHeight: 1.65,
        borderTop: "1px solid var(--border-2)", paddingTop: 7 }}>
        {tx("footerSource", {
          source: meta?.source ?? "mcval.org / Zenodo", license: meta?.license ?? "CC BY 4.0",
          images: num(meta?.images), snapshot: meta?.snapshot_date ?? "—",
          updateCmd: meta?.update_command ?? txSpace("archiveUpdateFallback"), mediaCmd: meta?.media_command ?? txSpace("archiveMediaFallback"),
        })}
      </div>
    </div>
  );
}
