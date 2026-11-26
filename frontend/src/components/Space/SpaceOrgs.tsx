/**
 * 航天机构分区（SpacePanel 第四页签）——全球主要航天机构/企业卡片墙。
 *
 * 视觉与交互沿用发射场分区（LaunchSites.tsx）同一套设计：
 *  · 卡片左侧文字区压暗、右侧照片清晰（单侧水平渐变），背景图 = 精选 Commons
 *    实景照片（spaceOrgs.ts bgFile，已核验）或维基条目主图，objectFit: cover
 *    防挤压；右下角机构真实 Logo（Commons，无合规 Logo 自动隐藏），左侧国旗；
 *  · 点击卡片 → 详情：简介、当地时间/当前天气（总部所在地）、本机构承办的
 *    未来发射与历史发射（复用 /space/launches 30 分钟缓存按 provider 内存过滤，
 *    不新增上游请求）、定位总部与关联发射场、中英维基链接。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, ExternalLink, MapPin } from "lucide-react";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { SPACE_ORGS, localizeSpaceOrg, type SpaceOrg } from "../../utils/spaceOrgs";
import { LAUNCH_SITES, localizeLaunchSite } from "../../utils/launchSites";
import { useI18n } from "../../i18n";
import { fill, textOf, useCatalog } from "../../i18n/catalog";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";
import { LAUNCH_SITES_UI_TEXT } from "../../i18n/catalogs/launchSitesUi";
import { SPACE_ORG_KINDS } from "../../i18n/catalogs/spaceOrgs";
import { cityClock, weatherLabel } from "../../utils/cityWatch";
import { fetchCurrentWeather } from "../../api/weather";
import type { CurrentWeather } from "../../types";

const API_BASE = apiClient.defaults.baseURL ?? "/api/v1";

interface LaunchProps {
  id: string; name: string; net: string | null;
  status: string | null; status_abbrev: string | null;
  provider: string | null; rocket: string | null;
  pad_name: string | null; location: string | null; location_id?: number;
  image: string | null;
}
interface LaunchFeature { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: LaunchProps }
interface LaunchResp { type: "FeatureCollection"; features: LaunchFeature[]; meta: { count: number; source: string; error?: string } }

interface OrgMedia { thumbnail: string | null; image: string | null; description: string | null; wikipedia_url: string | null }

const STATUS_COLOR: Record<string, string> = {
  Go: "var(--live)", TBD: "var(--amber)", TBC: "var(--amber)", Hold: "var(--amber)",
  "In Flight": "var(--info)", Success: "var(--info)", Failure: "var(--critical)", "Partial Failure": "var(--high)",
};

function badge(net: string | null, kind: "upcoming" | "previous", language: Parameters<typeof textOf>[0]): { text: string; color: string } {
  if (!net) return { text: "TBD", color: "var(--text-3)" };
  const d = new Date(net);
  if (Number.isNaN(d.getTime())) return { text: "TBD", color: "var(--text-3)" };
  const diffH = Math.abs(d.getTime() - Date.now()) / 3_600_000;
  const text = (id: string) => textOf(language, LAUNCH_SITES_UI_TEXT[id], "launchSites", id);
  const unit = diffH < 24
    ? fill(text("hoursUnit"), { n: Math.max(1, Math.round(diffH)) })
    : fill(text("daysUnit"), { n: Math.floor(diffH / 24) });
  return { text: kind === "upcoming" ? `T- ${unit}` : fill(text("beforeAgo"), { unit }), color: "var(--text-2)" };
}

/** 维基 REST summary 直连（浏览器 TLS 指纹可达），失败回落 后端代理。 */
async function orgMedia(slug: string): Promise<OrgMedia> {
  try {
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`);
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    return {
      thumbnail: (d.thumbnail || {}).source ?? null,
      image: (d.originalimage || {}).source ?? null,
      description: d.description ?? null,
      wikipedia_url: ((d.content_urls || {}).desktop || {}).page ?? null,
    };
  } catch {
    const r = await apiClient.get<OrgMedia>(`/space/launch-site/media`, { params: { slug } });
    return r.data;
  }
}

/** 机构 Logo：Commons 直连 → 后端代理 → 隐藏（两级降级）。 */
function OrgLogo({ file, alt, title }: { file: string; alt: string; title: string }) {
  const [idx, setIdx] = useState(0);
  const srcs = [
    `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=140`,
    `${API_BASE}/space/launch-site/logo?file=${encodeURIComponent(file)}`,
  ];
  if (idx >= srcs.length) return null;
  return (
    <img src={srcs[idx]} alt={alt} title={title} referrerPolicy="no-referrer" loading="lazy"
      style={{ height: 20, maxWidth: 76, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 0 2px rgba(0,0,0,0.95)) drop-shadow(0 1px 3px rgba(0,0,0,0.85))" }}
      onError={() => setIdx((i) => i + 1)} />
  );
}

export default function SpaceOrgs() {
  const { language } = useI18n();
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  const txSite = useCatalog(LAUNCH_SITES_UI_TEXT, "launchSites");
  const orgs = useMemo(() => SPACE_ORGS.map((org) => localizeSpaceOrg(org, language)), [language]);
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [media, setMedia] = useState<Record<string, OrgMedia | "failed">>({});
  const [launches, setLaunches] = useState<{ upcoming: LaunchFeature[]; previous: LaunchFeature[] }>({ upcoming: [], previous: [] });
  const [launchError, setLaunchError] = useState("");
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  const [weatherErr, setWeatherErr] = useState(false);
  const [now, setNow] = useState(Date.now());

  const org = orgs.find((o) => o.id === activeId) ?? null;
  const detailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (org && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [org?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 无 bgFile 的机构：惰性拉维基主图（详情简介 + 卡片背景兜底）
  useEffect(() => {
    let cancelled = false;
    for (const o of SPACE_ORGS) {
      if (o.bgFile || media[o.wikiEn]) continue;
      orgMedia(o.wikiEn)
        .then((m) => { if (!cancelled) setMedia((mm) => ({ ...mm, [o.wikiEn]: m })); })
        .catch(() => { if (!cancelled) setMedia((mm) => ({ ...mm, [o.wikiEn]: "failed" })); });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 承办发射：复用 /space/launches 上游缓存，按 provider 内存过滤
  useEffect(() => {
    let cancelled = false;
    setLaunchError("");
    const load = async (kind: "upcoming" | "previous") => {
      const r = await apiClient.get<LaunchResp>("/space/launches", { params: { days: 30, kind } });
      return r.data.features.filter((f) => f.properties.provider != null);
    };
    Promise.all([load("upcoming"), load("previous")])
      .then(([up, prev]) => { if (!cancelled) setLaunches({ upcoming: up, previous: prev }); })
      .catch(() => { if (!cancelled) setLaunchError("errLaunches"); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!org) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [org]);

  useEffect(() => {
    if (!org) { setWeather(null); setWeatherErr(false); return; }
    let cancelled = false;
    const ac = new AbortController();
    setWeather(null); setWeatherErr(false);
    fetchCurrentWeather(org.hqLat, org.hqLon, ac.signal)
      .then((w) => { if (!cancelled) setWeather(w); })
      .catch(() => { if (!cancelled && !ac.signal.aborted) setWeatherErr(true); });
    return () => { cancelled = true; ac.abort(); };
  }, [org]);

  const byOrg = useMemo(() => {
    if (!org) return { up: [] as LaunchFeature[], prev: [] as LaunchFeature[] };
    const match = (f: LaunchFeature) => org.providers.includes(f.properties.provider ?? "");
    const up = launches.upcoming.filter(match)
      .sort((a, b) => (a.properties.net ?? "").localeCompare(b.properties.net ?? "")).slice(0, 8);
    const prev = launches.previous.filter(match)
      .sort((a, b) => (b.properties.net ?? "").localeCompare(a.properties.net ?? "")).slice(0, 8);
    return { up, prev };
  }, [org, launches]);

  const open = (o: SpaceOrg) => {
    const closing = activeId === o.id;
    setActiveId(closing ? null : o.id);
    if (closing) { setSearchMarker(null); return; }
    flyTo(o.hqLat, o.hqLon, 8);
    setSearchMarker({ lat: o.hqLat, lon: o.hqLon, label: `${o.name} · ${o.hqName}` });
  };

  const locateHq = (o: SpaceOrg) => {
    flyTo(o.hqLat, o.hqLon, 10);
    setSearchMarker({ lat: o.hqLat, lon: o.hqLon, label: `${o.name} · ${o.hqName}` });
  };

  const locateSite = (siteId: string) => {
    const s = LAUNCH_SITES.find((x) => x.id === siteId);
    if (!s) return;
    flyTo(s.lat, s.lon, 9);
    setSearchMarker({ lat: s.lat, lon: s.lon, label: localizeLaunchSite(s, language).name });
  };

  const bgOf = (o: SpaceOrg): { src: string; curated: boolean } | null => {
    if (o.bgFile) return {
      src: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(o.bgFile)}?width=640`,
      curated: true,
    };
    const m = media[o.wikiEn];
    return m && m !== "failed" ? { src: m.thumbnail || m.image || "", curated: false } : null;
  };

  // 总部时区：按国家/经度映射 IANA 时区（与顶部城市天气条同源的 Intl 方式）
  const clock = org ? orgClock(org) : null;
  function orgClock(o: SpaceOrg) {
    // 依据总部经度/国家映射 IANA 时区（近似，仅总部时钟展示用）
    const lon = o.hqLon;
    const tz =
      lon > 130 ? "Asia/Tokyo" :
      lon > 77 && lon < 130 ? (o.flag === "cn" ? "Asia/Shanghai" : "Asia/Kolkata") :
      lon > 30 && lon <= 77 ? "Europe/Moscow" :
      lon > -10 && lon <= 30 ? "Europe/Paris" :
      lon < -115 ? "America/Los_Angeles" :
      lon < -103.5 ? "America/Denver" :
      lon < -87.2 ? "America/Chicago" :
      lon < -67 ? "America/New_York" :
      "UTC";
    return cityClock(tz, now, language);
  }

  const renderLaunchList = (feats: LaunchFeature[], kind: "upcoming" | "previous") => {
    if (!feats.length) {
      return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "4px 0" }}>
        {kind === "upcoming" ? tx("orgNoUpcoming") : tx("orgNoPast")}
      </div>;
    }
    return feats.map((f) => {
      const p = f.properties;
      const b = badge(p.net, kind, language);
      const color = (p.status_abbrev && STATUS_COLOR[p.status_abbrev]) ?? "var(--text-3)";
      return (
        <div key={p.id ?? p.name} style={{ display: "flex", alignItems: "center", gap: 7, padding: "3px 0" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: color }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
            <div style={{ fontSize: 8.5, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {[p.rocket, p.pad_name ?? p.location].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div style={{ fontSize: 8.5, fontFamily: "var(--font-mono)", color: b.color, flexShrink: 0 }}>{b.text}</div>
        </div>
      );
    });
  };

  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 8 }}>
        {tx("orgIntro")}
      </div>

      {/* ── 卡片墙：与发射场分区同一套单侧淡化设计 ─────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
        {orgs.map((o) => {
          const bg = bgOf(o);
          const sel = activeId === o.id;
          return (
            <div key={o.id} onClick={() => open(o)} title={o.desc} style={{
              position: "relative", height: 124, overflow: "hidden", cursor: "pointer",
              border: `1px solid ${sel ? "var(--accent)" : "var(--border)"}`,
              background: "linear-gradient(135deg, #17222e 0%, #0a1017 100%)",
            }}>
              {bg?.src && (
                <img src={bg.src} alt={o.name} referrerPolicy="no-referrer" loading="lazy" style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", objectPosition: "right center",
                  opacity: bg.curated ? 0.92 : 0.4,
                  filter: bg.curated ? "brightness(0.95) saturate(0.95)" : "brightness(0.82) saturate(0.85)",
                }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              )}
              <div style={{
                position: "absolute", inset: 0,
                background: "linear-gradient(90deg, rgba(6,10,14,0.92) 0%, rgba(6,10,14,0.55) 46%, rgba(6,10,14,0.06) 82%, rgba(6,10,14,0) 100%)",
              }} />
              <div style={{
                position: "absolute", top: 0, bottom: 0, left: 0, width: "62%",
                display: "flex", flexDirection: "column", justifyContent: "space-between",
                padding: "8px 0 8px 9px",
              }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{o.name}</div>
                  {o.name !== o.nameEn && <div style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{o.nameEn}</div>}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 4 }}>
                    <img src={`/media/macro/flag-${o.flag}.svg`} alt={o.country} title={o.country}
                      style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                    <span style={{ fontSize: 8.5, color: "var(--accent-hi)", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>{SPACE_ORG_KINDS[o.kind][language]}</span>
                  </div>
                  <div style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {o.hqName}
                  </div>
                </div>
              </div>
              {o.logoFile && (
                <div style={{ position: "absolute", right: 6, bottom: 6 }}>
                  <OrgLogo file={o.logoFile} alt={o.operatorEn} title={o.operatorEn} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {launchError && <div style={{ color: "var(--red)", fontSize: 10, marginTop: 8 }}>{txSite(launchError)}</div>}

      {/* ── 详情：简介 / 总部时间与天气 / 承办发射 / 定位与维基 ─────────────── */}
      {org && (
        <div ref={detailRef} style={{ marginTop: 10, border: "1px solid var(--accent)", padding: 10, background: "var(--bg-2)" }}>
          {(() => {
            const bg = bgOf(org);
            return bg?.src ? (
              <div style={{ position: "relative", height: 120, overflow: "hidden", marginBottom: 8 }}>
                <img src={bg.src} alt={org.name} referrerPolicy="no-referrer" style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", objectPosition: "right center",
                  opacity: bg.curated ? 0.95 : 0.55,
                }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, var(--bg-2) 0%, rgba(10,16,23,0.55) 42%, transparent 80%)" }} />
                <div style={{ position: "absolute", left: 8, bottom: 4, fontSize: 12.5, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>
                  {org.name}{org.name !== org.nameEn && ` · ${org.nameEn}`}
                </div>
              </div>
            ) : null;
          })()}

          <div style={{ fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.75 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
              <img src={`/media/macro/flag-${org.flag}.svg`} alt={org.country}
                style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              <span>{org.country} · {SPACE_ORG_KINDS[org.kind][language]} · {org.hqName}</span>
              {org.logoFile && (
                <span style={{ display: "inline-flex", alignItems: "center" }}>
                  <OrgLogo file={org.logoFile} alt={org.operatorEn} title={org.operatorEn} />
                </span>
              )}
            </div>
            <div>{org.desc}</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, margin: "8px 0" }}>
              <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                <div className="section-label" style={{ marginBottom: 3 }}>{tx("orgHqLocalTime")}</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                  {clock?.time ?? "—"}
                </div>
                <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>{clock?.date}</div>
              </div>
              <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                <div className="section-label" style={{ marginBottom: 3 }}>{tx("orgHqWeather")}</div>
                {weatherErr && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{txSite("weatherUnavailable")}</div>}
                {!weatherErr && !weather && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{txSite("loadingShort")}</div>}
                {weather && (
                  <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.6 }}>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                      {weather.temperature_2m != null ? `${Math.round(weather.temperature_2m)}°C` : "—"}
                    </span>
                    <span style={{ marginLeft: 5 }}>{weatherLabel(weather.weather_code, language)}</span>
                    <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>
                      {txSite("wind")} {weather.wind_speed_10m != null ? `${Math.round(weather.wind_speed_10m)} km/h` : "—"} · {txSite("cloudCover")} {weather.cloud_cover != null ? `${Math.round(weather.cloud_cover)}%` : "—"}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 关联发射场定位 chips */}
          {org.siteIds.length > 0 && (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", margin: "2px 0 8px" }}>
              <span style={{ fontSize: 9, color: "var(--text-3)", alignSelf: "center" }}>{tx("orgSitesLabel")}</span>
              {org.siteIds.map((id) => {
                const entry = LAUNCH_SITES.find((x) => x.id === id);
                if (!entry) return null;
                const s = localizeLaunchSite(entry, language);
                return (
                  <button key={id} onClick={() => locateSite(id)} title={`${s.name} · ${s.nameEn}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", cursor: "pointer",
                      fontSize: 9.5, border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}>
                    <MapPin size={10} strokeWidth={1.8} />{s.name}
                  </button>
                );
              })}
            </div>
          )}

          <div className="section-label" style={{ marginBottom: 3 }}>{tx("orgUpcomingTitle")}</div>
          {renderLaunchList(byOrg.up, "upcoming")}
          <div className="section-label" style={{ margin: "8px 0 3px" }}>{tx("orgPastTitle")}</div>
          {renderLaunchList(byOrg.prev, "previous")}

          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            <button onClick={() => locateHq(org)}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", cursor: "pointer", fontSize: 10.5,
                border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
              <Building2 size={12} strokeWidth={1.8} />{tx("orgLocateHq", { name: org.hqName })}
            </button>
            <a href={`https://zh.wikipedia.org/wiki/${encodeURIComponent(org.wikiZh)}`} target="_blank" rel="noopener noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
              {txSite("zhWiki")} <ExternalLink size={11} />
            </a>
            <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(org.wikiEn)}`} target="_blank" rel="noopener noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
              English Wikipedia <ExternalLink size={11} />
            </a>
          </div>

          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
            {tx("orgFootnote")}
          </div>
        </div>
      )}
    </div>
  );
}
