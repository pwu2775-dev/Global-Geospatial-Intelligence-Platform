import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Clock3, Cloud, CloudLightning, CloudRain, CloudSnow, MapPin, Plus, Sun, X } from "lucide-react";
import { useCityWatchStore } from "../../store/cityWatchStore";
import { useMapStore } from "../../store/mapStore";
import { fetchCurrentWeather } from "../../api/weather";
import { usePolling } from "../../hooks/usePolling";
import { CITY_BY_ID, CITY_CATALOG, MAX_WATCH_CITIES, cityClock, weatherLabel, type WatchCity } from "../../utils/cityWatch";
import type { CurrentWeather } from "../../types";
import { CITY_LANDMARKS } from "../../utils/cityLandmarks";
import "./city-watch.css";

type OpenPanel = { id: string; left: number; top: number } | null;
type WeatherState = { data: CurrentWeather | null; loading: boolean; error: boolean; fetchedAt: number | null };
function useCityWeather(city: WatchCity) {
  const [state, setState] = useState<WeatherState>({ data: null, loading: false, error: false, fetchedAt: null });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  const refresh = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState(s => ({ ...s, loading: true }));
    try {
      const data = await fetchCurrentWeather(city.lat, city.lon, controller.signal);
      if (!controller.signal.aborted) setState({ data, loading: false, error: false, fetchedAt: Date.now() });
    } catch {
      if (!controller.signal.aborted) setState(s => ({ ...s, loading: false, error: true }));
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [city]);
  usePolling(() => { void refresh(); }, 5 * 60_000);
  return { ...state, refresh };
}

function WeatherIcon({ code }: { code?: number | null }) {
  const Icon = code == null ? Cloud : code === 0 || code === 1 ? Sun : code >= 95 ? CloudLightning : code >= 71 && code <= 77 || code === 85 || code === 86 ? CloudSnow : code >= 51 ? CloudRain : Cloud;
  return <Icon size={13} strokeWidth={1.5} aria-hidden />;
}
const value = (n: number | null | undefined, unit: string, digits = 0) => n == null || !Number.isFinite(n) ? "—" : `${n.toFixed(digits)}${unit}`;
const navigate = (city: WatchCity) => useMapStore.getState().flyTo(city.lat, city.lon, 11);

function WatchedCity({ city, now, open, show, scheduleClose, hold, close }: {
  city: WatchCity; now: number; open: OpenPanel; show: (id: string, element: HTMLElement) => void;
  scheduleClose: () => void; hold: () => void; close: () => void;
}) {
  const weather = useCityWeather(city);
  const clock = cityClock(city.timeZone, now);
  const isOpen = open?.id === city.id;
  const wx = weather.data;
  const photo = CITY_LANDMARKS[city.id];
  return <>
    <button className={`city-watch-chip${isOpen ? " is-open" : ""}`} aria-label={`定位${city.name}，查看当地时间和天气`} aria-expanded={isOpen}
      onMouseEnter={e => show(city.id, e.currentTarget)} onMouseLeave={scheduleClose}
      onFocus={e => show(city.id, e.currentTarget)} onBlur={e => { if (!(e.relatedTarget as HTMLElement | null)?.closest?.(".city-watch-popup")) scheduleClose(); }}
      onClick={() => navigate(city)}>
      <span className="city-watch-name">{city.name}</span><time>{clock.time}</time>
      {wx ? <span className="city-watch-weather" title={weatherLabel(wx.weather_code)}><WeatherIcon code={wx.weather_code} /><span>{value(wx.temperature_2m, "°")}</span>{weather.error && <span className="city-watch-warning">旧</span>}</span>
        : <span className={weather.error ? "city-watch-warning" : "city-watch-muted"}>{weather.error ? "天气暂不可用" : "天气加载中"}</span>}
      <ChevronDown size={10} aria-hidden />
    </button>
    {isOpen && createPortal(<section className="city-watch-popup city-watch-detail" role="region" aria-label={`${city.name}当地情况`}
      style={{ left: open.left, top: open.top }} onMouseEnter={hold} onMouseLeave={scheduleClose}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) scheduleClose(); }}>
      <div className="city-watch-hero">
        {photo && <img className={`city-watch-landmark${photo.height > photo.width ? " is-portrait" : ""}`} src={photo.src}
          alt={`${city.name} · ${photo.landmark}`} width={photo.width} height={photo.height} decoding="async"
          style={photo.cropScale ? { width: `${photo.cropScale * 100}%` } : undefined}
          onError={e => { e.currentTarget.style.visibility = "hidden"; }} />}
        <div className="city-watch-hero-content">
          <div className="city-watch-heading"><div><strong>{city.name}</strong><small>{city.english} · {city.region}</small></div><Clock3 size={17} aria-hidden /></div>
          <div className="city-watch-time">{clock.time}</div>
          <div className="city-watch-date">{clock.date}<span>{clock.offset}</span></div>
          <div className="city-watch-zone">{city.timeZone}</div>
        </div>
      </div>
      <div className="city-watch-weather-body">
      <div className="city-watch-condition"><WeatherIcon code={wx?.weather_code} /><span>{wx ? weatherLabel(wx.weather_code) : weather.error ? "天气暂不可用" : "正在获取天气…"}</span><b>{value(wx?.temperature_2m, "°C")}</b></div>
      {wx && <dl className="city-watch-metrics">
        <div><dt>体感温度</dt><dd>{value(wx.apparent_temperature, "°C", 1)}</dd></div>
        <div><dt>相对湿度</dt><dd>{value(wx.relative_humidity_2m, "%")}</dd></div>
        <div><dt>风速</dt><dd>{value(wx.wind_speed_10m, " km/h", 1)}</dd></div>
        <div><dt>风向</dt><dd>{value(wx.wind_direction_10m, "°")}</dd></div>
        <div><dt>阵风</dt><dd>{value(wx.wind_gusts_10m, " km/h", 1)}</dd></div>
        <div><dt>降水</dt><dd>{value(wx.precipitation, " mm", 1)}</dd></div>
        <div><dt>气压</dt><dd>{value(wx.pressure_msl, " hPa")}</dd></div>
        <div><dt>云量</dt><dd>{value(wx.cloud_cover, "%")}</dd></div>
      </dl>}
      <div className="city-watch-freshness">
        <span>{weather.error ? wx ? "刷新失败，显示上次数据" : "暂未获取到天气数据" : weather.fetchedAt ? `获取于 ${cityClock(city.timeZone, weather.fetchedAt).time}` : "等待天气数据"}</span>
        <button onClick={() => void weather.refresh()} disabled={weather.loading} aria-label={weather.error ? "重试天气" : "刷新天气"}>{weather.loading ? "获取中…" : weather.error ? "重试" : "刷新"}</button>
      </div>
      {wx && <div className="city-watch-source">{wx.source === "open-meteo" ? "Open-Meteo" : wx.source} · 每 5 分钟刷新 · 城市中心附近</div>}
      {photo && <div className="city-watch-photo-credit"><a href={photo.sourceUrl} target="_blank" rel="noreferrer" aria-label="地标照片来源">{photo.landmark}</a> · {photo.author} · <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a></div>}
      <div className="city-watch-actions"><button onClick={() => { navigate(city); close(); }}><MapPin size={12} aria-hidden />定位城市</button><button aria-label={`取消关注${city.name}`} onClick={() => { useCityWatchStore.getState().toggleCity(city.id); close(); }}>取消关注</button></div>
      </div>
    </section>, document.body)}
  </>;
}

function CityWatchBar() {
  const selectedIds = useCityWatchStore(s => s.selectedIds);
  const enabled = useCityWatchStore(s => s.enabled);
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState<OpenPanel>(null);
  const [search, setSearch] = useState("");
  const trigger = useRef<HTMLElement | null>(null);
  const skipFocus = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hold = useCallback(() => { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = null; }, []);
  const close = useCallback(() => { hold(); setOpen(null); }, [hold]);
  const scheduleClose = useCallback(() => { hold(); closeTimer.current = setTimeout(() => setOpen(null), 140); }, [hold]);
  const show = useCallback((id: string, element: HTMLElement) => {
    if (skipFocus.current) { skipFocus.current = false; return; }
    hold(); trigger.current = element;
    const rect = element.getBoundingClientRect();
    setOpen({ id, left: Math.max(8, Math.min(rect.left, innerWidth - 328)), top: rect.bottom + 7 });
  }, [hold]);
  usePolling(() => setNow(Date.now()), 1000, { enabled: enabled && selectedIds.length > 0 });
  useEffect(() => () => hold(), [hold]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Element;
      if (!target.closest?.(".city-watch-popup") && !trigger.current?.contains(target)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      if (document.activeElement !== trigger.current) { skipFocus.current = open.id !== "manage"; trigger.current?.focus(); }
    };
    window.addEventListener("resize", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { window.removeEventListener("resize", close); document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open, close]);
  const query = search.trim().toLocaleLowerCase();
  const options = CITY_CATALOG.filter(c => `${c.name} ${c.english} ${c.region} ${c.id}`.toLocaleLowerCase().includes(query));
  return <div className="city-watch-bar" aria-label="关注城市">
    <div className="city-watch-strip" onScroll={e => {
      const element = trigger.current;
      if (!element?.classList.contains("city-watch-chip")) return;
      const strip = e.currentTarget.getBoundingClientRect(), rect = element.getBoundingClientRect();
      if (rect.right <= strip.left || rect.left >= strip.right) { close(); return; }
      setOpen(panel => panel && panel.id !== "manage" ? { ...panel, left: Math.max(8, Math.min(rect.left, innerWidth - 328)), top: rect.bottom + 7 } : panel);
    }}>
      {enabled && selectedIds.map(id => CITY_BY_ID[id]).filter(Boolean).map(city => <WatchedCity key={city.id} city={city} now={now} open={open} show={show} scheduleClose={scheduleClose} hold={hold} close={close} />)}
    </div>
    <button className="city-watch-manage" aria-label="管理关注城市" title="添加城市 / 设置城市栏" aria-expanded={open?.id === "manage"}
      onClick={e => { if (open?.id === "manage") close(); else { setSearch(""); show("manage", e.currentTarget); } }}>
      <Plus size={12} aria-hidden /><span>{enabled && selectedIds.length ? "城市" : enabled ? "添加城市" : "城市栏已隐藏"}</span>
    </button>
    {open?.id === "manage" && createPortal(<section className="city-watch-popup city-watch-picker" role="dialog" aria-label="选择关注城市" style={{ left: open.left, top: open.top }}>
      <div className="city-watch-heading"><strong>关注城市</strong><button className="city-watch-close" aria-label="关闭城市选择" onClick={close}><X size={14} aria-hidden /></button></div>
      <label className="city-watch-switch"><input type="checkbox" aria-label="显示城市栏" checked={enabled} onChange={e => useCityWatchStore.getState().setEnabled(e.target.checked)} />显示城市栏<span>{selectedIds.length}/{MAX_WATCH_CITIES}</span></label>
      <input className="city-watch-search" type="search" aria-label="搜索城市" placeholder="搜索城市（中文 / English）" value={search} onChange={e => setSearch(e.target.value)} autoFocus />
      <div className="city-watch-options">{options.length ? options.map(city => {
        const selected = selectedIds.includes(city.id);
        return <button key={city.id} aria-pressed={selected} aria-label={`${selected ? "取消关注" : "关注"}${city.name}`} disabled={!selected && selectedIds.length >= MAX_WATCH_CITIES}
          onClick={() => useCityWatchStore.getState().toggleCity(city.id)}><span><b>{city.name}</b><small>{city.english} · {city.region}</small></span>{selected ? <Check size={14} aria-hidden /> : <Plus size={12} aria-hidden />}</button>;
      }) : <p>没有匹配的城市，试试中文或英文名称。</p>}</div>
      <div className="city-watch-note">选择会保存在本机。点击标签定位，悬停查看详情。<br />最多关注 8 个城市；标签较多时可横向滚动。</div>
    </section>, document.body)}
  </div>;
}
export default memo(CityWatchBar);
