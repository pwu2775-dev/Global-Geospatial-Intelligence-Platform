/** 气象城市节点叠加层 — 无Emoji，中文标签，专业指示器 */

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import { fetchCurrentWeather } from "../../api/weather";
import type { CurrentWeather } from "../../types";

// 城市节点（含中文名）
const CITIES = [
  { name: "SIN",  nameCN: "新加坡",   lat:   1.35, lon: 103.82 },
  { name: "TYO",  nameCN: "东京",      lat:  35.68, lon: 139.76 },
  { name: "LON",  nameCN: "伦敦",      lat:  51.51, lon:  -0.13 },
  { name: "NYC",  nameCN: "纽约",      lat:  40.71, lon: -74.01 },
  { name: "DXB",  nameCN: "迪拜",      lat:  25.20, lon:  55.27 },
  { name: "SYD",  nameCN: "悉尼",      lat: -33.87, lon: 151.21 },
  { name: "PAR",  nameCN: "巴黎",      lat:  48.86, lon:   2.35 },
  { name: "BJS",  nameCN: "北京",      lat:  39.90, lon: 116.41 },
  { name: "MOW",  nameCN: "莫斯科",    lat:  55.75, lon:  37.62 },
  { name: "GRU",  nameCN: "圣保罗",    lat: -23.55, lon: -46.63 },
  { name: "LAX",  nameCN: "洛杉矶",    lat:  34.05, lon:-118.24 },
  { name: "BOM",  nameCN: "孟买",      lat:  19.08, lon:  72.88 },
  { name: "CAI",  nameCN: "开罗",      lat:  30.04, lon:  31.24 },
  { name: "LOS",  nameCN: "拉各斯",    lat:   6.52, lon:   3.38 },
  { name: "YYZ",  nameCN: "多伦多",    lat:  43.65, lon: -79.38 },
  { name: "SHA",  nameCN: "上海",      lat:  31.23, lon: 121.47 },
  { name: "HKG",  nameCN: "香港",      lat:  22.32, lon: 114.17 },
  { name: "DEL",  nameCN: "新德里",    lat:  28.61, lon:  77.21 },
];

function windDir(deg: number): string {
  return ["N","NE","E","SE","S","SW","W","NW"][Math.round(deg / 45) % 8];
}

// 温度映射颜色（冷→暖）
function tempColor(t: number | null): string {
  if (t === null) return "var(--text-2)";
  if (t <= -10) return "#60b0ff";
  if (t <=   0) return "#80d0ff";
  if (t <=  10) return "#a8e8d0";
  if (t <=  20) return "#90d860";
  if (t <=  30) return "#f8d040";
  if (t <=  38) return "#f89020";
  return "#f84020";
}

// 专业气象节点标记（无Emoji）
function buildMarkerEl(
  city: { name: string; nameCN: string },
  w: CurrentWeather,
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = `
    cursor:pointer;
    user-select:none;
    transform:translate(-50%,-50%);
  `;

  const temp = w.temperature_2m != null ? Math.round(w.temperature_2m) : null;
  const wind = w.wind_speed_10m != null ? Math.round(w.wind_speed_10m) : null;
  const dir  = w.wind_direction_10m != null ? windDir(w.wind_direction_10m) : "";
  const color = tempColor(temp);

  // 专业风格：紧凑矩形标签 + 左侧色带
  const card = document.createElement("div");
  card.style.cssText = `
    display:flex;
    align-items:stretch;
    border:1px solid rgba(30,60,100,0.7);
    background:rgba(4,10,20,0.92);
    backdrop-filter:blur(8px);
    box-shadow:0 2px 8px rgba(0,0,0,0.6);
    font-family:"Inter","Microsoft YaHei UI","PingFang SC",sans-serif;
    transition:border-color 0.15s;
    min-width:64px;
  `;
  card.onmouseenter = () => { card.style.borderColor = "rgba(24,120,168,0.9)"; };
  card.onmouseleave = () => { card.style.borderColor = "rgba(30,60,100,0.7)"; };

  // 左侧温度色带
  const stripe = document.createElement("div");
  stripe.style.cssText = `width:3px;background:${color};flex-shrink:0;`;

  // 内容
  const content = document.createElement("div");
  content.style.cssText = `padding:4px 7px;`;
  content.innerHTML = `
    <div style="font-size:8px;font-weight:700;letter-spacing:0.08em;color:rgba(70,100,140,0.9);line-height:1">${city.name}</div>
    <div style="font-size:15px;font-weight:700;color:${color};font-family:monospace;line-height:1.2;margin-top:1px">
      ${temp != null ? (temp >= 0 ? "+" : "") + temp : "—"}°
    </div>
    ${wind != null ? `<div style="font-size:8px;color:rgba(80,110,150,0.85);margin-top:2px">${wind}km/h ${dir}</div>` : ""}
  `;

  card.appendChild(stripe);
  card.appendChild(content);
  wrapper.appendChild(card);
  return wrapper;
}

// 弹出框（中文，无Emoji）
function buildPopupHtml(city: { nameCN: string }, w: CurrentWeather): string {
  const temp  = w.temperature_2m    != null ? Math.round(w.temperature_2m) : null;
  const feels = w.apparent_temperature != null ? Math.round(w.apparent_temperature) : null;
  const wind  = w.wind_speed_10m    != null ? Math.round(w.wind_speed_10m) : null;
  const dir   = w.wind_direction_10m != null ? windDir(w.wind_direction_10m) : "";
  const pres  = w.pressure_msl       != null ? Math.round(w.pressure_msl) : null;

  const row = (label: string, val: string) =>
    `<div class="row"><span class="label">${label}</span><span class="val">${val}</span></div>`;

  return `
    <div class="ggip-popup-inner">
      <div class="popup-title">${city.nameCN}</div>
      ${row("温度", temp != null ? `${temp >= 0 ? "+" : ""}${temp} °C` : "—")}
      ${row("体感", feels != null ? `${feels >= 0 ? "+" : ""}${feels} °C` : "—")}
      ${row("湿度", w.relative_humidity_2m != null ? `${w.relative_humidity_2m} %` : "—")}
      ${row("风速/向", wind != null ? `${wind} km/h  ${dir}` : "—")}
      ${row("气压", pres != null ? `${pres} hPa` : "—")}
      ${row("云量", w.cloud_cover != null ? `${w.cloud_cover} %` : "—")}
      ${row("降水", w.precipitation != null ? `${w.precipitation.toFixed(1)} mm` : "—")}
      ${row("坐标", `${w.latitude.toFixed(4)}°, ${w.longitude.toFixed(4)}°`)}
    </div>
  `;
}

export default function WeatherLayer() {
  const map     = useMap();
  const activeLayerIds   = useMapStore((s) => s.activeLayerIds);
  const { setCurrentWeather } = useDataStore();
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const showAny =
    activeLayerIds.has("weather-temperature") ||
    activeLayerIds.has("weather-wind")        ||
    activeLayerIds.has("weather-precipitation")||
    activeLayerIds.has("weather-clouds");

  useEffect(() => {
    if (!map || !showAny) {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      return;
    }

    const controller = new AbortController();

    (async () => {
      const results = await Promise.allSettled(
        CITIES.map((c) => fetchCurrentWeather(c.lat, c.lon))
      );
      if (controller.signal.aborted) return;

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      results.forEach((r, i) => {
        if (r.status !== "fulfilled" || !r.value) return;
        const w    = r.value;
        const city = CITIES[i];
        const el   = buildMarkerEl(city, w);

        el.addEventListener("click", () => {
          setCurrentWeather(w);
          new maplibregl.Popup({ offset: 20, maxWidth: "280px" })
            .setLngLat([city.lon, city.lat])
            .setHTML(buildPopupHtml(city, w))
            .addTo(map!);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([city.lon, city.lat])
          .addTo(map!);
        markersRef.current.push(marker);
      });

      // 使用北京数据初始化侧边栏
      const bjIdx = CITIES.findIndex((c) => c.name === "BJS");
      const bjResult = results[bjIdx];
      if (bjResult?.status === "fulfilled") setCurrentWeather(bjResult.value);
    })();

    return () => {
      controller.abort();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
    };
  }, [map, showAny, setCurrentWeather]);

  return null;
}
