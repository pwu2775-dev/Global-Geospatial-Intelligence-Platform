/**
 * 小行星撞击推演控制面板：选取撞击点与天体参数（直径/速度/密度/进入角/来向
 * 方位角/是否海洋）→ 调用 /simulation/asteroid/simulate → 展示动能当量、
 * 空爆判定、成坑/喷出物/海啸/地震震级、冲击波环伤亡估算与基础设施毁伤。
 *
 * 与其它推演联动：可一键移交人员疏散推演与供水供电异常推演（灾害来源
 * source_kind="asteroid"，供给侧假设切换为撞击损毁比例区间）。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Orbit, PlugZap, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import {
  useAsteroidStore, DENSITY_PRESETS,
  type AsteroidCatalogItem,
} from "../../store/asteroidStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { formatDistance, formatPeople, formatYield } from "../../utils/nuclearSim";
import { Card, DegradedNote, ExportButton, ListRow, Note, Row, exportSimulationResult, segBtn } from "./simUi";

export default function AsteroidPanel() {
  const map = useMap();
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useAsteroidStore();
  const [catalog, setCatalog] = useState<AsteroidCatalogItem[]>([]);

  useEffect(() => {
    if (catalog.length) return;
    apiClient.get("/simulation/asteroid/catalog", { timeout: 20000 })
      .then((r) => setCatalog(r.data.catalog ?? []))
      .catch(() => { /* 目录拉不下来不影响手动参数推演 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useMapCenter = () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const applyCatalog = (id: string) => {
    const item = catalog.find((c) => c.id === id);
    if (!item) return;
    setParams({
      diameterM: item.diameter_m, velocityKmS: item.velocity_km_s,
      densityKgM3: item.density_kg_m3, angleDeg: item.angle_deg,
    });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取撞击点位置"); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/asteroid/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon,
          diameter_m: params.diameterM, velocity_km_s: params.velocityKmS,
          density_kg_m3: params.densityKgM3, angle_deg: params.angleDeg,
          approach_azimuth_deg: params.approachAzimuthDeg,
          ocean_impact: params.oceanImpact,
        },
        timeout: 240000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400 ? "参数不合法：请检查天体参数。" : "推演服务暂不可达，请稍后重试。");
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("asteroid");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.impact_point);
    useSimulationStore.getState().setActiveSim("evacuation");
  };

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />撞击点位置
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
            尚未选取撞击点。历史撞击/空爆事件只提供物理参数量级，落点由你指定。
          </div>
        )}
      </div>

      {catalog.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: 14 }}>历史事件参考</div>
          <select value="" onChange={(e) => applyCatalog(e.target.value)}
            style={{ width: "100%", marginTop: 6, padding: "5px 6px", fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)" }}>
            <option value="">选择历史撞击/空爆事件…</option>
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>{c.name}（Ø{c.diameter_m >= 1000 ? `${c.diameter_m / 1000} km` : `${c.diameter_m} m`}）</option>
            ))}
          </select>
        </>
      )}

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Orbit size={12} strokeWidth={1.8} />天体参数
      </div>
      <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
        {DENSITY_PRESETS.map((p) => (
          <button key={p.id} title={p.note}
            onClick={() => setParams({ densityKgM3: p.density_kg_m3 })}
            style={segBtn(Math.abs(params.densityKgM3 - p.density_kg_m3) < 1)}>
            {p.name}
          </button>
        ))}
      </div>

      {([
        ["直径", "diameterM", 1, 2000, 1, (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${v} m`)],
        ["进入速度", "velocityKmS", 11, 72, 0.5, (v: number) => `${v} km/s`],
        ["进入角（90=垂直）", "angleDeg", 15, 90, 1, (v: number) => `${v}°`],
        ["来向方位角（0=正北飞来）", "approachAzimuthDeg", 0, 359, 1, (v: number) => `${v}°`],
      ] as const).map(([label, key, min, max, step, fmt]) => (
        <div key={key}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{label}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{fmt(params[key] as number)}</span>
          </div>
          <input type="range" min={min} max={max} step={step} value={params[key] as number}
            onChange={(e) => setParams({ [key]: Number(e.target.value) } as any)}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </div>
      ))}
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, color: "var(--text-2)", marginTop: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={params.oceanImpact} onChange={(e) => setParams({ oceanImpact: e.target.checked })} />
        海洋撞击（计算撞击海啸环；是否海洋由你判断，后端不做海岸线检测）
      </label>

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
          <button onClick={() => openUtilityFrom("asteroid", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />以此灾害推演断电断水影响
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, "小行星撞击推演", meta.impact_point.lat, meta.impact_point.lon)} />

          <Card title="总体评估">
            <Row label="当量" value={formatYield(sum.yield_kt)} />
            <Row label="质量" value={sum.mass_kg >= 1e9 ? `${(sum.mass_kg / 1e9).toFixed(2)} ×10⁹ kg` : `${(sum.mass_kg / 1e6).toFixed(2)} ×10⁶ kg`} />
            <Row label="爆型" value={sum.burst === "air"
              ? `空爆（高度约 ${formatDistance((sum.burst_height_m ?? 0) / 1000)}）`
              : "触地撞击（成坑）"} />
            <Row label="撞击地震震级" value={`Mw ${sum.seismic_mw}`} />
            <Row label="尘柱顶高（估算）" value={`${formatDistance(sum.cloud.cloud_top_m / 1000)} · 云底 ${formatDistance(sum.cloud.cloud_base_m / 1000)}`}
              dim={sum.cloud.estimated} />
            {sum.crater && (
              <Row label="终坑直径 / 深度" value={`${formatDistance(sum.crater.diameter_km)} / ${Math.round(sum.crater.depth_m)} m`} />
            )}
          </Card>

          <Card title="人员伤亡估算">
            <Row label="暴露人口" value={formatPeople(sum.casualties.exposed_population)} />
            <Row label="死亡（量级）" value={formatPeople(sum.casualties.fatalities)} />
            <Row label="受伤（量级）" value={formatPeople(sum.casualties.injuries)} />
            <Note tone="info" text="按冲击波环带与聚落人口圆盘交叠分摊（OTA 伤亡率表），热辐射/海啸伤亡未叠加计入。" />
          </Card>

          <Card title="基础设施毁伤">
            {Object.entries(sum.infrastructure_outage).map(([key, v]) => (
              <ListRow key={key} left={{ power: "电力", water: "供水", telecom: "通信" }[key] ?? key}
                right={v.status}
                sub={v.total_count > 0 ? ` · 严重毁损 ${v.destroyed_count}/${v.total_count}` : ""} />
            ))}
          </Card>

          <Card title="尘羽与航空影响">
            {sum.dust_plume.enabled ? (
              <>
                <Row label="尘羽下风向" value={`${Math.round(sum.dust_plume.downwind_bearing_deg ?? 0)}° · 风速 ${sum.dust_plume.wind_speed_kmh ?? "—"} km/h`} />
                {sum.dust_plume.contours.map((c) => (
                  <ListRow key={c.concentration_mg_m3}
                    left={`≥${c.concentration_mg_m3} mg/m³`}
                    right={`顺风 ${formatDistance(c.length_km)}`}
                    sub={` · 宽 ${formatDistance(c.width_km / 2)}`} />
                ))}
                <Note tone="info" text="浓度分级借火山灰航空阈值（4/2/0.2 mg/m³）：高浓度禁飞、中等空域关闭、低浓度进近受限。羽流几何为量级示意，非 VAAC 灰云预报。" />
              </>
            ) : (
              <Note tone="info" text="本次撞击未形成显著的区域性航空尘羽（空爆小当量或当量不足 100 kt）。" />
            )}
            <div style={{ marginTop: 6 }} />
            {sum.aviation.airports_total > 0 ? (
              sum.aviation.airports.slice(0, 12).map((a) => (
                <ListRow key={`${a.name}-${a.distance_km}`} left={a.name} sub={a.iata ? ` · ${a.iata}` : ""}
                  right={a.status} />
              ))
            ) : (
              <Row label="范围内机场" value="未检索到（或机场信源不可用）" dim />
            )}
            {sum.aviation.aircraft_total > 0 && (
              <>
                <Row label="范围内在空航空器（ADS-B 快照）" value={`${sum.aviation.aircraft_total} 架`} />
                {Object.entries(sum.aviation.aircraft_status_counts).map(([status, n]) => (
                  <ListRow key={status} left={status} right={`${n} 架`} />
                ))}
                {sum.aviation.aircraft.filter((a) => a.status !== "正常").slice(0, 10).map((a) => (
                  <ListRow key={a.icao24}
                    left={a.callsign || a.icao24}
                    sub={a.altitude_m != null ? ` · ${(a.altitude_m / 1000).toFixed(1)} km` : ""}
                    right={a.status.length > 14 ? a.status.slice(0, 14) + "…" : a.status} />
                ))}
              </>
            )}
          </Card>

          <Card title="船舶毁伤（AIS 快照）">
            {sum.marine.ships_total > 0 ? (
              <>
                <Row label={`评估范围 ${Math.round(sum.marine.radius_km)} km 内船舶`} value={`${sum.marine.ships_total} 艘`} />
                {Object.entries(sum.marine.ship_status_counts).map(([status, n]) => (
                  <ListRow key={status} left={status} right={`${n} 艘`} />
                ))}
                {sum.marine.ships.filter((s) => s.status !== "正常").slice(0, 12).map((s) => (
                  <ListRow key={s.mmsi}
                    left={s.name || `MMSI ${s.mmsi}`}
                    sub={s.type_name ? ` · ${s.type_name}` : ""}
                    right={s.status.length > 14 ? s.status.slice(0, 14) + "…" : s.status} />
                ))}
                <Note tone="info" text="船舶来自 AISStream 实时流（观测值非全量，近岸覆盖远好于远洋）；海啸波幅 0.5 m 起即构成威胁——浅水与港内还会进一步放大。状态为瞬间快照。" />
              </>
            ) : (
              <Note tone="info" text="评估范围内无 AIS 船舶（或 AIS 数据源不可用/未连接）。" />
            )}
          </Card>

          {sum.affected_places.length > 0 && (
            <Card title="受影响聚落">
              {sum.affected_places.slice(0, 20).map((p, i) => (
                <ListRow key={`${p.name}-${i}`} left={p.name}
                  sub={p.population_estimated ? " · 人口估算" : ""}
                  right={`${formatDistance(p.distance_km)} · ${formatPeople(p.population)}`} />
              ))}
            </Card>
          )}

          {sum.notes.map((n, i) => <Note key={i} text={n} />)}
          <DegradedNote sources={meta.sources} />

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
          <Orbit size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            动能换算 TNT 当量后套用核爆标度律（冲击波/热辐射），成坑按 Collins et al. (2005)
            标度律；非铁质且直径小于 150 m 判定为高空空爆（通古斯/车里雅宾斯克型）。
            兆吨级以上为超出适用范围的外推，仅量级示意。
          </span>
        </div>
      )}
    </div>
  );
}
