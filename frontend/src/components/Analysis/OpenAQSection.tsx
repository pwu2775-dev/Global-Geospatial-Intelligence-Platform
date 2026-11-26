/**
 * 分析面板——全球空气质量区块（OpenAQ v3）。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 全球实测站点聚合，覆盖随各站点上报而异——某区域查不到站点/某污染物查不到值
 *     **不等于**该处空气达标；只是上游没有该时空的测量。
 *   · value 单位随污染物不同（µg/m³、ppb、ppm 等），**不同污染物数值不可跨污染物比大小
 *     或换算 AQI**；本项目不做 AQI 换算。
 *   · 移动站点(isMobile)坐标只是采样瞬间位置，非固定站。
 *   · 未配置 OPENAQ_API_KEY 时后端返回 `enabled:false`，此处原样显示 note，**绝不把
 *     「未配置」显示成「0」**；value/坐标为 null 时显示 `—`，绝不写 0。
 *   · 与本项目已有「主要城市空气质量」（Open-Meteo Air Quality）图层明确区分：那是
 *     内置城市清单，这里是可任意坐标检索的全球实测站点聚合。
 */

import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { OPEN_AQSECTION_TEXT } from "../../i18n/catalogs/openAQSectionUi";
import { useEffect, useState } from "react";
import { Wind } from "lucide-react";
import {
  fetchOpenaqParameters, fetchOpenaqLocations, fetchOpenaqLocationLatest,
  type OpenaqParametersResponse, type OpenaqLocationsResponse, type OpenaqLatestResponse,
  type OpenaqMeasurement,
} from "../../api/openaq";
import { useMap } from "../MapView/MapView";

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function fmtValue(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return String(v);
}

function fmtUnit(u: string | null | undefined): string {
  return u ? u : "";
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

const rowBtnStyle: React.CSSProperties = {
  display: "flex", gap: 8, alignItems: "baseline", width: "100%", textAlign: "left",
  padding: "5px 7px", font: "inherit", fontSize: 10.5, background: "transparent",
  border: "none", borderBottom: "1px solid var(--border-2)", cursor: "pointer", color: "var(--text-2)",
};

export default function OpenAQSection() {
  const tx = usePanelCatalog(OPEN_AQSECTION_TEXT, "openAQSectionUi");
  const map = useMap();

  const [parameters, setParameters] = useState<OpenaqParametersResponse | null>(null);
  const [parametersError, setParametersError] = useState<string | null>(null);

  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [radius, setRadius] = useState(10000);
  const [iso, setIso] = useState("");
  const [paramId, setParamId] = useState("");

  const [locations, setLocations] = useState<OpenaqLocationsResponse | null>(null);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [locationsLoading, setLocationsLoading] = useState(false);

  const [latest, setLatest] = useState<OpenaqLatestResponse | null>(null);
  const [latestError, setLatestError] = useState<string | null>(null);
  const [latestLoading, setLatestLoading] = useState(false);
  const [openLocationId, setOpenLocationId] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetchOpenaqParameters()
      .then((d) => { if (alive) setParameters(d); })
      .catch((e: unknown) => { if (alive) { setParameters(null); setParametersError(errText(e, "无法读取 OpenAQ 污染物参考表")); } });
    return () => { alive = false; };
  }, []);

  const useMapCenter = () => {
    if (!map) return;
    const c = map.getCenter();
    setLat(c.lat.toFixed(4));
    setLon(c.lng.toFixed(4));
  };

  const queryLocations = () => {
    const hasCoord = lat.trim() !== "" && lon.trim() !== "";
    const hasIso = iso.trim() !== "";
    if (!hasCoord && !hasIso) { setLocationsError("请输入坐标（纬度+经度）或 ISO 国家码之一。"); return; }
    const params: { lat?: number; lon?: number; radius?: number; iso?: string; parameters_id?: number; limit?: number } = {};
    if (hasCoord) {
      const la = Number(lat); const lo = Number(lon);
      if (!Number.isFinite(la) || !Number.isFinite(lo)) { setLocationsError("经纬度必须是数字。"); return; }
      params.lat = la; params.lon = lo; params.radius = radius;
    } else {
      params.iso = iso.trim();
    }
    if (paramId.trim() !== "") {
      const pid = Number(paramId);
      if (Number.isFinite(pid)) params.parameters_id = pid;
    }
    setLocationsLoading(true); setLocationsError(null);
    setLatest(null); setLatestError(null); setOpenLocationId(null);
    fetchOpenaqLocations(params, undefined)
      .then((d) => setLocations(d))
      .catch((e: unknown) => { setLocations(null); setLocationsError(errText(e, "OpenAQ 站点检索暂不可用")); })
      .finally(() => setLocationsLoading(false));
  };

  const toggleLatest = (locationId: number | null) => {
    if (locationId === null) return;
    if (openLocationId === locationId) { setOpenLocationId(null); setLatest(null); return; }
    setOpenLocationId(locationId);
    setLatest(null); setLatestError(null); setLatestLoading(true);
    fetchOpenaqLocationLatest(locationId, 20)
      .then((d) => setLatest(d))
      .catch((e: unknown) => { setLatest(null); setLatestError(errText(e, "该站点最新读数暂不可用")); })
      .finally(() => setLatestLoading(false));
  };

  const configured = parameters?.enabled === true;
  const paramOptions = (parameters?.enabled ? parameters.parameters : []);

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />{tx("airQualityOpenaq")}
      </div>

      <Hint text={"本项目已有「主要城市空气质量」图层（Open-Meteo Air Quality，内置城市清单）。本区块为 OpenAQ v3 全球实测站点聚合，可任意坐标/国家检索；需免费 OPENAQ_API_KEY，未配置时只显示说明不请求上游。"} />

      {/* 未配置 key */}
      {parameters && !parameters.enabled && <Hint text={parameters.note} />}
      {parametersError && <Hint text={parametersError} />}

      {/* 检索控件 */}
      <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
        <input
          aria-label={tx("openaqLatitude")} value={lat} onChange={(e) => setLat(e.target.value)}
          placeholder="纬度" style={{ width: 70, fontSize: 10, padding: "3px 5px" }}
        />
        <input
          aria-label={tx("openaqLongitude")} value={lon} onChange={(e) => setLon(e.target.value)}
          placeholder="经度" style={{ width: 70, fontSize: 10, padding: "3px 5px" }}
        />
        <button type="button" onClick={useMapCenter} style={{ fontSize: 9.5, padding: "3px 6px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}>
          {tx("getMapCenter")}
        </button>
        <input
          aria-label={tx("openaqRadius")} value={radius} onChange={(e) => setRadius(Number(e.target.value))}
          placeholder={tx("radiusMeters")} style={{ width: 78, fontSize: 10, padding: "3px 5px" }}
        />
        <input
          aria-label={tx("openaqIsoCountryCode")} value={iso} onChange={(e) => setIso(e.target.value)}
          placeholder={tx("orIsoCountryCode")} style={{ width: 132, fontSize: 10, padding: "3px 5px" }}
        />
      </div>
      <div style={{ display: "flex", gap: 4, marginTop: 5, flexWrap: "wrap" }}>
        <select
          aria-label={tx("openaqPollutantFilter")}
          value={paramId}
          onChange={(e) => setParamId(e.target.value)}
          disabled={!configured}
          style={{ flex: 1, minWidth: 140, fontSize: 10, padding: "3px 4px" }}
        >
          <option value="">{tx("allPollutants")}</option>
          {paramOptions.map((p) => (
            <option key={p.id ?? p.name} value={p.id ?? ""}>
              {p.display_name ?? p.name ?? "—"}{p.units ? ` (${p.units})` : ""}
            </option>
          ))}
        </select>
        <button
          type="button" onClick={queryLocations} disabled={locationsLoading || !configured}
          style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}
        >
          {locationsLoading ? tx("querying") : tx("querySite")}
        </button>
      </div>

      {!configured && parametersError === null && <Hint text="配置 OPENAQ_API_KEY 后即可检索。" />}
      {locationsError && <Hint text={locationsError} />}

      {/* 站点列表 */}
      {locations && locations.enabled && (
        <>
          <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 8 }}>{tx("message") + " "} {locations.count} {" " + tx("messageSites")}</div>
          {locations.count === 0 && (
            <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>{tx("noReportingSites")}</div>
          )}
          {locations.locations.length > 0 && (
            <div style={{ maxHeight: 240, overflowY: "auto", marginTop: 6, border: "1px solid var(--border-2)" }}>
              {locations.locations.map((loc, i) => {
                const key = `${loc.id ?? "loc"}-${i}`;
                const isOpen = openLocationId === loc.id;
                const locatable = loc.latitude !== null && loc.longitude !== null;
                return (
                  <div key={key}>
                    <button
                      type="button" aria-expanded={isOpen}
                      onClick={() => {
                        toggleLatest(loc.id);
                        if (!isOpen && locatable) map?.flyTo({ center: [loc.longitude as number, loc.latitude as number], zoom: Math.max(map.getZoom(), 9), duration: 800 });
                      }}
                      style={rowBtnStyle}
                    >
                      <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                      <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {loc.name ?? "—"}{loc.country_code ? ` · ${loc.country_code}` : ""}
                      </span>
                      {loc.is_mobile && <span style={{ flexShrink: 0, color: "var(--text-3)", fontSize: 8 }}>{tx("mobileStation")}</span>}
                      {!locatable && <span style={{ flexShrink: 0, color: "var(--text-3)", fontSize: 9 }}>{tx("noCoordinates")}</span>}
                    </button>
                    {isOpen && (
                      <div style={{ padding: "5px 8px 7px", background: "var(--bg-2)", borderBottom: "1px solid var(--border-2)", fontSize: 9.5, color: "var(--text-2)", lineHeight: 1.7 }}>
                        {latestError && <Hint text={latestError} />}
                        {latestLoading && <div style={{ color: "var(--text-3)" }}>{tx("readingLatestReadings")}</div>}
                        {latest && !latest.enabled && <Hint text={latest.note} />}
                        {latest && latest.enabled && (
                          latest.count === 0
                            ? <div>{tx("noLatestReadings")}</div>
                            : <LatestRows measurements={latest.measurements} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 7, lineHeight: 1.6 }}>
            {locations.attribution ?? "OpenAQ v3 · 全球实测空气质量聚合平台"}
            {locations.note ? ` · ${locations.note}` : ""}
          </div>
        </>
      )}
    </div>
  );
}

/** 最新读数列表：value 缺失显示 —，绝不写 0；不同污染物数值并列展示、不跨污染物比大小。 */
function LatestRows({ measurements }: { measurements: OpenaqMeasurement[] }) {
  const tx = usePanelCatalog(OPEN_AQSECTION_TEXT, "openAQSectionUi");
  return (
    <div>
      {measurements.map((m, i) => (
        <div key={`${m.sensors_id ?? "s"}-${i}`} style={{ display: "flex", gap: 6, alignItems: "baseline", padding: "3px 0", borderBottom: "1px solid var(--border)" }}>
          <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {m.display_name ?? m.parameter ?? "—"}
          </span>
          <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>
            {fmtValue(m.value)}{fmtUnit(m.units) ? ` ${fmtUnit(m.units)}` : ""}
          </span>
        </div>
      ))}
      <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 4 }}>{tx("messageValuesOfDifferentPollutantsCannotBe")}</div>
    </div>
  );
}