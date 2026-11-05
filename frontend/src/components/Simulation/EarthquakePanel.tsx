/**
 * 地震烈度推演控制面板：选取震中与震级/深度（或历史地震参考库）→
 * 调用 /simulation/earthquake/simulate → 展示等震圈、场地条件与伤亡量级估算。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Mountain, PlugZap, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useEarthquakeStore, type EarthquakeCatalogItem } from "../../store/earthquakeStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { formatDistance, formatPeople } from "../../utils/nuclearSim";
import { Card, DegradedNote, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function EarthquakePanel() {
  const map = useMap();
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

  const useMapCenter = () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取震中位置"); return; }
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
      setError(err?.response?.status === 400 ? "参数不合法：请检查震级与震中坐标。" : "推演服务暂不可达，请稍后重试。");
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
        <Crosshair size={12} strokeWidth={1.8} />震中位置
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
            尚未选取震中。取点后将拉取该位置的地面高程与周边聚落人口用于伤亡量级估算。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>震级来源</div>
      <select
        value={params.earthquakeId ?? ""}
        onChange={(e) => setParams({ earthquakeId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">自定义震级</option>
        {catalog.map((e) => (
          <option key={e.id} value={e.id}>{e.name}（{e.year}） M{e.magnitude}</option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
          震级 {selected.magnitude} · 深度 {selected.depth_km} km
          {selected.note ? ` · ${selected.note}` : ""}
          <div style={{ marginTop: 2 }}>资料来源：{selected.source}</div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>震级 Mw</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.magnitude.toFixed(1)}</span>
          </div>
          <input type="range" min={4} max={9.5} step={0.1} value={params.magnitude}
            onChange={(e) => setParams({ magnitude: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>震源深度</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.depthKm.toFixed(0)} km</span>
          </div>
          <input type="range" min={0} max={200} step={1} value={params.depthKm}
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
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />以此灾害做疏散推演
          </button>
          <button onClick={() => openUtilityFrom("earthquake", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />以此灾害推演断电断水影响
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, "地震烈度推演", meta.epicenter.lat, meta.epicenter.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title="总体评估">
            <Row label="震级 / 深度" value={`M${meta.magnitude} / ${meta.depth_km.toFixed(0)} km`} />
            <Row label="震中烈度" value={`${meta.epicenter_intensity} 度`} />
            {meta.elevation_m != null && <Row label="震中地面高程" value={`${meta.elevation_m.toFixed(0)} m`} />}
            <Row label="暴露人口" value={`${formatPeople(sum.casualties.exposed_population)} 人`} />
            <Row label="估计死亡" value={`${formatPeople(sum.casualties.fatalities)} 人`} />
            <Row label="估计受伤" value={`${formatPeople(sum.casualties.injuries)} 人`} />
          </Card>
          <Card title="等震圈（由内向外）">
            {sum.intensity_rings.slice().reverse().map((r) => (
              <Row key={r.level} label={`${r.level} 度（${r.label}）`}
                value={r.radius_km > 0 ? formatDistance(r.radius_km) : "未出现"} dim={r.radius_km === 0} />
            ))}
          </Card>
          <Card title="场地条件">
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
            基于中国 GB/T 17742 地震烈度表与震级-烈度经验关系的量级估算，非官方地震速报，
            仅用于后果评估与防灾研究。
          </span>
        </div>
      )}
    </div>
  );
}
