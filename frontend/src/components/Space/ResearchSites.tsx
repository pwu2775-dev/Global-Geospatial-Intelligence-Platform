/**
 * 科研设施分区（SpacePanel 第四页签）——全球航天天文科研设施卡片墙。
 *
 * 数据源：utils/researchSites.ts（地面设施清单与坐标取自半静态图层预设表
 * osint_data.py 的 RADIO/OBSERVATORY 两表，与地图「射电望远镜/天文台」图层
 * 同一数据源）+ 在轨空间望远镜。
 *
 * 交互设计（与发射场/回收场分区同一套卡面）：
 *  · 地面设施（射电阵列/单体射电/深空网/光学天文台）→ 详情含台址当地时间/
 *    天气，并可定位到台址；
 *  · 在轨空间望远镜 → 无地面位置：卡面标注「在轨」，详情不提供定位/天气；
 *  · 卡片背景 = 维基条目主图（天文台条目均为实景照片），无条目回落渐变卡面；
 *  · 维基按钮按条目存在性显示（部分设施无中/英文条目）。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { useSpaceUiStore } from "../../store/spaceUiStore";
import { LAUNCH_SITES, localizeLaunchSite } from "../../utils/launchSites";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";
import { LAUNCH_SITES_UI_TEXT } from "../../i18n/catalogs/launchSitesUi";
import { RESEARCH_FACILITIES, localizeResearchSite, type ResearchFacility } from "../../utils/researchSites";
import { RESEARCH_SITE_KINDS } from "../../i18n/catalogs/researchSites";
import { cityClock, weatherLabel } from "../../utils/cityWatch";
import { fetchCurrentWeather } from "../../api/weather";
import type { CurrentWeather } from "../../types";

/** 维基 REST summary 直连（浏览器 TLS 指纹可达），失败回落 后端代理。 */
async function facilityMedia(slug: string) {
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
    const r = await apiClient.get<{ thumbnail: string | null; image: string | null }>(
      `/space/launch-site/media`, { params: { slug } });
    return r.data;
  }
}

type MediaMap = Record<string, { thumbnail: string | null; image: string | null } | "failed">;

const API_BASE = apiClient.defaults.baseURL ?? "/api/v1";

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

export default function ResearchSites() {
  const { language } = useI18n();
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  const txSite = useCatalog(LAUNCH_SITES_UI_TEXT, "launchSites");
  const sites = useMemo(() => RESEARCH_FACILITIES.map((site) => localizeResearchSite(site, language)), [language]);
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);
  const requestSiteDetail = useSpaceUiStore((s) => s.requestSiteDetail);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [media, setMedia] = useState<MediaMap>({});
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  const [weatherErr, setWeatherErr] = useState(false);
  const [now, setNow] = useState(Date.now());

  const fac = sites.find((f) => f.id === activeId) ?? null;
  const detailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (fac && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [fac?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 卡片背景：逐设施惰性拉维基条目主图（无条目的设施跳过，纯渐变卡面）
  useEffect(() => {
    let cancelled = false;
    for (const f of RESEARCH_FACILITIES) {
      if (!f.wikiEn || media[f.wikiEn]) continue;
      facilityMedia(f.wikiEn)
        .then((m) => { if (!cancelled) setMedia((mm) => ({ ...mm, [f.wikiEn!]: m })); })
        .catch(() => { if (!cancelled) setMedia((mm) => ({ ...mm, [f.wikiEn!]: "failed" })); });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 地面设施详情打开时拉台址天气（Open-Meteo，与顶部城市天气同链路）
  const weatherTarget = fac && !fac.inOrbit && fac.lat != null && fac.lon != null
    ? { lat: fac.lat, lon: fac.lon } : null;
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

  useEffect(() => {
    if (!fac) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [fac]);

  const open = (f: ResearchFacility) => {
    const closing = activeId === f.id;
    setActiveId(closing ? null : f.id);
    if (closing || f.inOrbit || f.lat == null || f.lon == null) {
      if (closing) setSearchMarker(null);
      return;
    }
    flyTo(f.lat, f.lon, 8);
    setSearchMarker({ lat: f.lat, lon: f.lon, label: tx("facilityMarker", { name: f.name }) });
  };

  const bgOf = (f: ResearchFacility): string | null => {
    if (!f.wikiEn) return null;
    const m = media[f.wikiEn];
    return m && m !== "failed" ? (m.thumbnail || m.image || null) : null;
  };

  const clock = fac && !fac.inOrbit && fac.timeZone ? cityClock(fac.timeZone, now, language) : null;

  const renderGrid = (list: ResearchFacility[]) => (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
      {list.map((f) => {
        const bg = bgOf(f);
        const sel = activeId === f.id;
        return (
          <div key={f.id} onClick={() => open(f)} title={f.desc} style={{
            position: "relative", height: 124, overflow: "hidden", cursor: "pointer",
            border: `1px solid ${sel ? "var(--accent)" : "var(--border)"}`,
            background: "linear-gradient(135deg, #17222e 0%, #0a1017 100%)",
          }}>
            {bg && (
              <img src={bg} alt={f.name} referrerPolicy="no-referrer" loading="lazy" style={{
                position: "absolute", inset: 0, width: "100%", height: "100%",
                objectFit: "cover", objectPosition: "right center", opacity: 0.4,
                filter: "brightness(0.82) saturate(0.85)",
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
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", overflowWrap: "anywhere" }}>{f.name}</div>
                {f.name !== f.nameEn && <div style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", overflowWrap: "anywhere", marginTop: 1 }}>{f.nameEn}</div>}
              </div>
              <div>
                <div style={{ fontSize: 8.5, color: "var(--accent-hi)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", marginBottom: 3 }}>
                  {RESEARCH_SITE_KINDS[f.kind][language]}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <img src={`/media/macro/flag-${f.flag}.svg`} alt={f.country} title={f.country}
                    style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                  <span style={{ fontSize: 9, color: "var(--text-2)", textShadow: "0 1px 3px rgba(0,0,0,0.9)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {f.country}{f.operatorShort ? ` · ${f.operatorShort}` : ""}
                  </span>
                </div>
              </div>
            </div>
            {f.logoFile && (
              <div style={{ position: "absolute", right: 6, bottom: 6 }}>
                <OrgLogo file={f.logoFile} alt={f.operatorShort ?? f.operators} title={f.operators} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 8 }}>
        {tx("facilityIntro")}
      </div>

      {/* ── 地面科研设施 ─────────────────────────────────────────────────── */}
      {renderGrid(sites.filter((f) => !f.inOrbit))}

      {/* ── 在轨空间望远镜：无地面位置，不定位 ──────────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0 8px" }}>
        <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
        <span style={{ fontSize: 9.5, color: "var(--text-3)", flexShrink: 0 }}>{tx("facilityOrbitLabel")}</span>
        <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
      </div>
      {renderGrid(sites.filter((f) => f.inOrbit))}

      {/* ── 详情：简介 / 关键参数 / 使用机构 / 台址时间与天气 / 定位与维基 ── */}
      {fac && (
        <div ref={detailRef} style={{ marginTop: 10, border: "1px solid var(--accent)", padding: 10, background: "var(--bg-2)" }}>
          {(() => {
            const bg = bgOf(fac);
            return bg ? (
              <div style={{ position: "relative", height: 120, overflow: "hidden", marginBottom: 8 }}>
                <img src={bg} alt={fac.name} referrerPolicy="no-referrer" style={{
                  position: "absolute", inset: 0, width: "100%", height: "100%",
                  objectFit: "cover", objectPosition: "right center", opacity: 0.55,
                }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, var(--bg-2) 0%, rgba(10,16,23,0.55) 42%, transparent 80%)" }} />
                <div style={{ position: "absolute", left: 8, bottom: 4, fontSize: 12.5, fontWeight: 700, color: "var(--text-1)", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>
                  {fac.name}{fac.name !== fac.nameEn && ` · ${fac.nameEn}`}
                </div>
              </div>
            ) : null;
          })()}

          <div style={{ fontSize: 10.5, color: "var(--text-2)", lineHeight: 1.75 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
              <img src={`/media/macro/flag-${fac.flag}.svg`} alt={fac.country}
                style={{ height: 12, outline: "1px solid rgba(255,255,255,0.25)" }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
              <span>{fac.country} · {RESEARCH_SITE_KINDS[fac.kind][language]}</span>
            </div>
            <div style={{ color: "var(--text-1)" }}>{fac.spec}</div>
            <div>{fac.desc}</div>
            <div style={{ marginTop: 6 }}>
              <span style={{ color: "var(--text-3)", fontSize: 9.5 }}>{tx("facilityUsersLabel")}</span>
              <span style={{ color: "var(--text-1)" }}>{fac.operators}</span>
            </div>
            {!fac.inOrbit && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, margin: "8px 0" }}>
                <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                  <div className="section-label" style={{ marginBottom: 3 }}>{tx("facilityLocalTime")}</div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                    {clock?.time ?? "—"}
                  </div>
                  <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>{clock?.date}</div>
                </div>
                <div style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>
                  <div className="section-label" style={{ marginBottom: 3 }}>{tx("facilityWeather")}</div>
                  {weatherErr && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{txSite("weatherUnavailable")}</div>}
                  {!weatherErr && !weather && <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{txSite("loadingShort")}</div>}
                  {weather && (
                    <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.6 }}>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--accent-hi)" }}>
                        {weather.temperature_2m != null ? `${Math.round(weather.temperature_2m)}°C` : "—"}
                      </span>
                      <span style={{ marginLeft: 5 }}>{weatherLabel(weather.weather_code)}</span>
                      <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>
                        {txSite("wind")} {weather.wind_speed_10m != null ? `${Math.round(weather.wind_speed_10m)} km/h` : "—"} · {txSite("cloudCover")} {weather.cloud_cover != null ? `${Math.round(weather.cloud_cover)}%` : "—"}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            {!fac.inOrbit && fac.lat != null && fac.lon != null && (
              <button onClick={() => { flyTo(fac.lat!, fac.lon!, 9); setSearchMarker({ lat: fac.lat!, lon: fac.lon!, label: tx("facilityMarker", { name: fac.name }) }); }}
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", cursor: "pointer", fontSize: 10.5,
                  border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)" }}>
                <MapPin size={12} strokeWidth={1.8} />{tx("facilityLocate")}
              </button>
            )}
            {/* 在轨望远镜：跳到「发射场/回收场」页签并展开发射它的发射场详情 */}
            {fac.launchSiteId && (() => {
              const entry = LAUNCH_SITES.find((x) => x.id === fac.launchSiteId);
              if (!entry) return null;
              const s = localizeLaunchSite(entry, language);
              return (
                <button onClick={() => requestSiteDetail(s.id)}
                  title={tx("facilitySwitchTitle", { name: s.name })}
                  style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", cursor: "pointer", fontSize: 10.5,
                    border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                  {tx("facilityLaunchDetail", { name: s.name })}
                </button>
              );
            })()}
            {fac.wikiZh && (
              <a href={`https://zh.wikipedia.org/wiki/${encodeURIComponent(fac.wikiZh)}`} target="_blank" rel="noopener noreferrer"
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                  border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                {txSite("zhWiki")} <ExternalLink size={11} />
              </a>
            )}
            {fac.wikiEn && (
              <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(fac.wikiEn)}`} target="_blank" rel="noopener noreferrer"
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", fontSize: 10.5, textDecoration: "none",
                  border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
                English Wikipedia <ExternalLink size={11} />
              </a>
            )}
          </div>

          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
            {tx("facilityFootnote")}
          </div>
        </div>
      )}
    </div>
  );
}
