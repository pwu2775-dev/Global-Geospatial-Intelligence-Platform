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
import { Card, ExportButton, Note, Row, exportSimulationResult, segBtn, TimeStepSlider } from "./simUi";

const WARNING_COLOR: Record<string, string> = {
  警报: "#ff3b30", 警戒: "#ff8c2b", 注意: "#ffd166", 无明显威胁: "#5fbf7a",
};

export default function TsunamiPanel() {
  const map = useMap();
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
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取震源位置"); return; }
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
      setError(err?.response?.status === 400 ? "参数不合法：请检查震级与坐标。" : "推演服务暂不可达，请稍后重试。");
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
        <Crosshair size={12} strokeWidth={1.8} />震源位置（海啸源）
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
            尚未选取震源。本推演为纯计算，无外部数据依赖。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>参数来源</div>
      <select
        value={params.tsunamiId ?? ""}
        onChange={(e) => setParams({ tsunamiId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">自定义参数</option>
        {catalog.map((t) => (
          <option key={t.id} value={t.id}>{t.name}（{t.year}）{t.magnitude ? ` M${t.magnitude}` : ""}</option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
          {selected.note}
          <div style={{ marginTop: 2 }}>资料来源：{selected.source}</div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>矩震级 Mw</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.magnitude.toFixed(1)}</span>
          </div>
          <input type="range" min={5} max={9.5} step={0.1} value={params.magnitude}
            onChange={(e) => setParams({ magnitude: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>震源深度</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.depthKm.toFixed(0)} km</span>
          </div>
          <input type="range" min={0} max={200} step={1} value={params.depthKm}
            onChange={(e) => setParams({ depthKm: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
          <div style={{ display: "flex", gap: 1, marginTop: 8 }}>
            <button onClick={() => setParams({ isUndersea: true })} style={segBtn(params.isUndersea)}>海底地震</button>
            <button onClick={() => setParams({ isUndersea: false })} style={segBtn(!params.isUndersea)}>内陆地震</button>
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
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />以此灾害做疏散推演
          </button>
          <button onClick={() => openUtilityFrom("tsunami", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />以此灾害推演断电断水影响
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, "海啸传播推演", meta.epicenter.lat, meta.epicenter.lon)} />
          {sum.note && <Note tone="info" text={sum.note} />}
          <Card title="总体评估">
            <Row label="海啸震级估算 Mt" value={sum.produces_tsunami ? sum.tsunami_magnitude.toFixed(2) : "—"} />
            <Row label="近场爬高" value={sum.produces_tsunami ? `${sum.nearfield_runup_m.toFixed(2)} m` : "—"} />
            <Row label="假设开阔大洋水深" value={`${meta.assumed_ocean_depth_m.toFixed(0)} m`} />
          </Card>
          {sum.produces_tsunami && (
            <Card title="传播进度">
              <TimeStepSlider
                steps={result.features.map((f) => f.properties?.hours).filter((h): h is number => typeof h === "number")}
                value={stepValue} onChange={setStepValue} />
              {result.features.slice().sort((a, b) => (a.properties?.hours ?? 0) - (b.properties?.hours ?? 0)).map((f) => (
                <Row key={f.properties?.hours} label={`${f.properties?.hours} 小时`}
                  value={`半径 ${(f.properties?.radius_km ?? 0).toFixed(0)} km`}
                  dim={stepValue != null && (f.properties?.hours ?? 0) > stepValue} />
              ))}
            </Card>
          )}
          <Card title="各距离爬高与预警等级">
            {sum.runup_estimates.map((r) => (
              <div key={r.distance_km} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
                <span style={{ color: "var(--text-3)" }}>{r.distance_km} km</span>
                <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.runup_m.toFixed(2)} m</span>
                  <span style={{ fontSize: 9.5, fontWeight: 700, color: WARNING_COLOR[r.warning_level] ?? "var(--text-2)" }}>
                    {r.warning_level}
                  </span>
                </span>
              </div>
            ))}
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
          <span>
            基于浅水波速公式与简化 Abe 型震级-海啸量级关系的量级估算，非官方海啸预警产品，
            仅覆盖地震型海啸。
          </span>
        </div>
      )}
    </div>
  );
}
