/** 右侧详情面板 — 飞机 / 船舶 / 天气（点击地图驱动）。 */

import { fmtAge, fmtChange, fmtIsoLocal, fmtIsoUtc, fmtTau } from "../../utils/cycloneInfo";
import { useEffect, useState } from "react";
import FloatingPanel, { makePanelGeom, PanelSampleMeta, localTimeLabel } from "./FloatingPanel";
import { useDataStore } from "../../store/dataStore";
import { fetchAircraftMeta } from "../../api/aircraft";
import { fetchShipDetail } from "../../api/ships";
import { useLocalReceiversStore } from "../../store/localReceiversStore";
import { fetchCurrentWeather, fetchWeatherForecast, fetchAirQuality, fetchMarine } from "../../api/weather";
import { weekdayZh } from "../../utils/weatherTime";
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

const WX_ZH: Record<number, string> = {
  0:"晴",1:"晴间多云",2:"多云",3:"阴",45:"雾",48:"雨凇雾",
  51:"毛毛雨",53:"小雨",55:"中雨",61:"小雨",63:"中雨",65:"大雨",
  71:"小雪",73:"中雪",75:"大雪",80:"阵雨",81:"阵雨",82:"强阵雨",
  95:"雷暴",96:"雷暴冰雹",99:"强雷暴",
};
const NAV_ZH: Record<number, string> = {
  0:"在航(机动)",1:"锚泊",2:"失控",3:"操纵受限",4:"吃水受限",
  5:"靠泊",6:"搁浅",7:"捕捞",8:"在航(帆)",15:"未定义",
};
const windDir = (d: number) => ["北","东北","东","东南","南","西南","西","西北"][Math.round(d/45)%8];

// ── 通用行 ────────────────────────────────────────────────────────────────────
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "baseline",
      padding: "5px 0", borderBottom: "1px solid var(--border-subtle)", gap: 12,
    }}>
      <span style={{ fontSize: 10, color: "var(--text-muted)", flexShrink: 0 }}>{label}</span>
      <span style={{
        fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600,
        color: "var(--text)", textAlign: "right",
      }}>{value ?? "—"}</span>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="section-label" style={{ marginTop: 14, marginBottom: 6 }}>{children}</div>;
}

// 迷你折线图（趋势）
function Sparkline({ values, color, unit, label }: { values: number[] | undefined; color: string; unit: string; label: string }) {
  const W = 268, H = 40;
  const vals = (values ?? []).filter((v) => Number.isFinite(v));
  if (vals.length < 2) {
    return (
      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 9, color: "var(--text-muted)", marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 10, color: "var(--text-faint)", height: H, display: "flex", alignItems: "center" }}>数据累积中…（保持选中以记录轨迹）</div>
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
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
        <span style={{ fontSize: 9, color: "var(--text-muted)" }}>{label}</span>
        <span style={{ fontSize: 10, color, fontFamily: "var(--font-mono)", fontWeight: 700 }}>
          {Math.round(cur).toLocaleString()} {unit}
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

  const alt = props.altitude != null ? `${Math.round(props.altitude).toLocaleString()} m` : "—";
  const spd = props.velocity != null ? `${Math.round(props.velocity * 3.6)} km/h` : "—";
  const hdg = props.heading_known !== false && props.heading != null ? `${Math.round(props.heading)}°` : "—";
  const vr  = props.vertical_rate != null && props.vertical_rate !== ""
    ? `${Number(props.vertical_rate) > 0.5 ? "↑" : Number(props.vertical_rate) < -0.5 ? "↓" : "→"} ${Math.abs(Number(props.vertical_rate)).toFixed(1)} m/s` : "—";
  const adPhoto = ad?.url_photo_thumbnail || ad?.url_photo || null;
  const adOwner = ad ? [ad.registered_owner, ad.registered_owner_country_name].filter(Boolean).join(" · ") : "";

  return (
    <div>
      <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {props.callsign || String(props.icao24).toUpperCase()}
      </div>
      <div style={{ fontSize: 11, color: Number(props.on_ground) ? "var(--red)" : "var(--live)" }}>
        {Number(props.on_ground) ? "● 地面" : "● 飞行中"}
      </div>

      {ad && photoOk && adPhoto && (
        <img src={adPhoto} alt=""
          onError={() => setPhotoOk(false)}
          style={{
            width: "100%", display: "block", objectFit: "cover", maxHeight: 160,
            margin: "8px 0 2px", border: "1px solid var(--border-2)",
          }} />
      )}

      <SectionTitle>机体信息</SectionTitle>
      <Row label="ICAO24" value={String(props.icao24).toUpperCase()} />
      <Row label="注册号" value={meta?.registration} />
      <Row label="机型" value={meta?.model || meta?.type_code} />
      <Row label="制造商" value={meta?.manufacturer} />
      <Row label="运营商" value={meta?.operator} />
      <Row label="注册国" value={props.country} />
      {ad && (
        <>
          <Row label="机型全称" value={ad.type || null} />
          <Row label="注册运营方" value={adOwner || null} />
        </>
      )}

      <SectionTitle>{isLocal && !fresh ? "最后已知状态" : "实时状态"}</SectionTitle>
      {isLocal && !fresh && <div style={{ color: "var(--amber)", marginBottom: 8 }}>本地目标位置已过期或接收机不可用，不再作为实时目标绘制</div>}
      <Row label="数据源" value={props.source} />
      {props.receiver_name && <Row label="本地接收机" value={props.receiver_name} />}
      {props.rssi != null && <Row label="RSSI" value={`${Number(props.rssi).toFixed(1)} dBFS`} />}
      {props.local_demo && <div style={{ color: "var(--amber)", marginBottom: 8 }}>DEMO · 非真实接收数据</div>}
      <Row label="高度" value={alt} />
      {props.geometric_altitude != null && <Row label="GNSS 椭球高" value={`${Math.round(props.geometric_altitude)} m`} />}
      <Row label="地速" value={spd} />
      <Row label="航向" value={hdg} />
      <Row label="升降率" value={vr} />
      <Row label="应答机" value={props.squawk} />
      <Row label="观测时间" value={observedAt(props.last_contact)} />

      <SectionTitle>趋势图表</SectionTitle>
      <Sparkline values={track?.alt} color="#48a8d8" unit="m" label="高度 (m)" />
      <Sparkline values={track?.spd} color="#44ff88" unit="km/h" label="地速 (km/h)" />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12 }}>
        数据时效：{ageText(props.last_contact)}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 2 }}>
        {String(props.source || "").startsWith("local-sdr") ? "本地接收机观测 · 航迹在当前浏览器临时延伸" : "注册信息来自 OpenSky · 航迹为服务端连续记录 + 实时延伸"}
      </div>
      {ad && (
        <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 2 }}>
          机型全称/运营方/照片来自 adsbdb.com
        </div>
      )}
    </div>
  );
}

// ── 船舶 ──────────────────────────────────────────────────────────────────────
function ShipView({ mmsi, local = false }: { mmsi: number; local?: boolean }) {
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

  if (!d) return <div style={{ color: "var(--text-muted)", fontSize: 12 }}>{local ? "本地船舶位置已过期或接收机不可用" : "加载船舶数据…"}</div>;

  const sog = d.sog != null ? `${d.sog.toFixed(1)} kn` : "—";
  const cog = d.cog != null ? `${Math.round(d.cog)}°` : "—";
  const dims = d.length && d.width ? `${d.length} × ${d.width} m` : "—";

  return (
    <div>
      <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {d.name || String(d.mmsi)}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{d.type_name}</div>

      <SectionTitle>船舶标识</SectionTitle>
      <Row label="MMSI" value={d.mmsi} />
      <Row label="IMO" value={d.imo} />
      <Row label="呼号" value={d.callsign} />
      <Row label="尺寸(长×宽)" value={dims} />
      <Row label="吃水" value={d.draught != null ? `${d.draught} m` : null} />

      <SectionTitle>航行信息</SectionTitle>
      <Row label="数据源" value={d.source} />
      {d.receiver_name && <Row label="本地接收机" value={d.receiver_name} />}
      {d.local_demo && <div style={{ color: "var(--amber)", marginBottom: 8 }}>DEMO · 非真实接收数据</div>}
      <Row label="状态" value={d.nav_status != null ? (NAV_ZH[d.nav_status] ?? d.nav_status) : null} />
      <Row label="航速" value={sog} />
      <Row label="航向" value={cog} />
      <Row label="目的港" value={d.destination} />
      <Row label="ETA" value={d.eta} />
      <Row label="位置" value={coord(d.latitude, d.longitude)} />
      <Row label="观测时间" value={observedAt(d.ts * 1000)} />

      <SectionTitle>航速趋势</SectionTitle>
      <Sparkline values={track?.spd} color="#44ddaa" unit="kn" label="航速 (kn)" />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12 }}>
        数据时效：{ageText(d.ts * 1000)}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 2 }}>
        {d.receiver_name ? "本地 AIS 接收机观测 · 航迹在当前浏览器临时延伸" : "数据来自 AISStream · 航迹为服务端连续记录 + 实时延伸"}
      </div>
    </div>
  );
}

// ── 台风/飓风 ─────────────────────────────────────────────────────────────────
function CycloneView({ name }: { name: string }) {
  const cyc = useDataStore((s) => s.cyclones.find((c) => c.name === name));
  if (!cyc) return <div style={{ color: "var(--text-muted)", fontSize: 12 }}>加载气旋数据…</div>;
  const fc = cyc.forecast ?? [];
  const hasExtra = cyc.basin_zh != null || cyc.first_seen != null || fc.length > 0;
  return (
    <div>
      <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>{cyc.name}</div>
      <div style={{ display: "inline-block", fontSize: 11, fontWeight: 700, color: "#0a0a0a", background: cyc.color, padding: "1px 7px", marginTop: 2 }}>
        {cyc.catname} {cyc.category}
      </div>
      {cyc.rapid_intensification && (
        <div title="24 小时内风速增加 ≥ 30 节（约 55 km/h）" style={{ display: "inline-block", marginLeft: 6, fontSize: 10, fontWeight: 700, color: "#ffb4a8", border: "1px solid #ff6a55", padding: "0 6px" }}>
          快速增强
        </div>
      )}

      {cyc.basin_zh != null && (
        <>
          <SectionTitle>基本信息</SectionTitle>
          <Row label="所在海域" value={`${cyc.basin_zh}${cyc.basin ? `（${cyc.basin}）` : ""}`} />
          <Row label="本年度编号" value={cyc.storm_num != null ? `第 ${cyc.storm_num} 号` : null} />
          <Row label="首次观测" value={cyc.first_seen ? `${fmtIsoUtc(cyc.first_seen)}` : null} />
          <Row label="已持续" value={cyc.age_days != null ? fmtAge(cyc.age_days) : null} />
          <Row label="最近观测" value={cyc.last_seen ? `${fmtIsoUtc(cyc.last_seen)}（本地 ${fmtIsoLocal(cyc.last_seen)}）` : null} />
        </>
      )}

      <SectionTitle>当前状态</SectionTitle>
      <Row label="当前风速" value={cyc.windspeed != null ? `${cyc.windspeed} km/h` : null} />
      <Row label="峰值风速" value={cyc.maxwind != null ? `${cyc.maxwind} km/h` : null} />
      <Row label="风暴状态" value={cyc.status} />
      <Row label="中心气压" value={cyc.pressure_hpa != null ? `${cyc.pressure_hpa} hPa` : hasExtra ? "上游未提供" : null} />
      <Row label="24 小时强度变化" value={cyc.change_24h_kmh != null ? fmtChange(cyc.change_24h_kmh) : null} />
      <Row label="移动方向与速度" value={cyc.move ? `${cyc.move.dir_zh}（${cyc.move.dir_deg}°）· ${cyc.move.speed_kmh} km/h` : null} />
      <Row label="告警级别" value={cyc.alert} />
      <Row label="当前位置" value={cyc.lat != null ? `${cyc.lat.toFixed(2)}°, ${cyc.lon!.toFixed(2)}°` : null} />
      <Row label="累计路径长度" value={cyc.distance_km != null ? `${cyc.distance_km.toLocaleString()} km（${cyc.obs_points} 个观测点）` : null} />

      {(cyc.peak_observed || cyc.peak_forecast) && (
        <>
          <SectionTitle>强度极值</SectionTitle>
          <Row label="已观测峰值" value={cyc.peak_observed ? `${cyc.peak_observed.wind_kmh} km/h（${fmtIsoUtc(cyc.peak_observed.time)}）` : null} />
          <Row label="预报峰值" value={cyc.peak_forecast ? `${cyc.peak_forecast.wind_kmh} km/h（${fmtTau(cyc.peak_forecast.tau)} · ${fmtIsoUtc(cyc.peak_forecast.time)}）` : null} />
        </>
      )}

      <SectionTitle>强度变化（路径风速 km/h）</SectionTitle>
      <Sparkline values={cyc.profile} color={cyc.color} unit="km/h" label="沿路径风速" />

      {fc.length > 0 && (
        <>
          <SectionTitle>预报路径{cyc.forecast_hours ? `（未来 ${cyc.forecast_hours} 小时）` : ""}</SectionTitle>
          {cyc.advisory_time && (
            <div style={{ fontSize: 10, color: "var(--text-dim)", marginBottom: 4 }}>预报发布时间 {fmtIsoUtc(cyc.advisory_time)}</div>
          )}
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10, fontFamily: "var(--font-mono)" }}>
            <thead>
              <tr style={{ color: "var(--text-faint)", textAlign: "left" }}>
                <th style={{ fontWeight: 400, padding: "2px 0" }}>时效</th><th style={{ fontWeight: 400 }}>时刻 (UTC)</th>
                <th style={{ fontWeight: 400 }}>风速</th><th style={{ fontWeight: 400 }}>位置</th>
              </tr>
            </thead>
            <tbody>
              {fc.map((p) => (
                <tr key={p.tau} style={{ borderTop: "1px solid var(--border-2, rgba(255,255,255,0.06))" }}>
                  <td style={{ padding: "2px 0", color: "var(--text-dim)" }}>{fmtTau(p.tau)}</td>
                  <td>{p.time ? p.time.slice(5, 10) + " " + p.time.slice(11, 16) : "—"}</td>
                  <td title={p.catname}>{p.wind_kmh != null ? `${p.wind_kmh}` : "—"}</td>
                  <td>{p.lat.toFixed(1)}°, {p.lon.toFixed(1)}°</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, lineHeight: 1.6 }}>
        数据来自 ArcGIS Active Hurricanes 公开要素服务(不可用时回退 GDACS) · 含历史与预报路径。
        上游未声明发布机构与风速平均时段，风速按节换算为 km/h，仅供参考，请以各国气象部门的官方预报为准。
        {cyc.move && " 移动方向与速度由最近两个观测点推算（上游未提供），非官方通报值；上游若无气压则显示“上游未提供”。"}
      </div>
    </div>
  );
}

// ── 卫星/航天器 ───────────────────────────────────────────────────────────────
function SatelliteView({ name }: { name: string }) {
  const sat = useDataStore((s) => s.selectedSat);
  if (!sat) return <div style={{ color: "var(--text-muted)", fontSize: 12 }}>推算 {name} 轨道…</div>;
  return (
    <div>
      <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>{sat.name}</div>
      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{sat.groupName} · NORAD {sat.norad}</div>

      <SectionTitle>实时星历</SectionTitle>
      <Row label="星下点纬度" value={`${sat.lat.toFixed(3)}°`} />
      <Row label="星下点经度" value={`${sat.lon.toFixed(3)}°`} />
      <Row label="轨道高度" value={`${sat.altKm.toFixed(1)} km`} />
      <Row label="速度" value={`${sat.speedKms.toFixed(2)} km/s`} />

      <SectionTitle>轨道参数</SectionTitle>
      <Row label="轨道周期" value={`${sat.periodMin.toFixed(1)} 分钟`} />
      <Row label="轨道倾角" value={`${sat.inclination.toFixed(2)}°`} />
      <Row label="每日圈数" value={`${(1440 / sat.periodMin).toFixed(2)}`} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12 }}>
        TLE 来自 Celestrak · 客户端 SGP4 实时推算 · 蓝色虚线为一个轨道周期地面轨迹
      </div>
    </div>
  );
}

// ── 机场 ──────────────────────────────────────────────────────────────────────
const AP_TYPE_ZH: Record<string, string> = {
  large_airport: "大型机场", medium_airport: "中型机场", small_airport: "小型机场",
  heliport: "直升机场", seaplane_base: "水上机场",
};
const SURFACE_ZH: Record<string, string> = {
  ASP: "沥青", CON: "混凝土", PEM: "硬质铺装", GRS: "草地", GRE: "草地", TURF: "草地",
  GVL: "砾石", DIRT: "土质", SAN: "沙地", WATER: "水面", SNOW: "雪/冰", BIT: "沥青",
};
interface Runway {
  le: string; he: string; length_ft: number | null; width_ft: number | null;
  surface: string | null; lighted: boolean; closed: boolean;
}

function AirportAtc({ icao }: { icao: string }) {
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
      <SectionTitle>附近 ATC · LiveATC {feeds ? `(${feeds.length})` : ""}</SectionTitle>
      {feeds === null && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>检索空管频道…</div>}
      {feeds && feeds.length === 0 && <div style={{ fontSize: 11, color: "var(--text-faint)" }}>该机场暂无 LiveATC 在线音频。</div>}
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
function fmtFlightTime(ms: unknown): string {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return new Date(n).toLocaleString("zh-CN", {
    hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

function AirportFlights({ icao }: { icao: string }) {
  const [tab, setTab] = useState<"arr" | "dep">("arr");
  const [data, setData] = useState<AirportFlightsResp | null>(null);

  useEffect(() => {
    setData(null);
    setTab("arr");
    if (!icao) return;
    const controller = new AbortController();
    apiClient.get<AirportFlightsResp>("/aircraft/airport-flights", {
      params: { airport: icao },
      timeout: 60000,
      signal: controller.signal,
    }).then((r) => { if (!controller.signal.aborted) setData(r.data ?? null); })
      .catch(() => { if (!controller.signal.aborted) setData({ enabled: false, note: "近期到离港数据暂时不可用（接口异常或超时）。" }); });
    return () => controller.abort();
  }, [icao]);

  const list = (tab === "arr" ? data?.arrivals : data?.departures) ?? [];

  return (
    <>
      <SectionTitle>近期到离港</SectionTitle>
      {data === null && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>查询到离港航班…</div>}
      {data && !data.enabled && (
        <div style={{
          fontSize: 10, lineHeight: 1.6, color: "var(--elevated)",
          borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6,
        }}>
          {data.note || "该数据源未启用。"}
        </div>
      )}
      {data?.enabled && (
        <>
          <div style={{ display: "flex", gap: 1, marginBottom: 4 }}>
            <button onClick={() => setTab("arr")} style={{
              flex: 1, padding: "5px 4px", fontSize: 10.5, cursor: "pointer", font: "inherit",
              fontWeight: tab === "arr" ? 700 : 400,
              border: `1px solid ${tab === "arr" ? "var(--accent)" : "var(--border-2)"}`,
              background: tab === "arr" ? "var(--accent-dim)" : "transparent",
              color: "var(--text-2)",
            }}>
              到达{data.arrivals?.length ? ` (${data.arrivals.length})` : ""}
            </button>
            <button onClick={() => setTab("dep")} style={{
              flex: 1, padding: "5px 4px", fontSize: 10.5, cursor: "pointer", font: "inherit",
              fontWeight: tab === "dep" ? 700 : 400,
              border: `1px solid ${tab === "dep" ? "var(--accent)" : "var(--border-2)"}`,
              background: tab === "dep" ? "var(--accent-dim)" : "transparent",
              color: "var(--text-2)",
            }}>
              出发{data.departures?.length ? ` (${data.departures.length})` : ""}
            </button>
          </div>
          {list.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-faint)" }}>
              近期无{tab === "arr" ? "到达" : "出发"}记录。
            </div>
          )}
          {list.slice(0, 12).map((f, i) => {
            // 到达看起飞机场、出发看目的机场（estArrivalAirport 缺失时退回对端字段）
            const peer = tab === "arr"
              ? f.estDepartureAirport
              : (f.estArrivalAirport ?? f.estDepartureAirport);
            const t = f.lastSeen ?? f.firstSeen;
            return (
              <div key={`${f.icao24}-${t ?? "t"}-${i}`} style={{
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
                  <span>{tab === "arr" ? "到达" : "离场"} {fmtFlightTime(t)}</span>
                </div>
              </div>
            );
          })}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 6 }}>
            数据来自 OpenSky Network · 对端机场为推算值，可能缺失
          </div>
        </>
      )}
    </>
  );
}

function AirportView({ props }: { props: Record<string, any> }) {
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
    ? `${Math.round(Number(props.elev_ft) * 0.3048).toLocaleString()} m` : null;
  const surf = (s: string | null) => s ? (SURFACE_ZH[s.toUpperCase()] ?? s) : "—";
  const ftM = (ft: number | null) => ft ? `${Math.round(ft * 0.3048).toLocaleString()} m` : "—";

  return (
    <div>
      <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {props.name || ident}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
        {AP_TYPE_ZH[props.type] ?? props.type}
        {props.sched ? " · 有定期航班" : ""}
      </div>

      <SectionTitle>机场标识</SectionTitle>
      <Row label="ICAO/代码" value={ident} />
      <Row label="IATA" value={props.iata || null} />
      <Row label="城市" value={props.city || null} />
      <Row label="国家/地区" value={props.country || null} />
      <Row label="标高" value={elevM} />
      <Row label="坐标" value={props._lat != null ? `${Number(props._lat).toFixed(4)}°, ${Number(props._lon).toFixed(4)}°` : null} />

      <SectionTitle>跑道 {rwy ? `(${rwy.length})` : ""}</SectionTitle>
      {rwy == null ? (
        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>加载跑道数据…</div>
      ) : rwy.length === 0 ? (
        <div style={{ fontSize: 11, color: "var(--text-faint)" }}>无跑道记录</div>
      ) : (
        rwy.map((r, i) => (
          <div key={i} style={{
            padding: "6px 0", borderBottom: "1px solid var(--border-subtle)",
            opacity: r.closed ? 0.45 : 1,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 700, color: "var(--text)" }}>
                {r.le || "?"}/{r.he || "?"}{r.closed ? " (关闭)" : ""}
              </span>
              <span style={{ fontSize: 10, color: r.lighted ? "var(--live)" : "var(--text-faint)" }}>
                {r.lighted ? "有灯光" : "无灯光"}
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

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12 }}>
        数据来自 OurAirports · 放大地图可见跑道/滑行道/机坪
      </div>
    </div>
  );
}

// ── 港口（NGA World Port Index）────────────────────────────────────────────────
const PORT_SIZE_ZH: Record<string, string> = {
  Large: "大型", Medium: "中型", Small: "小型", "Very Small": "极小型",
};
const HARBOR_USE_ZH: Record<string, string> = {
  Fishing: "渔业", "Military/Naval Base": "军用/海军基地", "Cargo Handling": "货运",
  Ferry: "渡运", Unknown: "未知", "Sea Port": "海港",
};
const SHELTER_ZH: Record<string, string> = {
  Excellent: "极佳", Good: "良好", Fair: "一般", Poor: "较差", None: "无", Unknown: "未知",
};
const nz = (v: any) => (v == null || v === "" || Number(v) === 0 ? null : v);

function PortView({ props }: { props: Record<string, any> }) {
  const p = props;
  const depth = (v: any) => nz(v) != null ? `${Number(v).toFixed(1)} m` : null;
  return (
    <div>
      <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
        {p.name}
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
        {p.size ? (PORT_SIZE_ZH[p.size] ?? p.size) + "港" : "港口"}
        {p.country ? " · " + p.country : ""}
      </div>

      <SectionTitle>港口概况</SectionTitle>
      <Row label="所属水体" value={p.water || null} />
      <Row label="区域" value={p.region || null} />
      <Row label="UN/LOCODE" value={p.locode || null} />
      <Row label="别名" value={p.alt || null} />
      <Row label="港湾类型" value={p.htype || null} />
      <Row label="用途" value={p.use ? (HARBOR_USE_ZH[p.use] ?? p.use) : null} />
      <Row label="掩蔽条件" value={p.shelter ? (SHELTER_ZH[p.shelter] ?? p.shelter) : null} />
      <Row label="坐标" value={p._lat != null ? `${Number(p._lat).toFixed(4)}°, ${Number(p._lon).toFixed(4)}°` : null} />

      <SectionTitle>水深 / 靠泊能力</SectionTitle>
      <Row label="航道水深" value={depth(p.chdep)} />
      <Row label="锚地水深" value={depth(p.andep)} />
      <Row label="货运码头水深" value={depth(p.cargodep)} />
      <Row label="油码头水深" value={depth(p.oildep)} />
      <Row label="最大船长" value={nz(p.maxlen) != null ? `${Number(p.maxlen).toFixed(0)} m` : null} />
      <Row label="最大吃水" value={nz(p.maxdraft) != null ? `${Number(p.maxdraft).toFixed(1)} m` : null} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12 }}>
        数据来自 NGA World Port Index (Pub 150)
      </div>
    </div>
  );
}

// ── 短波接收站（KiwiSDR）──────────────────────────────────────────────────────
// 常用频率，点击即在该接收站上打开并调谐（频率 kHz + 解调模式）
const HF_QUICK: { name: string; freq: number; mode: string }[] = [
  { name: "WWV 标准时间", freq: 10000, mode: "am" },
  { name: "31 米广播段", freq: 9600, mode: "am" },
  { name: "49 米广播段", freq: 6000, mode: "am" },
  { name: "19 米广播段", freq: 15300, mode: "am" },
  { name: "北大西洋航空", freq: 8906, mode: "usb" },
  { name: "HFGCS 美军", freq: 11175, mode: "usb" },
  { name: "海事遇险 8MHz", freq: 8291, mode: "usb" },
  { name: "UVB-76 嗡嗡台", freq: 4625, mode: "am" },
  { name: "业余 40 米", freq: 7074, mode: "lsb" },
  { name: "业余 20 米", freq: 14074, mode: "usb" },
];

function HFSdrView({ props }: { props: Record<string, any> }) {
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
      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
        KiwiSDR 短波接收站
        <span style={{ color: full ? "var(--text-faint)" : "var(--live, #44ff88)", marginLeft: 6 }}>
          {full ? "已满员" : "有空位"} {p.users}/{p.users_max}
        </span>
      </div>

      <SectionTitle>接收机状态</SectionTitle>
      <Row label="站点名称" value={p.name || null} />
      <Row label="天线" value={p.antenna || null} />
      <Row label="信噪比" value={p.snr != null ? `${p.snr} dB` : null} />
      <Row label="可收频段" value={`${p.band_lo_khz} - ${p.band_hi_khz} kHz`} />
      <Row label="梅登黑德网格" value={p.grid || null} />
      <Row label="海拔" value={p.asl != null ? `${p.asl} m` : null} />

      <SectionTitle>远程调谐</SectionTitle>
      {full && (
        <div style={{ fontSize: 10, color: "var(--text-faint)", lineHeight: 1.6, marginBottom: 6 }}>
          该站当前已满员，打开后可能需要排队或被拒绝接入。
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {HF_QUICK.map((b) => (
          <button key={`${b.name}-${b.freq}`} onClick={() => open(b.freq, b.mode)}
            title={`在该接收站调谐到 ${b.freq} kHz ${b.mode.toUpperCase()}`}
            style={{
              padding: "5px 7px", fontSize: 9.5, cursor: "pointer", textAlign: "left",
              background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)",
            }}>
            {b.name}
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)", marginLeft: 4 }}>
              {b.freq}
            </span>
          </button>
        ))}
      </div>
      <button onClick={() => open()} style={{
        width: "100%", marginTop: 8, padding: "7px 8px", fontSize: 11, cursor: "pointer",
        background: "var(--accent-dim)", border: "1px solid var(--accent)", color: "var(--accent-hi)",
      }}>打开接收站客户端</button>

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12, lineHeight: 1.6 }}>
        KiwiSDR 音频经该站自身的 WebSocket 客户端传输，无普通 HTTP 流，
        因此在新标签页中收听，不进入本平台内置播放器。数据来自 kiwisdr.com 公开列表。
      </div>
    </div>
  );
}

// ── 天气（Windy 风格）─────────────────────────────────────────────────────────
const AQI_LEVEL = (aqi: number): [string, string] => {
  if (aqi <= 50) return ["优", "#44aa44"];
  if (aqi <= 100) return ["良", "#cccc20"];
  if (aqi <= 150) return ["轻度污染", "#ff8800"];
  if (aqi <= 200) return ["中度污染", "#ff4444"];
  if (aqi <= 300) return ["重度污染", "#a040c0"];
  return ["严重污染", "#a01030"];
};

function uvLabel(v: unknown): string | null {
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const level = n < 3 ? "低" : n < 6 ? "中" : n < 8 ? "高" : n < 11 ? "很高" : "极端";
  return n.toFixed(1) + " · " + level;
}

function capeLabel(v: unknown): string | null {
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const level = n < 300 ? "弱" : n < 1000 ? "中等" : n < 2500 ? "较强" : "强";
  return n.toFixed(0) + " J/kg · 雷暴潜势" + level;
}

// 默认高度贴近图表实际内容高度（约 510px：6 个子图 + 图例 + 头部/采样信息行），
// 太高会在首次打开时就留出一大块空白——用户拖大后出现空白是正常的（如同放大任何窗口），
// 但默认尺寸本身不该带着空白出现。geom 是模块级可变对象，关闭再打开沿用上次拖动/缩放的结果。
const meteoGeom = makePanelGeom(860, 560);

function MeteogramModal({ hourly, lat, lon, placeName, generatedAt, onClose }: {
  hourly: ForecastResponse["hourly"]; lat: number; lon: number;
  placeName: string | null; generatedAt: string | null; onClose: () => void;
}) {
  return (
    <FloatingPanel title="48 小时气象图" ariaLabel="48 小时气象图浮窗" geom={meteoGeom} onClose={onClose}
      meta={<PanelSampleMeta placeName={placeName} lat={lat} lon={lon} timeLabel={localTimeLabel(generatedAt)} timeCaption="数据生成时间" />}>
      {(size) => <Meteogram hourly={hourly as any} fillHeight={size?.h ?? undefined} />}
    </FloatingPanel>
  );
}

function WeatherView({ lat, lon }: { lat: number; lon: number }) {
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
    apiClient.get("/places/reverse", { params: { lat, lon, language: "zh" }, signal: controller.signal })
      .then((r) => { if (stillCurrent()) setPlace(r.data); })
      .catch(() => { if (stillCurrent()) setPlace(null); });
    return () => controller.abort();
  }, [lat, lon]);

  const addr = place?.address || {};
  const cityName = addr.city || addr.town || addr.village || addr.county || addr.state_district;

  const aqi = aq?.us_aqi;
  const hasMarine = marine && marine.wave_height != null;

  const temp = cur?.temperature_2m != null ? Math.round(cur.temperature_2m) : null;
  const code = cur?.weather_code ?? 0;

  return (
    <div>
      <div style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
        {Math.abs(lat).toFixed(3)}°{lat>=0?"N":"S"}  {Math.abs(lon).toFixed(3)}°{lon>=0?"E":"W"}
      </div>
      {place && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", lineHeight: 1.3 }}>
            {cityName || addr.country || "未知位置"}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-dim)", marginTop: 2, lineHeight: 1.5 }}>
            {[addr.country, addr.state, addr.road].filter(Boolean).join(" · ") || place.display_name}
          </div>
        </div>
      )}

      {!cur ? (
        <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 12 }}>加载天气…</div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, margin: "8px 0 2px" }}>
            <span style={{ fontSize: 34, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text)" }}>
              {temp != null ? `${temp>=0?"+":""}${temp}°` : "—"}
            </span>
            <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{WX_ZH[code] ?? "—"}</span>
          </div>

          <SectionTitle>当前实况</SectionTitle>
          <Row label="体感" value={cur.apparent_temperature != null ? `${Math.round(cur.apparent_temperature)}°C` : null} />
          <Row label="湿度" value={cur.relative_humidity_2m != null ? `${cur.relative_humidity_2m}%` : null} />
          <Row label="风速/向" value={cur.wind_speed_10m != null ? `${Math.round(cur.wind_speed_10m)} km/h ${cur.wind_direction_10m!=null?windDir(cur.wind_direction_10m):""}` : null} />
          <Row label="阵风" value={cur.wind_gusts_10m != null ? `${Math.round(cur.wind_gusts_10m)} km/h` : null} />
          <Row label="气压" value={cur.pressure_msl != null ? `${Math.round(cur.pressure_msl)} hPa` : null} />
          <Row label="云量" value={cur.cloud_cover != null ? `${cur.cloud_cover}%` : null} />
          <Row label="降水" value={cur.precipitation != null ? `${cur.precipitation.toFixed(1)} mm` : null} />
          <Row label="降水概率" value={wxExtra?.precipitation_probability != null ? `${wxExtra.precipitation_probability}%` : null} />
          <Row label="露点" value={wxExtra?.dew_point != null ? `${Math.round(wxExtra.dew_point)}°C` : null} />
          <Row label="能见度" value={wxExtra?.visibility != null ? `${(wxExtra.visibility / 1000).toFixed(wxExtra.visibility >= 10000 ? 0 : 1)} km` : null} />
          <Row label="UV 指数" value={uvLabel(wxExtra?.uv_index)} />
          <Row label="雷暴能量" value={capeLabel(wxExtra?.cape)} />
          <Row label="日出/日落" value={wxExtra?.sunrise && wxExtra?.sunset ? `${String(wxExtra.sunrise).slice(11, 16)} / ${String(wxExtra.sunset).slice(11, 16)}` : null} />
          <Row label="昼长" value={wxExtra?.daylight_hours != null ? `${wxExtra.daylight_hours} h` : null} />
          <Row label="今日温度极值" value={wxExtra?.today_tmax != null ? `${Math.round(wxExtra.today_tmax)}° / ${wxExtra.today_tmin != null ? Math.round(wxExtra.today_tmin) + "°" : "—"}` : null} />
          <Row label="今日风/雨" value={wxExtra?.today_wind_max != null ? `${wxExtra.today_wind_max.toFixed(0)} km/h · ${wxExtra.today_precip_sum != null ? wxExtra.today_precip_sum.toFixed(1) + " mm" : "—"}` : null} />
          <Row label="观测时间" value={observedAt(cur?.observation_time)} />
        </>
      )}

      {/* 多源实况校验：默认折叠，点开才打上游（One Call 免费额度 1000 次/天） */}
      <SourceCompare lat={lat} lon={lon} />
      {/* 官方气象预警：Open-Meteo 不提供；无预警/未配密钥时整块隐藏 */}
      <WeatherAlerts lat={lat} lon={lon} />

      {aqi != null && (
        <>
          <SectionTitle>空气质量</SectionTitle>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-mono)", color: AQI_LEVEL(aqi)[1] }}>{Math.round(aqi)}</span>
            <span style={{ fontSize: 11, color: AQI_LEVEL(aqi)[1] }}>US AQI · {AQI_LEVEL(aqi)[0]}</span>
          </div>
          <Row label="PM2.5" value={aq?.pm2_5 != null ? `${aq.pm2_5.toFixed(1)} μg/m³` : null} />
          <Row label="PM10" value={aq?.pm10 != null ? `${aq.pm10.toFixed(1)} μg/m³` : null} />
          <Row label="臭氧 O₃" value={aq?.ozone != null ? `${aq.ozone.toFixed(0)} μg/m³` : null} />
          <Row label="二氧化氮" value={aq?.nitrogen_dioxide != null ? `${aq.nitrogen_dioxide.toFixed(0)} μg/m³` : null} />
          <Row label="二氧化硫" value={aq?.sulphur_dioxide != null ? `${aq.sulphur_dioxide.toFixed(0)} μg/m³` : null} />
        </>
      )}

      {hasMarine && marine && (
        <>
          <SectionTitle>海洋环境</SectionTitle>
          <Row label="浪高" value={marine.wave_height != null ? `${marine.wave_height.toFixed(1)} m` : null} />
          <Row label="浪向/周期" value={marine.wave_direction != null ? `${Math.round(marine.wave_direction)}° / ${marine.wave_period != null ? marine.wave_period.toFixed(1) + "s" : "—"}` : null} />
          <Row label="涌浪高" value={marine.swell_wave_height != null ? `${marine.swell_wave_height.toFixed(1)} m` : null} />
          <Row label="海表温度" value={marine.sea_surface_temperature != null ? `${marine.sea_surface_temperature.toFixed(1)} °C` : null} />
          <Row label="海流流速" value={marine.ocean_current_velocity != null ? `${marine.ocean_current_velocity.toFixed(2)} km/h` : null} />
          <Row label="海流流向" value={marine.ocean_current_direction != null ? `${Math.round(marine.ocean_current_direction)}° (${windDir(marine.ocean_current_direction)})` : null} />
        </>
      )}

      {terrain && (terrain.elevation != null || (terrain.units?.length ?? 0) > 0) && (
        <>
          <SectionTitle>地形 / 地质</SectionTitle>
          <Row label="海拔高程" value={terrain.elevation != null ? `${Math.round(terrain.elevation).toLocaleString()} m` : null} />
          {(terrain.units || []).length > 0 && (
            <>
              <div style={{ fontSize: 9, color: "var(--text-3)", margin: "6px 0 3px" }}>
                地层柱 · 由新到老（Ma = 距今百万年，越下越深）
              </div>
              {(terrain.units || []).map((u: any, i: number) => {
                const span = (Number(u.age_bottom) || 0) - (Number(u.age_top) || 0);
                const bandH = Math.min(60, 26 + (Math.min(Math.max(span, 0), 300) / 300) * 34);
                return (
                  <div key={i} style={{ display: "flex", marginBottom: 2, border: "1px solid var(--border-2)", background: "var(--bg-2)" }}>
                    <div style={{ width: 9, flexShrink: 0, background: u.color || "#5a6470", opacity: 0.9 }} title={u.color ? `Macrostrat 标准色 ${u.color}` : undefined} />
                    <div style={{ flex: 1, minWidth: 0, padding: "4px 7px", height: bandH }}>
                      <div style={{ fontSize: 10, color: "var(--text-1)", lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={u.name}>
                        {u.name}{i === 0 ? "（表层）" : ""}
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
              <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5 }}>
                地层按地质年代堆叠（非精确米深）· 数据 <a href={"https://macrostrat.org/map/#/z=12/x=" + lon.toFixed(3) + "/y=" + lat.toFixed(3) + "/bedrock/lines/"} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>Macrostrat (CC-BY)</a>
              </div>
            </>
          )}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5 }}>
            高程 Open-Meteo · 地质 <a href={"https://macrostrat.org/map/#/z=12/x=" + lon.toFixed(3) + "/y=" + lat.toFixed(3) + "/bedrock/lines/"} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>Macrostrat (CC-BY)</a>
          </div>
        </>
      )}

      {hydro?.available && (
        <>
          <SectionTitle>河流与洪水</SectionTitle>
          <Row label="当前流量" value={hydro.current != null ? hydro.current + " m³/s" : null} />
          <Row label="近3日均值" value={hydro.past_mean != null ? hydro.past_mean + " m³/s" : null} />
          <Row label="未来5日峰值" value={hydro.forecast_max != null ? hydro.forecast_max + " m³/s" : null} />
          {(() => {
            const arr: number[] = hydro.discharge || [];
            if (!arr.length) return null;
            const max = Math.max(...arr, 0.01);
            return (
              <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 34, margin: "6px 0 2px" }}>
                {arr.map((v: number, i: number) => (
                  <div key={i} title={String((hydro.time || [])[i] ?? "") + "：" + v + " m³/s"}
                    style={{ flex: 1, height: Math.max(4, (v / max) * 100) + "%", background: i < 3 ? "var(--text-faint)" : "var(--accent)", opacity: 0.7 }} />
                ))}
              </div>
            );
          })()}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginBottom: 4 }}>左灰=过去3天 · 右绿=预报5天</div>
          {(() => {
            const cur = hydro.current, mean = hydro.past_mean;
            if (cur == null || mean == null || mean === 0) return null;
            const ratio = cur / mean;
            const trend = ratio >= 1.5 ? "当前流量明显高于近3日均值，关注上游来水与预报涨幅"
              : ratio >= 0.8 ? "当前流量接近近3日均值" : "当前流量低于近3日均值";
            const surge = hydro.forecast_max != null && hydro.forecast_max > cur * 1.8
              ? "；集合预报峰值 " + hydro.forecast_max + " m³/s，存在明显涨水过程" : "";
            return <div style={{ fontSize: 9, lineHeight: 1.5, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6 }}>{trend}{surge}</div>;
          })()}
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5 }}>
            径流预估 GloFAS (Copernicus) · 网格均值口径，不替代官方水文预报 · 无河流覆盖处不显示
          </div>
        </>
      )}

      {fc && fc.hourly && fc.hourly.length > 0 && (
        <>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <SectionTitle>48 小时气象图</SectionTitle>
            <button type="button" aria-label="以浮窗放大显示 48 小时气象图" title="浮窗放大查看"
              onClick={() => setMeteoOpen(true)} style={{
                fontSize: 9, color: "var(--accent-hi, var(--text-2))", background: "transparent",
                border: "1px solid var(--border-2)", borderRadius: 3, padding: "2px 6px", cursor: "pointer",
                display: "flex", alignItems: "center", gap: 3, marginBottom: 4,
              }}>
              <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 2 H2 V6 M10 2 H14 V6 M6 14 H2 V10 M10 14 H14 V10" /></svg>
              浮窗查看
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
          <SectionTitle>未来几日</SectionTitle>
          {fc.daily.slice(0, 6).map((day: any, i: number) => {
            const wd = day.time ? weekdayZh(String(day.time)) : `D${i}`;
            const tmax = day.temperature_2m_max != null ? Math.round(day.temperature_2m_max) : "—";
            const tmin = day.temperature_2m_min != null ? Math.round(day.temperature_2m_min) : "—";
            const dcode = day.weather_code ?? 0;
            const rain = day.precipitation_sum != null ? day.precipitation_sum : 0;
            return (
              <div key={i} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "5px 0", borderBottom: "1px solid var(--border-subtle)", fontSize: 11,
              }}>
                <span style={{ color: "var(--text-dim)", width: 34 }}>{i === 0 ? "今天" : wd}</span>
                <span style={{ color: "var(--text-muted)", flex: 1, paddingLeft: 8 }}>{WX_ZH[dcode] ?? ""}</span>
                {rain > 0 && <span style={{ color: "#48a8d8", fontFamily: "var(--font-mono)", marginRight: 8 }}>{Number(rain).toFixed(0)}mm</span>}
                <span style={{ fontFamily: "var(--font-mono)", color: "var(--text)" }}>
                  {tmax}° <span style={{ color: "var(--text-muted)" }}>/ {tmin}°</span>
                </span>
              </div>
            );
          })}
        </>
      )}

      <SectionTitle>模式探空预报</SectionTitle>
      <SoundingChart lat={lat} lon={lon} placeName={cityName || addr.country || place?.display_name || null} />

      <SectionTitle>历史气象参考</SectionTitle>
      <PointWeatherHistory lat={lat} lon={lon} placeName={cityName || addr.country || place?.display_name || null} />

      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 12 }}>
        数据来自 Open-Meteo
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
        {sub && <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 1,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div>}
      </div>
      <svg width="14" height="14" viewBox="0 0 16 16" fill={active ? "var(--live, #44ff88)" : "var(--text-muted)"} style={{ flexShrink: 0 }}>
        <path d="M4 2 L13 8 L4 14 Z" />
      </svg>
    </div>
  );
}

function BroadcastView({ lat, lon }: { lat: number; lon: number }) {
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
    apiClient.get("/places/reverse", { params: { lat, lon, language: "zh" } })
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
  }, [lat, lon]);

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--text)", fontWeight: 600 }}>{place || "本地节目"}</div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", fontFamily: "var(--font-mono)", marginTop: 2 }}>
        {lat.toFixed(3)}, {lon.toFixed(3)}
      </div>

      <SectionTitle>本地电台 {radios ? `(${radios.length})` : ""}</SectionTitle>
      {radios === null && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0" }}>检索中…</div>}
      {radios && radios.length === 0 && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0" }}>附近暂无带定位的电台。</div>}
      {radios?.map((s) => (
        <BroadcastRow key={s.uuid} logo={s.favicon} title={s.name} active={nowUrl === s.url}
          sub={[s.state || s.country, s.bitrate ? `${s.bitrate}kbps` : null].filter(Boolean).join(" · ")}
          onPlay={() => play({
            kind: "radio", name: s.name, url: s.url, needsResolve: s.needs_resolve,
            favicon: s.favicon, homepage: s.homepage,
            meta: [s.country, s.codec?.toUpperCase(), s.bitrate ? `${s.bitrate}kbps` : null].filter(Boolean).join(" · ") || null,
          })} />
      ))}

      <SectionTitle>本地电视 {tv ? `(${tv.length})` : ""}</SectionTitle>
      {tv === null && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0" }}>加载中…</div>}
      {tv && tv.length === 0 && <div style={{ fontSize: 10, color: "var(--text-faint)", padding: "6px 0" }}>该地区暂无可播放的电视直播。</div>}
      {tv?.map((c) => (
        <BroadcastRow key={c.id} logo={c.logo} title={c.name} active={nowUrl === c.url} square
          sub={[(c.categories ?? []).slice(0, 2).join(" / "), c.restricted ? "可能受限" : null].filter(Boolean).join(" · ")}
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
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setTz(null); setError("");
    apiClient.get("/osint/timezone", { params: { lat, lon } })
      .then((r) => { if (!cancelled) setTz(r.data); })
      .catch(() => { if (!cancelled) setError("时区信息加载失败"); });
    return () => { cancelled = true; };
  }, [lat, lon]);
  return { tz, error };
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
  const { tz, error } = useTimezone(lat, lon);
  const now = useTick(!!tz);

  if (error) return <div style={{ fontSize: 11, color: "var(--red)" }}>{error}</div>;
  if (!tz) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>加载中…</div>;

  let timeStr = "—", dateStr = "";
  try {
    timeStr = new Intl.DateTimeFormat("zh-CN", {
      timeZone: tz.timezone, hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).format(now);
    dateStr = new Intl.DateTimeFormat("zh-CN", {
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
  const setSelected = useDataStore((s) => s.setSelected);
  const engine = useEngineStore(s => s.engine);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em" }}>坐标</div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 13, marginTop: 2 }}>
          {coord(lat, lon, 5)}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em", marginBottom: 2 }}>当地时间</div>
        <LocalClock lat={lat} lon={lon} />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <button type="button" onClick={() => setSelected({ kind: "weather", lat, lon })} style={inspectorBtn}>
          查看该点气象
        </button>
        <button type="button" onClick={() => setSelected({ kind: "broadcast", lat, lon })} style={inspectorBtn}>
          该地区广播电视
        </button>
      </div>

      {engine === "maplibre" && <LocationPhotos key={`${lat}:${lon}`} lat={lat} lon={lon} />}

      <div>
        <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: "0.08em", marginBottom: 2 }}>复制坐标（多格式）</div>
        <CoordCopyList lat={lat} lon={lon} />
      </div>
    </div>
  );
}

export default function DetailPanel() {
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
      setStoredW(Math.max(300, Math.min(640, startW - (ev.clientX - sx))));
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
    selected.kind === "aircraft" ? "航空器详情" :
    selected.kind === "ship"     ? "船舶详情" :
    selected.kind === "cyclone"  ? "热带气旋详情" :
    selected.kind === "satellite" ? "航天器详情" :
    selected.kind === "airport"  ? "机场详情" :
    selected.kind === "port"     ? "港口详情" :
    selected.kind === "broadcast" ? "广播电视" :
    selected.kind === "hfsdr"    ? "短波接收站" :
    selected.kind === "location" ? "位置检查器" : "气象详情";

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
        title="拖动调整面板宽度"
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
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "8px 12px", borderBottom: "1px solid var(--border)", flexShrink: 0,
      }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-dim)" }}>
          {title}
        </span>
        <button
          onClick={() => setSelected(null)}
          style={{ border: "none", background: "transparent", color: "var(--text-dim)", cursor: "pointer", fontSize: 16, lineHeight: 1, padding: "0 2px" }}
        >×</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px" }}>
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
