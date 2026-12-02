/**
 * 地震烈度推演控制面板：选取震中与震级/深度（或历史地震参考库）→
 * 调用 /simulation/earthquake/simulate → 展示等震圈、场地条件与伤亡量级估算。
 *
 * 多语言：文案全部走 EARTHQUAKE_PANEL_TEXT 三语目录；后端返回的原始字符串
 * （历史地震 note/source、site_note、meta.disclaimer）保留为数据不做中文匹配，
 * 已知枚举（烈度 6~11 度、历史地震参考库 id）用 id→译名映射；震级/深度/距离/
 * 人数/时刻按语言走 Intl。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Mountain, PlugZap, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useEarthquakeStore, type EarthquakeCatalogItem } from "../../store/earthquakeStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { useLanguage } from "../../i18n/createI18n";
import { formatDecimal, formatNumber } from "../../i18n/format";
import {
  EARTHQUAKE_PANEL_TEXT, EARTHQUAKE_CATALOG_NAME, INTENSITY_LEVEL_KEY,
} from "../../i18n/catalogs/earthquakePanelUi";
import { fmtDistance, fmtPeople } from "../../utils/simPanelFormat";
import { Card, DegradedNote, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function EarthquakePanel() {
  const map = useMap();
  const tx = useCatalog(EARTHQUAKE_PANEL_TEXT, "earthquakePanelUi");
  const language = useLanguage();
  const nInt = (v: number): string => formatNumber(v, language);
  const nDec = (v: number, digits: number): string => formatDecimal(v, language, digits);
  /** 震级固定 1 位小数（Mw 的写法），深度整数不带小数、非整数保留 1 位。 */
  const magText = (v: number): string => nDec(v, 1);
  const depthText = (km: number): string => `${nDec(km, Number.isInteger(km) ? 0 : 1)} km`;
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useEarthquakeStore();
  const [catalog, setCatalog] = useState<EarthquakeCatalogItem[]>([]);

  useEffect(() => {
    if (catalog.length) return;
    apiClient.get<{ earthquakes: EarthquakeCatalogItem[] }>("/simulation/earthquake/catalog")
      .then((r) => setCatalog(r.data.earthquakes ?? []))
      .catch(() => { /* 静默：手输震级的路径不依赖参考库 */ });
  }, [catalog.length]);

  const selected = catalog.find((e) => e.id === params.earthquakeId) ?? null;

  /** 历史地震名：已知 id → 三语；未知 id 原样保留（note/source 是数据不是界面文案）。 */
  const catalogName = (item: EarthquakeCatalogItem): string => {
    const tri = EARTHQUAKE_CATALOG_NAME[item.id];
    return tri ? tri[language] || item.name : item.name;
  };
  /** 烈度档位：已知 6~11 度 → 三语描述；未知档位回退后端 label。 */
  const intensityLabel = (level: number, fallback: string): string => {
    const key = INTENSITY_LEVEL_KEY[level];
    return key ? tx(key) : fallback;
  };

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoEpicenter")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/earthquake/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon,
          ...(selected ? { earthquake_id: selected.id } : { magnitude: params.magnitude, depth_km: params.depthKm }),
        },
        timeout: 60000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400 ? tx("errorInvalidParams") : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("earthquake");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.epicenter);
    useSimulationStore.getState().setActiveSim("evacuation");
  };

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />{tx("epicenterLocation")}
      </div>
      <div style={{ display: "flex", gap: 1, marginBottom: 6 }}>
        <button onClick={() => setPickMode(!pickMode)} style={segBtn(pickMode)}>
          {pickMode ? tx("pickingOnMap") : tx("pickOnMap")}
        </button>
        <button onClick={useMapCenter} style={segBtn(false)}>{tx("useMapCenter")}</button>
      </div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>
        {groundZero ? (
          <Row label={tx("labelCoordinates")} value={`${groundZero.lat.toFixed(4)}°, ${groundZero.lon.toFixed(4)}°`} />
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
            {tx("emptyGroundZero")}
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>{tx("magnitudeSource")}</div>
      <select
        value={params.earthquakeId ?? ""}
        onChange={(e) => setParams({ earthquakeId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">{tx("customMagnitude")}</option>
        {catalog.map((e) => (
          <option key={e.id} value={e.id}>
            {tx("catalogOption", { name: catalogName(e), year: nInt(e.year), mag: magText(e.magnitude) })}
          </option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
          {tx("selectedLine", { mag: magText(selected.magnitude), depth: depthText(selected.depth_km) })}
          {selected.note ? ` · ${selected.note}` : ""}
          <div style={{ marginTop: 2 }}>{tx("dataSourceLine", { source: selected.source })}</div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("magnitudeLabel")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{magText(params.magnitude)}</span>
          </div>
          <input type="range" min={4} max={9.5} step={0.1} value={params.magnitude}
            aria-label={tx("magnitudeLabel")}
            onChange={(e) => setParams({ magnitude: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("depthLabel")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{depthText(params.depthKm)}</span>
          </div>
          <input type="range" min={0} max={200} step={1} value={params.depthKm}
            aria-label={tx("depthLabel")}
            onChange={(e) => setParams({ depthKm: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </>
      )}

      <button onClick={run} disabled={loading || !groundZero}
        style={{
          ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700,
          borderColor: groundZero ? "var(--accent)" : "var(--border-2)",
          color: groundZero ? "var(--accent-hi)" : "var(--text-3)",
          cursor: groundZero && !loading ? "pointer" : "not-allowed",
        }}>
        {loading ? tx("running") : tx("runSimulation")}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />{tx("openEvacuation")}
          </button>
          <button onClick={() => openUtilityFrom("earthquake", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />{tx("openUtility")}
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportName"), meta.epicenter.lat, meta.epicenter.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title={tx("overallAssessment")}>
            <Row label={tx("magDepthRow")} value={`M${magText(meta.magnitude)} / ${depthText(meta.depth_km)}`} />
            <Row label={tx("epicenterIntensity")} value={tx("intensityValue", { v: nDec(meta.epicenter_intensity, Number.isInteger(meta.epicenter_intensity) ? 0 : 1) })} />
            {meta.elevation_m != null && (
              <Row label={tx("epicenterElevation")} value={`${nInt(meta.elevation_m)} m`} />
            )}
            <Row label={tx("exposedPopulation")} value={tx("peopleValue", { n: fmtPeople(sum.casualties.exposed_population, language) })} />
            <Row label={tx("estimatedFatalities")} value={tx("peopleValue", { n: fmtPeople(sum.casualties.fatalities, language) })} />
            <Row label={tx("estimatedInjuries")} value={tx("peopleValue", { n: fmtPeople(sum.casualties.injuries, language) })} />
          </Card>
          <Card title={tx("intensityRings")}>
            {sum.intensity_rings.slice().reverse().map((r) => (
              <Row key={r.level} label={tx("ringLabel", { level: nInt(r.level), label: intensityLabel(r.level, r.label) })}
                value={r.radius_km > 0 ? fmtDistance(r.radius_km, language) : tx("ringAbsent")} dim={r.radius_km === 0} />
            ))}
          </Card>
          <Card title={tx("siteConditions")}>
            <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.7 }}>{sum.site_note}</div>
          </Card>
          <div style={{
            fontSize: 9, lineHeight: 1.7, color: "var(--text-3)",
            marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)",
            display: "flex", gap: 6,
          }}>
            <TriangleAlert size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{meta.disclaimer}</span>
          </div>
        </>
      )}

      {!result && (
        <div style={{
          fontSize: 9.5, lineHeight: 1.7, color: "var(--text-3)",
          marginTop: 16, paddingTop: 10, borderTop: "1px solid var(--border-2)",
          display: "flex", gap: 6,
        }}>
          <Mountain size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {tx("idleDisclaimer")}
          </span>
        </div>
      )}
    </div>
  );
}
