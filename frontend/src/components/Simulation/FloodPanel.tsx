/**
 * 洪水淹没推演控制面板：选取中心点与水位抬升量（或情景预设）→
 * 调用 /simulation/flood/simulate → 展示淹没面积与受影响聚落/设施。
 */

import { useEffect, useState } from "react";
import { ArrowRight, CloudRain, Crosshair, PlugZap, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useFloodStore, type FloodScenario } from "../../store/floodStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { formatPeople } from "../../utils/nuclearSim";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { FLOOD_PANEL_TEXT, FLOOD_DEPTH_KEY } from "../../i18n/catalogs/floodPanelUi";
import { Card, DegradedNote, ExportButton, ListRow, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function FloodPanel() {
  const map = useMap();
  const tx = useCatalog(FLOOD_PANEL_TEXT, "floodPanelUi");
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useFloodStore();
  const [scenarios, setScenarios] = useState<FloodScenario[]>([]);

  useEffect(() => {
    if (scenarios.length) return;
    apiClient.get<{ scenarios: FloodScenario[] }>("/simulation/flood/scenarios")
      .then((r) => setScenarios(r.data.scenarios ?? []))
      .catch(() => { /* 静默：手输水位的路径不依赖情景库 */ });
  }, [scenarios.length]);

  const selected = scenarios.find((s) => s.id === params.scenarioId) ?? null;

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoCenter")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/flood/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon, radius_km: params.radiusKm,
          ...(selected ? { scenario_id: selected.id } : { rise_m: params.riseM }),
        },
        // 25×25 批量高程采样 + Overpass，密集城区可能较慢，参照核推演的教训留足余量
        timeout: 90000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 502
        ? tx("errorElevationUnavailable")
        : err?.response?.status === 400 ? tx("errorInvalidParams")
        : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("flood");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.center);
    useSimulationStore.getState().setActiveSim("evacuation");
  };
  const floodedPlaces = sum?.affected_places.filter((p) => p.flooded) ?? [];
  const floodedFacilities = sum?.affected_facilities.filter((f) => f.flooded) ?? [];

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />{tx("centerLocation")}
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

      <div className="section-label" style={{ marginTop: 14 }}>{tx("waterLevelSource")}</div>
      <select
        value={params.scenarioId ?? ""}
        onChange={(e) => setParams({ scenarioId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">{tx("customRise")}</option>
        {scenarios.map((s) => (
          <option key={s.id} value={s.id}>{s.name}（+{s.rise_m}m）</option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>{selected.note}</div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("riseLabel")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.riseM.toFixed(1)} m</span>
          </div>
          <input type="range" min={0.5} max={20} step={0.5} value={params.riseM}
            onChange={(e) => setParams({ riseM: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>{tx("gridRadiusLabel")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.radiusKm.toFixed(0)} km</span>
      </div>
      <input type="range" min={1} max={20} step={1} value={params.radiusKm}
        onChange={(e) => setParams({ radiusKm: Number(e.target.value) })}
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
      {loading && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 6 }}>
          {tx("loadingHint")}
        </div>
      )}
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />{tx("openEvacuation")}
          </button>
          <button onClick={() => openUtilityFrom("flood", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />{tx("openUtility")}
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportLabel"), meta.center.lat, meta.center.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title={tx("overallAssessment")}>
            <Row label={tx("waterRise")} value={`${meta.rise_m.toFixed(1)} m`} />
            <Row label={tx("baseElevation")} value={`${meta.base_elevation_m.toFixed(0)} m`} />
            <Row label={tx("floodedArea")} value={`${sum.flooded_area_km2.toFixed(2)} km²`} />
            <Row label={tx("affectedPopulation")} value={tx("peopleCount", { n: formatPeople(sum.affected_population) })} />
          </Card>
          {floodedPlaces.length > 0 && (
            <Card title={tx("floodedPlacesCard", { count: floodedPlaces.length })}>
              {floodedPlaces.slice(0, 25).map((p, i) => (
                <ListRow key={`${p.name}-${i}`} left={p.name} right={tx("depthPeopleValue", { depth: FLOOD_DEPTH_KEY[p.depth_category] ? tx(FLOOD_DEPTH_KEY[p.depth_category]) : p.depth_category, n: formatPeople(p.population) })} />
              ))}
            </Card>
          )}
          {floodedFacilities.length > 0 && (
            <Card title={tx("floodedFacilitiesCard", { count: floodedFacilities.length })}>
              {floodedFacilities.slice(0, 25).map((f, i) => (
                <ListRow key={`${f.name}-${i}`}
                  left={<><span style={{ color: "var(--text-3)", marginRight: 5 }}>{f.category}</span>{f.name}</>}
                  right={FLOOD_DEPTH_KEY[f.depth_category] ? tx(FLOOD_DEPTH_KEY[f.depth_category]) : f.depth_category} />
              ))}
            </Card>
          )}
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
          <CloudRain size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{tx("idleDisclaimer")}</span>
        </div>
      )}
    </div>
  );
}
