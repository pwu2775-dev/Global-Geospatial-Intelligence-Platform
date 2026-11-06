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
const DECADES: { id: string; label: string; from?: number; to?: number }[] = [
  { id: "all", label: "全部年代" },
  { id: "space-race", label: "1957–69", from: 1957, to: 1969 },
  { id: "70s", label: "70 年代", from: 1970, to: 1979 },
  { id: "80s", label: "80 年代", from: 1980, to: 1989 },
  { id: "90s", label: "90 年代", from: 1990, to: 1999 },
  { id: "00s", label: "00 年代", from: 2000, to: 2009 },
  { id: "10s", label: "10 年代", from: 2010, to: 2019 },
  { id: "20s", label: "20 年代", from: 2020, to: 2099 },
];
const OUTCOMES = [
  { id: "", label: "全部结果" },
  { id: "success", label: "成功" },
  { id: "failure", label: "失败" },
  { id: "partial failure", label: "部分失败" },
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
function LaunchMedia({ item }: { item: ArchiveLaunch }) {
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
          <span>{item.mission || item.rocket} · 暂无可用图片</span>
        </div>
      )}
      {src && item.image_title && (
        <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 3 }}>
          图片：Wikipedia / Wikimedia Commons「{item.image_title}」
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
      .catch(() => { if (!cancelled) setError("发射场索引加载失败"); });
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
      .catch(() => { if (!cancelled) setError("历史档案读取失败，请检查本地快照是否完整"); })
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
    setSearchMarker({ lat: it.lat, lon: it.lon, label: it.site_zh });
  };

  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7, marginBottom: 9 }}>
        全球轨道发射历史档案 · <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>
          {meta ? `${meta.rows.toLocaleString()} 次 / ${meta.sites} 个发射场` : "—"}</span>
        {meta && ` · ${meta.first.slice(0, 10)} → ${meta.snapshot_date}`}
        。本地静态快照，无需联网拉取发射清单；可按发射场、年代、结果与任务关键词回溯。
        近 30 天的发射仍由「历史发射」页签的 LL2 实时链路提供。
      </div>

      {/* 命中统计 */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4, marginBottom: 9 }}>
        {[
          { label: "命中发射", value: stats ? stats.total.toLocaleString() : "—" },
          { label: "成功率", value: stats?.success_rate != null ? `${stats.success_rate}%` : "—" },
          { label: "年份跨度", value: stats?.first_year ? (stats.first_year === stats.last_year ? `${stats.first_year}` : `${stats.first_year}–${String(stats.last_year).slice(2)}`) : "—" },
          { label: "涉及发射场", value: stats ? stats.sites : "—" },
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
        <option value="">全部发射场（{meta?.sites ?? sites.length}）</option>
        {sites.map((s) => (
          <option key={s.id} value={s.id}>{s.name_zh === s.id ? s.id : `${s.name_zh} · ${s.id}`}（{s.count} 次）</option>
        ))}
      </select>

      {/* 年代快捷 */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
        {DECADES.map((d) => (
          <button key={d.id} onClick={() => pickDecade(d.id)} style={chipStyle(decade === d.id)}>{d.label}</button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 5, marginBottom: 6 }}>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)}
          style={{ flex: 1, minWidth: 0, padding: "5px 6px", fontSize: 10.5, background: "var(--bg-2)",
            color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }}>
          {OUTCOMES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <button onClick={() => setOrder((o) => (o === "desc" ? "asc" : "desc"))} style={chipStyle(false)}>
          {order === "desc" ? "最新在前 ↓" : "最早在前 ↑"}
        </button>
      </div>

      <div style={{ position: "relative", marginBottom: 8 }}>
        <Search size={12} style={{ position: "absolute", left: 7, top: 8, color: "var(--text-3)" }} />
        <input value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="任务 / 载荷 / 火箭 / 运营方 / COSPAR 编号…"
          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px 6px 24px", fontSize: 11,
            background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
      </div>

      {activeSite && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.7, marginBottom: 6, padding: "5px 7px",
          border: "1px solid var(--border)", background: "var(--bg-2)" }}>
          {activeSite.name_zh} · {activeSite.country} · 累计 {activeSite.count} 次
          （成功 {activeSite.success} / 失败 {activeSite.failure}），
          首次 {activeSite.first.slice(0, 10)}，最近 {activeSite.last.slice(0, 10)}
        </div>
      )}

      {loading && <div style={{ fontSize: 11, color: "var(--text-3)" }}>检索中…</div>}
      {error && <div style={{ fontSize: 11, color: "var(--red)" }}>{error}</div>}

      {!loading && !error && data && (
        <>
          <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
            <span>发射记录</span>
            <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
              {data.total ? `${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, data.total)} / ${data.total}` : "0"}
            </span>
          </div>

          {data.items.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-3)", padding: "10px 2px", lineHeight: 1.7 }}>
              没有匹配的发射记录。试试放宽年代或清空关键词。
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
                      {it.mission || it.rocket || "（任务名缺失）"}
                    </div>
                    <div style={{ fontSize: 9, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {[it.rocket, it.site_zh, it.pad].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)" }}>{it.date_utc.slice(0, 10)}</div>
                    <div style={{ fontSize: 8.5, color }}>{it.outcome_zh}</div>
                  </div>
                </div>

                {isOpen && (
                  <div style={{ padding: "2px 2px 11px" }}>
                    <LaunchMedia item={it} />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3px 8px", fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.75 }}>
                      <div>发射时间：<span style={{ fontFamily: "var(--font-mono)" }}>{it.date_utc} UTC</span></div>
                      <div>结果：<span style={{ color }}>{it.outcome_zh}</span></div>
                      <div>运载火箭：{it.rocket || "—"}</div>
                      <div>运营方：{it.provider || "—"}{it.provider_type ? `（${it.provider_type === "government" ? "政府" : "商业"}）` : ""}</div>
                      <div>任务类型：{it.mission_type || "—"}</div>
                      <div>目标轨道：{it.orbit || "—"}</div>
                      <div>工位：{it.pad || "—"}</div>
                      <div>COSPAR：{it.cospar || "—"}</div>
                      <div>发射场：{it.site_zh}</div>
                      <div>编目载荷：{it.payloads || "0"}</div>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 9 }}>
                      {it.lat != null && it.lon != null && (
                        <button onClick={() => locate(it)} style={{ display: "flex", alignItems: "center", gap: 4,
                          padding: "4px 8px", fontSize: 10, cursor: "pointer", border: "1px solid var(--accent)",
                          background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
                          <MapPin size={11} />定位发射场
                        </button>
                      )}
                      <button onClick={() => setSite(it.site)} style={chipStyle(false)}>只看本场发射</button>
                      <a href={`https://en.wikipedia.org/wiki/${it.year}_in_spaceflight`} target="_blank" rel="noopener noreferrer"
                        style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 10,
                          textDecoration: "none", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                        {it.year} 年维基航天纪事 <ExternalLink size={10} />
                      </a>
                      {it.wikipedia && (
                        <a href={it.wikipedia} target="_blank" rel="noopener noreferrer"
                          style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 10,
                            textDecoration: "none", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                          任务维基 <ExternalLink size={10} />
                        </a>
                      )}
                      {it.webcast && (
                        <a href={it.webcast} target="_blank" rel="noopener noreferrer"
                          style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", fontSize: 10,
                            textDecoration: "none", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                          发射影像 <ExternalLink size={10} />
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
                style={{ ...chipStyle(false), opacity: page === 0 ? 0.4 : 1 }}>上一页</button>
              <span style={{ fontSize: 10, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
                {page + 1} / {totalPages}
              </span>
              <button disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}
                style={{ ...chipStyle(false), opacity: page + 1 >= totalPages ? 0.4 : 1 }}>下一页</button>
            </div>
          )}
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 11, lineHeight: 1.65,
        borderTop: "1px solid var(--border-2)", paddingTop: 7 }}>
        数据源：{meta?.source ?? "mcval.org / Zenodo"}（{meta?.license ?? "CC BY 4.0"}），
        整合 Launch Library 2（The Space Devs）、CelesTrak SATCAT、Jonathan McDowell GCAT 与 Wikidata；
        图片来自 Wikipedia / Wikimedia Commons（{meta?.images?.toLocaleString() ?? "—"} 次发射已预取主图，版权归原权利人）。
        快照截至 {meta?.snapshot_date ?? "—"}，历史数据低频更新（后端运行 {meta?.update_command ?? "更新脚本"}，
        新快照后重跑 {meta?.media_command ?? "图片索引脚本"}）。
      </div>
    </div>
  );
}
