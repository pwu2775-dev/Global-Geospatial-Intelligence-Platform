/**
 * 航天面板 — 独立侧栏标签，汇总发射事件（/space/launches，Launch Library 2）：
 * 即将发射(upcoming) + 历史发射(previous)，含任务图/火箭图。
 * 之前这个数据源只接了地图图层（「图层」面板的「航天」分组，橙色圆点），没有
 * 独立入口——用户点开地图上的点才能看到单条详情，看不到全局列表/统计/检索，
 * 也完全没有历史发射数据（后端只有 upcoming 一条链路）。
 * 面板自行拉取数据（不复用地图图层的 GeoJSON source），关闭对应图层不影响本面板。
 */

import { useEffect, useMemo, useState } from "react";
import SolarOpenButton from "./SolarOpenButton";
import EnterSolarSystemButton from "./EnterSolarSystemButton";
import LaunchAnalyticsOpenButton from "./LaunchAnalyticsOpenButton";
import AstroOpenButton from "./AstroOpenButton";
import LaunchSites from "./LaunchSites";
import SpaceOrgs from "./SpaceOrgs";
import ResearchSites from "./ResearchSites";
import LaunchArchive from "./LaunchArchive";
import DeepSpaceTab from "./DeepSpaceTab";
import { useSolarLinkStore } from "../../store/solarLinkStore";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { useSpaceUiStore } from "../../store/spaceUiStore";
import { useI18n, asLoose } from "../../i18n";
import type { TLoose } from "../../i18n/engine";
import { formatDateTime } from "../../i18n/format";

interface LaunchProps {
  id: string; name: string; net: string | null;
  status: string | null; status_abbrev: string | null;
  provider: string | null; rocket: string | null;
  mission_name: string | null; mission_type: string | null;
  pad_name: string | null; location: string | null;
  image: string | null;
}
interface LaunchFeature { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: LaunchProps }
interface LaunchResp { type: "FeatureCollection"; features: LaunchFeature[]; meta: { count: number; source: string; error?: string } }

type Kind = "upcoming" | "previous" | "archive" | "sites" | "orgs" | "research" | "deep";

const KIND_TABS: { id: Kind; label: string }[] = [
  { id: "upcoming", label: "space.tabUpcoming" }, { id: "previous", label: "space.tabPrevious" },
  { id: "archive", label: "space.tabArchive" },
  { id: "sites", label: "space.tabSites" }, { id: "orgs", label: "space.tabOrgs" },
  { id: "research", label: "space.tabResearch" }, { id: "deep", label: "space.tabDeep" },
];

const DAYS_OPTIONS: { id: number; label: string }[] = [
  { id: 7, label: "space.d7" }, { id: 14, label: "space.d14" }, { id: 30, label: "space.d30" },
];

// LL2 status_abbrev 常见取值 → 展示色，未识别的落到默认灰
const STATUS_COLOR: Record<string, string> = {
  Go: "var(--live)", TBD: "var(--amber)", TBC: "var(--amber)", Hold: "var(--amber)",
  "In Flight": "var(--info)", Success: "var(--info)", Failure: "var(--critical)", "Partial Failure": "var(--high)",
};

function fmtNet(net: string | null, kind: Kind, t: TLoose, lang: "zh-CN" | "en" | "ja"): { abs: string; badge: string } {
  if (!net) return { abs: t("space.timeTbd"), badge: "" };
  const d = new Date(net);
  if (Number.isNaN(d.getTime())) return { abs: t("space.timeTbd"), badge: "" };
  const abs = formatDateTime(d, lang) + ` ${t("space.localTime")}`;
  const diffH = Math.abs(d.getTime() - Date.now()) / 3_600_000;
  const unit = diffH < 24 ? t("space.hours", { n: Math.max(1, Math.round(diffH)) }) : t("space.days", { n: Math.floor(diffH / 24) });
  const badge = kind === "upcoming" ? `T- ${unit}` : t("space.ago", { unit });
  return { abs, badge };
}

export default function SpacePanel() {
  const { t, language } = useI18n();
  const tl = asLoose(t);
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);

  const [kind, setKind] = useState<Kind>("upcoming");
  const [days, setDays] = useState(14);
  const [data, setData] = useState<LaunchResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  // 科研分区的在轨望远镜点「发射场详情」→ 切到发射场页签，由 LaunchSites 展开卡片
  const focusSiteId = useSpaceUiStore((s) => s.focusSiteId);
  const archiveSite = useSpaceUiStore((s) => s.archiveSite);
  const clearArchiveSite = useSpaceUiStore((s) => s.clearArchiveSite);
  useEffect(() => { if (focusSiteId) setKind("sites"); }, [focusSiteId]);
  // 发射场详情点「查看本场全部历史发射」→ 切到历史档案页签
  useEffect(() => { if (archiveSite) setKind("archive"); }, [archiveSite]);

  // 太阳系工作区详情卡的「在航天面板查看」→ 直接切到深空任务页签
  const deepRequest = useSolarLinkStore((st) => st.deepBody);
  useEffect(() => { if (deepRequest) setKind("deep"); }, [deepRequest]);

  // 切换 upcoming/previous 时之前选的运营方/展开项可能对不上新列表，清空避免误导
  useEffect(() => { setProvider(""); setExpanded(null); setSearchMarker(null); }, [kind, setSearchMarker]);

  useEffect(() => {
    // "历史档案"/"发射场"/"机构"/"科研"分区组件自取数据，不需要发射时间线
    if (kind === "archive" || kind === "sites" || kind === "orgs" || kind === "research" || kind === "deep") { setLoading(false); setData(null); return; }
    let cancelled = false;
    setLoading(true); setError("");
    apiClient.get<LaunchResp>("/space/launches", { params: { days, kind } })
      .then((r) => { if (!cancelled) setData(r.data); })
      .catch(() => { if (!cancelled) setError(t("space.loadError")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days, kind]);

  useEffect(() => () => setSearchMarker(null), [setSearchMarker]);

  const all = useMemo(() => {
    const sorted = (data?.features ?? []).slice()
      .sort((a, b) => (a.properties.net ?? "").localeCompare(b.properties.net ?? ""));
    // 即将发射：最近的排最前面（升序）；历史发射：最新发生的排最前面（降序）
    return kind === "upcoming" ? sorted : sorted.reverse();
  }, [data, kind]);

  const providers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of all) {
      const p = f.properties.provider;
      if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    return [...counts.entries()].sort(([, a], [, b]) => b - a).slice(0, 12);
  }, [all]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((f) => {
      const p = f.properties;
      if (provider && p.provider !== provider) return false;
      if (!q) return true;
      return [p.name, p.mission_name, p.provider, p.rocket, p.pad_name, p.location]
        .some((v) => v?.toLowerCase().includes(q));
    });
  }, [all, provider, query]);

  const open = (f: LaunchFeature) => {
    const id = f.properties.id ?? f.properties.name;
    const closing = expanded === id;
    setExpanded(closing ? null : id);
    if (closing) { setSearchMarker(null); return; }
    const [lon, lat] = f.geometry.coordinates;
    flyTo(lat, lon, 8);
    setSearchMarker({ lat, lon, label: f.properties.name });
  };

  return (
    <div style={{ fontSize: 12 }}>
      <EnterSolarSystemButton variant="panel" />
      <SolarOpenButton />
      <LaunchAnalyticsOpenButton />
      {/* 天文观测工作台：与上面两个工作台同款入口，浮窗由 AstroHost 全局挂载 */}
      <AstroOpenButton />
      {kind !== "archive" && kind !== "deep" && (
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        {t("space.intro")}
      </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4, marginBottom: 8 }}>
        {KIND_TABS.map((tab) => {
          const sel = kind === tab.id;
          return (
            <button key={tab.id} onClick={() => setKind(tab.id)} style={{
              padding: "7px 3px", cursor: "pointer", fontSize: 11, fontWeight: sel ? 700 : 400,
              border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
              background: sel ? "var(--accent-dim)" : "transparent",
              color: sel ? "var(--accent-hi)" : "var(--text-3)",
            }}>{t(tab.label as "space.tabUpcoming")}</button>
          );
        })}
      </div>

      {/* 历史档案：1957 年至今全量轨道发射本地快照，按发射场/年代/结果/关键词检索 */}
      {kind === "archive" && <LaunchArchive requestedSite={archiveSite} onSiteConsumed={clearArchiveSite} />}

      {/* 发射场分区：卡片墙 + 详情（自带数据链路，统计/窗口过滤均不适用） */}
      {kind === "sites" && <LaunchSites focusSiteId={focusSiteId} />}

      {/* 机构分区：与发射场同一套卡片设计，按 LL2 provider 过滤承办发射 */}
      {kind === "orgs" && <SpaceOrgs />}

      {/* 科研分区：地面天文台/深空网（预设表同源）+ 在轨空间望远镜 */}
      {kind === "research" && <ResearchSites />}

      {/* 深空任务：月球 / 火星轨道器与着陆点、深空探测器，与太阳系工作区双向跳转 */}
      {kind === "deep" && <DeepSpaceTab onOpenLaunches={(q) => { setKind("upcoming"); setQuery(q); }} />}

      {kind !== "archive" && kind !== "sites" && kind !== "orgs" && kind !== "research" && kind !== "deep" && (
      <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 10 }}>
        <div style={{ border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" }}>
          <div className="section-label" style={{ marginBottom: 4 }}>{t("space.inWindow")}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
            {data?.meta.count ?? "—"}
          </div>
        </div>
        <div style={{ border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" }}>
          <div className="section-label" style={{ marginBottom: 4 }}>{t("space.providers")}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
            {providers.length}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
        {DAYS_OPTIONS.map((d) => {
          const sel = days === d.id;
          return (
            <button key={d.id} onClick={() => setDays(d.id)} style={{
              flex: 1, padding: "6px 4px", cursor: "pointer", fontSize: 11, fontWeight: sel ? 700 : 400,
              border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
              background: sel ? "var(--accent-dim)" : "transparent",
              color: sel ? "var(--accent-hi)" : "var(--text-3)",
            }}>{kind === "upcoming" ? t("space.future") : t("space.past")}{" "}{t(d.label as "space.d7")}</button>
          );
        })}
      </div>

      {providers.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
          <button onClick={() => setProvider("")} style={{
            fontSize: 10, padding: "2px 8px", cursor: "pointer",
            border: `1px solid ${provider === "" ? "var(--accent)" : "var(--border-2)"}`,
            background: provider === "" ? "var(--accent-dim)" : "transparent",
            color: provider === "" ? "var(--accent-hi)" : "var(--text-3)",
          }}>{t("space.allProviders")}</button>
          {providers.map(([p, count]) => {
            const sel = provider === p;
            return (
              <button key={p} onClick={() => setProvider(sel ? "" : p)} style={{
                fontSize: 10, padding: "2px 8px", cursor: "pointer",
                border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
                background: sel ? "var(--accent-dim)" : "transparent",
                color: sel ? "var(--accent-hi)" : "var(--text-3)",
              }}>{p} ({count})</button>
            );
          })}
        </div>
      )}

      <input
        value={query} onChange={(e) => setQuery(e.target.value)}
        placeholder={t("space.filterPlaceholder")}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", marginBottom: 8, fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      />

      {loading && <div style={{ color: "var(--text-3)", fontSize: 11 }}>{t("common.loading")}…</div>}
      {error && <div style={{ color: "var(--red)", fontSize: 11 }}>{error}</div>}
      {!loading && !error && data?.meta.error && (
        <div style={{ color: "var(--red)", fontSize: 11 }}>{data.meta.error}</div>
      )}

      {!loading && !error && !data?.meta.error && (
        <>
          <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span>{t("space.results")}</span>
            <span style={{ color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{filtered.length}</span>
          </div>

          {filtered.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7, padding: "8px 2px" }}>
              {t("space.noResults")}
            </div>
          )}

          <div>
            {filtered.map((f) => {
              const p = f.properties;
              const id = p.id ?? p.name;
              const isExpanded = expanded === id;
              const { abs, badge } = fmtNet(p.net, kind, tl, language);
              const color = (p.status_abbrev && STATUS_COLOR[p.status_abbrev]) ?? "var(--text-3)";
              return (
                <div key={id} style={{ borderBottom: "1px solid var(--border-2)" }}>
                  <div onClick={() => open(f)} style={{
                    display: "flex", alignItems: "center", gap: 8, padding: "6px 2px", cursor: "pointer",
                  }}>
                    <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: color }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: 9, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {[p.provider, p.pad_name].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ fontSize: 9.5, fontFamily: "var(--font-mono)", fontWeight: 700, color }}>{badge}</div>
                      <div style={{ fontSize: 8, color: "var(--text-3)" }}>{p.status ?? "—"}</div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div style={{ padding: "0 2px 10px" }}>
                      {p.image && (
                        <img
                          src={p.image} alt={p.name} referrerPolicy="no-referrer"
                          style={{ width: "100%", maxHeight: 160, objectFit: "cover", border: "1px solid var(--border)", marginBottom: 6, display: "block" }}
                          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                        />
                      )}
                      <div style={{ fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.8 }}>
                        <div>{t("space.window")} {abs}</div>
                        {p.mission_name && <div>{t("space.mission")} {p.mission_name}{p.mission_type ? `（${p.mission_type}）` : ""}</div>}
                        {p.rocket && <div>{t("space.rocket")} {p.rocket}</div>}
                        {p.location && <div>{t("space.site")} {p.location}</div>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      </>
      )}

      {kind !== "archive" && kind !== "deep" && (
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, lineHeight: 1.6 }}>
        {t("space.sourceNote")}
      </div>
      )}
    </div>
  );
}
