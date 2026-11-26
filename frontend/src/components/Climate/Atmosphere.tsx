/** 大气页：40 城空气质量排名 + 地图气泡开关 + 卫星与遥感图层快捷开关（与图层面板状态同步）。
 *  界面文案走 climateSectionsUi 三语目录；AQI 等级按 us_aqi 现算查 US EPA 标准译名；
 *  城市名、国家、观测时间、来源名是后端数据，原样显示；数字与单位走 Intl。 */

import { useEffect, useMemo, useState } from "react";
import { useClimateStore } from "../../store/climateStore";
import { useMapStore } from "../../store/mapStore";
import { LAYER_ZH } from "../MapView/LayerPanel";
import { useI18n } from "../../i18n";
import { formatNumber } from "../../i18n/format";
import { localizedLayerName } from "../../i18n/layerNames";
import { localizedLayerDesc } from "../../i18n/catalogs/layerDesc";
import { useCatalog } from "../../i18n/catalog";
import { AQI_LEVEL_KEYS, CLIMATE_SECTIONS_UI, aqiLevelIndex } from "../../i18n/catalogs/climateSectionsUi";
import BarRanking, { type BarItem } from "./charts/BarRanking";
import { StatusLine, fmtNum } from "./charts/common";

// 复用项目已有的「空气质量」图层(osint-airquality，Open-Meteo，同源数据)，不再另建重复图层
export const AIR_QUALITY_LAYER_ID = "osint-airquality";

/** 仅限已登记的图层 id（本批不新增 GIBS 栅格图层） */
export const SATELLITE_LAYER_IDS = [
  "weather-wind", "weather-temperature", "weather-precipitation", "weather-clouds", "weather-pressure",
  "weather-ocean-current", "weather-waves", "weather-sea-ice", "weather-cyclones", "osint-satellite",
] as const;

function Toggle({ id, label, desc }: { id: string; label: string; desc?: string }) {
  const on = useMapStore((s) => s.activeLayerIds.has(id));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderBottom: "1px solid var(--border-2, #2c2c2a)", cursor: "pointer" }}>
      <input type="checkbox" checked={on} onChange={() => toggleLayer(id)} aria-label={label} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 12, color: "var(--text-1)" }}>{label}</span>
        {desc && <span style={{ display: "block", fontSize: 9.5, color: "var(--text-3)" }}>{desc}</span>}
      </span>
    </label>
  );
}

export default function Atmosphere() {
  const { language } = useI18n();
  const tx = useCatalog(CLIMATE_SECTIONS_UI, "climateSections");
  const { airQuality, loadAirQuality } = useClimateStore();
  const flyTo = useMapStore((s) => s.flyTo);
  const [metric, setMetric] = useState<"pm2_5" | "us_aqi">("pm2_5");
  useEffect(() => { void loadAirQuality(); }, [loadAirQuality]);

  const cities = airQuality.data?.cities;
  const items = useMemo<BarItem[]>(() => {
    if (!cities) return [];
    const val = (c: (typeof cities)[number]) => (metric === "pm2_5" ? c.pm2_5 : c.us_aqi);
    return [...cities]
      .sort((a, b) => (val(b) ?? -1) - (val(a) ?? -1))
      .map((c) => {
        const v = val(c);
        const levelIdx = aqiLevelIndex(c.us_aqi);
        const level = levelIdx >= 0 ? tx(AQI_LEVEL_KEYS[levelIdx]) : "";
        return {
          key: c.name, label: c.name_zh || c.name, value: v ?? 0, color: c.color,
          valueText: v == null
            ? tx("noValue")
            : `${fmtNum(v, metric === "pm2_5" ? 1 : 0, language)}${level ? ` · ${level}` : ""}`,
          detail: tx("cityDetail", {
            city: c.name_zh || c.name, country: c.country,
            pm: fmtNum(c.pm2_5, 1, language), aqi: fmtNum(c.us_aqi, 0, language),
            level: level || tx("noValue"), time: c.time,
          }),
        };
      });
  }, [cities, metric, language, tx]);

  const metricBtn = (m: "pm2_5" | "us_aqi", label: string) => (
    <button type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}
      style={{
        padding: "1px 8px", fontSize: 10.5, cursor: "pointer", borderRadius: 2,
        border: "1px solid " + (metric === m ? "var(--ut-ink2, #c3c2b7)" : "var(--ut-grid, #2c2c2a)"),
        background: metric === m ? "var(--ut-grid, #2c2c2a)" : "transparent", color: "var(--text-1)",
      }}>{label}</button>
  );

  const cityCount = formatNumber(cities?.length ?? 40, language);

  return (
    <div>
      <div className="section-label">{tx("airQualityTitle")}</div>
      <Toggle id={AIR_QUALITY_LAYER_ID} label={tx("airQualityToggle")} desc={tx("airQualityToggleDesc")} />

      <div style={{ marginTop: 8 }}>
        {(airQuality.status === "loading" || airQuality.status === "idle") && !airQuality.data
          && <StatusLine kind="loading">{tx("airQualityLoading", { n: cityCount })}</StatusLine>}
        {airQuality.status === "error" && (
          <div>
            <StatusLine kind="error">{tx("airQualityFailed", { error: airQuality.error ?? "" })}</StatusLine>
            <button type="button" onClick={() => void loadAirQuality(true)} style={{ marginTop: 6, fontSize: 11 }}>{tx("retry")}</button>
          </div>
        )}
        {airQuality.data && (
          <>
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
              <span style={{ fontSize: 10.5, color: "var(--text-3)" }}>{tx("sortMetricLabel")}</span>
              {metricBtn("pm2_5", "PM2.5")}{metricBtn("us_aqi", "US AQI")}
            </div>
            <BarRanking
              title={metric === "pm2_5" ? tx("rankTitlePm", { n: cityCount }) : tx("rankTitleAqi", { n: cityCount })}
              subtitle={tx("rankSubtitle")}
              items={items} valueHead={metric === "pm2_5" ? tx("valueHeadPm") : tx("valueHeadAqi")}
              source={{ name: airQuality.data.source, url: null, fetchedAt: airQuality.data.generated_at }}
              footNote={tx("airQualityFootnote", { min: formatNumber(30, language) })}
              onRowClick={(it) => {
                const c = airQuality.data!.cities.find((x) => x.name === it.key);
                if (c) flyTo(c.lat, c.lon, 9);
              }} />
          </>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>{tx("satelliteSection")}</div>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 4 }}>{tx("satelliteNote")}</div>
      {SATELLITE_LAYER_IDS.map((id) => <Toggle key={id} id={id} label={localizedLayerName(id, language, LAYER_ZH[id]?.name, id)} desc={localizedLayerDesc(id, language, LAYER_ZH[id]?.desc)} />)}
    </div>
  );
}
