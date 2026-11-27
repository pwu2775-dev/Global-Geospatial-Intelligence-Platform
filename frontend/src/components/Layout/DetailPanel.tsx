/** 右侧详情面板 — 飞机 / 船舶 / 天气（点击地图驱动）。 */

import { fmtChange, fmtIsoUtc } from "../../utils/cycloneInfo";
import { useEffect, useState } from "react";
import FloatingPanel, { makePanelGeom, PanelSampleMeta, localTimeLabel } from "./FloatingPanel";
import { useDataStore } from "../../store/dataStore";
import { fetchAircraftMeta } from "../../api/aircraft";
import { fetchShipDetail } from "../../api/ships";
import { useLocalReceiversStore } from "../../store/localReceiversStore";
import { fetchCurrentWeather, fetchWeatherForecast, fetchAirQuality, fetchMarine } from "../../api/weather";
import Meteogram from "./Meteogram";
import SoundingChart from "./SoundingChart";
import PointWeatherHistory from "./PointWeatherHistory";
import apiClient from "../../api/client";
import { useBroadcastStore } from "../../store/broadcastStore";
import type { AircraftMeta, ShipDetail, CurrentWeather, ForecastResponse, RadioStation, TvChannel } from "../../types";
import { coord, observedAt, ageText } from "../../utils/entityFormat";
import { fmtUtcOffset } from "../../utils/timezoneFormat";
import CoordCopyList from "../MapView/CoordCopyList";
import { LocationPhotos } from "./OnlinePhotos";
import AirportWeather from "./AirportWeather";
import SourceCompare from "../Weather/SourceCompare";
import WeatherAlerts from "../Weather/WeatherAlerts";
import { useEngineStore } from "../../store/engineStore";
import { formatDecimal, formatNumber, localeTag, useI18n, type Language } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { DETAIL } from "../../i18n/catalogs/detail";
import { DETAIL_PANEL_UI, CYC_CAT_ID, CYC_BASIN_ID, CYC_DIR16_ID, cycDirIndex } from "../../i18n/catalogs/detailPanelUi";
import { toCssPx } from "../../utils/pageZoom";

type Cat = (id: string, values?: Record<string, string | number>) => string;

const WX_ID: Record<number, string> = {
  0: "wx.0", 1: "wx.1", 2: "wx.2", 3: "wx.3", 45: "wx.45", 48: "wx.48",
  51: "wx.51", 53: "wx.53", 55: "wx.55", 61: "wx.53", 63: "wx.55", 65: "wx.65",
  71: "wx.71", 73: "wx.73", 75: "wx.75", 80: "wx.80", 81: "wx.80", 82: "wx.82",
  95: "wx.95", 96: "wx.96", 99: "wx.99",
};
const NAV_ID: Record<number, string> = {
  0: "nav.0", 1: "nav.1", 2: "nav.2", 3: "nav.3", 4: "nav.4",
  5: "nav.5", 6: "nav.6", 7: "nav.7", 8: "nav.8", 15: "nav.15",
};
const DIR_IDS = ["dir.n", "dir.ne", "dir.e", "dir.se", "dir.s", "dir.sw", "dir.w", "dir.nw"];
const windDir = (d: number, t: Cat) => t(DIR_IDS[Math.round(d / 45) % 8]);

function wxText(code: number, t: Cat, missing: string): string {
  const id = WX_ID[code];
  return id ? t(id) : missing;
}

/** 逆地理：中文界面仍请求 zh，与原先写死的 language=zh 一致。 */
function nominatimLang(language: Language): string {
  return language === "zh-CN" ? "zh" : language;
}

function ageDays(days: number, t: Cat, language: Language): string {
  return days < 1 ? t("cyc.hours", { n: Math.round(days * 24) }) : t("cyc.days", { n: formatDecimal(days, language, 1) });
}

function tauText(tau: number, t: Cat): string {
  return tau === 0 ? t("cyc.nowTau") : `+${tau} h`;
}

function isoLocal(iso: string, language: Language): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(localeTag(language), {
    hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

/** 与 weekdayZh 同一本地日历算法，文案走目录。 */
function weekdayId(dateOnly: string): string {
  const [y, m, d] = dateOnly.split("-").map(Number);
  return `wd.${new Date(y, m - 1, d).getDay()}`;
}

// ── 通用行 ────────────────────────────────────────────────────────────────────
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline",
      padding: "5px 0", borderBottom: "1px solid var(--border-subtle)", gap: 8,
    }}>
      <span style={{ fontSize: 10, color: "var(--text-muted)", minWidth: 0, flex: "1 1 auto", lineHeight: 1.35 }}>{label}</span>
      <span style={{
        fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600,
        color: "var(--text)", textAlign: "right", minWidth: 0, lineHeight: 1.35,
      }}>{value ?? "—"}</span>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="section-label" style={{ marginTop: 14, marginBottom: 6, minWidth: 0, lineHeight: 1.45 }}>{children}</div>;
}

// 迷你折线图（趋势）
function Sparkline({ values, color, unit, label }: { values: number[] | undefined; color: string; unit: string; label: string }) {
  const { language } = useI18n();
  const t = useCatalog(DETAIL, "detail");
  const W = 268, H = 40;
  const vals = (values ?? []).filter((v) => Number.isFinite(v));
  if (vals.length < 2) {
    return (
      <div style={{ marginBottom: 8, minWidth: 0 }}>
        <div style={{ fontSize: 9, color: "var(--text-muted)", marginBottom: 2, lineHeight: 1.35 }}>{label}</div>
        <div style={{ fontSize: 10, color: "var(--text-faint)", minHeight: H, display: "flex", alignItems: "center", lineHeight: 1.4, minWidth: 0 }}>{t("spark.empty")}</div>
      </div>
    );
  }
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const step = W / (vals.length - 1);
  const pts = vals.map((v, i) => `${(i * step).toFixed(1)},${(H - ((v - min) / span) * (H - 6) - 3).toFixed(1)}`).join(" ");
  const cur = vals[vals.length - 1];
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 4, marginBottom: 2, minWidth: 0 }}>
        <span style={{ fontSize: 9, color: "var(--text-muted)", minWidth: 0, lineHeight: 1.35 }}>{label}</span>
        <span style={{ fontSize: 10, color, fontFamily: "var(--font-mono)", fontWeight: 700 }}>
          {formatNumber(Math.round(cur), language)} {unit}
        </span>
      </div>
      <svg width={W} height={H} style={{ display: "block", background: "var(--bg-2)", border: "1px solid var(--border-subtle)" }}>
        <polyline points={pts} fill="none" stroke={color} strokeWidth={1.4} />
      </svg>
    </div>
  );
}

// ── 飞机 ──────────────────────────────────────────────────────────────────────
// adsbdb.com 机型/运营方/照片增强（后端代理并缓存；found:false 或失败静默不加）
interface AdsbdbAircraft {
  type?: string | null;
  icao_type?: string | null;
  manufacturer?: string | null;
  registration?: string | null;
  registered_owner?: string | null;
  registered_owner_country_name?: string | null;
  url_photo?: string | null;
  url_photo_thumbnail?: string | null;
}

function AircraftView({ props: selectedProps }: { props: Record<string, any> }) {
  const { language } = useI18n();
  const t = useCatalog(DETAIL, "detail");
  const isLocal = String(selectedProps.source || "").startsWith("local-sdr");
  const latest = useLocalReceiversStore(s => s.snapshot?.aircraft.find(a => a.icao24 === String(selectedProps.icao24)));
  const fresh = latest?.time_position != null && Date.now() / 1000 - latest.time_position <= 60;
  const props = isLocal && fresh ? { ...selectedProps, ...latest,
    on_ground: latest.on_ground ? 1 : 0, _lat: latest.latitude, _lon: latest.longitude } : selectedProps;
  const [meta, setMeta] = useState<AircraftMeta | null>(null);
  const [ad, setAd] = useState<AdsbdbAircraft | null>(null);
  const [photoOk, setPhotoOk] = useState(true);
  const track = useDataStore((s) => s.selectedTrack);
  useEffect(() => {
    setMeta(null);
    const icao = String(props.icao24 || "");
    if (!/^[0-9a-f]{6}$/i.test(icao) || props.local_demo) return;
    const controller = new AbortController();
    fetchAircraftMeta(icao, controller.signal).then(setMeta).catch(() => {});
    return () => controller.abort();
  }, [props.icao24, props.local_demo]);

  useEffect(() => {
    setAd(null);
    setPhotoOk(true);
    const icao = String(props.icao24 || "").trim();
    if (!/^[0-9a-f]{6}$/i.test(icao) || props.local_demo) return;
    const controller = new AbortController();
    apiClient.get(`/aircraft/${encodeURIComponent(icao)}/adsbdb`, { signal: controller.signal })
      .then((r) => {
        if (controller.signal.aborted) return;
        if (r.data?.found && r.data.aircraft) setAd(r.data.aircraft as AdsbdbAircraft);
      })
      .catch(() => { /* adsbdb 增强失败静默 */ });
    return () => controller.abort();
  }, [props.icao24]);

  const alt = props.altitude != null ? `${formatNumber(Math.round(props.altitude), language)} m` : "—";
  const spd = props.velocity != null ? `${Math.round(props.velocity * 3.6)} km/h` : "—";
  const hdg = props.heading_known !== false && props.heading != null ? `${Math.round(props.heading)}°` : "—";
  const vr  = props.vertical_rate != null && props.vertical_rate !== ""
    ? `${Number(props.vertical_rate) > 0.5 ? "↑" : Number(props.vertical_rate) < -0.5 ? "↓" : "→"} ${formatDecimal(Math.abs(Number(props.vertical_rate)), language, 1)} m/s` : "—";
  const adPhoto = ad?.url_photo_thumbnail || ad?.url_photo || null;
  const adOwner = ad ? [ad.registered_owner, ad.registered_owner_country_name].filter(Boolean).join(" · ") : "";

  return (
    <div>
      <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {props.callsign || String(props.icao24).toUpperCase()}
      </div>
      <div style={{ fontSize: 11, color: Number(props.on_ground) ? "var(--red)" : "var(--live)", minWidth: 0, lineHeight: 1.35 }}>
        {Number(props.on_ground) ? t("ac.ground") : t("ac.air")}
      </div>

      {ad && photoOk && adPhoto && (
        <img src={adPhoto} alt=""
          onError={() => setPhotoOk(false)}
          style={{
            width: "100%", display: "block", objectFit: "cover", maxHeight: 160,
            margin: "8px 0 2px", border: "1px solid var(--border-2)",
          }} />
      )}

      <SectionTitle>{t("ac.airframe")}</SectionTitle>
      <Row label="ICAO24" value={String(props.icao24).toUpperCase()} />
      <Row label={t("ac.reg")} value={meta?.registration} />
      <Row label={t("ac.type")} value={meta?.model || meta?.type_code} />
      <Row label={t("ac.mfr")} value={meta?.manufacturer} />
      <Row label={t("ac.operator")} value={meta?.operator} />
      <Row label={t("ac.country")} value={props.country} />
      {ad && (
        <>
          <Row label={t("ac.typeFull")} value={ad.type || null} />
          <Row label={t("ac.regOp")} value={adOwner || null} />
        </>
      )}

      <SectionTitle>{isLocal && !fresh ? t("ac.lastKnown") : t("ac.live")}</SectionTitle>
      {isLocal && !fresh && <div style={{ color: "var(--amber)", marginBottom: 8, minWidth: 0, lineHeight: 1.45 }}>{t("ac.stale")}</div>}
      <Row label={t("label.source")} value={props.source} />
      {props.receiver_name && <Row label={t("label.localRx")} value={props.receiver_name} />}
      {props.rssi != null && <Row label="RSSI" value={`${formatDecimal(Number(props.rssi), language, 1)} dBFS`} />}
      {props.local_demo && <div style={{ color: "var(--amber)", marginBottom: 8, minWidth: 0, lineHeight: 1.45 }}>{t("label.demo")}</div>}
      <Row label={t("ac.alt")} value={alt} />
      {props.geometric_altitude != null && <Row label={t("ac.gnss")} value={`${Math.round(props.geometric_altitude)} m`} />}
      <Row label={t("ac.gs")} value={spd} />
      <Row label={t("label.heading")} value={hdg} />
      <Row label={t("ac.vr")} value={vr} />
      <Row label={t("ac.squawk")} value={props.squawk} />
      <Row label={t("label.observed")} value={observedAt(props.last_contact)} />

      <SectionTitle>{t("ac.trends")}</SectionTitle>
      <Sparkline values={track?.alt} color="#48a8d8" unit="m" label={t("ac.altM")} />
      <Sparkline values={track?.spd} color="#44ff88" unit="km/h" label={t("ac.gsKmh")} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, minWidth: 0, lineHeight: 1.45 }}>
        {t("label.age")}{ageText(props.last_contact)}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 2, minWidth: 0, lineHeight: 1.45 }}>
        {String(props.source || "").startsWith("local-sdr") ? t("ac.trackLocal") : t("ac.trackRemote")}
      </div>
      {ad && (
        <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 2, minWidth: 0, lineHeight: 1.45 }}>
          {t("ac.adsb")}
        </div>
      )}
    </div>
  );
}

// ── 船舶 ──────────────────────────────────────────────────────────────────────
function ShipView({ mmsi, local = false }: { mmsi: number; local?: boolean }) {
  const { language } = useI18n();
  const t = useCatalog(DETAIL, "detail");
  const [remote, setD] = useState<ShipDetail | null>(null);
  const localShip = useLocalReceiversStore(s => s.snapshot?.ships.find(ship => ship.mmsi === mmsi));
  const fresh = localShip && Date.now() / 1000 - localShip.ts <= 300;
  const d: ShipDetail | null = fresh ? { ...localShip, imo: localShip.imo ?? null, callsign: localShip.callsign ?? null,
    destination: localShip.destination ?? null, length: localShip.length ?? null, width: localShip.width ?? null,
    draught: localShip.draught ?? null, nav_status: localShip.nav_status ?? null, eta: null } : remote;
  const track = useDataStore((s) => s.selectedTrack);
  useEffect(() => {
    setD(null);
    if (local) return;
    const controller = new AbortController();
    fetchShipDetail(mmsi, controller.signal).then(setD).catch(() => {});
    return () => controller.abort();
  }, [mmsi, local]);

  if (!d) return <div style={{ color: "var(--text-muted)", fontSize: 12, minWidth: 0, lineHeight: 1.45 }}>{local ? t("ship.stale") : t("ship.loading")}</div>;

  const sog = d.sog != null ? `${formatDecimal(d.sog, language, 1)} kn` : "—";
  const cog = d.cog != null ? `${Math.round(d.cog)}°` : "—";
  const dims = d.length && d.width ? `${d.length} × ${d.width} m` : "—";

  return (
    <div>
      <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {d.name || String(d.mmsi)}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{d.type_name}</div>

      <SectionTitle>{t("ship.ident")}</SectionTitle>
      <Row label="MMSI" value={d.mmsi} />
      <Row label="IMO" value={d.imo} />
      <Row label={t("ship.callsign")} value={d.callsign} />
      <Row label={t("ship.dims")} value={dims} />
      <Row label={t("ship.draught")} value={d.draught != null ? `${d.draught} m` : null} />

      <SectionTitle>{t("ship.voyage")}</SectionTitle>
      <Row label={t("label.source")} value={d.source} />
      {d.receiver_name && <Row label={t("label.localRx")} value={d.receiver_name} />}
      {d.local_demo && <div style={{ color: "var(--amber)", marginBottom: 8, minWidth: 0, lineHeight: 1.45 }}>{t("label.demo")}</div>}
      <Row label={t("ship.status")} value={d.nav_status != null ? (NAV_ID[d.nav_status] ? t(NAV_ID[d.nav_status]) : d.nav_status) : null} />
      <Row label={t("ship.sog")} value={sog} />
      <Row label={t("label.heading")} value={cog} />
      <Row label={t("ship.dest")} value={d.destination} />
      <Row label="ETA" value={d.eta} />
      <Row label={t("label.position")} value={coord(d.latitude, d.longitude)} />
      <Row label={t("label.observed")} value={observedAt(d.ts * 1000)} />

      <SectionTitle>{t("ship.sogTrend")}</SectionTitle>
      <Sparkline values={track?.spd} color="#44ddaa" unit="kn" label={t("ship.sogKn")} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, minWidth: 0, lineHeight: 1.45 }}>
        {t("label.age")}{ageText(d.ts * 1000)}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 2, minWidth: 0, lineHeight: 1.45 }}>
        {d.receiver_name ? t("ship.aisLocal") : t("ship.aisRemote")}
      </div>
    </div>
  );
}

// ── 台风/飓风 ─────────────────────────────────────────────────────────────────
function CycloneView({ name }: { name: string }) {
  const t = useCatalog(DETAIL, "detail");
  const ui = useCatalog(DETAIL_PANEL_UI, "detailPanel");
  const { language } = useI18n();
  const cyc = useDataStore((s) => s.cyclones.find((c) => c.name === name));
  if (!cyc) return <div style={{ color: "var(--text-muted)", fontSize: 12, minWidth: 0, lineHeight: 1.45 }}>{t("cyc.loading")}</div>;
  const fc = cyc.forecast ?? [];
  const hasExtra = cyc.basin != null || cyc.first_seen != null || fc.length > 0;
  const upstream = t("cyc.upstream");
  const catId = CYC_CAT_ID[cyc.category];
  const catName = catId ? ui(catId) : cyc.catname;
  const basinId = cyc.basin ? CYC_BASIN_ID[cyc.basin] : undefined;
  const basinName = basinId ? ui(basinId) : cyc.basin_zh ?? cyc.basin ?? "";
  const moveDirId = cyc.move ? CYC_DIR16_ID[cycDirIndex(cyc.move.dir_deg)] : undefined;
  const moveDir = moveDirId ? ui(moveDirId) : cyc.move?.dir_zh ?? "";
  const fcName = (p: { category: string; catname: string }) => {
    const id = CYC_CAT_ID[p.category];
    return id ? ui(id) : p.catname;
  };
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>{cyc.name}</div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, minWidth: 0 }}>
        <div style={{ display: "inline-block", fontSize: 11, fontWeight: 700, color: "#0a0a0a", background: cyc.color, padding: "1px 7px", marginTop: 2, maxWidth: "100%" }}>
          {catName} {cyc.category}
        </div>
        {cyc.rapid_intensification && (
          <div title={t("cyc.riTitle")} style={{ display: "inline-block", fontSize: 10, fontWeight: 700, color: "#ffb4a8", border: "1px solid #ff6a55", padding: "0 6px", maxWidth: "100%", lineHeight: 1.4 }}>
            {t("cyc.ri")}
          </div>
        )}
      </div>

      {cyc.basin_zh != null && (
        <>
          <SectionTitle>{t("cyc.basic")}</SectionTitle>
          <Row label={t("cyc.basin")} value={cyc.basin ? ui("cyc.basinVal", { name: basinName, code: cyc.basin }) : basinName} />
          <Row label={t("cyc.numLabel")} value={cyc.storm_num != null ? t("cyc.num", { n: cyc.storm_num }) : null} />
          <Row label={t("cyc.first")} value={cyc.first_seen ? `${fmtIsoUtc(cyc.first_seen)}` : null} />
          <Row label={t("cyc.age")} value={cyc.age_days != null ? ageDays(cyc.age_days, t, language) : null} />
          <Row label={t("cyc.latest")} value={cyc.last_seen ? t("cyc.latestVal", { utc: fmtIsoUtc(cyc.last_seen), local: isoLocal(cyc.last_seen, language) }) : null} />
        </>
      )}

      <SectionTitle>{t("cyc.now")}</SectionTitle>
      <Row label={t("cyc.wind")} value={cyc.windspeed != null ? `${cyc.windspeed} km/h` : null} />
      <Row label={t("cyc.peakWind")} value={cyc.maxwind != null ? `${cyc.maxwind} km/h` : null} />
      <Row label={t("cyc.status")} value={cyc.status} />
      <Row label={t("cyc.pressure")} value={cyc.pressure_hpa != null ? `${cyc.pressure_hpa} hPa` : hasExtra ? upstream : null} />
      <Row label={t("cyc.change24")} value={cyc.change_24h_kmh != null ? fmtChange(cyc.change_24h_kmh) : null} />
      <Row label={t("cyc.motion")} value={cyc.move ? ui("cyc.motionVal", { dir: moveDir, deg: cyc.move.dir_deg, speed: cyc.move.speed_kmh }) : null} />
      <Row label={t("cyc.alert")} value={cyc.alert} />
      <Row label={t("cyc.pos")} value={cyc.lat != null ? `${formatDecimal(cyc.lat, language, 2)}°, ${formatDecimal(cyc.lon!, language, 2)}°` : null} />
      <Row label={t("cyc.trackLen")} value={cyc.distance_km != null ? t("cyc.trackLenVal", { km: formatNumber(cyc.distance_km, language), n: cyc.obs_points ?? 0 }) : null} />

      {(cyc.peak_observed || cyc.peak_forecast) && (
        <>
          <SectionTitle>{t("cyc.extremes")}</SectionTitle>
          <Row label={t("cyc.obsPeak")} value={cyc.peak_observed ? t("cyc.obsPeakVal", { wind: cyc.peak_observed.wind_kmh, time: fmtIsoUtc(cyc.peak_observed.time) }) : null} />
          <Row label={t("cyc.fcPeak")} value={cyc.peak_forecast ? t("cyc.fcPeakVal", { wind: cyc.peak_forecast.wind_kmh, tau: tauText(cyc.peak_forecast.tau, t), time: fmtIsoUtc(cyc.peak_forecast.time) }) : null} />
        </>
      )}

      <SectionTitle>{t("cyc.intensity")}</SectionTitle>
      <Sparkline values={cyc.profile} color={cyc.color} unit="km/h" label={t("cyc.along")} />

      {fc.length > 0 && (
        <>
          <SectionTitle>{t("cyc.fcPath")}{cyc.forecast_hours ? t("cyc.fcHours", { h: cyc.forecast_hours }) : ""}</SectionTitle>
          {cyc.advisory_time && (
            <div style={{ fontSize: 10, color: "var(--text-dim)", marginBottom: 4, minWidth: 0, lineHeight: 1.4 }}>{t("cyc.advisory", { time: fmtIsoUtc(cyc.advisory_time) })}</div>
          )}
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10, fontFamily: "var(--font-mono)", tableLayout: "fixed" }}>
            <thead>
              <tr style={{ color: "var(--text-faint)", textAlign: "left" }}>
                <th style={{ fontWeight: 400, padding: "2px 4px 2px 0", lineHeight: 1.3, verticalAlign: "bottom" }}>{t("cyc.lead")}</th>
                <th style={{ fontWeight: 400, lineHeight: 1.3, verticalAlign: "bottom" }}>{t("cyc.timeUtc")}</th>
                <th style={{ fontWeight: 400, lineHeight: 1.3, verticalAlign: "bottom" }}>{t("cyc.windCol")}</th>
                <th style={{ fontWeight: 400, lineHeight: 1.3, verticalAlign: "bottom" }}>{t("label.position")}</th>
              </tr>
            </thead>
            <tbody>
              {fc.map((p) => (
                <tr key={p.tau} style={{ borderTop: "1px solid var(--border-2, rgba(255,255,255,0.06))" }}>
                  <td style={{ padding: "2px 0", color: "var(--text-dim)" }}>{tauText(p.tau, t)}</td>
                  <td>{p.time ? p.time.slice(5, 10) + " " + p.time.slice(11, 16) : "—"}</td>
                  <td title={fcName(p)}>{p.wind_kmh != null ? `${p.wind_kmh}` : "—"}</td>
                  <td>{formatDecimal(p.lat, language, 1)}°, {formatDecimal(p.lon, language, 1)}°</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, lineHeight: 1.6, minWidth: 0 }}>
        {t("cyc.src")}
        {cyc.move && t("cyc.moveNote", { upstream })}
      </div>
    </div>
  );
}

// ── 卫星/航天器 ───────────────────────────────────────────────────────────────
function SatelliteView({ name }: { name: string }) {
  const { language } = useI18n();
  const t = useCatalog(DETAIL, "detail");
  const sat = useDataStore((s) => s.selectedSat);
  if (!sat) return <div style={{ color: "var(--text-muted)", fontSize: 12, minWidth: 0, lineHeight: 1.45 }}>{t("sat.computing", { name })}</div>;
  return (
    <div>
      <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>{sat.name}</div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", minWidth: 0, lineHeight: 1.4 }}>{sat.groupName} · NORAD {sat.norad}</div>

      <SectionTitle>{t("sat.eph")}</SectionTitle>
      <Row label={t("sat.lat")} value={`${formatDecimal(sat.lat, language, 3)}°`} />
      <Row label={t("sat.lon")} value={`${formatDecimal(sat.lon, language, 3)}°`} />
      <Row label={t("sat.alt")} value={`${formatDecimal(sat.altKm, language, 1)} km`} />
      <Row label={t("label.speed")} value={`${formatDecimal(sat.speedKms, language, 2)} km/s`} />

      <SectionTitle>{t("sat.elements")}</SectionTitle>
      <Row label={t("sat.period")} value={t("sat.minutes", { n: formatDecimal(sat.periodMin, language, 1) })} />
      <Row label={t("sat.inc")} value={`${formatDecimal(sat.inclination, language, 2)}°`} />
      <Row label={t("sat.revs")} value={`${formatDecimal((1440 / sat.periodMin), language, 2)}`} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, minWidth: 0, lineHeight: 1.5 }}>
        {t("sat.foot")}
      </div>
    </div>
  );
}

// ── 机场 ──────────────────────────────────────────────────────────────────────
const AP_TYPE_ID: Record<string, string> = {
  large_airport: "ap.large", medium_airport: "ap.medium", small_airport: "ap.small",
  heliport: "ap.heli", seaplane_base: "ap.sea",
};
const SURF_ID: Record<string, string> = {
  ASP: "surf.asp", CON: "surf.con", PEM: "surf.pem", GRS: "surf.grass", GRE: "surf.grass", TURF: "surf.grass",
  GVL: "surf.gvl", DIRT: "surf.dirt", SAN: "surf.san", WATER: "surf.water", SNOW: "surf.snow", BIT: "surf.asp",
};
interface Runway {
  le: string; he: string; length_ft: number | null; width_ft: number | null;
  surface: string | null; lighted: boolean; closed: boolean;
}

function AirportAtc({ icao }: { icao: string }) {
  const t = useCatalog(DETAIL, "detail");
  const play = useBroadcastStore((s) => s.play);
  const nowUrl = useBroadcastStore((s) => s.now?.url);
  const [feeds, setFeeds] = useState<{ mount: string; name: string; url: string }[] | null>(null);
  useEffect(() => {
    setFeeds(null);
    if (!icao) return;
    let alive = true;
    apiClient.get("/atc/airport", { params: { icao } })
      .then((r) => { if (alive) setFeeds(r.data?.feeds ?? []); })
      .catch(() => { if (alive) setFeeds([]); });
    return () => { alive = false; };
  }, [icao]);

  return (
    <>
      <SectionTitle>{t("atc.title")}{feeds ? ` (${feeds.length})` : ""}</SectionTitle>
      {feeds === null && <div style={{ fontSize: 11, color: "var(--text-muted)", minWidth: 0, lineHeight: 1.4 }}>{t("atc.loading")}</div>}
      {feeds && feeds.length === 0 && <div style={{ fontSize: 11, color: "var(--text-faint)", minWidth: 0, lineHeight: 1.45 }}>{t("atc.empty")}</div>}
      {feeds?.map((f) => {
        const active = nowUrl === f.url;
        return (
          <div key={f.mount} onClick={() => play({ kind: "radio", name: `${icao} · ${f.name}`, url: f.url, meta: `LiveATC · ${f.name}` })}
            style={{ display: "flex", alignItems: "center", gap: 9, padding: "6px 0", cursor: "pointer", borderBottom: "1px solid var(--border-subtle)" }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--live, #44ff88)", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, color: active ? "var(--live, #44ff88)" : "var(--text)", fontWeight: active ? 700 : 600 }}>{f.name}</div>
              <div style={{ fontSize: 9, color: "var(--text-faint)", fontFamily: "var(--font-mono)" }}>{f.mount}</div>
            </div>
            <svg width="14" height="14" viewBox="0 0 16 16" fill={active ? "var(--live, #44ff88)" : "var(--text-muted)"} style={{ flexShrink: 0 }}><path d="M4 2 L13 8 L4 14 Z" /></svg>
          </div>
        );
      })}
    </>
  );
}

// ── 机场近期到离港（OpenSky，经后端代理）───────────────────────────────────────
interface AirportFlight {
  icao24: string;
  firstSeen?: number | null;
  lastSeen?: number | null;
  estDepartureAirport?: string | null;
  estArrivalAirport?: string | null;
  callsign?: string | null;
}
interface AirportFlightsResp {
  enabled: boolean;
  note?: string;
  airport?: string;
  arrivals?: AirportFlight[];
  departures?: AirportFlight[];
}

// 毫秒 epoch → 本地时间（OpenSky 时间戳为秒，后端已统一转 ms）
function fmtFlightTime(ms: unknown, language: Language): string {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return new Date(n).toLocaleString(localeTag(language), {
    hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

function AirportFlights({ icao }: { icao: string }) {
  const t = useCatalog(DETAIL, "detail");
  const { language } = useI18n();
  const [tab, setTab] = useState<"arr" | "dep">("arr");
  const [data, setData] = useState<AirportFlightsResp | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setData(null);
    setLoadFailed(false);
    setTab("arr");
    if (!icao) return;
    const controller = new AbortController();
    apiClient.get<AirportFlightsResp>("/aircraft/airport-flights", {
      params: { airport: icao },
      timeout: 60000,
      signal: controller.signal,
    }).then((r) => { if (!controller.signal.aborted) setData(r.data ?? null); })
      .catch(() => { if (!controller.signal.aborted) { setLoadFailed(true); setData({ enabled: false }); } });
    return () => controller.abort();
  }, [icao]);

  const list = (tab === "arr" ? data?.arrivals : data?.departures) ?? [];

  return (
    <>
      <SectionTitle>{t("flights.title")}</SectionTitle>
      {data === null && <div style={{ fontSize: 11, color: "var(--text-muted)", minWidth: 0, lineHeight: 1.4 }}>{t("flights.loading")}</div>}
      {data && !data.enabled && (
        <div style={{
          fontSize: 10, lineHeight: 1.6, color: "var(--elevated)",
          borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6, minWidth: 0,
        }}>
          {loadFailed ? t("flights.unavailable") : (data.note || t("flights.disabled"))}
        </div>
      )}
      {data?.enabled && (
        <>
          <div style={{ display: "flex", gap: 1, marginBottom: 4 }}>
            <button onClick={() => setTab("arr")} style={{
              flex: 1, minWidth: 0, padding: "5px 4px", fontSize: 10.5, cursor: "pointer", font: "inherit",
              fontWeight: tab === "arr" ? 700 : 400,
              lineHeight: 1.35,
              border: `1px solid ${tab === "arr" ? "var(--accent)" : "var(--border-2)"}`,
              background: tab === "arr" ? "var(--accent-dim)" : "transparent",
              color: "var(--text-2)",
            }}>
              {t("flights.arr")}{data.arrivals?.length ? ` (${data.arrivals.length})` : ""}
            </button>
            <button onClick={() => setTab("dep")} style={{
              flex: 1, minWidth: 0, padding: "5px 4px", fontSize: 10.5, cursor: "pointer", font: "inherit",
              fontWeight: tab === "dep" ? 700 : 400,
              lineHeight: 1.35,
              border: `1px solid ${tab === "dep" ? "var(--accent)" : "var(--border-2)"}`,
              background: tab === "dep" ? "var(--accent-dim)" : "transparent",
              color: "var(--text-2)",
            }}>
              {t("flights.dep")}{data.departures?.length ? ` (${data.departures.length})` : ""}
            </button>
          </div>
          {list.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-faint)", minWidth: 0, lineHeight: 1.4 }}>
              {tab === "arr" ? t("flights.noneArr") : t("flights.noneDep")}
            </div>
          )}
          {list.slice(0, 12).map((f, i) => {
            // 到达看起飞机场、出发看目的机场（estArrivalAirport 缺失时退回对端字段）
            const peer = tab === "arr"
              ? f.estDepartureAirport
              : (f.estArrivalAirport ?? f.estDepartureAirport);
            const when = f.lastSeen ?? f.firstSeen;
            return (
              <div key={`${f.icao24}-${when ?? "t"}-${i}`} style={{
                padding: "6px 0", borderBottom: "1px solid var(--border-subtle)",
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                  <span style={{
                    fontFamily: "var(--font-mono)", fontSize: 11.5, fontWeight: 700,
                    color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {f.callsign || String(f.icao24 || "").toUpperCase()}
                  </span>
                  <span style={{
                    fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600,
                    color: "var(--accent-hi)", flexShrink: 0,
                  }}>
                    {peer || "—"}
                  </span>
                </div>
                <div style={{
                  fontSize: 9, color: "var(--text-faint)", marginTop: 1, fontFamily: "var(--font-mono)",
                  display: "flex", justifyContent: "space-between", gap: 8,
                }}>
                  <span>{String(f.icao24 || "").toUpperCase()}</span>
                  <span>{tab === "arr" ? t("flights.arrived") : t("flights.departed")} {fmtFlightTime(when, language)}</span>
                </div>
              </div>
            );
          })}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 6, minWidth: 0, lineHeight: 1.45 }}>
            {t("flights.src")}
          </div>
        </>
      )}
    </>
  );
}

function AirportView({ props }: { props: Record<string, any> }) {
  const { language } = useI18n();
  const t = useCatalog(DETAIL, "detail");
  const [rwy, setRwy] = useState<Runway[] | null>(null);
  const ident = String(props.ident || "");
  useEffect(() => {
    setRwy(null);
    if (!ident) return;
    const controller = new AbortController();
    apiClient.get<{ runways: Runway[] }>(
      `/places/airports/${encodeURIComponent(ident)}/runways`,
      { signal: controller.signal },
    ).then((r) => setRwy(r.data.runways || [])).catch(() => {
      if (!controller.signal.aborted) setRwy([]);
    });
    return () => controller.abort();
  }, [ident]);

  const elevM = props.elev_ft != null && props.elev_ft !== ""
    ? `${formatNumber(Math.round(Number(props.elev_ft) * 0.3048), language)} m` : null;
  const surf = (s: string | null) => {
    if (!s) return "—";
    const id = SURF_ID[s.toUpperCase()];
    return id ? t(id) : s;
  };
  const ftM = (ft: number | null) => ft ? `${formatNumber(Math.round(ft * 0.3048), language)} m` : "—";

  return (
    <div>
      <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {props.name || ident}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", minWidth: 0, lineHeight: 1.4 }}>
        {AP_TYPE_ID[props.type] ? t(AP_TYPE_ID[props.type]) : props.type}
        {props.sched ? t("ap.sched") : ""}
      </div>

      <SectionTitle>{t("ap.ident")}</SectionTitle>
      <Row label={t("ap.code")} value={ident} />
      <Row label="IATA" value={props.iata || null} />
      <Row label={t("ap.city")} value={props.city || null} />
      <Row label={t("ap.country")} value={props.country || null} />
      <Row label={t("ap.elev")} value={elevM} />
      <Row label={t("label.coord")} value={props._lat != null ? `${formatDecimal(Number(props._lat), language, 4)}°, ${formatDecimal(Number(props._lon), language, 4)}°` : null} />

      <SectionTitle>{t("ap.runways")}{rwy ? ` (${rwy.length})` : ""}</SectionTitle>
      {rwy == null ? (
        <div style={{ fontSize: 11, color: "var(--text-muted)", minWidth: 0, lineHeight: 1.4 }}>{t("ap.rwyLoading")}</div>
      ) : rwy.length === 0 ? (
        <div style={{ fontSize: 11, color: "var(--text-faint)", minWidth: 0, lineHeight: 1.4 }}>{t("ap.rwyNone")}</div>
      ) : (
        rwy.map((r, i) => (
          <div key={i} style={{
            padding: "6px 0", borderBottom: "1px solid var(--border-subtle)",
            opacity: r.closed ? 0.45 : 1,
          }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 6, minWidth: 0 }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 700, color: "var(--text)" }}>
                {r.le || "?"}/{r.he || "?"}{r.closed ? t("ap.closed") : ""}
              </span>
              <span style={{ fontSize: 10, color: r.lighted ? "var(--live)" : "var(--text-faint)", minWidth: 0, lineHeight: 1.35 }}>
                {r.lighted ? t("ap.lit") : t("ap.unlit")}
              </span>
            </div>
            <div style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2, fontFamily: "var(--font-mono)" }}>
              {ftM(r.length_ft)} × {r.width_ft ? Math.round(r.width_ft * 0.3048) + "m" : "—"} · {surf(r.surface)}
            </div>
          </div>
        ))
      )}

      {ident && <AirportFlights icao={ident} />}

      {ident && <AirportWeather icao={ident} />}

      {ident && <AirportAtc icao={ident} />}

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, minWidth: 0, lineHeight: 1.5 }}>
        {t("ap.src")}
      </div>
    </div>
  );
}

// ── 港口（NGA World Port Index）────────────────────────────────────────────────
const PORT_SIZE_ID: Record<string, string> = {
  Large: "ps.large", Medium: "ps.medium", Small: "ps.small", "Very Small": "ps.vsmall",
};
const HARBOR_USE_ID: Record<string, string> = {
  Fishing: "hu.fishing", "Military/Naval Base": "hu.mil", "Cargo Handling": "hu.cargo",
  Ferry: "hu.ferry", Unknown: "unknown", "Sea Port": "hu.sea",
};
const SHELTER_ID: Record<string, string> = {
  Excellent: "sh.excellent", Good: "sh.good", Fair: "sh.fair", Poor: "sh.poor", None: "sh.none", Unknown: "unknown",
};
const nz = (v: any) => (v == null || v === "" || Number(v) === 0 ? null : v);

function PortView({ props }: { props: Record<string, any> }) {
  const { language } = useI18n();
  const t = useCatalog(DETAIL, "detail");
  const p = props;
  const depth = (v: any) => nz(v) != null ? `${formatDecimal(Number(v), language, 1)} m` : null;
  return (
    <div>
      <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {p.name}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", minWidth: 0, lineHeight: 1.4 }}>
        {p.size ? t("port.sized", { size: PORT_SIZE_ID[p.size] ? t(PORT_SIZE_ID[p.size]) : p.size }) : t("port.generic")}
        {p.country ? " · " + p.country : ""}
      </div>

      <SectionTitle>{t("port.overview")}</SectionTitle>
      <Row label={t("port.water")} value={p.water || null} />
      <Row label={t("port.region")} value={p.region || null} />
      <Row label="UN/LOCODE" value={p.locode || null} />
      <Row label={t("port.altName")} value={p.alt || null} />
      <Row label={t("port.htype")} value={p.htype || null} />
      <Row label={t("port.use")} value={p.use ? (HARBOR_USE_ID[p.use] ? t(HARBOR_USE_ID[p.use]) : p.use) : null} />
      <Row label={t("port.shelter")} value={p.shelter ? (SHELTER_ID[p.shelter] ? t(SHELTER_ID[p.shelter]) : p.shelter) : null} />
      <Row label={t("label.coord")} value={p._lat != null ? `${formatDecimal(Number(p._lat), language, 4)}°, ${formatDecimal(Number(p._lon), language, 4)}°` : null} />

      <SectionTitle>{t("port.depth")}</SectionTitle>
      <Row label={t("port.channel")} value={depth(p.chdep)} />
      <Row label={t("port.anchor")} value={depth(p.andep)} />
      <Row label={t("port.cargo")} value={depth(p.cargodep)} />
      <Row label={t("port.oil")} value={depth(p.oildep)} />
      <Row label={t("port.maxLen")} value={nz(p.maxlen) != null ? `${formatDecimal(Number(p.maxlen), language, 0)} m` : null} />
      <Row label={t("port.maxDraft")} value={nz(p.maxdraft) != null ? `${formatDecimal(Number(p.maxdraft), language, 1)} m` : null} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, minWidth: 0, lineHeight: 1.5 }}>
        {t("port.src")}
      </div>
    </div>
  );
}

// ── 短波接收站（KiwiSDR）──────────────────────────────────────────────────────
// 常用频率，点击即在该接收站上打开并调谐（频率 kHz + 解调模式）
const HF_QUICK: { id: string; freq: number; mode: string }[] = [
  { id: "hf.wwv", freq: 10000, mode: "am" },
  { id: "hf.m31", freq: 9600, mode: "am" },
  { id: "hf.m49", freq: 6000, mode: "am" },
  { id: "hf.m19", freq: 15300, mode: "am" },
  { id: "hf.nat", freq: 8906, mode: "usb" },
  { id: "hf.hfgcs", freq: 11175, mode: "usb" },
  { id: "hf.distress", freq: 8291, mode: "usb" },
  { id: "hf.uvb", freq: 4625, mode: "am" },
  { id: "hf.ham40", freq: 7074, mode: "lsb" },
  { id: "hf.ham20", freq: 14074, mode: "usb" },
];

function HFSdrView({ props }: { props: Record<string, any> }) {
  const t = useCatalog(DETAIL, "detail");
  const p = props;
  const base = String(p.url || "").replace(/\/$/, "");
  const full = Number(p.full) === 1;
  const open = (freq?: number, mode?: string) =>
    window.open(freq ? `${base}/?f=${freq}${mode}` : base, "_blank", "noopener");

  return (
    <div>
      <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {p.loc || p.name}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", minWidth: 0, lineHeight: 1.4 }}>
        {t("hf.kind")}
        <span style={{ color: full ? "var(--text-faint)" : "var(--live, #44ff88)", marginLeft: 6 }}>
          {full ? t("hf.full") : t("hf.open")} {p.users}/{p.users_max}
        </span>
      </div>

      <SectionTitle>{t("hf.status")}</SectionTitle>
      <Row label={t("hf.name")} value={p.name || null} />
      <Row label={t("hf.antenna")} value={p.antenna || null} />
      <Row label={t("hf.snr")} value={p.snr != null ? `${p.snr} dB` : null} />
      <Row label={t("hf.band")} value={`${p.band_lo_khz} - ${p.band_hi_khz} kHz`} />
      <Row label={t("hf.grid")} value={p.grid || null} />
      <Row label={t("hf.asl")} value={p.asl != null ? `${p.asl} m` : null} />

      <SectionTitle>{t("hf.tune")}</SectionTitle>
      {full && (
        <div style={{ fontSize: 10, color: "var(--text-faint)", lineHeight: 1.6, marginBottom: 6, minWidth: 0 }}>
          {t("hf.fullNote")}
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, minWidth: 0 }}>
        {HF_QUICK.map((b) => (
          <button key={`${b.id}-${b.freq}`} onClick={() => open(b.freq, b.mode)}
            title={t("hf.tuneTo", { freq: b.freq, mode: b.mode.toUpperCase() })}
            style={{
              padding: "5px 7px", fontSize: 9.5, cursor: "pointer", textAlign: "left",
              background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)",
              maxWidth: "100%", lineHeight: 1.35,
            }}>
            {t(b.id)}
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)", marginLeft: 4 }}>
              {b.freq}
            </span>
          </button>
        ))}
      </div>
      <button onClick={() => open()} style={{
        width: "100%", marginTop: 8, padding: "7px 8px", fontSize: 11, cursor: "pointer",
        background: "var(--accent-dim)", border: "1px solid var(--accent)", color: "var(--accent-hi)",
        lineHeight: 1.35,
      }}>{t("hf.openClient")}</button>

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, lineHeight: 1.6, minWidth: 0 }}>
        {t("hf.foot")}
      </div>
    </div>
  );
}

// ── 天气（Windy 风格）─────────────────────────────────────────────────────────
const AQI_LEVEL = (aqi: number, t: Cat): [string, string] => {
  if (aqi <= 50) return [t("aqi.good"), "#44aa44"];
  if (aqi <= 100) return [t("aqi.mod"), "#cccc20"];
  if (aqi <= 150) return [t("aqi.usg"), "#ff8800"];
  if (aqi <= 200) return [t("aqi.uh"), "#ff4444"];
  if (aqi <= 300) return [t("aqi.vuh"), "#a040c0"];
  return [t("aqi.haz"), "#a01030"];
};

function uvLabel(v: unknown, t: Cat, language: Language): string | null {
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const level = n < 3 ? t("uv.low") : n < 6 ? t("uv.mid") : n < 8 ? t("uv.high") : n < 11 ? t("uv.vhigh") : t("uv.ext");
  return t("uv.fmt", { n: formatDecimal(n, language, 1), level });
}

function capeLabel(v: unknown, t: Cat, language: Language): string | null {
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const level = n < 300 ? t("cape.weak") : n < 1000 ? t("cape.mid") : n < 2500 ? t("cape.strong") : t("cape.severe");
  return t("cape.fmt", { n: formatDecimal(n, language, 0), level });
}

// 默认高度贴近图表实际内容高度（约 510px：6 个子图 + 图例 + 头部/采样信息行），
// 太高会在首次打开时就留出一大块空白——用户拖大后出现空白是正常的（如同放大任何窗口），
// 但默认尺寸本身不该带着空白出现。geom 是模块级可变对象，关闭再打开沿用上次拖动/缩放的结果。
const meteoGeom = makePanelGeom(860, 560);

function MeteogramModal({ hourly, lat, lon, placeName, generatedAt, onClose }: {
  hourly: ForecastResponse["hourly"]; lat: number; lon: number;
  placeName: string | null; generatedAt: string | null; onClose: () => void;
}) {
  const t = useCatalog(DETAIL, "detail");
  return (
    <FloatingPanel title={t("wx.meteo")} ariaLabel={t("wx.meteoWin")} geom={meteoGeom} onClose={onClose}
      meta={<PanelSampleMeta placeName={placeName} lat={lat} lon={lon} timeLabel={localTimeLabel(generatedAt)} timeCaption={t("wx.generated")} />}>
      {(size) => <Meteogram hourly={hourly as any} fillHeight={size?.h ?? undefined} />}
    </FloatingPanel>
  );
}

function WeatherView({ lat, lon }: { lat: number; lon: number }) {
  const t = useCatalog(DETAIL, "detail");
  const { language } = useI18n();
  const setCurrentWeather = useDataStore((s) => s.setCurrentWeather);
  const [cur, setCur] = useState<CurrentWeather | null>(null);
  const [fc, setFc]   = useState<ForecastResponse | null>(null);
  const [meteoOpen, setMeteoOpen] = useState(false);
  const [aq, setAq]   = useState<Record<string, number | null> | null>(null);
  const [marine, setMarine] = useState<Record<string, number | null> | null>(null);
  const [terrain, setTerrain] = useState<any>(null);
  const [wxExtra, setWxExtra] = useState<any>(null);
  const [hydro, setHydro] = useState<any>(null);
  const [place, setPlace] = useState<{ display_name: string; address: Record<string, string> } | null>(null);
  useEffect(() => {
    setCur(null); setFc(null); setAq(null); setMarine(null); setTerrain(null);
    setWxExtra(null); setHydro(null); setPlace(null);
    const controller = new AbortController();
    const currentKey = `${lat}:${lon}`;
    const stillCurrent = () => !controller.signal.aborted && currentKey === `${lat}:${lon}`;
    fetchCurrentWeather(lat, lon).then((value) => {
      if (!stillCurrent()) return;
      setCur(value);
      // 保持侧边栏"气象"标签页（WeatherPanel）与详情面板同步——两者此前
      // 各自独立取数，删掉旧的全球城市标签层后，这是唯一还会调用它的入口。
      setCurrentWeather(value);
    }).catch(() => {});
    fetchWeatherForecast(lat, lon, 48).then((value) => { if (stillCurrent()) setFc(value); }).catch(() => {});
    fetchAirQuality(lat, lon).then((r) => { if (stillCurrent()) setAq(r.current); }).catch(() => {});
    fetchMarine(lat, lon).then((r) => { if (stillCurrent()) setMarine(r.current); }).catch(() => {});
    apiClient.get("/weather/location-detail", { params: { lat, lon }, signal: controller.signal })
      .then((r) => {
        if (!stillCurrent()) return;
        setTerrain(r.data?.terrain ?? null);
        setWxExtra(r.data?.weather_extra ?? null);
        setHydro(r.data?.hydrology ?? null);
      }).catch(() => {});
    return () => controller.abort();
  }, [lat, lon]);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get("/places/reverse", { params: { lat, lon, language: nominatimLang(language) }, signal: controller.signal })
      .then((r) => { if (!controller.signal.aborted) setPlace(r.data); })
      .catch(() => { if (!controller.signal.aborted) setPlace(null); });
    return () => controller.abort();
  }, [lat, lon, language]);

  const addr = place?.address || {};
  const cityName = addr.city || addr.town || addr.village || addr.county || addr.state_district;

  const aqi = aq?.us_aqi;
  const hasMarine = marine && marine.wave_height != null;

  const temp = cur?.temperature_2m != null ? Math.round(cur.temperature_2m) : null;
  const code = cur?.weather_code ?? 0;

  return (
    <div>
      <div style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
        {formatDecimal(Math.abs(lat), language, 3)}°{lat>=0?"N":"S"}  {formatDecimal(Math.abs(lon), language, 3)}°{lon>=0?"E":"W"}
      </div>
      {place && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", lineHeight: 1.3 }}>
            {cityName || addr.country || t("wx.unknownPlace")}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-dim)", marginTop: 2, lineHeight: 1.5, minWidth: 0 }}>
            {[addr.country, addr.state, addr.road].filter(Boolean).join(" · ") || place.display_name}
          </div>
        </div>
      )}

      {!cur ? (
        <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 12, minWidth: 0, lineHeight: 1.4 }}>{t("wx.loading")}</div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 10, margin: "8px 0 2px", minWidth: 0 }}>
            <span style={{ fontSize: 34, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text)" }}>
              {temp != null ? `${temp>=0?"+":""}${temp}°` : "—"}
            </span>
            <span style={{ fontSize: 13, color: "var(--text-dim)", minWidth: 0, lineHeight: 1.35 }}>{wxText(code, t, "—")}</span>
          </div>

          <SectionTitle>{t("wx.current")}</SectionTitle>
          <Row label={t("wx.feels")} value={cur.apparent_temperature != null ? `${Math.round(cur.apparent_temperature)}°C` : null} />
          <Row label={t("wx.humidity")} value={cur.relative_humidity_2m != null ? `${cur.relative_humidity_2m}%` : null} />
          <Row label={t("wx.wind")} value={cur.wind_speed_10m != null ? `${Math.round(cur.wind_speed_10m)} km/h ${cur.wind_direction_10m!=null?windDir(cur.wind_direction_10m, t):""}` : null} />
          <Row label={t("wx.gust")} value={cur.wind_gusts_10m != null ? `${Math.round(cur.wind_gusts_10m)} km/h` : null} />
          <Row label={t("wx.pressure")} value={cur.pressure_msl != null ? `${Math.round(cur.pressure_msl)} hPa` : null} />
          <Row label={t("wx.cloud")} value={cur.cloud_cover != null ? `${cur.cloud_cover}%` : null} />
          <Row label={t("wx.precip")} value={cur.precipitation != null ? `${formatDecimal(cur.precipitation, language, 1)} mm` : null} />
          <Row label={t("wx.pop")} value={wxExtra?.precipitation_probability != null ? `${wxExtra.precipitation_probability}%` : null} />
          <Row label={t("wx.dew")} value={wxExtra?.dew_point != null ? `${Math.round(wxExtra.dew_point)}°C` : null} />
          <Row label={t("wx.vis")} value={wxExtra?.visibility != null ? `${formatDecimal((wxExtra.visibility / 1000), language, wxExtra.visibility >= 10000 ? 0 : 1)} km` : null} />
          <Row label={t("wx.uv")} value={uvLabel(wxExtra?.uv_index, t, language)} />
          <Row label={t("wx.cape")} value={capeLabel(wxExtra?.cape, t, language)} />
          <Row label={t("wx.sun")} value={wxExtra?.sunrise && wxExtra?.sunset ? `${String(wxExtra.sunrise).slice(11, 16)} / ${String(wxExtra.sunset).slice(11, 16)}` : null} />
          <Row label={t("wx.daylen")} value={wxExtra?.daylight_hours != null ? `${wxExtra.daylight_hours} h` : null} />
          <Row label={t("wx.todayTemp")} value={wxExtra?.today_tmax != null ? `${Math.round(wxExtra.today_tmax)}° / ${wxExtra.today_tmin != null ? Math.round(wxExtra.today_tmin) + "°" : "—"}` : null} />
          <Row label={t("wx.todayWind")} value={wxExtra?.today_wind_max != null ? `${formatDecimal(wxExtra.today_wind_max, language, 0)} km/h · ${wxExtra.today_precip_sum != null ? formatDecimal(wxExtra.today_precip_sum, language, 1) + " mm" : "—"}` : null} />
          <Row label={t("label.observed")} value={observedAt(cur?.observation_time)} />
        </>
      )}

      {/* 多源实况校验：默认折叠，点开才打上游（One Call 免费额度 1000 次/天） */}
      <SourceCompare lat={lat} lon={lon} />
      {/* 官方气象预警：Open-Meteo 不提供；无预警/未配密钥时整块隐藏 */}
      <WeatherAlerts lat={lat} lon={lon} />

      {aqi != null && (
        <>
          <SectionTitle>{t("wx.aq")}</SectionTitle>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 8, marginBottom: 4, minWidth: 0 }}>
            <span style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-mono)", color: AQI_LEVEL(aqi, t)[1] }}>{Math.round(aqi)}</span>
            <span style={{ fontSize: 11, color: AQI_LEVEL(aqi, t)[1], minWidth: 0, lineHeight: 1.35 }}>{t("aqi.line", { level: AQI_LEVEL(aqi, t)[0] })}</span>
          </div>
          <Row label="PM2.5" value={aq?.pm2_5 != null ? `${formatDecimal(aq.pm2_5, language, 1)} μg/m³` : null} />
          <Row label="PM10" value={aq?.pm10 != null ? `${formatDecimal(aq.pm10, language, 1)} μg/m³` : null} />
          <Row label={t("wx.o3")} value={aq?.ozone != null ? `${formatDecimal(aq.ozone, language, 0)} μg/m³` : null} />
          <Row label={t("wx.no2")} value={aq?.nitrogen_dioxide != null ? `${formatDecimal(aq.nitrogen_dioxide, language, 0)} μg/m³` : null} />
          <Row label={t("wx.so2")} value={aq?.sulphur_dioxide != null ? `${formatDecimal(aq.sulphur_dioxide, language, 0)} μg/m³` : null} />
        </>
      )}

      {hasMarine && marine && (
        <>
          <SectionTitle>{t("wx.marine")}</SectionTitle>
          <Row label={t("wx.wave")} value={marine.wave_height != null ? `${formatDecimal(marine.wave_height, language, 1)} m` : null} />
          <Row label={t("wx.waveDir")} value={marine.wave_direction != null ? `${Math.round(marine.wave_direction)}° / ${marine.wave_period != null ? formatDecimal(marine.wave_period, language, 1) + "s" : "—"}` : null} />
          <Row label={t("wx.swell")} value={marine.swell_wave_height != null ? `${formatDecimal(marine.swell_wave_height, language, 1)} m` : null} />
          <Row label={t("wx.sst")} value={marine.sea_surface_temperature != null ? `${formatDecimal(marine.sea_surface_temperature, language, 1)} °C` : null} />
          <Row label={t("wx.curSpd")} value={marine.ocean_current_velocity != null ? `${formatDecimal(marine.ocean_current_velocity, language, 2)} km/h` : null} />
          <Row label={t("wx.curDir")} value={marine.ocean_current_direction != null ? `${Math.round(marine.ocean_current_direction)}° (${windDir(marine.ocean_current_direction, t)})` : null} />
        </>
      )}

      {terrain && (terrain.elevation != null || (terrain.units?.length ?? 0) > 0) && (
        <>
          <SectionTitle>{t("wx.terrain")}</SectionTitle>
          <Row label={t("wx.elev")} value={terrain.elevation != null ? `${formatNumber(Math.round(terrain.elevation), language)} m` : null} />
          {(terrain.units || []).length > 0 && (
            <>
              <div style={{ fontSize: 9, color: "var(--text-3)", margin: "6px 0 3px", minWidth: 0, lineHeight: 1.45 }}>
                {t("wx.column")}
              </div>
              {(terrain.units || []).map((u: any, i: number) => {
                const span = (Number(u.age_bottom) || 0) - (Number(u.age_top) || 0);
                const bandH = Math.min(60, 26 + (Math.min(Math.max(span, 0), 300) / 300) * 34);
                return (
                  <div key={i} style={{ display: "flex", marginBottom: 2, border: "1px solid var(--border-2)", background: "var(--bg-2)" }}>
                    <div style={{ width: 9, flexShrink: 0, background: u.color || "#5a6470", opacity: 0.9 }} title={u.color ? t("wx.color", { color: u.color }) : undefined} />
                    <div style={{ flex: 1, minWidth: 0, padding: "4px 7px", minHeight: bandH }}>
                      <div style={{ display: "flex", minWidth: 0, gap: 4, fontSize: 10, color: "var(--text-1)", lineHeight: 1.3 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }} title={u.name}>{u.name}</span>
                        {i === 0 && <span style={{ flexShrink: 0 }}>{t("wx.surface")}</span>}
                      </div>
                      <div style={{ fontSize: 9, color: "var(--text-dim)", lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {[u.lithology !== "—" ? u.lithology : "", u.period, u.age_top != null ? `${u.age_top}–${u.age_bottom} Ma` : ""].filter(Boolean).join(" · ")}
                      </div>
                      {i === 0 && u.comments && u.comments !== "—" && (
                        <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={u.comments}>{u.comments}</div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5, minWidth: 0 }}>
                {t("wx.stack")}<a href={"https://macrostrat.org/map/#/z=12/x=" + lon.toFixed(3) + "/y=" + lat.toFixed(3) + "/bedrock/lines/"} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>Macrostrat (CC-BY)</a>
              </div>
            </>
          )}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5, minWidth: 0 }}>
            {t("wx.elevSrc")}<a href={"https://macrostrat.org/map/#/z=12/x=" + lon.toFixed(3) + "/y=" + lat.toFixed(3) + "/bedrock/lines/"} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>Macrostrat (CC-BY)</a>
          </div>
        </>
      )}

      {hydro?.available && (
        <>
          <SectionTitle>{t("wx.hydro")}</SectionTitle>
          <Row label={t("wx.discharge")} value={hydro.current != null ? hydro.current + " m³/s" : null} />
          <Row label={t("wx.mean3")} value={hydro.past_mean != null ? hydro.past_mean + " m³/s" : null} />
          <Row label={t("wx.peak5")} value={hydro.forecast_max != null ? hydro.forecast_max + " m³/s" : null} />
          {(() => {
            const arr: number[] = hydro.discharge || [];
            if (!arr.length) return null;
            const max = Math.max(...arr, 0.01);
            return (
              <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 34, margin: "6px 0 2px" }}>
                {arr.map((v: number, i: number) => (
                  <div key={i} title={t("wx.hydroTip", { time: String((hydro.time || [])[i] ?? ""), v })}
                    style={{ flex: 1, height: Math.max(4, (v / max) * 100) + "%", background: i < 3 ? "var(--text-faint)" : "var(--accent)", opacity: 0.7 }} />
                ))}
              </div>
            );
          })()}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginBottom: 4, minWidth: 0, lineHeight: 1.45 }}>{t("wx.hydroLegend")}</div>
          {(() => {
            const flow = hydro.current, mean = hydro.past_mean;
            if (flow == null || mean == null || mean === 0) return null;
            const ratio = flow / mean;
            const trend = ratio >= 1.5 ? t("wx.hydroHigh")
              : ratio >= 0.8 ? t("wx.hydroNear") : t("wx.hydroLow");
            const surge = hydro.forecast_max != null && hydro.forecast_max > flow * 1.8
              ? t("wx.hydroSurge", { n: hydro.forecast_max }) : "";
            return <div style={{ fontSize: 9, lineHeight: 1.5, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, minWidth: 0 }}>{trend}{surge}</div>;
          })()}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5, minWidth: 0 }}>
            {t("wx.hydroSrc")}
          </div>
        </>
      )}

      {fc && fc.hourly && fc.hourly.length > 0 && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 6, minWidth: 0 }}>
            <SectionTitle>{t("wx.meteo")}</SectionTitle>
            <button type="button" aria-label={t("wx.meteoAria")} title={t("wx.meteoTitle")}
              onClick={() => setMeteoOpen(true)} style={{
                fontSize: 9, color: "var(--accent-hi, var(--text-2))", background: "transparent",
                border: "1px solid var(--border-2)", borderRadius: 3, padding: "2px 6px", cursor: "pointer",
                display: "flex", alignItems: "center", gap: 3, marginBottom: 4, maxWidth: "100%", lineHeight: 1.35,
              }}>
              <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 2 H2 V6 M10 2 H14 V6 M6 14 H2 V10 M10 14 H14 V10" /></svg>
              {t("wx.meteoBtn")}
            </button>
          </div>
          <Meteogram hourly={fc.hourly as any} />
          {meteoOpen && (
            <MeteogramModal hourly={fc.hourly} lat={lat} lon={lon}
              placeName={cityName || addr.country || place?.display_name || null}
              generatedAt={fc.generated_at ?? null} onClose={() => setMeteoOpen(false)} />
          )}
        </>
      )}

      {fc && fc.daily && fc.daily.length > 0 && (
        <>
          <SectionTitle>{t("wx.days")}</SectionTitle>
          {fc.daily.slice(0, 6).map((day: any, i: number) => {
            const wd = day.time ? t(weekdayId(String(day.time))) : `D${i}`;
            const tmax = day.temperature_2m_max != null ? Math.round(day.temperature_2m_max) : "—";
            const tmin = day.temperature_2m_min != null ? Math.round(day.temperature_2m_min) : "—";
            const dcode = day.weather_code ?? 0;
            const rain = day.precipitation_sum != null ? day.precipitation_sum : 0;
            return (
              <div key={i} style={{
                display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
                gap: 4, padding: "5px 0", borderBottom: "1px solid var(--border-subtle)", fontSize: 11, minWidth: 0,
              }}>
                <span style={{ color: "var(--text-dim)", minWidth: 0, flex: "0 0 auto" }}>{i === 0 ? t("today") : wd}</span>
                <span style={{ color: "var(--text-muted)", flex: "1 1 60px", minWidth: 0, paddingLeft: 8, lineHeight: 1.35 }}>{wxText(dcode, t, "")}</span>
                {rain > 0 && <span style={{ color: "#48a8d8", fontFamily: "var(--font-mono)", marginRight: 8 }}>{formatDecimal(Number(rain), language, 0)}mm</span>}
                <span style={{ fontFamily: "var(--font-mono)", color: "var(--text)" }}>
                  {tmax}° <span style={{ color: "var(--text-muted)" }}>/ {tmin}°</span>
                </span>
              </div>
            );
          })}
        </>
      )}

      <SectionTitle>{t("wx.sounding")}</SectionTitle>
      <SoundingChart lat={lat} lon={lon} placeName={cityName || addr.country || place?.display_name || null} />

      <SectionTitle>{t("wx.history")}</SectionTitle>
      <PointWeatherHistory lat={lat} lon={lon} placeName={cityName || addr.country || place?.display_name || null} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, minWidth: 0, lineHeight: 1.45 }}>
        {t("wx.src")}
      </div>
    </div>
  );
}

// ── 容器 ──────────────────────────────────────────────────────────────────────
// ── 广播电视（点击城市 → 本地可听/可看节目）────────────────────────────────────
function BroadcastRow({ logo, title, sub, active, onPlay, square }: {
  logo?: string | null; title: string; sub?: string; active: boolean; onPlay: () => void; square?: boolean;
}) {
  return (
    <div onClick={onPlay} style={{
      display: "flex", alignItems: "center", gap: 9, padding: "7px 2px", cursor: "pointer",
      borderBottom: "1px solid var(--border-subtle)", background: active ? "var(--accent-dim, rgba(68,255,136,0.12))" : "transparent",
    }}>
      <div style={{
        width: 26, height: 26, flexShrink: 0, borderRadius: square ? 2 : "50%", overflow: "hidden",
        background: "var(--bg-2)", display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {logo ? <img src={logo} alt="" width={26} height={26} style={{ objectFit: "cover" }}
          onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
          : <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="var(--text-faint)" strokeWidth="1.2"><circle cx="8" cy="8" r="6" /></svg>}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11.5, color: active ? "var(--live, #44ff88)" : "var(--text)", fontWeight: active ? 700 : 500,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
        {sub && <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 1, minWidth: 0, lineHeight: 1.35 }}>{sub}</div>}
      </div>
      <svg width="14" height="14" viewBox="0 0 16 16" fill={active ? "var(--live, #44ff88)" : "var(--text-muted)"} style={{ flexShrink: 0 }}>
        <path d="M4 2 L13 8 L4 14 Z" />
      </svg>
    </div>
  );
}

function BroadcastView({ lat, lon }: { lat: number; lon: number }) {
  const t = useCatalog(DETAIL, "detail");
  const { language } = useI18n();
  const play = useBroadcastStore((s) => s.play);
  const nowUrl = useBroadcastStore((s) => s.now?.url);
  const [place, setPlace] = useState<string>("");
  const [radios, setRadios] = useState<RadioStation[] | null>(null);
  const [tv, setTv] = useState<TvChannel[] | null>(null);

  useEffect(() => {
    let alive = true;
    setPlace(""); setRadios(null); setTv(null);
    // 就近电台
    apiClient.get("/broadcast/radio/nearby", { params: { lat, lon, radius_km: 300, limit: 60 } })
      .then((r) => { if (alive) setRadios(r.data?.stations ?? []); })
      .catch(() => { if (alive) setRadios([]); });
    // 逆地理 → 国家码 → 本地电视频道
    apiClient.get("/places/reverse", { params: { lat, lon, language: nominatimLang(language) } })
      .then((r) => {
        const addr = r.data?.address ?? {};
        if (alive) setPlace([addr.city || addr.town || addr.state, addr.country].filter(Boolean).join(", ") || r.data?.display_name || "");
        const cc = (addr.country_code || "").toUpperCase();
        if (cc) return apiClient.get("/broadcast/tv/bycountry", { params: { code: cc, limit: 120 } });
        return null;
      })
      .then((r) => { if (alive && r) setTv(r.data?.channels ?? []); else if (alive) setTv([]); })
      .catch(() => { if (alive) setTv([]); });
    return () => { alive = false; };
  }, [lat, lon, language]);

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--text)", fontWeight: 600, minWidth: 0, lineHeight: 1.4 }}>{place || t("bc.local")}</div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", fontFamily: "var(--font-mono)", marginTop: 2 }}>
        {formatDecimal(lat, language, 3)}, {formatDecimal(lon, language, 3)}
      </div>

      <SectionTitle>{t("bc.radio")}{radios ? ` (${radios.length})` : ""}</SectionTitle>
      {radios === null && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0", minWidth: 0, lineHeight: 1.4 }}>{t("bc.searching")}</div>}
      {radios && radios.length === 0 && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0", minWidth: 0, lineHeight: 1.45 }}>{t("bc.noRadio")}</div>}
      {radios?.map((s) => (
        <BroadcastRow key={s.uuid} logo={s.favicon} title={s.name} active={nowUrl === s.url}
          sub={[s.state || s.country, s.bitrate ? `${s.bitrate}kbps` : null].filter(Boolean).join(" · ")}
          onPlay={() => play({
            kind: "radio", name: s.name, url: s.url, needsResolve: s.needs_resolve,
            favicon: s.favicon, homepage: s.homepage,
            meta: [s.country, s.codec?.toUpperCase(), s.bitrate ? `${s.bitrate}kbps` : null].filter(Boolean).join(" · ") || null,
          })} />
      ))}

      <SectionTitle>{t("bc.tv")}{tv ? ` (${tv.length})` : ""}</SectionTitle>
      {tv === null && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0", minWidth: 0, lineHeight: 1.4 }}>{t("loading")}</div>}
      {tv && tv.length === 0 && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0", minWidth: 0, lineHeight: 1.45 }}>{t("bc.noTv")}</div>}
      {tv?.map((c) => (
        <BroadcastRow key={c.id} logo={c.logo} title={c.name} active={nowUrl === c.url} square
          sub={[(c.categories ?? []).slice(0, 2).join(" / "), c.restricted ? t("bc.restricted") : null].filter(Boolean).join(" · ")}
          onPlay={() => play({
            kind: "tv", name: c.name, url: c.url, favicon: c.logo,
            meta: (c.categories ?? []).slice(0, 2).join(" / ") || c.country || null,
          })} />
      ))}
    </div>
  );
}

const inspectorBtn: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  fontSize: 11,
  lineHeight: 1.4,
  letterSpacing: "0.02em",
  color: "var(--text-2)",
  font: "inherit",
  background: "var(--bg-2)",
  border: "1px solid var(--border-2)",
  transition: "all 0.1s",
  cursor: "pointer",
};

interface TimezoneInfo {
  timezone: string;
  abbreviation: string | null;
  utc_offset_seconds: number;
}

/** 点击处的 IANA 时区（后端借 Open-Meteo 的 timezone=auto 解析），点位变化即重新查询。 */
function useTimezone(lat: number, lon: number) {
  const [tz, setTz] = useState<TimezoneInfo | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setTz(null); setFailed(false);
    apiClient.get("/osint/timezone", { params: { lat, lon } })
      .then((r) => { if (!cancelled) setTz(r.data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [lat, lon]);
  return { tz, failed };
}

/** 每秒滴答的当前时刻——本地时间的显示交给 Intl 用 IANA 时区名现算，
 * 比后端下发一次性时间戳再自行加偏移更准确（自动处理夏令时）。 */
function useTick(enabled: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return now;
}

/** 位置检查器里的当地时间/日期/时区卡片。 */
function LocalClock({ lat, lon }: { lat: number; lon: number }) {
  const t = useCatalog(DETAIL, "detail");
  const { language } = useI18n();
  const { tz, failed } = useTimezone(lat, lon);
  const now = useTick(!!tz);

  if (failed) return <div style={{ fontSize: 11, color: "var(--red)", minWidth: 0, lineHeight: 1.4 }}>{t("tz.fail")}</div>;
  if (!tz) return <div style={{ fontSize: 11, color: "var(--text-3)", minWidth: 0, lineHeight: 1.4 }}>{t("loading")}</div>;

  let timeStr = "—", dateStr = "";
  try {
    timeStr = new Intl.DateTimeFormat(localeTag(language), {
      timeZone: tz.timezone, hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).format(now);
    dateStr = new Intl.DateTimeFormat(localeTag(language), {
      timeZone: tz.timezone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
    }).format(now);
  } catch { /* 极少数无效时区名时保留占位符 */ }

  return (
    <div>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, fontWeight: 700, color: "var(--accent-hi)", letterSpacing: "0.02em" }}>
        {timeStr}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{dateStr}</div>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 3 }}>
        {tz.timezone}{tz.abbreviation ? ` · ${tz.abbreviation}` : ""} · {fmtUtcOffset(tz.utc_offset_seconds)}
      </div>
    </div>
  );
}

/**
 * 位置检查器：空白处点击的统一入口。
 *
 * 此前空白点击会因 broadcast-radio 图层是否开启而分别落到广播或天气，
 * 同一个动作产生两种结果且用户无法预判。改为固定展示坐标 + 显式动作列表。
 */
function LocationView({ lat, lon }: { lat: number; lon: number }) {
  const t = useCatalog(DETAIL, "detail");
  const setSelected = useDataStore((s) => s.setSelected);
  const engine = useEngineStore(s => s.engine);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em" }}>{t("loc.coords")}</div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 13, marginTop: 2 }}>
          {coord(lat, lon, 5)}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em", marginBottom: 2 }}>{t("loc.time")}</div>
        <LocalClock lat={lat} lon={lon} />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <button type="button" onClick={() => setSelected({ kind: "weather", lat, lon })} style={inspectorBtn}>
          {t("loc.weather")}
        </button>
        <button type="button" onClick={() => setSelected({ kind: "broadcast", lat, lon })} style={inspectorBtn}>
          {t("loc.broadcast")}
        </button>
      </div>

      {engine === "maplibre" && <LocationPhotos key={`${lat}:${lon}`} lat={lat} lon={lon} />}

      <div>
        <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em", marginBottom: 2, minWidth: 0, lineHeight: 1.4 }}>{t("loc.copy")}</div>
        <CoordCopyList lat={lat} lon={lon} />
      </div>
    </div>
  );
}

export default function DetailPanel() {
  const t = useCatalog(DETAIL, "detail");
  const selected = useDataStore((s) => s.selected);
  const setSelected = useDataStore((s) => s.setSelected);

  // 拖拽调宽（与左侧边栏同款交互）：单一宽度持久化；未设置时按类别给默认
  // （气象/位置检查器 344，实体详情 300）
  const [storedW, setStoredW] = useState<number>(() => {
    const v = Number(localStorage.getItem("ggip-detail-w"));
    return v >= 300 && v <= 640 ? v : 0;
  });
  const [resizing, setResizing] = useState(false);
  const defaultW = selected ? (selected.kind === "weather" || selected.kind === "location" ? 344 : 300) : 300;
  const panelWidth = selected ? (storedW || defaultW) : 0;

  useEffect(() => {
    if (storedW) localStorage.setItem("ggip-detail-w", String(storedW));
  }, [storedW]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    const sx = e.clientX, startW = panelWidth;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    const move = (ev: MouseEvent) => {
      // 面板在右侧：向左拖 = 变宽
      setStoredW(Math.max(300, Math.min(640, startW - toCssPx(ev.clientX - sx))));
    };
    const up = () => {
      setResizing(false);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // 发布面板宽度给右侧工具栏/地图控件,使其打开时左移避让。
  // HUD 界面风格下面板离屏幕右缘还有 --ui-gap 的间距，一并计入（其他风格未定义该变量，按 0 处理）
  useEffect(() => {
    document.documentElement.style.setProperty("--right-panel-w", panelWidth ? `calc(${panelWidth}px + var(--ui-gap, 0px))` : "0px");
    return () => { document.documentElement.style.setProperty("--right-panel-w", "0px"); };
  }, [panelWidth]);

  if (!selected) return null;

  const title =
    selected.kind === "aircraft" ? t("title.aircraft") :
    selected.kind === "ship"     ? t("title.ship") :
    selected.kind === "cyclone"  ? t("title.cyclone") :
    selected.kind === "satellite" ? t("title.sat") :
    selected.kind === "airport"  ? t("title.airport") :
    selected.kind === "port"     ? t("title.port") :
    selected.kind === "broadcast" ? t("title.broadcast") :
    selected.kind === "hfsdr"    ? t("title.hf") :
    selected.kind === "location" ? t("title.location") : t("title.weather");

  return (
    <div className="ggip-detail" style={{
      position: "absolute",
      top: "var(--header-h)", right: 0, bottom: "var(--status-h)",
      width: panelWidth, zIndex: 16,
      background: "var(--panel-bg)", borderLeft: "1px solid var(--border)",
      // 实色无 backdrop-filter：与左侧边栏同理（Firefox 毛玻璃叠 WebGL 会抖动闪烁）
      transition: resizing ? "none" : "width 0.18s ease",
      display: "flex", flexDirection: "column",
      animation: "fadeSlideIn 0.18s ease",
    }}>
      {/* 左缘拖拽手柄：向左拖 = 变宽 */}
      <div
        onMouseDown={startResize}
        title={t("resize")}
        style={{
          position: "absolute", top: 0, left: 0, bottom: 0, width: 6,
          cursor: "ew-resize", zIndex: 5,
          background: resizing ? "var(--accent)" : "transparent",
          transition: "background 0.12s",
        }}
        onMouseEnter={(e) => { if (!resizing) e.currentTarget.style.background = "var(--border-strong, var(--border))"; }}
        onMouseLeave={(e) => { if (!resizing) e.currentTarget.style.background = "transparent"; }}
      />
      <div style={{
        display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
        gap: 8, minWidth: 0,
        padding: "8px 12px", borderBottom: "1px solid var(--border)", flexShrink: 0,
      }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-dim)", minWidth: 0, flex: "1 1 auto", lineHeight: 1.4 }}>
          {title}
        </span>
        <button
          onClick={() => setSelected(null)}
          style={{ border: "none", background: "transparent", color: "var(--text-dim)", cursor: "pointer", fontSize: 16, lineHeight: 1, padding: "0 2px" }}
        >×</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", minWidth: 0 }}>
        {selected.kind === "aircraft" && <AircraftView props={selected.props as Record<string, any>} />}
        {selected.kind === "ship" && <ShipView mmsi={selected.mmsi} local={selected.local} />}
        {selected.kind === "cyclone" && <CycloneView name={selected.name} />}
        {selected.kind === "satellite" && <SatelliteView name={selected.name} />}
        {selected.kind === "airport" && <AirportView props={selected.props as Record<string, any>} />}
        {selected.kind === "port" && <PortView props={selected.props as Record<string, any>} />}
        {selected.kind === "weather" && <WeatherView lat={selected.lat} lon={selected.lon} />}
        {selected.kind === "broadcast" && <BroadcastView lat={selected.lat} lon={selected.lon} />}
        {selected.kind === "hfsdr" && <HFSdrView props={selected.props as Record<string, any>} />}
        {selected.kind === "location" && <LocationView lat={selected.lat} lon={selected.lon} />}
      </div>
    </div>
  );
}
