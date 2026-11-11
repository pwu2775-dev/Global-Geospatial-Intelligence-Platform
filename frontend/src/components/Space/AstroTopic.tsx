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
import { ASTRO_TABS, useAstroStore } from "../../store/astroStore";
import "./astroTopic.css";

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
  "原始暗夜": "var(--ut-s3)",
  "乡村暗区": "var(--ut-s1)",
  "县域辉光": "var(--ut-s4)",
  "城市近郊辉光": "var(--ut-s2)",
  "城市核心亮区": "#b0452f",
};
const CLASS_ORDER = ["原始暗夜", "乡村暗区", "县域辉光", "城市近郊辉光", "城市核心亮区"];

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
  const [sitesError, setSitesError] = useState("");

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
        if (!controller.signal.aborted) setLp({ available: false, note: "光污染数据暂时不可用" });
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
    setSitesLoading(true); setSitesError("");
    apiClient.get<SitesResponse>("/space/astro/light-pollution/sites", {
      params: { kind: siteKind }, signal: controller.signal, timeout: 60000,
    })
      .then((r) => {
        if (!controller.signal.aborted) setSitesCache((prev) => ({ ...prev, [siteKind]: r.data }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setSitesError("台址光污染统计暂不可用（NASA GIBS 上游或代理波动），请稍后重试");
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
          setPlanetsError(errText(
            e,
            "行星视位置暂不可用（本地星历文件缺失或 skyfield 未安装）。请到「本地数据」页「航天」分组下载「JPL DE440 行星星历」（约 114MB），下载后本分区立即恢复；其余功能不受影响。",
          ));
      })
      .finally(() => { if (!controller.signal.aborted) setPlanetsLoading(false); });
    return () => controller.abort();
  }, [tab, center]);

  const tw = useMemo<TwilightInfo | null>(
    () => center ? twilightTimes(new Date(), center.lat, center.lon) : null,
    [center, tick],
  );
  const moon = useMemo(() => moonPhase(new Date()), [tick]);
  const phases = useMemo(() => nextMoonPhases(new Date(), 4), [tick]);
  const baseSeries = useMemo(
    () => center ? buildAstroSeries(new Date(), days, center.lat, center.lon) : [],
    [center, days, tick],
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
    { label: "日出", e: astro.sun?.sunrise ?? null },
    { label: "日落", e: astro.sun?.sunset ?? null },
    { label: "太阳中天", e: astro.sun?.solarnoon ?? null },
    { label: "太阳子夜", e: astro.sun?.solarmidnight ?? null },
    { label: "月出", e: astro.moon?.moonrise ?? null },
    { label: "月落", e: astro.moon?.moonset ?? null },
    { label: "月亮中天", e: astro.moon?.high_moon ?? null },
    { label: "月亮下中天", e: astro.moon?.low_moon ?? null },
  ] : [];

  const exportSeries = () => {
    const head = ["日期", "星期", "日出", "日落", "日长(h)", "天文昏影终", "天文晨影始", "暗窗(h)", "夜间云量(%)", "月照(%)", "月相", "宜观星"];
    const rows = series.map((r) => [
      r.date, r.weekday, r.sunrise, r.sunset, r.daylightHours,
      r.astroDusk, r.astroDawn, r.darkHours, r.nightCloud, r.illumination, r.phase,
      isGoodStargazingNight(r) ? "是" : "",
    ]);
    downloadCsv(astroCsv(head, rows, [
      `GGIP 天文时序导出 · 视野中心 ${center?.lat.toFixed(4)}, ${center?.lon.toFixed(4)}`,
      "数据源：GGIP 本地天文历算（±2 分钟级）+ Open-Meteo 逐小时云量（暗窗均值，覆盖 168 小时）",
      "宜观星 = 有天文暗窗 ∩ 月照 ≤25% ∩ 暗窗云量 ≤30%",
      "缺失值导出为空，不按零填充",
    ]), `ggip-astro-series-${days}d.csv`);
  };

  const exportSites = () => {
    if (!siteData) return;
    const head = ["台址", "类型", "国家/地区", "海拔", "纬度", "经度", "亮度(0-255)", "等级", "Bortle", "观星指数", "可用"];
    const rows = siteRows.map((s) => [
      s.name, s.kind, s.country, s.alt, s.lat, s.lon, s.luminance,
      s.class, s.bortle, stargazingScore(s.bortle, moon.illumination), s.available ? "是" : "否",
    ]);
    downloadCsv(astroCsv(head, rows, [
      "GGIP 全球地面天文科研台址光污染统计导出",
      `数据源：${siteData.source}`,
      siteData.note,
      "观星指数同时计入导出时刻的月照；不可用台址导出为空值",
    ]), `ggip-observatory-light-pollution-${siteKind}.csv`);
  };

  const locate = (s: SiteRow) => {
    flyTo(s.lat, s.lon, 7);
    setSearchMarker({ lat: s.lat, lon: s.lon, label: s.name });
  };

  const locatePlanet = (b: PlanetBody) => {
    if (!b.subpoint) return;
    flyTo(b.subpoint.lat, b.subpoint.lon, 5);
    setSearchMarker({ lat: b.subpoint.lat, lon: b.subpoint.lon, label: `${b.name} 星下点` });
  };

  const exportPlanets = () => {
    if (!planets) return;
    const head = ["天体", "分类", "口径", "赤经", "赤纬(°)", "高度(°)", "方位(°)", "照亮(%)", "视星等", "距地(AU)", "当前可见", "星下点纬", "星下点经"];
    const rows = planets.bodies.map((b) => [
      b.name, b.kind, b.center === "body" ? "行星本体" : "系统质心",
      raHm(b.ra_deg), b.dec_deg, b.alt_deg, b.az_deg, b.illum_pct, b.mag,
      b.dist_au, b.visible ? "是" : "否", b.subpoint?.lat ?? null, b.subpoint?.lon ?? null,
    ]);
    downloadCsv(astroCsv(head, rows, [
      `GGIP 行星天象导出 · 观测点 ${planets.latitude.toFixed(4)}, ${planets.longitude.toFixed(4)}`,
      `数据源：${planets.source}`,
      planets.ephemeris.note,
      planets.note,
      "缺失值导出为空，不按零填充",
    ]), "ggip-planet-positions.csv");
  };

  return (
    <div className="at-root cl-root">
      <style>{CLIMATE_THEME_CSS}</style>
      <div className="at-toolbar"><SubTabs tabs={ASTRO_TABS} value={tab} onChange={setTab} /></div>
      <div className="at-note" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <MoonStar size={12} strokeWidth={1.8} />
        分析对象：当前视野中心 {center ? `${center.lat.toFixed(2)}°, ${center.lon.toFixed(2)}°` : "定位中…"}；移动地图后自动重算。
      </div>

      {/* ── 今日天象 ─────────────────────────────────────────────────────── */}
      {tab === "today" && (
        <>
          <div className="at-kpis">
            <Kpi label="月相" value={moon.phase} sub={`照亮 ${moon.illumination}% · 月龄 ${moon.age} 天`} />
            <Kpi label="日出 / 日落" value={`${show(tw?.sunrise)} / ${show(tw?.sunset)}`} sub={`日长 ${show(daylightHours)} h · 本地历算`} />
            <Kpi label="光污染" value={lp?.available ? show(lp.class) : "—"} sub={lp?.available ? `${show(lp.bortle)} · 亮度 ${show(lp.luminance)}` : (lp?.note ?? "采样中…")} />
            <Kpi
              label="观星指数"
              value={score != null ? `${score} / 5` : "—"}
              sub={darkHours != null
                ? `今晚暗窗 ${darkHours} h · 暗窗云量 ${tonightCloud != null ? `${tonightCloud}%` : "未知"}`
                : "今晚无天文暗窗"}
            />
          </div>

          <div className="at-section-title">官方日月事件 · {astro?.date ?? "—"}</div>
          {astro ? (
            <div className="at-table-wrap">
              <table className="at-table">
                <thead><tr><th>事件</th><th>时间</th><th className="num">方位</th><th className="num">高度</th><th>可见性</th></tr></thead>
                <tbody>
                  {officialEvents.map(({ label, e }) => (
                    <tr key={label} className={!e ? "at-row-off" : undefined}>
                      <td>{label}</td>
                      <td className="num">{show(evtTime(e))}</td>
                      <td className="num">{show(deg(e?.azimuth))}</td>
                      <td className="num">{show(deg(e?.elevation))}</td>
                      <td>{e ? (e.visible === false ? "不可见" : e.visible ? "可见" : "—") : "无此事件"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="at-empty">官方日月事件暂不可用（MET Norway 上游或代理波动）。下方本地历算不受影响。</div>
          )}
          {astro && (
            <div className="at-note" style={{ marginTop: 4 }}>
              {astro.attribution}；时间按 {astro.offset} 显示。官方月相 {show(astro.moon?.phase_name)}
              {astro.moon?.phase_deg != null ? ` · ${Math.round(astro.moon.phase_deg)}°` : ""}
              {astro.status === "partial" ? ` · ${astro.note}` : ""}
            </div>
          )}

          <div className="at-section-title">本地晨昏蒙影（±2 分钟级）</div>
          <div className="at-table-wrap">
            <table className="at-table">
              <thead><tr><th>阶段</th><th>晨影始</th><th>昏影终</th></tr></thead>
              <tbody>
                {[
                  ["民用（−6°）", tw?.civilDawn, tw?.civilDusk],
                  ["航海（−12°）", tw?.nauticalDawn, tw?.nauticalDusk],
                  ["天文（−18°）", tw?.astroDawn, tw?.astroDusk],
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
              ? "当前纬度/季节无天文黑夜（高纬夏季），暗窗不适用。"
              : `今晚天文暗窗：${show(darkHours)} h（天文昏影终 → 次日天文晨影始）。`}
            {lp?.available ? ` 光污染：${lp.class}（${lp.bortle}），Black Marble 2016 调色估算、非现场测量。` : ""}
            {tonightCloud != null
              ? ` 暗窗内夜间均云量 ${tonightCloud}%（Open-Meteo 逐小时预报），观星指数已计入该天气因子。`
              : " 暗窗云量暂不可用（预报未覆盖或上游波动），指数未计入天气。"}
            {dust != null ? ` 透明度参考：沙尘气溶胶 ${dust} µg/m³（空气质量 API）。` : ""}
          </div>

          <div className="at-section-title">未来主相位（本地历算）</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {phases.map((p) => (
              <span key={p.phase} className="at-chip">
                {p.phase} · {p.date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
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
              {planetSortAlt ? "高度 高→低" : "默认行星序"}
            </button>
            <EnterSolarSystemButton variant="toolbar" label="在太阳系中查看" />
            <button onClick={exportPlanets} disabled={!planets} style={{ marginLeft: "auto" }}>导出 CSV</button>
          </div>

          {planetsLoading && <div className="at-empty" role="status">正在本地计算行星视位置…（DE440 星历，约百毫秒）</div>}
          {planetsError && <div className="at-alert" role="alert">{planetsError}</div>}

          {planets && (
            <>
              <div className="at-kpis">
                <Kpi label="当前可见" value={`${planetStats.visibleCount} / ${planets.bodies.length}`} sub="地平线以上天体数" />
                <Kpi label="最高天体" value={planetStats.highest ? planetStats.highest.name : "—"} sub={planetStats.highest ? `高度 ${planetStats.highest.alt}°` : "无"} />
                <Kpi label="最亮可见" value={planetStats.brightest ? planetStats.brightest.name : "—"} sub={planetStats.brightest ? `视星等 ${planetStats.brightest.mag}` : "—"} />
                <Kpi label="星历" value={`DE440`} sub={`本体段 ${planets.ephemeris.body_centers}/10 · 本地离线`} />
              </div>

              <div className="at-section-title">行星视位置（点击行定位星下点）</div>
              <div className="at-table-wrap">
                <table className="at-table">
                  <thead>
                    <tr>
                      <th>天体</th><th>赤经</th><th className="num">赤纬</th>
                      <th className="num">高度</th><th className="num">方位</th>
                      <th className="num">照亮 %</th><th className="num">星等</th>
                      <th className="num">距地 AU</th><th>可见</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planetRows.map((b) => (
                      <tr
                        key={b.id}
                        className={`at-clickable ${b.visible ? "" : "at-row-off"}`}
                        onClick={() => locatePlanet(b)}
                        title={b.subpoint
                          ? `${b.name} · ${b.center === "body" ? "行星本体" : "系统质心口径"} · 星下点 ${b.subpoint.lat}, ${b.subpoint.lon}`
                          : b.name}
                      >
                        <td>{b.name}{b.center === "barycenter" && <span className="at-chip" style={{ marginLeft: 4 }}>质心</span>}</td>
                        <td className="num">{raHm(b.ra_deg)}</td>
                        <td className="num">{b.dec_deg.toFixed(1)}°</td>
                        <td className={`num ${b.visible ? "at-cell-good" : ""}`}>{b.alt_deg.toFixed(1)}°</td>
                        <td className="num">{b.az_deg.toFixed(0)}°</td>
                        <td className="num">{show(b.illum_pct)}</td>
                        <td className="num">{show(b.mag)}</td>
                        <td className="num">{b.dist_au.toFixed(2)}</td>
                        <td>{b.visible ? "是" : "否"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="at-note" style={{ marginTop: 4 }}>
                {planets.source} · 观测点 {planets.latitude.toFixed(2)}°, {planets.longitude.toFixed(2)}° ·
                计算于 {planets.generated_at.slice(11, 19)} UTC。{planets.ephemeris.note}
                {planets.note} 点击行飞往星下点（天体正对地面的位置）。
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
              <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>未来 {d} 天</button>
            ))}
            <button onClick={exportSeries} disabled={series.length === 0} style={{ marginLeft: "auto" }}>导出 CSV</button>
          </div>
          <div className="at-kpis">
            <Kpi label="平均暗窗" value={`${show(stats.meanDarkHours)} h`} sub={`${stats.days} 天均值`} />
            <Kpi label="最长暗窗" value={`${show(stats.maxDarkHours)} h`} sub="逐日最大值" />
            <Kpi label="宜观星夜晚" value={`${stats.goodNights} 天`} sub="月照 ≤25% ∩ 云量 ≤30%" />
            <Kpi label="平均夜间云量" value={stats.meanNightCloud != null ? `${stats.meanNightCloud}%` : "—"} sub={stats.newMoonDays ? `新月窗口 ${stats.newMoonDays} 天` : "云量未知不计入"} />
            <Kpi label="平均日长" value={`${show(stats.meanDaylightHours)} h`} sub={`无天文夜 ${stats.noDarkNights} 天`} />
          </div>

          <div className="at-section-title">月照比例曲线（%）</div>
          <div className="at-chart">
            {series.length > 0 && (
              <MacroTrendChart
                times={series.map((r) => r.date)}
                values={series.map((r) => r.illumination)}
                label={`未来 ${days} 天月照比例`}
                unit="%"
                source="GGIP 本地天文历算 · 月相线性模型"
                smooth
              />
            )}
          </div>

          <div className="at-section-title">逐日天文时间表（表格与 CSV 同源，绿色行为宜观星夜晚）</div>
          <div className="at-table-wrap">
            <table className="at-table">
              <thead>
                <tr>
                  <th>日期</th><th>星期</th><th>日出</th><th>日落</th><th className="num">日长 h</th>
                  <th>天文昏影终</th><th>天文晨影始</th><th className="num">暗窗 h</th>
                  <th className="num">夜间云量 %</th><th className="num">月照 %</th><th>月相</th>
                </tr>
              </thead>
              <tbody>
                {series.map((r) => (
                  <tr
                    key={r.date}
                    className={`${r.darkHours == null ? "at-row-off" : ""} ${isGoodStargazingNight(r) ? "at-row-good" : ""}`}
                    title={isGoodStargazingNight(r) ? "新月窗口 + 暗窗云量 ≤30%：适合观星" : undefined}
                  >
                    <td>{r.date}</td><td>{r.weekday}</td>
                    <td className="num">{show(r.sunrise)}</td><td className="num">{show(r.sunset)}</td>
                    <td className="num">{show(r.daylightHours)}</td>
                    <td className="num">{show(r.astroDusk)}</td><td className="num">{show(r.astroDawn)}</td>
                    <td className="num">{show(r.darkHours)}</td>
                    <td className={`num ${r.nightCloud == null ? "at-cell-dim" : r.nightCloud <= 30 ? "at-cell-good" : r.nightCloud >= 70 ? "at-cell-warn" : ""}`}>
                      {r.nightCloud == null ? "—" : r.nightCloud}
                    </td>
                    <td className={`num ${r.illumination <= 25 ? "at-cell-good" : r.illumination >= 75 ? "at-cell-warn" : ""}`}>{r.illumination}</td>
                    <td>{r.phase}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="at-note">
            日出日落与晨昏蒙影为 GGIP 本地天文历算（±2 分钟级，标准折射近似），月照为线性月相模型；
            夜间云量为 Open-Meteo 逐小时预报在暗窗内的均值（时区已按地点换算，预报仅覆盖 168 小时，
            未覆盖的夜记为空值而非 0%）；「宜观星」= 有暗窗 ∩ 月照 ≤25% ∩ 云量 ≤30%。
            与官方 MET Norway 事件口径不同，数值差异属正常。
          </div>
        </>
      )}

      {/* ── 台址光污染 ───────────────────────────────────────────────────── */}
      {tab === "sites" && (
        <>
          <div className="at-toolbar">
            {([["all", "全部"], ["optical", "光学"], ["radio", "射电/深空网"]] as const).map(([k, label]) => (
              <button key={k} aria-pressed={siteKind === k} onClick={() => setSiteKind(k)}>{label}</button>
            ))}
            <button onClick={() => setSortAsc((v) => !v)} aria-pressed={!sortAsc}>
              {sortAsc ? "暗 → 亮" : "亮 → 暗"}
            </button>
            <button onClick={exportSites} disabled={!siteData} style={{ marginLeft: "auto" }}>导出 CSV</button>
          </div>

          {sitesLoading && <div className="at-empty" role="status">正在并发采样全球台址夜光亮度…（首次约需数秒，之后 6 小时命中缓存）</div>}
          {sitesError && <div className="at-alert" role="alert">{sitesError}</div>}

          {siteData && (
            <>
              <div className="at-kpis">
                <Kpi label="台址总数" value={String(siteData.summary.total)} sub={`可用 ${siteData.summary.available} · 不可用 ${siteData.summary.unavailable}`} />
                <Kpi label="原始暗夜" value={String(siteData.summary.pristine_count)} sub="B1–2 暗夜台址" />
                <Kpi label="平均亮度" value={show(siteData.summary.mean_luminance)} sub="0–255 调色灰度" />
                <Kpi label="最暗台址" value={show(siteData.summary.darkest?.luminance)} sub={siteData.summary.darkest?.name ?? "—"} />
              </div>

              <div className="at-section-title">光污染等级分布</div>
              <div className="at-bar">
                {CLASS_ORDER.map((c) => {
                  const n = siteData.summary.by_class[c] ?? 0;
                  if (!n) return null;
                  return <span key={c} style={{ width: `${n / siteData.summary.available * 100}%`, background: CLASS_COLORS[c] }} title={`${c}：${n} 处`} />;
                })}
              </div>
              <div className="at-legend">
                {CLASS_ORDER.filter((c) => siteData.summary.by_class[c]).map((c) => (
                  <span key={c}><i style={{ background: CLASS_COLORS[c] }} />{c} {siteData.summary.by_class[c]}</span>
                ))}
              </div>

              <div className="at-section-title">台址对比表（点击行定位台址）</div>
              <div className="at-table-wrap">
                <table className="at-table">
                  <thead>
                    <tr>
                      <th>台址</th><th>类型</th><th className="num">亮度</th>
                      <th>等级</th><th>Bortle</th><th className="num">观星</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siteRows.map((s) => (
                      <tr key={s.id} className={`at-clickable ${s.available ? "" : "at-row-off"}`} onClick={() => locate(s)} title={s.available ? `${s.name} · ${s.country ?? ""} · ${s.lat}, ${s.lon}` : (s.note ?? "数据不可用")}>
                        <td>{s.name}</td>
                        <td className="at-cell-dim">{s.kind === "光学天文台" ? "光学" : "射电/DSN"}</td>
                        <td className="num">{show(s.luminance)}</td>
                        <td className={s.class === "原始暗夜" ? "at-cell-good" : s.class === "城市核心亮区" ? "at-cell-bad" : ""}>{show(s.class)}</td>
                        <td>{show(s.bortle)}</td>
                        <td className="num">{show(stargazingScore(s.bortle, moon.illumination))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="at-note" style={{ marginTop: 4 }}>
                {siteData.source} · 生成于 {siteData.generated_at.slice(0, 19).replace("T", " ")} UTC{siteData.cached ? "（缓存）" : ""}。
                {siteData.note} 观星指数按导出时刻月照 {moon.illumination}% 与台址 Bortle 估算，仅作横向比较。
              </div>
            </>
          )}
        </>
      )}

      <div className="at-foot">
        数据来源：官方日月事件 © MET Norway / Yr（Sunrise 3.0，CC BY 4.0 / NLOD）；
        光污染 NASA GIBS / VIIRS Black Marble 2016 年度合成（调色估算、非现场测量、非实时灯光）；
        月相与晨昏蒙影为 GGIP 本地天文历算（±2 分钟级）；行星视位置为 NASA/JPL DE440 星历
        本地计算（skyfield，公有领域，火星~冥王星为系统质心口径）；夜间云量与沙尘参考 Open-Meteo
        Forecast / Air Quality API（免费，逐小时模式预报）；台址清单与地图「射电望远镜/天文台」图层、
        航天面板「科研」分区同源于半静态预设表，坐标为近似位置。各源口径不同，数值差异属正常。
      </div>
    </div>
  );
}
