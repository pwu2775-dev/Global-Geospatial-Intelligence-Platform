/**
 * 航天发射场分区（SpacePanel 第三页签）——世界主要航天发射场卡片墙。
 *
 * 交互设计：
 *  · 卡片背景 = 发射场维基条目主图（经后端 /space/launch-site/media 代理 + 24h 缓存，
 *    前端不直连维基媒体——大陆网络环境下该站经常不可达），淡化压暗后在其上排版信息；
 *  · 卡片右下角 = 运营机构真实矢量 Logo（Commons SVG，经 /space/launch-site/logo
 *    代理；NASA/SpaceX/CNSA/Roscosmos/ESA/JAXA/Rocket Lab 已逐一验证存在）；
 *    左侧配场址所在国/地区国旗——复用宏观面板的本地旗源 /media/macro/flag-*.svg；
 *  · 点击卡片 → 详情：简介、当地时间（cityClock，与城市天气条同源）、当前天气
 *    （fetchCurrentWeather，Open-Meteo 链路）、本场的未来发射与历史发射
 *    （复用 /space/launches 30 分钟缓存数据，按 LL2 location_id 内存过滤，不新增
 *    上游请求）、地图定位与维基链接。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, History, MapPin } from "lucide-react";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { useSpaceUiStore } from "../../store/spaceUiStore";
import { LAUNCH_SITES, localizeLaunchSite, type LaunchSite } from "../../utils/launchSites";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import {
  LAUNCH_SITES_UI_TEXT, LL2_STATUS_TEXT, RECOVERY_SITE_TEXT,
} from "../../i18n/catalogs/launchSitesUi";
import { RECOVERY_SITES, type RecoverySite } from "../../utils/recoverySites";
import { cityClock, weatherLabel } from "../../utils/cityWatch";
import { fetchCurrentWeather } from "../../api/weather";
import type { CurrentWeather } from "../../types";

const API_BASE = apiClient.defaults.baseURL ?? "/api/v1";

interface LaunchProps {
  id: string; name: string; net: string | null;
  status: string | null; status_abbrev: string | null;
  provider: string | null; rocket: string | null;
  pad_name: string | null; location: string | null;
  location_id?: number;
  image: string | null;
}
interface LaunchFeature { type: "Feature"; geometry: { type: "Point"; coordinates: [number, number] }; properties: LaunchProps }
interface LaunchResp { type: "FeatureCollection"; features: LaunchFeature[]; meta: { count: number; source: string; error?: string } }

interface SiteMedia { thumbnail: string | null; image: string | null; description: string | null; wikipedia_url: string | null }

const STATUS_COLOR: Record<string, string> = {
  Go: "var(--live)", TBD: "var(--amber)", TBC: "var(--amber)", Hold: "var(--amber)",
  "In Flight": "var(--info)", Success: "var(--info)", Failure: "var(--critical)", "Partial Failure": "var(--high)",
};

/** 倒计时徽章：单位按语言（tx("hoursUnit")/tx("daysUnit")），数字本身用非本地化的纯数字。 */
function badge(net: string | null, kind: "upcoming" | "previous", tx: (id: string, values?: Record<string, string | number>) => string): { text: string; color: string } {
  if (!net) return { text: "TBD", color: "var(--text-3)" };
  const d = new Date(net);
  if (Number.isNaN(d.getTime())) return { text: "TBD", color: "var(--text-3)" };
  const diffH = Math.abs(d.getTime() - Date.now()) / 3_600_000;
  const unit = diffH < 24
    ? tx("hoursUnit", { n: Math.max(1, Math.round(diffH)) })
    : tx("daysUnit", { n: Math.floor(diffH / 24) });
  return { text: kind === "upcoming" ? `T- ${unit}` : tx("beforeAgo", { unit }), color: "var(--text-2)" };
}

/** 简介提取：直连维基 REST summary（浏览器 TLS 指纹可达；后端 httpx 会被维基
 *  HAProxy 的 robot 策略 403），失败再回落后端代理，两级都不通则纯渐变卡片。 */
async function siteMedia(slug: string): Promise<SiteMedia> {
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
    const r = await apiClient.get<SiteMedia>(`/space/launch-site/media`, { params: { slug } });
    return r.data;
  }
}

/** Logo 地址两级兜底：Commons 直连 → 后端代理。onError 时由调用方降级隐藏。 */
function logoSrcs(file: string): string[] {
  return [
    `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=140`,
    `${API_BASE}/space/launch-site/logo?file=${encodeURIComponent(file)}`,
  ];
}

/** 机构 Logo：Commons 直连为主，失败切后端代理，再失败隐藏（两级降级）。 */
function LogoImg({ file, alt, title }: { file: string; alt: string; title: string }) {
  const [idx, setIdx] = useState(0);
  const srcs = logoSrcs(file);
  if (idx >= srcs.length) return null;
  return (
    <img src={srcs[idx]} alt={alt} title={title} referrerPolicy="no-referrer" loading="lazy"
      style={{ height: 20, maxWidth: 76, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 0 2px rgba(0,0,0,0.95)) drop-shadow(0 1px 3px rgba(0,0,0,0.85))" }}
      onError={() => setIdx((i) => i + 1)} />
  );
}

export default function LaunchSites({ focusSiteId }: { focusSiteId?: string | null } = {}) {
  const { language } = useI18n();
  const tx = useCatalog(LAUNCH_SITES_UI_TEXT, "launchSites");
  const txStatus = useCatalog(LL2_STATUS_TEXT, "launchSites");
  const sites = useMemo(() => LAUNCH_SITES.map((site) => localizeLaunchSite(site, language)), [language]);
  /** 回收场目录按语言渲染（id → RECOVERY_SITE_TEXT 三语；未知 id 原样回退静态中文表）。 */
  const recSites = useMemo(() => RECOVERY_SITES.map((r) => {
    const row = RECOVERY_SITE_TEXT[r.id];
    if (!row) return r;
    return {
      ...r,
      name: row.name[language] || r.name,
      country: row.country[language] || r.country,
      users: row.users[language] || r.users,
      desc: row.desc[language] || r.desc,
      missions: row.missions.map((m) => m[language] || ""),
    };
  }), [language]);
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);
  const clearSiteFocus = useSpaceUiStore((s) => s.clearSiteFocus);
  const requestArchiveSite = useSpaceUiStore((s) => s.requestArchiveSite);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeRecId, setActiveRecId] = useState<string | null>(null);
  const [media, setMedia] = useState<Record<string, SiteMedia | "failed">>({});
  const [launches, setLaunches] = useState<{ upcoming: LaunchFeature[]; previous: LaunchFeature[] }>({ upcoming: [], previous: [] });
  const [launchError, setLaunchError] = useState("");
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  const [weatherErr, setWeatherErr] = useState(false);
  const [now, setNow] = useState(Date.now());

  const site = sites.find((s) => s.id === activeId) ?? null;
  const recSite = recSites.find((r) => r.id === activeRecId) ?? null;
  const detailRef = useRef<HTMLDivElement | null>(null);
  const recDetailRef = useRef<HTMLDivElement | null>(null);

  // 跨页签焦点：科研分区的在轨望远镜点「发射场详情」→ 本组件展开对应发射场
  useEffect(() => {
    if (focusSiteId) {
      setActiveId(focusSiteId);
      setActiveRecId(null);
      clearSiteFocus();
    }
  }, [focusSiteId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 详情展开后自动滚入可视区（卡片墙较长，详情在墙下方）
  useEffect(() => {
    if (site && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [site?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (recSite && recDetailRef.current) {
      recDetailRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [recSite?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 卡片背景图：逐站点惰性拉取（后端 24h 缓存，首屏同源请求可接受）
  useEffect(() => {
    let cancelled = false;
    for (const s of LAUNCH_SITES) {
      if (media[s.wikiEn]) continue;
      siteMedia(s.wikiEn)
        .then((m2) => { if (!cancelled) setMedia((m) => ({ ...m, [s.wikiEn]: m2 })); })
        .catch(() => { if (!cancelled) setMedia((m) => ({ ...m, [s.wikiEn]: "failed" })); });
    }
    // 回收场：无精选背景图的用维基条目主图兜底（东风着陆场无英文条目，跳过）
    for (const r of recSites) {
      if (!r.wikiEn || r.bgFile || media[r.wikiEn]) continue;
      siteMedia(r.wikiEn)
        .then((m2) => { if (!cancelled) setMedia((m) => ({ ...m, [r.wikiEn!]: m2 })); })
        .catch(() => { if (!cancelled) setMedia((m) => ({ ...m, [r.wikiEn!]: "failed" })); });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 本场历史/未来发射：复用 /space/launches 的 30 分钟上游缓存，只做内存过滤
  useEffect(() => {
    let cancelled = false;
    setLaunchError("");
    const load = async (kind: "upcoming" | "previous") => {
      const r = await apiClient.get<LaunchResp>("/space/launches", { params: { days: 30, kind } });
      const feats = r.data.features.filter((f) => f.properties.location_id != null);
      return feats;
    };
    Promise.all([load("upcoming"), load("previous")])
      .then(([up, prev]) => { if (!cancelled) setLaunches({ upcoming: up, previous: prev }); })
      .catch(() => { if (!cancelled) setLaunchError(tx("errLaunches")); });
    return () => { cancelled = true; };
  }, []);

  // 当地时间：秒级刷新（仅详情打开时）
  useEffect(() => {
    if (!site) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [site]);

  // 详情打开时拉当地天气（Open-Meteo 链路，与顶部城市天气同一来源）。
  // 两个分区互斥，同一时刻至多一个目标。
  const weatherTarget = site ?? (recSite as { lat: number; lon: number } | null);
  useEffect(() => {
    if (!weatherTarget) { setWeather(null); setWeatherErr(false); return; }
    let cancelled = false;
    const ac = new AbortController();
    setWeather(null); setWeatherErr(false);
    fetchCurrentWeather(weatherTarget.lat, weatherTarget.lon, ac.signal)
      .then((w) => { if (!cancelled) setWeather(w); })
      .catch(() => { if (!cancelled && !ac.signal.aborted) setWeatherErr(true); });
    return () => { cancelled = true; ac.abort(); };
  }, [weatherTarget?.lat, weatherTarget?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const bySite = useMemo(() => {
    if (!site) return { up: [] as LaunchFeature[], prev: [] as LaunchFeature[] };
    const up = launches.upcoming.filter((f) => f.properties.location_id === site.ll2Id)
      .sort((a, b) => (a.properties.net ?? "").localeCompare(b.properties.net ?? "")).slice(0, 8);
    const prev = launches.previous.filter((f) => f.properties.location_id === site.ll2Id)
      .sort((a, b) => (b.properties.net ?? "").localeCompare(a.properties.net ?? "")).slice(0, 8);
    return { up, prev };
  }, [site, launches]);

  const open = (s: LaunchSite) => {
    const closing = activeId === s.id;
    setActiveId(closing ? null : s.id);
    setActiveRecId(null);
    if (closing) { setSearchMarker(null); return; }
    flyTo(s.lat, s.lon, 9);
    setSearchMarker({ lat: s.lat, lon: s.lon, label: s.name });
  };

  const bgOf = (s: LaunchSite): { src: string; curated: boolean } | null => {
    // 精选实景照片优先（白名单，见 launchSites.ts bgFile 注释）；维基条目主图兜底
    if (s.bgFile) return {
      src: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(s.bgFile)}?width=640`,
      curated: true,
    };
    const m = media[s.wikiEn];
    return m && m !== "failed" ? { src: m.thumbnail || m.image || "", curated: false } : null;
  };

  const bgOfRec = (r: RecoverySite): { src: string; curated: boolean } | null => {
    if (r.bgFile) return {
      src: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(r.bgFile)}?width=640`,
      curated: true,
    };
    if (!r.wikiEn) return null;
    const m = media[r.wikiEn];
    return m && m !== "failed" ? { src: m.thumbnail || m.image || "", curated: false } : null;
  };

  const openRec = (r: RecoverySite) => {
    const closing = activeRecId === r.id;
    setActiveRecId(closing ? null : r.id);
    setActiveId(null);
    if (closing) { setSearchMarker(null); return; }
    flyTo(r.lat, r.lon, 8);
    setSearchMarker({ lat: r.lat, lon: r.lon, label: `${r.name}（${tx("recoveryKind")}）` });
  };


  const recClock = recSite ? cityClock(recSite.timeZone, now) : null;

  const clock = site ? cityClock(site.timeZone, now, language) : null;

  const renderLaunchList = (feats: LaunchFeature[], kind: "upcoming" | "previous") => {
    if (!feats.length) {
      return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "4px 0" }}>
        {kind === "upcoming" ? tx("noUpcoming") : tx("noPrevious")}
      </div>;
    }
    return feats.map((f) => {
      const p = f.properties;
      const b = badge(p.net, kind, tx);
      const color = (p.status_abbrev && STATUS_COLOR[p.status_abbrev]) ?? "var(--text-3)";
      return (
        <div key={p.id ?? p.name} style={{ display: "flex", alignItems: "center", gap: 7, padding: "3px 0" }}
          title={p.status_abbrev ? `${p.status_abbrev} · ${txStatus(p.status_abbrev) || p.status || ""}` : undefined}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: color }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
            <div style={{ fontSize: 8.5, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {[p.rocket, p.provider].filter(Boolean).join(" · ")}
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
        {tx("intro")}
      </div>

      {/* ── 卡片墙：左侧信息区压暗、右侧照片保持清晰（单侧淡化）───────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
        {sites.map((s) => {
          const bg = bgOf(s);
          const sel = activeId === s.id;
          return (
            <div key={s.id} onClick={() => open(s)} title={s.desc} style={{
              position: "relative", height: 124, overflow: "hidden", cursor: "pointer",
              border: `1px solid ${sel ? "var(--accent)" : "var(--border)"}`,
              background: "linear-gradient(135deg, #17222e 0%, #0a1017 100%)",
            }}>
              {bg?.src && (
                <img src={bg.src} alt={s.name} referrerPolicy="no-referrer" loading="lazy" style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", objectPosition: "right center",
                  opacity: bg.curated ? 0.92 : 0.4,
                  filter: bg.curated ? "brightness(0.95) saturate(0.95)" : "brightness(0.82) saturate(0.85)",
                }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              )}
              {/* 单侧淡化：文字侧（左）压暗，照片侧（右）保持清晰 */}
              <div style={{
                position: "absolute", inset: 0,
                background: "linear-gradient(90deg, rgba(6,10,14,0.92) 0%, rgba(6,10,14,0.55) 46%, rgba(6,10,14,0.06) 82%, rgba(6,10,14,0) 100%)",
              }} />
              {/* 左侧信息列 */}
              <div style={{
                position: "absolute", top: 0, bottom: 0, left: 0, width: "62%",
                display: "flex", flexDirection: "column", justifyContent: "space-between",
                padding: "8px 0 8px 9px",
              }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</div>
                  {s.name !== s.nameEn && <div style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{s.nameEn}</div>}
                </div>
                <div>
                  <img src={`/media/macro/flag-${s.flag}.svg`} alt={s.country} title={s.country}
                    style={{ height: 12, marginBottom: 4, display: "block", outline: "1px solid rgba(255,255,255,0.25)" }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                  <div style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {s.operator}
                  </div>
                </div>
              </div>
              {/* 机构 Logo：右下角，靠 drop-shadow 保证在照片上可读 */}
              <div style={{ position: "absolute", right: 6, bottom: 6 }}>
                <LogoImg file={s.logoFile} alt={s.operatorEn} title={s.operatorEn} />
              </div>
            </div>
          );
        })}
      </div>

      {launchError && <div style={{ color: "var(--red)", fontSize: 10, marginTop: 8 }}>{launchError}</div>}

      {/* ── 详情：简介 / 当地时间 / 天气 / 本场发射计划 / 定位与维基 ─────────── */}
      {site && (
        <div ref={detailRef} style={{ marginTop: 10, border: "1px solid var(--accent)", padding: 10, background: "var(--bg-2)" }}>
          {(() => {
            const bg = bgOf(site);
            return bg?.src ? (
              <div style={{ position: "relative", height: 120, overflow: "hidden", marginBottom: 8 }}>
                <img src={bg.src} alt={site.name} referrerPolicy="no-referrer" style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", objectPosition: "right center",
                  opacity: bg.curated ? 0.95 : 0.55,
                }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, var(--bg-2) 0%, rgba(10,16,23,0.55) 42%, transparent 80%)" }} />
                <div style={{ position: "absolute", left: 8, bottom: 4, fontSize: 12.5, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>
                  {site.name}{site.name !== site.nameEn && ` · ${site.nameEn}`}
                </div>
              </div>
            ) : null;
          })()}

          <div style={{ fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.75 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
              <img src={`/media/macro/flag-${site.flag}.svg`} alt={site.country}
                style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              <span>{site.country} · {site.operator}</span>
            </div>
            <div>{site.desc}</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, margin: "8px 0" }}>
              <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                <div className="section-label" style={{ marginBottom: 3 }}>{tx("localTime")}</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                  {clock?.time ?? "—"}
                </div>
                <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>{clock?.date}</div>
              </div>
              <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                <div className="section-label" style={{ marginBottom: 3 }}>{tx("currentWeather")}</div>
                {weatherErr && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("weatherUnavailable")}</div>}
                {!weatherErr && !weather && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("loadingShort")}</div>}
                {weather && (
                  <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.6 }}>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                      {weather.temperature_2m != null ? `${Math.round(weather.temperature_2m)}°C` : "—"}
                    </span>
                    <span style={{ marginLeft: 5 }}>{weatherLabel(weather.weather_code)}</span>
                    <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>
                      {tx("wind")} {weather.wind_speed_10m != null ? `${Math.round(weather.wind_speed_10m).toLocaleString(language)} km/h` : "—"} · {tx("cloudCover")} {weather.cloud_cover != null ? `${Math.round(weather.cloud_cover).toLocaleString(language)}%` : "—"}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="section-label" style={{ marginBottom: 3 }}>{tx("upcomingTitle")}</div>
          {renderLaunchList(bySite.up, "upcoming")}
          <div className="section-label" style={{ margin: "8px 0 3px" }}>{tx("previousTitle")}</div>
          {renderLaunchList(bySite.prev, "previous")}

          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            <button onClick={() => { flyTo(site.lat, site.lon, 9); setSearchMarker({ lat: site.lat, lon: site.lon, label: site.name }); }}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", cursor: "pointer", fontSize: 10.5,
                border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
              <MapPin size={12} strokeWidth={1.8} />{tx("locateOnMap")}
            </button>
            <button onClick={() => requestArchiveSite(site.nameEn)} title={tx("allHistoryTitle")}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", cursor: "pointer", fontSize: 10.5,
                border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
              <History size={12} strokeWidth={1.8} />{tx("allHistoryLaunches")}
            </button>
            <a href={`https://zh.wikipedia.org/wiki/${encodeURIComponent(site.wikiZh)}`} target="_blank" rel="noopener noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
              {tx("zhWiki")} <ExternalLink size={11} />
            </a>
            <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(site.wikiEn)}`} target="_blank" rel="noopener noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
              {tx("enWiki")} <ExternalLink size={11} />
            </a>
          </div>

          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
            {tx("detailFoot")}
          </div>
        </div>
      )}

      {/* ── 回收场 / 着陆场：同一套卡面，只标国家（无机构 Logo/运营方）──────── */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "14px 0 8px" }}>
        <div style={{ flex: 1, height: 1, background: "var(--border-2)" }} />
        <span className="section-label" style={{ flexShrink: 0 }}>{tx("recoveryTitle")}</span>
        <div style={{ flex: 1, height: 1, background: "var(--border-2)" }} />
      </div>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 8 }}>
        {tx("recoveryIntro")}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
        {recSites.map((r) => {
          const bg = bgOfRec(r);
          const sel = activeRecId === r.id;
          return (
            <div key={r.id} onClick={() => openRec(r)} title={r.desc} style={{
              position: "relative", height: 124, overflow: "hidden", cursor: "pointer",
              border: `1px solid ${sel ? "var(--accent)" : "var(--border)"}`,
              background: "linear-gradient(135deg, #17222e 0%, #0a1017 100%)",
            }}>
              {bg?.src && (
                <img src={bg.src} alt={r.name} referrerPolicy="no-referrer" loading="lazy" style={{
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
                position: "absolute", top: 0, bottom: 0, left: 0, width: "66%",
                display: "flex", flexDirection: "column", justifyContent: "space-between",
                padding: "8px 0 8px 9px",
              }}>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</div>
                  <div style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{r.nameEn}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <img src={`/media/macro/flag-${r.flag}.svg`} alt={r.country} title={r.country}
                    style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                  <span style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.country}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── 回收场详情：简介 / 使用机构 / 回收记录 / 当地时间与天气 / 定位与维基 ── */}
      {recSite && (
        <div ref={recDetailRef} style={{ marginTop: 10, border: "1px solid var(--accent)", padding: 10, background: "var(--bg-2)" }}>
          {(() => {
            const bg = bgOfRec(recSite);
            return bg?.src ? (
              <div style={{ position: "relative", height: 120, overflow: "hidden", marginBottom: 8 }}>
                <img src={bg.src} alt={recSite.name} referrerPolicy="no-referrer" style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", objectPosition: "right center",
                  opacity: bg.curated ? 0.95 : 0.55,
                }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, var(--bg-2) 0%, rgba(10,16,23,0.55) 42%, transparent 80%)" }} />
                <div style={{ position: "absolute", left: 8, bottom: 4, fontSize: 12.5, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>
                  {recSite.name} · {recSite.nameEn}
                </div>
              </div>
            ) : null;
          })()}

          <div style={{ fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.75 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
              <img src={`/media/macro/flag-${recSite.flag}.svg`} alt={recSite.country}
                style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              <span>{recSite.country} · {tx("recoveryKind")}</span>
            </div>
            <div>{recSite.desc}</div>
            <div style={{ marginTop: 6 }}>
              <span style={{ color: "var(--text-3)", fontSize: 9.5 }}>{tx("usersLabel")}：</span>
              <span style={{ color: "var(--text-1)" }}>{recSite.users}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, margin: "8px 0" }}>
              <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                <div className="section-label" style={{ marginBottom: 3 }}>{tx("localTime")}</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                  {recClock?.time ?? "—"}
                </div>
                <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>{recClock?.date}</div>
              </div>
              <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                <div className="section-label" style={{ marginBottom: 3 }}>{tx("currentWeather")}</div>
                {weatherErr && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("weatherUnavailable")}</div>}
                {!weatherErr && !weather && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("loadingShort")}</div>}
                {weather && (
                  <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.6 }}>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                      {weather.temperature_2m != null ? `${Math.round(weather.temperature_2m)}°C` : "—"}
                    </span>
                    <span style={{ marginLeft: 5 }}>{weatherLabel(weather.weather_code)}</span>
                    <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>
                      {tx("wind")} {weather.wind_speed_10m != null ? `${Math.round(weather.wind_speed_10m).toLocaleString(language)} km/h` : "—"} · {tx("cloudCover")} {weather.cloud_cover != null ? `${Math.round(weather.cloud_cover).toLocaleString(language)}%` : "—"}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="section-label" style={{ marginBottom: 3 }}>{tx("missionsTitle")}</div>
          {recSite.missions.map((m, i) => (
            <div key={i} style={{ display: "flex", gap: 7, padding: "3px 0", fontSize: 10.5, color: "var(--text-1)" }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, marginTop: 5, background: "var(--info)" }} />
              <div style={{ flex: 1, lineHeight: 1.6 }}>{m}</div>
            </div>
          ))}

          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            <button onClick={() => { flyTo(recSite.lat, recSite.lon, 8); setSearchMarker({ lat: recSite.lat, lon: recSite.lon, label: `${recSite.name}（${tx("recoveryKind")}）` }); }}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", cursor: "pointer", fontSize: 10.5,
                border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
              <MapPin size={12} strokeWidth={1.8} />{tx("locateOnMap")}
            </button>
            <a href={`https://zh.wikipedia.org/wiki/${encodeURIComponent(recSite.wikiZh)}`} target="_blank" rel="noopener noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
              {tx("zhWiki")} <ExternalLink size={11} />
            </a>
            {recSite.wikiEn && (
              <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(recSite.wikiEn)}`} target="_blank" rel="noopener noreferrer"
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                  border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                {tx("enWiki")} <ExternalLink size={11} />
              </a>
            )}
          </div>

          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
            {tx("recoveryFoot")}
          </div>
        </div>
      )}

    </div>
  );
}
