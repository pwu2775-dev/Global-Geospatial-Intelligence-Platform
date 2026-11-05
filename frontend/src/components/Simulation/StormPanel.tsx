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
import { Card, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function StormPanel() {
  const map = useMap();
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useStormStore();

  const useMapCenter = () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取台风中心位置"); return; }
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
      setError(err?.response?.status === 400 ? "参数不合法：请检查最大风速与最大风速半径。" : "推演服务暂不可达，请稍后重试。");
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
        <Crosshair size={12} strokeWidth={1.8} />台风中心位置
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
            尚未选取台风中心。本推演为纯计算，参数需手动指定（不接入实时活跃气旋）。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />台风参数
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>中心最大持续风速</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.maxWindKmh.toFixed(0)} km/h</span>
      </div>
      <input type="range" min={30} max={300} step={1} value={params.maxWindKmh}
        onChange={(e) => setParams({ maxWindKmh: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>最大风速半径</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.radiusOfMaxWindKm.toFixed(0)} km</span>
      </div>
      <input type="range" min={10} max={150} step={1} value={params.radiusOfMaxWindKm}
        onChange={(e) => setParams({ radiusOfMaxWindKm: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>移动方向（方位角，0=正北）</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.stormBearingDeg.toFixed(0)}°</span>
      </div>
      <input type="range" min={0} max={359} step={1} value={params.stormBearingDeg}
        onChange={(e) => setParams({ stormBearingDeg: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
        <span>移动速度</span>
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
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />以此灾害做疏散推演
          </button>
          <button onClick={() => openUtilityFrom("storm", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />以此灾害推演断电断水影响
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, "风暴影响推演", meta.center.lat, meta.center.lon)} />
          <Card title="总体评估">
            <Row label="Saffir-Simpson 等级" value={sum.category_label} />
            <Row label="风暴潮增水范围" value={`${sum.storm_surge_m.low.toFixed(1)} ~ ${sum.storm_surge_m.high.toFixed(1)} m`} />
            <Row label="降水估算" value={`${sum.precipitation_estimate_mm.toFixed(0)} mm`} />
          </Card>
          <Card title="风圈半径">
            {sum.wind_radii.map((r) => (
              <Row key={r.threshold} label={r.threshold} value={`${r.radius_km.toFixed(0)} km`} />
            ))}
            {params.forwardSpeedKmh > 0 && (
              <Note tone="info" text="实际风场因移动叠加在移动方向右前方象限更强，本图为对称圆近似。" />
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
          <span>
            基于简化风廓线（非完整 Holland 1980 参数化模型）与 NHC 公开 Saffir-Simpson
            分级/风暴潮典型量级的估算，非官方气象预警产品。
          </span>
        </div>
      )}
    </div>
  );
}
