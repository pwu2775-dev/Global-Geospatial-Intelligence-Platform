/**
 * 风暴影响推演控制面板：手动指定台风中心/最大风速/最大风速半径/移动方向与速度→
 * 调用 /simulation/storm/simulate → 展示风圈、Saffir-Simpson 等级、风暴潮/降水估算。
 *
 * 纯计算，无外部数据依赖，不接入实时活跃气旋（见 storm_effects.py 里的说明）。
 */

import { ArrowRight, Crosshair, PlugZap, TriangleAlert, Wind } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useStormStore } from "../../store/stormStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { STORM_PANEL_TEXT, WIND_THRESHOLD_KEY } from "../../i18n/catalogs/stormPanelUi";
import { Card, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function StormPanel() {
  const map = useMap();
  const tx = useCatalog(STORM_PANEL_TEXT, "stormPanelUi");
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useStormStore();

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoCenter")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/storm/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon,
          max_wind_kmh: params.maxWindKmh, radius_of_max_wind_km: params.radiusOfMaxWindKm,
          storm_bearing_deg: params.stormBearingDeg, forward_speed_kmh: params.forwardSpeedKmh,
        },
        timeout: 20000,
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
    useEvacuationStore.getState().setHazardKind("storm");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.center);
    useSimulationStore.getState().setActiveSim("evacuation");
  };

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />{tx("typhoonCenterLocation")}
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
            {tx("emptyCenter")}
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />{tx("typhoonParams")}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>{tx("maxWindLabel")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.maxWindKmh.toFixed(0)} km/h</span>
      </div>
      <input type="range" min={30} max={300} step={1} value={params.maxWindKmh}
        onChange={(e) => setParams({ maxWindKmh: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>{tx("rmwLabel")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.radiusOfMaxWindKm.toFixed(0)} km</span>
      </div>
      <input type="range" min={10} max={150} step={1} value={params.radiusOfMaxWindKm}
        onChange={(e) => setParams({ radiusOfMaxWindKm: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>{tx("bearingLabel")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.stormBearingDeg.toFixed(0)}°</span>
      </div>
      <input type="range" min={0} max={359} step={1} value={params.stormBearingDeg}
        onChange={(e) => setParams({ stormBearingDeg: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>{tx("speedLabel")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.forwardSpeedKmh.toFixed(0)} km/h</span>
      </div>
      <input type="range" min={0} max={60} step={1} value={params.forwardSpeedKmh}
        onChange={(e) => setParams({ forwardSpeedKmh: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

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
          <button onClick={() => openUtilityFrom("storm", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />{tx("openUtility")}
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportLabel"), meta.center.lat, meta.center.lon)} />
          <Card title={tx("overallAssessment")}>
            <Row label={tx("saffirSimpsonCategory")} value={sum.category_label} />
            <Row label={tx("stormSurgeRange")} value={`${sum.storm_surge_m.low.toFixed(1)} ~ ${sum.storm_surge_m.high.toFixed(1)} m`} />
            <Row label={tx("precipitationEstimate")} value={`${sum.precipitation_estimate_mm.toFixed(0)} mm`} />
          </Card>
          <Card title={tx("windRadiiCard")}>
            {sum.wind_radii.map((r) => (
              <Row key={r.threshold} label={WIND_THRESHOLD_KEY[r.threshold] ? tx(WIND_THRESHOLD_KEY[r.threshold]) : r.threshold} value={`${r.radius_km.toFixed(0)} km`} />
            ))}
            {params.forwardSpeedKmh > 0 && (
              <Note tone="info" text={tx("movingWindNote")} />
            )}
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
          <Wind size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{tx("idleDisclaimer")}</span>
        </div>
      )}
    </div>
  );
}
