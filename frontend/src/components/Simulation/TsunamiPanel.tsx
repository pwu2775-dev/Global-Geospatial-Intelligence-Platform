/**
 * 海啸传播推演控制面板：选取震源与震级/深度/是否海底（或历史海啸参考库）→
 * 调用 /simulation/tsunami/simulate → 展示到达时间圈与各距离爬高/预警等级。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, PlugZap, TriangleAlert, Waves } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useTsunamiStore, type TsunamiCatalogItem } from "../../store/tsunamiStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { TSUNAMI_PANEL_TEXT } from "../../i18n/catalogs/tsunamiPanelUi";
import { Card, ExportButton, Note, Row, exportSimulationResult, segBtn, TimeStepSlider } from "./simUi";

/**
 * 预警等级阈值（单位：米）。与 backend/app/services/tsunami_effects.py 的
 * warning_level() 保持一致：后端现在返回的是长句文案而非枚举短词，且文案仍在
 * 调整中，所以前端不再按文字匹配，改用同一条 runup_estimates 里的数值 runup_m
 * 按相同阈值推导等级。后端改档位需同步这里。
 * 注：后端是对 round(r, 2) 之后的同一数值取等级、再一起放进响应的，这里用
 * 接口给的（已四舍五入的）runup_m 判定，保证显示的数值与等级永远一致。
 */
const NO_THREAT_MAX_M = 0.3; // < 0.3 m → 无明显威胁
const ADVISORY_MAX_M = 1.0;  // 0.3–1.0 m → 注意（Advisory）
const WATCH_MAX_M = 3.0;     // 1.0–3.0 m → 警戒（Watch）；≥ 3.0 m → 警报（Warning）

export type TsunamiWarningLevel = "noThreat" | "advisory" | "watch" | "warning";

export function tsunamiWarningLevel(runupM: number): TsunamiWarningLevel {
  if (runupM < NO_THREAT_MAX_M) return "noThreat";
  if (runupM < ADVISORY_MAX_M) return "advisory";
  if (runupM < WATCH_MAX_M) return "watch";
  return "warning";
}

const WARNING_LEVEL_I18N: Record<TsunamiWarningLevel, string> = {
  noThreat: "warningNoThreat", advisory: "warningAdvisory", watch: "warningWatch", warning: "warningAlert",
};

const WARNING_COLOR: Record<TsunamiWarningLevel, string> = {
  noThreat: "#5fbf7a", advisory: "#ffd166", watch: "#ff8c2b", warning: "#ff3b30",
};

export default function TsunamiPanel() {
  const map = useMap();
  const tx = useCatalog(TSUNAMI_PANEL_TEXT, "tsunamiPanelUi");
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
    stepValue, setStepValue,
  } = useTsunamiStore();
  const [catalog, setCatalog] = useState<TsunamiCatalogItem[]>([]);

  useEffect(() => {
    if (catalog.length) return;
    apiClient.get<{ tsunamis: TsunamiCatalogItem[] }>("/simulation/tsunami/catalog")
      .then((r) => setCatalog(r.data.tsunamis ?? []))
      .catch(() => { /* 静默 */ });
  }, [catalog.length]);

  const selected = catalog.find((t) => t.id === params.tsunamiId) ?? null;

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoEpicenter")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/tsunami/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon,
          ...(selected ? { tsunami_id: selected.id }
            : { magnitude: params.magnitude, depth_km: params.depthKm, is_undersea: params.isUndersea }),
        },
        timeout: 30000,
      });
      setResult(data);
      const stepHours: number[] = (data?.features ?? [])
        .map((f: any) => f?.properties?.hours).filter((h: unknown) => typeof h === "number");
      setStepValue(stepHours.length ? Math.max(...stepHours) : null);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400 ? tx("errorInvalidParams") : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("tsunami");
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
            {tx("emptyEpicenter")}
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>{tx("paramSource")}</div>
      <select
        value={params.tsunamiId ?? ""}
        onChange={(e) => setParams({ tsunamiId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">{tx("customParams")}</option>
        {catalog.map((t) => (
          <option key={t.id} value={t.id}>{t.name}（{t.year}）{t.magnitude ? ` M${t.magnitude}` : ""}</option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
          {selected.note}
          <div style={{ marginTop: 2 }}>{tx("dataSourceLine", { source: selected.source })}</div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("magnitudeLabel")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.magnitude.toFixed(1)}</span>
          </div>
          <input type="range" min={5} max={9.5} step={0.1} value={params.magnitude}
            onChange={(e) => setParams({ magnitude: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("depthLabel")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.depthKm.toFixed(0)} km</span>
          </div>
          <input type="range" min={0} max={200} step={1} value={params.depthKm}
            onChange={(e) => setParams({ depthKm: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
          <div style={{ display: "flex", gap: 1, marginTop: 8 }}>
            <button onClick={() => setParams({ isUndersea: true })} style={segBtn(params.isUndersea)}>{tx("underseaQuake")}</button>
            <button onClick={() => setParams({ isUndersea: false })} style={segBtn(!params.isUndersea)}>{tx("inlandQuake")}</button>
          </div>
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
          <button onClick={() => openUtilityFrom("tsunami", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />{tx("openUtility")}
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportLabel"), meta.epicenter.lat, meta.epicenter.lon)} />
          {sum.note && <Note tone="info" text={sum.note} />}
          <Card title={tx("overallAssessment")}>
            <Row label={tx("tsunamiMagnitudeMt")} value={sum.produces_tsunami ? sum.tsunami_magnitude.toFixed(2) : "—"} />
            <Row label={tx("nearfieldRunup")} value={sum.produces_tsunami ? `${sum.nearfield_runup_m.toFixed(2)} m` : "—"} />
            <Row label={tx("assumedOceanDepth")} value={`${meta.assumed_ocean_depth_m.toFixed(0)} m`} />
          </Card>
          {sum.produces_tsunami && (
            <Card title={tx("propagationProgress")}>
              <TimeStepSlider
                steps={result.features.map((f) => f.properties?.hours).filter((h): h is number => typeof h === "number")}
                value={stepValue} onChange={setStepValue} />
              {result.features.slice().sort((a, b) => (a.properties?.hours ?? 0) - (b.properties?.hours ?? 0)).map((f) => (
                <Row key={f.properties?.hours} label={`${f.properties?.hours} ${tx("hoursUnit")}`}
                  value={tx("radiusLabel", { r: (f.properties?.radius_km ?? 0).toFixed(0) })}
                  dim={stepValue != null && (f.properties?.hours ?? 0) > stepValue} />
              ))}
            </Card>
          )}
          <Card title={tx("runupWarningCard")}>
            {sum.runup_estimates.map((r) => {
              const level = tsunamiWarningLevel(r.runup_m);
              return (
                <div key={r.distance_km} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
                  <span style={{ color: "var(--text-3)" }}>{r.distance_km} km</span>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.runup_m.toFixed(2)} m</span>
                    <span style={{ fontSize: 9.5, fontWeight: 700, color: WARNING_COLOR[level] }}>
                      {tx(WARNING_LEVEL_I18N[level])}
                    </span>
                  </span>
                </div>
              );
            })}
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
          <Waves size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{tx("idleDisclaimer")}</span>
        </div>
      )}
    </div>
  );
}
