/**
 * 航天「天文观测」浮窗工作台的内容组件（外壳见 AstroWorkspace.tsx，入口见 AstroOpenButton.tsx）。
 *
 * 把项目里原本分散的天文能力收拢到一处，全部复用既有数据源，不新增任何上游：
 * - MET Norway Sunrise 3.0（官方日月事件，免密钥，JPL DE405 星历）
 * - NASA GIBS / VIIRS Black Marble 2016（光污染点位估算 + 台址批量统计）
 * - GGIP 本地天文历算（月相、月照、日出日落、晨昏蒙影、暗窗，±2 分钟级）
 * - Open-Meteo Forecast / Air Quality（观星天气修正：暗窗夜间均云量 + 沙尘透明度参考；
 *   逐小时云量本就在 /weather/forecast 请求变量里，此处仅复用，零新请求零配置）
 * - 半静态台址预设表（与地图「射电望远镜/天文台」图层、航天面板「科研」分区同源）
 *
 * 三个分区：今日天象（官方事件表 + 晨昏蒙影表 + 光污染/观星指数）、
 * 行星天象（本地 DE440 星历视位置：水金火木土天海冥 + 日月的赤经赤纬/高度方位/
 * 相位/星等/星下点定位）、时序统计（未来 7/14/30 天逐日表 + 月照曲线 + CSV）、
 * 台址光污染（33 个地面台址的横向比较、分级分布 + CSV + 地图定位）。
 * 表格、KPI、chip、图表、CSV 一律沿用项目工作台标准（.la-events / --ut-* /
 * MacroTrendChart / downloadCsv），不引入第三方依赖。
 */

import EnterSolarSystemButton from "./EnterSolarSystemButton";
import { useEffect, useMemo, useState } from "react";
import { MoonStar } from "lucide-react";
import apiClient from "../../api/client";
import SubTabs from "../common/SubTabs";
import { CLIMATE_THEME_CSS } from "../Climate/charts/common";
import { MacroTrendChart } from "../Macro/MacroCharts";
import {
  fetchAstronomy, localDateAndOffset,
  type AstronomyResponse, type CelestialEvent,
} from "../../api/astronomy";
import {
  fetchAirQuality, fetchWeatherForecast,
} from "../../api/weather";
import type { ForecastResponse } from "../../types";
import {
  moonPhase, nextMoonPhases, twilightTimes,
  type TwilightInfo,
} from "../../utils/astronomy";
import {
  applyNightCloud, astroCsv, buildAstroSeries, darkWindowHours, hoursBetween,
  isGoodStargazingNight, stargazingScore, summariseAstroSeries,
  type HourlyCloudPoint,
} from "../../utils/astroTopic";
import { downloadCsv } from "../../utils/launchStats";
import { usePolling } from "../../hooks/usePolling";
import { useMapStore } from "../../store/mapStore";
import { astroTabs, useAstroStore } from "../../store/astroStore";
import { useCatalog } from "../../i18n/catalog";
import {
  ASTRO_TOPIC_TEXT, BODY_KIND_TEXT, BODY_KIND_ZH_TO_ID, BODY_TEXT, BODY_ZH_TO_ID,
  LP_CLASS_ID_TO_ZH, LP_CLASS_TEXT, LP_CLASS_ZH_TO_ID, MOON_PHASE_TEXT,
  WEEKDAY_TEXT,
} from "../../i18n/catalogs/astroTopicUi";
import { useI18n } from "../../i18n/createI18n";
import "./astroTopic.css";

/** 已知中文枚举 → id（仅匹配已知集合，未知返回 null 由调用方原样显示）。 */
const enumId = (table: Record<string, string>, v: string | null | undefined): string | null =>
  v == null ? null : table[v] ?? null;

interface LightPollutionPoint {
  available: boolean;
  luminance?: number;
  class?: string;
  bortle?: string;
  note?: string;
}

interface SiteRow {
  id: string; name: string; kind: string;
  country: string | null; alt: string | null; detail: string | null;
  lat: number; lon: number;
  available: boolean; luminance: number | null;
  class: string | null; bortle: string | null; note: string | null;
}

interface SitesResponse {
  kind: string;
  sites: SiteRow[];
  summary: {
    total: number; available: number; unavailable: number;
    by_class: Record<string, number>; pristine_count: number;
    mean_luminance: number | null;
    darkest: { name: string; luminance: number } | null;
    brightest: { name: string; luminance: number } | null;
  };
  generated_at: string;
  source: string;
  note: string;
  cached: boolean;
}

interface PlanetBody {
  id: number;
  name: string;
  kind: string;
  /** body = 行星本体段；barycenter = 系统质心口径（本星历缺该行星体心段） */
  center: "body" | "barycenter";
  ra_deg: number;
  dec_deg: number;
  alt_deg: number;
  az_deg: number;
  dist_au: number;
  phase_angle_deg: number | null;
  illum_pct: number | null;
  mag: number | null;
  visible: boolean;
  subpoint: { lat: number; lon: number } | null;
}

interface PlanetsResponse {
  latitude: number;
  longitude: number;
  generated_at: string;
  bodies: PlanetBody[];
  ephemeris: { file: string; body_centers: number; note: string };
  source: string;
  note: string;
}

const CLASS_COLORS: Record<string, string> = {
  pristine: "var(--ut-s3)",
  rural: "var(--ut-s1)",
  county: "var(--ut-s4)",
  suburban: "var(--ut-s2)",
  urbanCore: "#b0452f",
};
/** 光污染等级的稳定 id 顺序（展示名渲染期经 LP_CLASS_TEXT 按语言解析）。 */
const CLASS_ORDER = ["pristine", "rural", "county", "suburban", "urbanCore"];

// 契约：与后端输出的中文枚举原文保持一致，后端改词需同步——
// kind 见 backend/app/api/v1/space_astro.py（"光学天文台" 为观测站分类值）；
// class 见 backend/app/api/v1/weather.py 的光污染分级表（第 1 档"原始暗夜"、
// 最亮档"城市核心亮区"，即 LP_CLASS_ZH_TO_ID 里的 pristine / urbanCore）。
const KIND_OPTICAL = "光学天文台";
const CLASS_PRISTINE_ZH = "原始暗夜";
const CLASS_URBAN_CORE_ZH = "城市核心亮区";

/** MET 按请求的 UTC 偏移返回 ISO 时间，直接取墙上时钟 HH:mm 即为本地时间。 */
const evtTime = (e: CelestialEvent | null | undefined): string | null =>
  e?.time ? e.time.slice(11, 16) : null;
const deg = (v: number | null | undefined): string | null =>
  v == null ? null : `${Math.round(v)}°`;
/** 赤经度数 → "14h19m"（of-date 视坐标） */
const raHm = (raDeg: number): string => {
  const h = raDeg / 15;
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60) % 60;
  return `${hh}h${String(mm).padStart(2, "0")}m`;
};
const show = (v: string | number | null | undefined): string =>
  v == null || v === "" ? "—" : String(v);

/** axios 错误里的服务器可读信息（503 detail 等），取不到时用兜底文案 */
function errText(e: unknown, fallback: string): string {
  const resp = (e as { response?: { data?: { detail?: string; message?: string } } })?.response?.data;
  const detail = resp?.detail ?? resp?.message;
  return (typeof detail === "string" && detail.trim()) || fallback;
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="at-kpi">
      <div className="at-kpi-label">{label}</div>
      <div className="at-kpi-value">{value}</div>
      {sub && <div className="at-kpi-sub" title={sub}>{sub}</div>}
    </div>
  );
}

export default function AstroTopic() {
  const tx = useCatalog(ASTRO_TOPIC_TEXT, "astroTopic");
  const txCls = useCatalog(LP_CLASS_TEXT, "astroTopic");
  const txPhase = useCatalog(MOON_PHASE_TEXT, "astroTopic");
  const txWeekday = useCatalog(WEEKDAY_TEXT, "astroTopic");
  const txBody = useCatalog(BODY_TEXT, "astroTopic");
  const txKind = useCatalog(BODY_KIND_TEXT, "astroTopic");
  const { language } = useI18n();
  const localeOf = () => language;
  /** 已知中文枚举 → 当前语言译名；未知原样返回。 */
  const enumText = (txOf: (id: string) => string, zhTable: Record<string, string>, v: string | null | undefined): string => {
    const id = enumId(zhTable, v);
    return id ? txOf(id) : (v ?? "");
  };

  const latitude = useMapStore((s) => s.latitude);
  const longitude = useMapStore((s) => s.longitude);
  const flyTo = useMapStore((s) => s.flyTo);
  const setSearchMarker = useMapStore((s) => s.setSearchMarker);

  // 分区由浮窗 store 管（入口按钮可指定直接落到某个分区），其余为组件内局部状态
  const tab = useAstroStore((s) => s.tab);
  const setTab = useAstroStore((s) => s.setTab);
  const [days, setDays] = useState(7);
  const [siteKind, setSiteKind] = useState<"all" | "optical" | "radio">("all");
  const [sortAsc, setSortAsc] = useState(true);
  const [center, setCenter] = useState<{ lat: number; lon: number } | null>(null);
  const [tick, setTick] = useState(0);
  const [astro, setAstro] = useState<AstronomyResponse | null>(null);
  const [lp, setLp] = useState<LightPollutionPoint | null>(null);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [dust, setDust] = useState<number | null>(null);
  const [planets, setPlanets] = useState<PlanetsResponse | null>(null);
  const [planetsLoading, setPlanetsLoading] = useState(false);
  const [planetsError, setPlanetsError] = useState("");
  const [planetSortAlt, setPlanetSortAlt] = useState(true);
  const [sitesCache, setSitesCache] = useState<Record<string, SitesResponse>>({});
  const [sitesLoading, setSitesLoading] = useState(false);
  const [sitesError, setSitesError] = useState(false);

  // 视野中心变化（含首次）→ 600ms 防抖，与 AstroSection 的口径一致
  useEffect(() => {
    const t = window.setTimeout(() => setCenter({ lat: latitude, lon: longitude }), 600);
    return () => window.clearTimeout(t);
  }, [latitude, longitude]);

  // 本地历算随时间推进（月相、晨昏蒙影）；页面不可见时 hook 会自动停表
  usePolling(() => setTick((t) => t + 1), 120000, { enabled: !!center, immediate: false });

  // 官方日月事件 + 当前点光污染 + 观星天气（逐小时云量/沙尘）：单源失败各自降级，互不阻断
  useEffect(() => {
    if (!center) return;
    const controller = new AbortController();
    const { date, offset } = localDateAndOffset();
    setAstro(null);
    setForecast(null);
    setDust(null);
    fetchAstronomy(center.lat, center.lon, date, offset, controller.signal)
      .then((v) => { if (!controller.signal.aborted && v.status !== "error") setAstro(v); })
      .catch(() => { /* 官方源不可用时整块隐藏，本地历算照常 */ });
    apiClient.get<LightPollutionPoint>("/weather/light-pollution", {
      params: { lat: center.lat, lon: center.lon }, signal: controller.signal,
    })
      .then((r) => { if (!controller.signal.aborted) setLp(r.data); })
      .catch(() => {
        if (!controller.signal.aborted) setLp({ available: false, note: "" });
      });
    // 观星天气修正：168h 逐小时云量（后端本就在请求的变量，无新增上游）+
    // 空气质量沙尘（透明度参考）。失败时云量列/指数修正自动缺省，不补 0。
    fetchWeatherForecast(center.lat, center.lon, 168, controller.signal)
      .then((v) => { if (!controller.signal.aborted) setForecast(v); })
      .catch(() => { /* 云量列整体置空 */ });
    fetchAirQuality(center.lat, center.lon)
      .then((v) => {
        if (controller.signal.aborted) return;
        const d = v.current?.dust;
        setDust(typeof d === "number" ? d : null);
      })
      .catch(() => { /* 沙尘参考缺省 */ });
    return () => controller.abort();
  }, [center]);

  // 台址批量统计：切到该分区才请求（33 点采样会打 GIBS），按类别缓存避免重复消耗
  useEffect(() => {
    if (tab !== "sites" || sitesCache[siteKind]) return;
    const controller = new AbortController();
    setSitesLoading(true); setSitesError(false);
    apiClient.get<SitesResponse>("/space/astro/light-pollution/sites", {
      params: { kind: siteKind }, signal: controller.signal, timeout: 60000,
    })
      .then((r) => {
        if (!controller.signal.aborted) setSitesCache((prev) => ({ ...prev, [siteKind]: r.data }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setSitesError(true);
      })
      .finally(() => { if (!controller.signal.aborted) setSitesLoading(false); });
    return () => controller.abort();
  }, [tab, siteKind, sitesCache]);

  // 行星天象：切到该分区才请求（本地 DE440 星历离线计算，~100ms，无上游无缓存）
  useEffect(() => {
    if (tab !== "planets" || !center) return;
    const controller = new AbortController();
    setPlanets(null); setPlanetsError(""); setPlanetsLoading(true);
    apiClient.get<PlanetsResponse>("/space/astro/planets", {
      params: { lat: center.lat, lon: center.lon }, signal: controller.signal,
    })
      .then((r) => { if (!controller.signal.aborted) setPlanets(r.data); })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setPlanetsError(errText(e, "") || tx("planetsErrorFallback"));
      })
      .finally(() => { if (!controller.signal.aborted) setPlanetsLoading(false); });
    return () => controller.abort();
  }, [tab, center]);

  const tw = useMemo<TwilightInfo | null>(
    () => center ? twilightTimes(new Date(), center.lat, center.lon, language) : null,
    [center, tick, language],
  );
  const moon = useMemo(() => moonPhase(new Date(), language), [tick, language]);
  const phases = useMemo(() => nextMoonPhases(new Date(), 4, language), [tick, language]);
  const baseSeries = useMemo(
    () => center ? buildAstroSeries(new Date(), days, center.lat, center.lon, language) : [],
    [center, days, tick, language],
  );
  // 时区差（分钟）：hourly.time 是地点本地墙钟，历算暗窗是浏览器本地时间。
  // getTimezoneOffset 西半球为正，浏览器 UTC 偏移取负号。
  const tzDeltaMin = useMemo(() => {
    const browserOffsetMin = -new Date().getTimezoneOffset();
    return (forecast?.utc_offset_seconds ?? 0) / 60 - browserOffsetMin;
  }, [forecast]);
  const series = useMemo(
    () => applyNightCloud(baseSeries, forecast?.hourly as HourlyCloudPoint[] | undefined, tzDeltaMin),
    [baseSeries, forecast, tzDeltaMin],
  );
  const stats = useMemo(() => summariseAstroSeries(series), [series]);
  // 今晚暗窗云量（时序表首行即今天）；云量已知时计入观星指数的天气因子
  const tonightCloud = series.length > 0 ? series[0].nightCloud : null;
  const score = stargazingScore(lp?.bortle, moon.illumination, tonightCloud);
  const darkHours = tw ? darkWindowHours(tw) : null;
  const daylightHours = tw ? hoursBetween(tw.sunrise, tw.sunset) : null;

  const siteData = sitesCache[siteKind] ?? null;
  const siteRows = useMemo(() => {
    const rows = siteData?.sites ? [...siteData.sites] : [];
    return sortAsc ? rows : rows.reverse();
  }, [siteData, sortAsc]);

  const planetRows = useMemo(() => {
    if (!planets) return [];
    const rows = [...planets.bodies];
    return planetSortAlt ? rows.sort((a, b) => b.alt_deg - a.alt_deg) : rows;
  }, [planets, planetSortAlt]);
  const planetStats = useMemo(() => {
    const bs = planets?.bodies ?? [];
    const vis = bs.filter((b) => b.visible);
    const highest = vis.length ? vis.reduce((a, b) => (b.alt_deg > a.alt_deg ? b : a)) : null;
    const withMag = vis.filter((b) => b.mag != null);
    const brightest = withMag.length ? withMag.reduce((a, b) => ((b.mag as number) < (a.mag as number) ? b : a)) : null;
    return {
      visibleCount: vis.length,
      highest: highest ? { name: highest.name, alt: highest.alt_deg } : null,
      brightest: brightest ? { name: brightest.name, mag: brightest.mag as number } : null,
    };
  }, [planets]);

  const officialEvents: { label: string; e: CelestialEvent | null }[] = astro ? [
    { label: tx("evSunrise"), e: astro.sun?.sunrise ?? null },
    { label: tx("evSunset"), e: astro.sun?.sunset ?? null },
    { label: tx("evSolarNoon"), e: astro.sun?.solarnoon ?? null },
    { label: tx("evSolarMidnight"), e: astro.sun?.solarmidnight ?? null },
    { label: tx("evMoonrise"), e: astro.moon?.moonrise ?? null },
    { label: tx("evMoonset"), e: astro.moon?.moonset ?? null },
    { label: tx("evHighMoon"), e: astro.moon?.high_moon ?? null },
    { label: tx("evLowMoon"), e: astro.moon?.low_moon ?? null },
  ] : [];

  const exportSeries = () => {
    const head = [tx("hDate"), tx("hWeekday"), tx("hSunrise"), tx("hSunset"), tx("hDaylightH"), tx("hAstroDuskEnd"), tx("hAstroDawnStart"), tx("hDarkWindowH"), tx("hNightCloudPct"), tx("hMoonIllumPct"), tx("hMoonPhase"), tx("hGoodNight")];
    const rows = series.map((r) => [
      r.date, txWeekday(r.weekdayId), r.sunrise, r.sunset, r.daylightHours,
      r.astroDusk, r.astroDawn, r.darkHours, r.nightCloud, r.illumination, txPhase(r.phaseId),
      isGoodStargazingNight(r) ? tx("yes") : "",
    ]);
    downloadCsv(astroCsv(head, rows, [
      tx("csvSeriesMeta1", { c: center ? `${center.lat.toFixed(4)}, ${center.lon.toFixed(4)}` : "" }),
      tx("csvSeriesMeta2"),
      tx("csvSeriesMeta3"),
      tx("csvMissingEmpty"),
    ]), `ggip-astro-series-${days}d.csv`);
  };

  const exportSites = () => {
    if (!siteData) return;
    const siteHead = [tx("hSite"), tx("hType"), tx("countryRegion"), tx("altitude"), tx("latitudeCol"), tx("longitudeCol"), tx("luminanceCol"), tx("csvColClass"), tx("hBortle"), tx("hStargazing"), tx("hAvailableCol")];
    const rows = siteRows.map((s) => [
      s.name, s.kind, s.country, s.alt, s.lat, s.lon, s.luminance,
      enumText(txCls, LP_CLASS_ZH_TO_ID, s.class), s.bortle, stargazingScore(s.bortle, moon.illumination), s.available ? tx("yes") : tx("no"),
    ]);
    downloadCsv(astroCsv(siteHead, rows, [
      tx("csvSitesMeta1"),
      tx("csvSitesMetaSource", { src: siteData.source }),
      siteData.note,
      tx("csvSitesMeta4"),
    ]), `ggip-observatory-light-pollution-${siteKind}.csv`);
  };

  const locate = (s: SiteRow) => {
    flyTo(s.lat, s.lon, 7);
    setSearchMarker({ lat: s.lat, lon: s.lon, label: s.name });
  };

  const locatePlanet = (b: PlanetBody) => {
    if (!b.subpoint) return;
    flyTo(b.subpoint.lat, b.subpoint.lon, 5);
    setSearchMarker({ lat: b.subpoint.lat, lon: b.subpoint.lon, label: `${enumText(txBody, BODY_ZH_TO_ID, b.name)} ${tx("subpointLabel")}` });
  };

  const exportPlanets = () => {
    if (!planets) return;
    const head = [
      tx("hBody"), tx("csvTypeCol"), tx("csvCenterScopeCol"), tx("hRa"), tx("csvDecCol"), tx("csvAltCol"), tx("csvAzCol"),
      tx("hIllum"), tx("hMag"), tx("csvDistCol"), tx("csvVisibleNowCol"), tx("csvSubLatCol"), tx("csvSubLonCol"),
    ];
    const rows = planets.bodies.map((b) => [
      enumText(txBody, BODY_ZH_TO_ID, b.name), enumText(txKind, BODY_KIND_ZH_TO_ID, b.kind),
      b.center === "body" ? tx("centerBody") : tx("centerBary"),
      raHm(b.ra_deg), b.dec_deg, b.alt_deg, b.az_deg, b.illum_pct, b.mag,
      b.dist_au, b.visible ? tx("yes") : tx("no"), b.subpoint?.lat ?? null, b.subpoint?.lon ?? null,
    ]);
    downloadCsv(astroCsv(head, rows, [
      tx("csvPlanetsMeta1", { c: `${planets.latitude.toFixed(4)}, ${planets.longitude.toFixed(4)}` }),
      tx("csvSitesMetaSource", { src: planets.source }),
      planets.ephemeris.note,
      planets.note,
      tx("csvMissingEmpty"),
    ]), "ggip-planet-positions.csv");
  };

  return (
    <div className="at-root cl-root">
      <style>{CLIMATE_THEME_CSS}</style>
      <div className="at-toolbar"><SubTabs tabs={astroTabs()} value={tab} onChange={setTab} /></div>
      <div className="at-note" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <MoonStar size={12} strokeWidth={1.8} />
        {tx("analysisTarget", { coords: center ? `${center.lat.toFixed(2)}°, ${center.lon.toFixed(2)}°` : tx("locating") })}
      </div>

      {/* ── 今日天象 ─────────────────────────────────────────────────────── */}
      {tab === "today" && (
        <>
          <div className="at-kpis">
            <Kpi label={tx("kpiMoonPhase")} value={txPhase(moon.phaseId)} sub={tx("subIllumAge", { illum: moon.illumination, age: moon.age })} />
            <Kpi label={tx("kpiSunriseSunset")} value={`${show(tw?.sunrise)} / ${show(tw?.sunset)}`} sub={tx("subDaylight", { h: show(daylightHours) })} />
            <Kpi
              label={tx("kpiLightPollution")}
              value={lp?.available ? enumText(txCls, LP_CLASS_ZH_TO_ID, lp.class) : "—"}
              sub={lp?.available ? `${show(lp.bortle)} · ${tx("hBrightness")} ${show(lp.luminance)}` : (lp?.note || tx("lpUnavailable"))}
            />
            <Kpi
              label={tx("kpiStargazing")}
              value={score != null ? `${score} / 5` : "—"}
              sub={darkHours != null
                ? tx("subTonightDark", { h: darkHours, cloud: tonightCloud != null ? `${tonightCloud}%` : tx("cloudUnknown") })
                : tx("noDarkTonight")}
            />
          </div>

          <div className="at-section-title">{tx("officialEventsTitle", { date: astro?.date ?? "—" })}</div>
          {astro ? (
            <div className="at-table-wrap">
              <table className="at-table">
                <thead><tr><th>{tx("hEvent")}</th><th>{tx("hTime")}</th><th className="num">{tx("hAzimuth")}</th><th className="num">{tx("hElevation")}</th><th>{tx("hVisibility")}</th></tr></thead>
                <tbody>
                  {officialEvents.map(({ label, e }) => (
                    <tr key={label} className={!e ? "at-row-off" : undefined}>
                      <td>{label}</td>
                      <td className="num">{show(evtTime(e))}</td>
                      <td className="num">{show(deg(e?.azimuth))}</td>
                      <td className="num">{show(deg(e?.elevation))}</td>
                      <td>{e ? (e.visible === false ? tx("visInvisible") : e.visible ? tx("visVisible") : "—") : tx("visMissing")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="at-empty">{tx("officialUnavailable")}</div>
          )}
          {astro && (
            <div className="at-note" style={{ marginTop: 4 }}>
              {astro.attribution}{tx("timePerOffset", { offset: astro.offset })}{tx("officialMoonPhase")} {show(astro.moon?.phase_name)}
              {astro.moon?.phase_deg != null ? ` · ${Math.round(astro.moon.phase_deg)}°` : ""}
              {astro.status === "partial" ? ` · ${astro.note}` : ""}
            </div>
          )}

          <div className="at-section-title">{tx("twilightTitle")}</div>
          <div className="at-table-wrap">
            <table className="at-table">
              <thead><tr><th>{tx("hStage")}</th><th>{tx("hDawn")}</th><th>{tx("hDusk")}</th></tr></thead>
              <tbody>
                {[
                  [tx("stageCivil"), tw?.civilDawn, tw?.civilDusk],
                  [tx("stageNautical"), tw?.nauticalDawn, tw?.nauticalDusk],
                  [tx("stageAstro"), tw?.astroDawn, tw?.astroDusk],
                ].map(([label, dawn, dusk]) => (
                  <tr key={String(label)}>
                    <td>{label}</td><td className="num">{show(dawn as string | null)}</td><td className="num">{show(dusk as string | null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="at-note" style={{ marginTop: 4 }}>
            {tw?.noAstronomicalDark
              ? tx("noAstroDark")
              : tx("tonightWindow", { h: show(darkHours) })}
            {lp?.available ? tx("lpLine", { cls: enumText(txCls, LP_CLASS_ZH_TO_ID, lp.class), bortle: show(lp.bortle) }) : ""}
            {tonightCloud != null
              ? tx("cloudLine", { c: tonightCloud })
              : tx("cloudUnavailableLine")}
            {dust != null ? tx("dustLine", { d: dust }) : ""}
          </div>

          <div className="at-section-title">{tx("futurePhasesTitle")}</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {phases.map((p) => (
              <span key={p.phase} className="at-chip">
                {txPhase(p.phaseId)} · {p.date.toLocaleDateString(localeOf(), { month: "numeric", day: "numeric" })}
              </span>
            ))}
          </div>
        </>
      )}

      {/* ── 行星天象 ─────────────────────────────────────────────────────── */}
      {tab === "planets" && (
        <>
          <div className="at-toolbar">
            <button onClick={() => setPlanetSortAlt((v) => !v)} aria-pressed={planetSortAlt}>
              {planetSortAlt ? tx("sortAltHigh") : tx("sortPlanetDefault")}
            </button>
            <EnterSolarSystemButton variant="toolbar" label={tx("viewInSolarSystem")} />
            <button onClick={exportPlanets} disabled={!planets} style={{ marginLeft: "auto" }}>{tx("exportCsv")}</button>
          </div>

          {planetsLoading && <div className="at-empty" role="status">{tx("planetsLoading")}</div>}
          {planetsError && <div className="at-alert" role="alert">{planetsError}</div>}

          {planets && (
            <>
              <div className="at-kpis">
                <Kpi label={tx("kpiVisibleNow")} value={`${planetStats.visibleCount} / ${planets.bodies.length}`} sub={tx("subAboveHorizon")} />
                <Kpi label={tx("kpiHighest")} value={planetStats.highest ? enumText(txBody, BODY_ZH_TO_ID, planetStats.highest.name) : "—"} sub={planetStats.highest ? tx("subAltitude", { alt: planetStats.highest.alt }) : tx("none")} />
                <Kpi label={tx("kpiBrightest")} value={planetStats.brightest ? enumText(txBody, BODY_ZH_TO_ID, planetStats.brightest.name) : "—"} sub={planetStats.brightest ? tx("subMagnitude", { mag: planetStats.brightest.mag }) : "—"} />
                <Kpi label={tx("kpiEphemeris")} value={`DE440`} sub={tx("subBodyCenters", { n: planets.ephemeris.body_centers })} />
              </div>

              <div className="at-section-title">{tx("planetsTitle")}</div>
              <div className="at-table-wrap">
                <table className="at-table">
                  <thead>
                    <tr>
                      <th>{tx("hBody")}</th><th>{tx("hRa")}</th><th className="num">{tx("hDec")}</th>
                      <th className="num">{tx("hElevation")}</th><th className="num">{tx("hAzimuth")}</th>
                      <th className="num">{tx("hIllum")}</th><th className="num">{tx("hMag")}</th>
                      <th className="num">{tx("hDistAu")}</th><th>{tx("hVisible")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planetRows.map((b) => {
                      const bName = enumText(txBody, BODY_ZH_TO_ID, b.name);
                      const bCenter = b.center === "body" ? tx("centerBody") : tx("centerBary");
                      return (
                        <tr
                          key={b.id}
                          className={`at-clickable ${b.visible ? "" : "at-row-off"}`}
                          onClick={() => locatePlanet(b)}
                          title={b.subpoint
                            ? `${bName} · ${bCenter} · ${tx("subpointLabel")} ${b.subpoint.lat}, ${b.subpoint.lon}`
                            : bName}
                        >
                          <td>{bName}{b.center === "barycenter" && <span className="at-chip" style={{ marginLeft: 4 }}>{tx("chipBary")}</span>}</td>
                          <td className="num">{raHm(b.ra_deg)}</td>
                          <td className="num">{b.dec_deg.toFixed(1)}°</td>
                          <td className={`num ${b.visible ? "at-cell-good" : ""}`}>{b.alt_deg.toFixed(1)}°</td>
                          <td className="num">{b.az_deg.toFixed(0)}°</td>
                          <td className="num">{show(b.illum_pct)}</td>
                          <td className="num">{show(b.mag)}</td>
                          <td className="num">{b.dist_au.toFixed(2)}</td>
                          <td>{b.visible ? tx("yes") : tx("no")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="at-note" style={{ marginTop: 4 }}>
                {planets.source} · {tx("obsPoint", { lat: planets.latitude.toFixed(2), lon: planets.longitude.toFixed(2) })} ·
                {tx("computedAt", { t: planets.generated_at.slice(11, 19) })}。{planets.ephemeris.note}
                {planets.note} {tx("clickRowSubpoint")}
              </div>
            </>
          )}
        </>
      )}

      {/* ── 时序统计 ─────────────────────────────────────────────────────── */}
      {tab === "series" && (
        <>
          <div className="at-toolbar">
            {[7, 14, 30].map((d) => (
              <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{tx("nextDays", { d })}</button>
            ))}
            <button onClick={exportSeries} disabled={series.length === 0} style={{ marginLeft: "auto" }}>{tx("exportCsv")}</button>
          </div>
          <div className="at-kpis">
            <Kpi label={tx("kpiMeanDark")} value={`${show(stats.meanDarkHours)} h`} sub={tx("subDaysMean", { n: stats.days })} />
            <Kpi label={tx("kpiMaxDark")} value={`${show(stats.maxDarkHours)} h`} sub={tx("subDailyMax")} />
            <Kpi label={tx("kpiGoodNights")} value={tx("subGoodNights", { n: stats.goodNights })} sub={tx("subGoodCriteria")} />
            <Kpi label={tx("kpiMeanNightCloud")} value={stats.meanNightCloud != null ? `${stats.meanNightCloud}%` : "—"} sub={stats.newMoonDays ? tx("subNewMoonWindow", { n: stats.newMoonDays }) : tx("subCloudExcluded")} />
            <Kpi label={tx("kpiMeanDaylight")} value={`${show(stats.meanDaylightHours)} h`} sub={tx("subNoDarkNights", { n: stats.noDarkNights })} />
          </div>

          <div className="at-section-title">{tx("illumCurveTitle")}</div>
          <div className="at-chart">
            {series.length > 0 && (
              <MacroTrendChart
                times={series.map((r) => r.date)}
                values={series.map((r) => r.illumination)}
                label={tx("chartIllumLabel", { d: days })}
                unit="%"
                source={tx("chartIllumSource")}
                smooth
              />
            )}
          </div>

          <div className="at-section-title">{tx("dailyTitle")}</div>
          <div className="at-table-wrap">
            <table className="at-table">
              <thead>
                <tr>
                  <th>{tx("hDate")}</th><th>{tx("hWeekday")}</th><th>{tx("hSunrise")}</th><th>{tx("hSunset")}</th><th className="num">{tx("hDaylightH")}</th>
                  <th>{tx("hAstroDuskEnd")}</th><th>{tx("hAstroDawnStart")}</th><th className="num">{tx("hDarkWindowH")}</th>
                  <th className="num">{tx("hNightCloudPct")}</th><th className="num">{tx("hMoonIllumPct")}</th><th>{tx("hMoonPhase")}</th>
                </tr>
              </thead>
              <tbody>
                {series.map((r) => (
                  <tr
                    key={r.date}
                    className={`${r.darkHours == null ? "at-row-off" : ""} ${isGoodStargazingNight(r) ? "at-row-good" : ""}`}
                    title={isGoodStargazingNight(r) ? tx("rowGoodTitle") : undefined}
                  >
                    <td>{r.date}</td><td>{txWeekday(r.weekdayId)}</td>
                    <td className="num">{show(r.sunrise)}</td><td className="num">{show(r.sunset)}</td>
                    <td className="num">{show(r.daylightHours)}</td>
                    <td className="num">{show(r.astroDusk)}</td><td className="num">{show(r.astroDawn)}</td>
                    <td className="num">{show(r.darkHours)}</td>
                    <td className={`num ${r.nightCloud == null ? "at-cell-dim" : r.nightCloud <= 30 ? "at-cell-good" : r.nightCloud >= 70 ? "at-cell-warn" : ""}`}>
                      {r.nightCloud == null ? "—" : r.nightCloud}
                    </td>
                    <td className={`num ${r.illumination <= 25 ? "at-cell-good" : r.illumination >= 75 ? "at-cell-warn" : ""}`}>{r.illumination}</td>
                    <td>{txPhase(r.phaseId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="at-note">
            {tx("seriesNote")}
          </div>
        </>
      )}

      {/* ── 台址光污染 ───────────────────────────────────────────────────── */}
      {tab === "sites" && (
        <>
          <div className="at-toolbar">
            {([["all", tx("kindAll")], ["optical", tx("kindOptical")], ["radio", tx("kindRadio")]] as const).map(([k, label]) => (
              <button key={k} aria-pressed={siteKind === k} onClick={() => setSiteKind(k)}>{label}</button>
            ))}
            <button onClick={() => setSortAsc((v) => !v)} aria-pressed={!sortAsc}>
              {sortAsc ? tx("sortDarkToBright") : tx("sortBrightToDark")}
            </button>
            <button onClick={exportSites} disabled={!siteData} style={{ marginLeft: "auto" }}>{tx("exportCsv")}</button>
          </div>

          {sitesLoading && <div className="at-empty" role="status">{tx("sitesLoading")}</div>}
          {sitesError && <div className="at-alert" role="alert">{tx("sitesError")}</div>}

          {siteData && (
            <>
              <div className="at-kpis">
                <Kpi label={tx("kpiTotalSites")} value={String(siteData.summary.total)} sub={tx("subAvailCounts", { a: siteData.summary.available, u: siteData.summary.unavailable })} />
                <Kpi label={tx("kpiPristine")} value={String(siteData.summary.pristine_count)} sub={tx("subPristine")} />
                <Kpi label={tx("kpiMeanLuminance")} value={show(siteData.summary.mean_luminance)} sub={tx("subColorGray")} />
                <Kpi label={tx("kpiDarkest")} value={show(siteData.summary.darkest?.luminance)} sub={siteData.summary.darkest?.name ?? "—"} />
              </div>

              <div className="at-section-title">{tx("classDistTitle")}</div>
              <div className="at-bar">
                {CLASS_ORDER.map((c) => {
                  const n = siteData.summary.by_class[LP_CLASS_ID_TO_ZH[c]] ?? 0;
                  if (!n) return null;
                  return <span key={c} style={{ width: `${n / siteData.summary.available * 100}%`, background: CLASS_COLORS[c] }} title={tx("classCountTitle", { cls: txCls(c), n })} />;
                })}
              </div>
              <div className="at-legend">
                {CLASS_ORDER.filter((c) => siteData.summary.by_class[LP_CLASS_ID_TO_ZH[c]]).map((c) => (
                  <span key={c}><i style={{ background: CLASS_COLORS[c] }} />{txCls(c)} {siteData.summary.by_class[LP_CLASS_ID_TO_ZH[c]]}</span>
                ))}
              </div>

              <div className="at-section-title">{tx("compareTitle")}</div>
              <div className="at-table-wrap">
                <table className="at-table">
                  <thead>
                    <tr>
                      <th>{tx("hSite")}</th><th>{tx("hType")}</th><th className="num">{tx("hBrightness")}</th>
                      <th>{tx("hClass")}</th><th>{tx("hBortle")}</th><th className="num">{tx("hStargazing")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siteRows.map((s) => (
                      <tr key={s.id} className={`at-clickable ${s.available ? "" : "at-row-off"}`} onClick={() => locate(s)} title={s.available ? `${s.name} · ${s.country ?? ""} · ${s.lat}, ${s.lon}` : (s.note ?? tx("dataUnavailable"))}>
                        <td>{s.name}</td>
                        <td className="at-cell-dim">{s.kind === KIND_OPTICAL ? tx("typeOptical") : tx("typeRadioDsn")}</td>
                        <td className="num">{show(s.luminance)}</td>
                        <td className={s.class === CLASS_PRISTINE_ZH ? "at-cell-good" : s.class === CLASS_URBAN_CORE_ZH ? "at-cell-bad" : ""}>{enumText(txCls, LP_CLASS_ZH_TO_ID, s.class)}</td>
                        <td>{show(s.bortle)}</td>
                        <td className="num">{show(stargazingScore(s.bortle, moon.illumination))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="at-note" style={{ marginTop: 4 }}>
                {siteData.source} · {tx("generatedAtUtc", { t: siteData.generated_at.slice(0, 19).replace("T", " ") })}{siteData.cached ? tx("cachedSuffix") : ""}。
                {siteData.note} {tx("sitesScoreNote", { illum: moon.illumination })}
              </div>
            </>
          )}
        </>
      )}

      <div className="at-foot">
        {tx("foot")}
      </div>
    </div>
  );
}
