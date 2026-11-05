/**
 * 野火蔓延推演控制面板：选取起火点与含水率（或情景预设）→
 * 调用 /simulation/wildfire/simulate → 展示多时间步火场蔓延与沿途影响。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Flame, PlugZap, TriangleAlert, Wind } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useWildfireStore, type WildfireScenario } from "../../store/wildfireStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { bearingToCompass, formatDistance, formatPeople } from "../../utils/nuclearSim";
import { Card, DegradedNote, ExportButton, ListRow, Note, Row, exportSimulationResult, segBtn, TimeStepSlider } from "./simUi";

export default function WildfirePanel() {
  const map = useMap();
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
    stepValue, setStepValue,
  } = useWildfireStore();
  const [scenarios, setScenarios] = useState<WildfireScenario[]>([]);

  useEffect(() => {
    if (scenarios.length) return;
    apiClient.get<{ scenarios: WildfireScenario[] }>("/simulation/wildfire/scenarios")
      .then((r) => setScenarios(r.data.scenarios ?? []))
      .catch(() => { /* 静默 */ });
  }, [scenarios.length]);

  const selected = scenarios.find((s) => s.id === params.scenarioId) ?? null;

  const useMapCenter = () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取起火点位置"); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/wildfire/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon, hours: params.hours,
          ...(selected ? { scenario_id: selected.id } : { fuel_moisture_pct: params.fuelMoisturePct }),
          ...(params.useHistorical ? { at: params.historicalDate } : {}),
        },
        timeout: 60000,
      });
      setResult(data);
      const stepHours: number[] = (data?.summary?.steps ?? []).map((s: any) => s.hours);
      setStepValue(stepHours.length ? Math.max(...stepHours) : null);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400 ? "参数不合法：请检查含水率与时间步。" : "推演服务暂不可达，请稍后重试。");
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("wildfire");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.ignition_point);
    useSimulationStore.getState().setActiveSim("evacuation");
  };

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />起火点位置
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
            尚未选取起火点。取点后将拉取该位置的实时/历史风场，驱动椭圆形火场蔓延建模。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>可燃物含水率</div>
      <select
        value={params.scenarioId ?? ""}
        onChange={(e) => setParams({ scenarioId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">自定义含水率</option>
        {scenarios.map((s) => (
          <option key={s.id} value={s.id}>{s.name}（{s.fuel_moisture_pct}%）</option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>{selected.note}</div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>含水率</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.fuelMoisturePct.toFixed(0)}%</span>
          </div>
          <input type="range" min={0} max={40} step={1} value={params.fuelMoisturePct}
            onChange={(e) => setParams({ fuelMoisturePct: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </>
      )}

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />气象条件
      </div>
      <div style={{ display: "flex", gap: 1 }}>
        <button onClick={() => setParams({ useHistorical: false })} style={segBtn(!params.useHistorical)}>实时</button>
        <button onClick={() => setParams({ useHistorical: true })} style={segBtn(params.useHistorical)}>历史</button>
      </div>
      {params.useHistorical && (
        <input type="date" value={params.historicalDate} max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => setParams({ historicalDate: e.target.value })}
          style={{
            width: "100%", boxSizing: "border-box", padding: "5px 8px", fontSize: 11, marginTop: 5,
            background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
          }} />
      )}

      <button onClick={run} disabled={loading || !groundZero}
        style={{
          ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700,
          borderColor: groundZero ? "var(--accent)" : "var(--border-2)",
          color: groundZero ? "var(--accent-hi)" : "var(--text-3)",
          cursor: groundZero && !loading ? "pointer" : "not-allowed",
        }}>
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />以此灾害做疏散推演
          </button>
          <button onClick={() => openUtilityFrom("wildfire", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />以此灾害推演断电断水影响
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, "野火蔓延推演", meta.ignition_point.lat, meta.ignition_point.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title="蔓延进度">
            <TimeStepSlider steps={sum.steps.map((s) => s.hours)} value={stepValue} onChange={setStepValue} />
          </Card>
          <Card title="蔓延速率">
            <Row label="头火（顺风）" value={`${sum.spread_rates.head_mh.toFixed(0)} m/h`} />
            <Row label="侧翼火" value={`${sum.spread_rates.flank_mh.toFixed(0)} m/h`} />
            <Row label="尾火（逆风）" value={`${sum.spread_rates.backing_mh.toFixed(0)} m/h`} />
            <Row label="长宽比" value={sum.spread_rates.lb_ratio.toFixed(2)} />
            <Row label="下风向" value={`${bearingToCompass(meta.downwind_bearing)}（${meta.downwind_bearing.toFixed(0)}°）`} />
          </Card>
          <Card title="风速 / 观测时刻">
            <Row label="观测时刻" value={meta.weather.observed_at ?? "—"} dim={meta.sources.weather !== "ok"} />
            <Row label="风速 / 来向" value={`${meta.weather.wind_speed_kmh.toFixed(0)} km/h / ${bearingToCompass(meta.weather.wind_from_deg)}风`} />
            {meta.sources.weather !== "ok" && <Note text="气象信源不可达，以上为温带内陆缺省假设值，仅供参考。" />}
          </Card>
          <Card title="各时间步过火面积">
            {sum.steps.map((s) => (
              <Row key={s.hours} label={`${s.hours} 小时`} value={`${s.area_km2.toFixed(2)} km²`}
                dim={stepValue != null && s.hours > stepValue} />
            ))}
          </Card>
          {sum.affected_places.length > 0 && (
            <Card title={`火场范围内聚落（${sum.affected_places.length}）`}>
              {sum.affected_places.slice(0, 25).map((p, i) => (
                <ListRow key={`${p.name}-${i}`} left={p.name}
                  right={`${formatDistance(p.distance_km)} · ${formatPeople(p.population)}人`} />
              ))}
            </Card>
          )}
          {sum.affected_facilities.length > 0 && (
            <Card title={`火场范围内设施（${sum.affected_facilities.length}）`}>
              {sum.affected_facilities.slice(0, 25).map((f, i) => (
                <ListRow key={`${f.name}-${i}`}
                  left={<><span style={{ color: "var(--text-3)", marginRight: 5 }}>{f.category}</span>{f.name}</>}
                  right={formatDistance(f.distance_km)} />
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
          <Flame size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            基于 Alexander/Van Wagner 椭圆蔓延理论的量级估算：起火点是椭圆的焦点而非中心，
            风驱动头火/侧翼火/尾火分速率，结合实时/历史风场综合推演。
          </span>
        </div>
      )}
    </div>
  );
}
