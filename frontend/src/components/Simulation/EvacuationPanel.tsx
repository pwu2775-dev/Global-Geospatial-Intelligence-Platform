/**
 * 人员疏散推演控制面板：选取疏散起点与搜索半径（可选历史气象日期）→
 * 调用 /simulation/evacuation/simulate → 展示域内人口估算、综合最优目的地、
 * 五类候选（人防/广场/车站/机场/对外高速）各自最近几处的耗时明细。
 */

import { useEffect, useState } from "react";
import { Crosshair, LifeBuoy, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useEvacuationStore, type EvacuationCandidate } from "../../store/evacuationStore";
import { useEvacuationProgressStore, SPEED_OPTIONS } from "../../store/evacuationProgressStore";
import { formatDuration } from "../../utils/evacuationFormat";
import { formatDistance, formatPeople } from "../../utils/nuclearSim";
import { Card, DegradedNote, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

const SPEED_LABEL: Record<number, string> = { 60: "1 分钟/秒", 300: "5 分钟/秒", 1200: "20 分钟/秒" };

const CATEGORY_ORDER = ["shelter", "plaza", "station", "airport", "highway"] as const;

function CandidateRow({ c, elapsedS }: { c: EvacuationCandidate; elapsedS: number }) {
  const arrived = c.duration_s > 0 && elapsedS >= c.duration_s;
  const inProgress = elapsedS > 0 && !arrived;
  return (
    <div style={{ fontSize: 10.5, padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {c.name}
        </span>
        <span style={{ fontFamily: "var(--font-mono)", color: arrived ? "#2fc47a" : "var(--accent-hi)", flexShrink: 0 }}>
          {arrived ? "已到达" : formatDuration(c.duration_s)}
        </span>
      </div>
      <div style={{ color: "var(--text-3)", fontSize: 9.5, marginTop: 1 }}>
        {formatDistance(c.distance_km)} · {c.profile === "walking" ? "步行" : "驾车"}
        {!c.routed && " · 直线估计（路网数据暂不可达）"}
        {inProgress && ` · 疏散中（${Math.round((elapsedS / c.duration_s) * 100)}%）`}
      </div>
    </div>
  );
}

export default function EvacuationPanel() {
  const map = useMap();
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useEvacuationStore();
  const [useHistorical, setUseHistorical] = useState(false);
  const elapsedS = useEvacuationProgressStore((s) => s.elapsedS);
  const maxElapsedS = useEvacuationProgressStore((s) => s.maxElapsedS);
  const playing = useEvacuationProgressStore((s) => s.playing);
  const speed = useEvacuationProgressStore((s) => s.speed);

  // 播放中按真实流逝时间推进——只在本面板挂载时跑，退出面板即暂停
  // （路线的"已走/未走"渲染在 EvacuationLayer 里，只读 elapsedS，不受影响）
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      useEvacuationProgressStore.getState().tick(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const useMapCenter = () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取疏散起点"); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/evacuation/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon,
          radius_km: params.radiusKm, search_radius_km: params.searchRadiusKm,
          ...(useHistorical && params.historicalDate ? { at: params.historicalDate } : {}),
        },
        timeout: 60000,
      });
      setResult(data);
      const durations: number[] = Object.values(data?.summary?.by_category ?? {})
        .flatMap((items: any) => (items as EvacuationCandidate[]).map((c) => c.duration_s));
      useEvacuationProgressStore.getState().reset();
      useEvacuationProgressStore.getState().setMax(durations.length ? Math.max(...durations) : 0);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400 ? "参数不合法：请检查坐标与半径。" : "推演服务暂不可达，请稍后重试。");
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />疏散起点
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
            尚未选取起点。取点后将按该处实时/历史气象与周边人口，估算疏散到各类
            目的地所需时间。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>待疏散区域半径</div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "4px 0 3px" }}>
        <span>半径</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.radiusKm.toFixed(1)} km</span>
      </div>
      <input type="range" min={0.5} max={15} step={0.5} value={params.radiusKm}
        onChange={(e) => setParams({ radiusKm: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>
        <span>目的地搜索半径</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.searchRadiusKm.toFixed(0)} km</span>
      </div>
      <input type="range" min={5} max={30} step={1} value={params.searchRadiusKm}
        onChange={(e) => setParams({ searchRadiusKm: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 6 }}>
        <input type="checkbox" checked={useHistorical} onChange={(e) => setUseHistorical(e.target.checked)} />
        使用历史气象（否则取实时）
      </div>
      {useHistorical && (
        <input type="date" value={params.historicalDate ?? ""}
          onChange={(e) => setParams({ historicalDate: e.target.value || null })}
          style={{
            width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11, marginTop: 4,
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
          <ExportButton onClick={() => exportSimulationResult(
            result, "人员疏散推演", meta.origin.lat, meta.origin.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title="总体评估">
            <Row label="域内人口"
              value={`${formatPeople(sum.population_estimate)} 人${sum.population_estimated ? "（估计）" : ""}`} />
            <Row label="气象状态"
              value={`${sum.weather.mode === "archive" ? "历史" : sum.weather.mode === "default" ? "缺省" : "实时"} · ${sum.weather.temperature_c.toFixed(0)}℃ · 降水 ${sum.weather.precipitation.toFixed(1)}mm`} />
            {sum.best_overall && (
              <Row label="综合最快目的地"
                value={`${sum.best_overall.name}（${formatDuration(sum.best_overall.duration_s)}）`} />
            )}
          </Card>

          {maxElapsedS > 0 && (
            <Card title="疏散进度">
              <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                <button
                  onClick={() => (playing ? useEvacuationProgressStore.getState().pause() : useEvacuationProgressStore.getState().play())}
                  style={{ ...segBtn(false), minWidth: 32, flexShrink: 0 }}>
                  {playing ? "❚❚" : "▶"}
                </button>
                <div style={{ display: "flex", gap: 3, flexShrink: 0 }}>
                  {SPEED_OPTIONS.map((s) => (
                    <button key={s} onClick={() => useEvacuationProgressStore.getState().setSpeed(s)}
                      style={{
                        ...segBtn(speed === s), padding: "5px 6px", fontSize: 9,
                      }}>
                      {SPEED_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>
              <input type="range" min={0} max={maxElapsedS} step={1} value={elapsedS}
                onChange={(e) => useEvacuationProgressStore.getState().seek(Number(e.target.value))}
                style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: "var(--text-3)", marginTop: 2 }}>
                <span>疏散开始</span>
                <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>
                  已过 {formatDuration(elapsedS)}
                </span>
                <span>全部到达（{formatDuration(maxElapsedS)}）</span>
              </div>
            </Card>
          )}

          {CATEGORY_ORDER.map((cat) => {
            const items = sum.by_category[cat] ?? [];
            if (!items.length) return null;
            return (
              <Card key={cat} title={meta.category_names[cat] ?? cat}>
                {items.map((c, i) => <CandidateRow key={`${cat}-${i}`} c={c} elapsedS={elapsedS} />)}
              </Card>
            );
          })}
          {CATEGORY_ORDER.every((cat) => !(sum.by_category[cat] ?? []).length) && (
            <Note text="搜索半径内未找到任何已知类别的疏散目的地，可尝试扩大搜索半径。" tone="info" />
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
          <LifeBuoy size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            基于道路网络路由（OSRM）与公开天气/人口数据的粗略估算，用于应急疏散预案
            研究与后果评估参考，不考虑人群拥堵与交通管制，不可作为官方应急响应的
            精确依据。
          </span>
        </div>
      )}
    </div>
  );
}
