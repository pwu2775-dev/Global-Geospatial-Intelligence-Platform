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
import { Card, DegradedNote, ExportButton, ListRow, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function FloodPanel() {
  const map = useMap();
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
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取中心点位置"); return; }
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
        ? "高程数据获取失败，无法进行淹没分析（高程是本推演的核心输入，未伪造结果）。"
        : err?.response?.status === 400 ? "参数不合法：请检查水位抬升量与坐标。"
        : "推演服务暂不可达，请稍后重试。");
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
        <Crosshair size={12} strokeWidth={1.8} />中心点位置
      </div>
      <div style={{ display: "flex", gap: 1, marginBottom: 6 }}>
        <button onClick={() => setPickMode(!pickMode)} style={segBtn(pickMode)}>
          {pickMode ? "点击地图选取…" : "在地图上取点"}
        </button>
        <button onClick={useMapCenter} style={segBtn(false)}>用当前地图中心</button>
      </div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>
        {groundZero ? (
          <Row label="坐标" value={`${groundZero.lat.toFixed(4)}°, ${groundZero.lon.toFixed(4)}°`} />
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
            尚未选取中心点。取点后将以该点为中心采样一个高程网格用于静态阈值淹没建模。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>水位来源</div>
      <select
        value={params.scenarioId ?? ""}
        onChange={(e) => setParams({ scenarioId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">自定义水位抬升量</option>
        {scenarios.map((s) => (
          <option key={s.id} value={s.id}>{s.name}（+{s.rise_m}m）</option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>{selected.note}</div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>水位抬升量</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.riseM.toFixed(1)} m</span>
          </div>
          <input type="range" min={0.5} max={20} step={0.5} value={params.riseM}
            onChange={(e) => setParams({ riseM: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>网格覆盖半径</span>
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
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {loading && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 6 }}>
          需要采样 25×25 高程网格，可能需要十几秒到一分钟，请耐心等待。
        </div>
      )}
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />以此灾害做疏散推演
          </button>
          <button onClick={() => openUtilityFrom("flood", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />以此灾害推演断电断水影响
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, "洪水淹没推演", meta.center.lat, meta.center.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title="总体评估">
            <Row label="水位抬升量" value={`${meta.rise_m.toFixed(1)} m`} />
            <Row label="中心基准高程" value={`${meta.base_elevation_m.toFixed(0)} m`} />
            <Row label="淹没面积" value={`${sum.flooded_area_km2.toFixed(2)} km²`} />
            <Row label="受影响人口" value={`${formatPeople(sum.affected_population)} 人`} />
          </Card>
          {floodedPlaces.length > 0 && (
            <Card title={`淹没范围内聚落（${floodedPlaces.length}）`}>
              {floodedPlaces.slice(0, 25).map((p, i) => (
                <ListRow key={`${p.name}-${i}`} left={p.name} right={`${p.depth_category} · ${formatPeople(p.population)}人`} />
              ))}
            </Card>
          )}
          {floodedFacilities.length > 0 && (
            <Card title={`淹没范围内设施（${floodedFacilities.length}）`}>
              {floodedFacilities.slice(0, 25).map((f, i) => (
                <ListRow key={`${f.name}-${i}`}
                  left={<><span style={{ color: "var(--text-3)", marginRight: 5 }}>{f.category}</span>{f.name}</>}
                  right={f.depth_category} />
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
          <span>
            基于批量高程网格的静态阈值（bathtub）淹没模型：以中心点高程为基准，
            水位抬升后用连通域淹没（被地形阻隔的低洼区不计入），量级参考用。
          </span>
        </div>
      )}
    </div>
  );
}
