/** 人员疏散推演：可将当前屏幕上的灾害几何作为危险场回传。 */

import { useEffect, useMemo, useState } from "react";
import { Crosshair, LifeBuoy, ShieldAlert, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useEvacuationStore, type EvacuationCandidate } from "../../store/evacuationStore";
import { useEvacuationProgressStore, SPEED_OPTIONS } from "../../store/evacuationProgressStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useEarthquakeStore } from "../../store/earthquakeStore";
import { useFloodStore } from "../../store/floodStore";
import { useTsunamiStore } from "../../store/tsunamiStore";
import { useWildfireStore } from "../../store/wildfireStore";
import { useStormStore } from "../../store/stormStore";
import { useAsteroidStore } from "../../store/asteroidStore";
import { formatDuration } from "../../utils/evacuationFormat";
import { evacuationErrorMessage, filterHazardFeatures, formatSeverity, formatRouteCrossing, formatTimeWindow, groupCandidatesBySafety, type CandidateSafety, type HazardKind } from "../../utils/evacuationHazard";
import { formatDistance, formatPeople } from "../../utils/nuclearSim";
import { Card, DegradedNote, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

const SPEED_LABEL: Record<number, string> = { 60: "1 分钟/秒", 300: "5 分钟/秒", 1200: "20 分钟/秒" };
const CATEGORY_ORDER = ["shelter", "plaza", "station", "airport", "highway"] as const;
/**
 * 一次疏散推演要串行向 OSRM 逐候选请求路由（每个上限 15 秒），再加上 Overpass
 * 取域内人口与候选目的地——路网覆盖较弱的地区实测会超过一分钟。客户端超时若比
 * 真实耗时还短，用户看到的是「服务不可达」，而服务端其实正常在算，这属于误导。
 */
const EVACUATION_TIMEOUT_MS = 150000;
interface HazardScenario { kind: HazardKind; label: string; origin: { lat: number; lon: number }; result: { features: GeoJSON.Feature[] }; }
const SAFETY_LABEL: Record<CandidateSafety, string> = { safe: "安全候选", marginal: "边缘候选", unsafe: "不安全候选" };
const safetyColor = (safety: CandidateSafety | undefined) => safety === "unsafe" ? "var(--red)" : safety === "marginal" ? "var(--accent-hi)" : "var(--text-1)";

function CandidateRow({ c, elapsedS, deadlineS, hazardActive, alreadyPresent }: { c: EvacuationCandidate; elapsedS: number; deadlineS: number | null; hazardActive: boolean; alreadyPresent?: boolean }) {
  const arrived = c.duration_s > 0 && elapsedS >= c.duration_s;
  const inProgress = elapsedS > 0 && !arrived;
  const timing = formatTimeWindow(c.duration_s, deadlineS, c.in_time, c.time_margin_s, alreadyPresent);
  return <div style={{ fontSize: 10.5, padding: "5px 0", borderBottom: "1px solid var(--border-2)" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span style={{ color: safetyColor(c.safety), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span><span style={{ fontFamily: "var(--font-mono)", color: arrived ? "var(--live)" : "var(--accent-hi)", flexShrink: 0 }}>{arrived ? "已到达" : formatDuration(c.duration_s)}</span></div>
    <div style={{ color: "var(--text-3)", fontSize: 9.5, marginTop: 1 }}>{formatDistance(c.distance_km)} · {c.profile === "walking" ? "步行" : "驾车"}{!c.routed && " · 直线估计（路网数据暂不可达）"}{inProgress && ` · 疏散中（${Math.round((elapsedS / c.duration_s) * 100)}%）`}</div>
    {hazardActive && <>{c.safety_reason && <div style={{ color: safetyColor(c.safety), fontSize: 9.5, marginTop: 2 }}>{c.safety_reason}</div>}{c.route_crosses !== undefined && <div style={{ color: "var(--text-3)", fontSize: 9.5, marginTop: 2 }}>{formatRouteCrossing(c.route_crosses, c.route_crosses_count)}</div>}<div style={{ color: timing.late ? "var(--red)" : "var(--text-3)", fontSize: 9.5, marginTop: 2 }}>{timing.text}</div></>}
  </div>;
}

export default function EvacuationPanel() {
  const map = useMap();
  const { groundZero, setGroundZero, pickMode, setPickMode, params, setParams, result, setResult, loading, setLoading, error, setError, hazardKind, setHazardKind, hazardSourceResult, setHazardSourceResult } = useEvacuationStore();
  const nuclear = useSimulationStore((s) => s.result);
  const earthquake = useEarthquakeStore((s) => s.result);
  const flood = useFloodStore((s) => s.result);
  const tsunami = useTsunamiStore((s) => s.result);
  const wildfire = useWildfireStore((s) => s.result);
  const storm = useStormStore((s) => s.result);
  const asteroid = useAsteroidStore((s) => s.result);
  const [useHistorical, setUseHistorical] = useState(false);
  const elapsedS = useEvacuationProgressStore((s) => s.elapsedS);
  const maxElapsedS = useEvacuationProgressStore((s) => s.maxElapsedS);
  const playing = useEvacuationProgressStore((s) => s.playing);
  const speed = useEvacuationProgressStore((s) => s.speed);
  const scenarios = useMemo(() => {
    const items: HazardScenario[] = [];
    if (nuclear) items.push({ kind: "nuclear", label: `核打击推演 · ${nuclear.meta.yield_kt} kt ${nuclear.meta.burst === "air" ? "空爆" : "地爆"}`, origin: nuclear.meta.ground_zero, result: nuclear });
    if (earthquake) items.push({ kind: "earthquake", label: `地震烈度推演 · M${earthquake.meta.magnitude}`, origin: earthquake.meta.epicenter, result: earthquake });
    if (flood) items.push({ kind: "flood", label: `洪水淹没推演 · 水位抬升 ${flood.meta.rise_m.toFixed(1)} m`, origin: flood.meta.center, result: flood });
    if (tsunami) items.push({ kind: "tsunami", label: `海啸传播推演 · M${tsunami.meta.magnitude ?? "—"}`, origin: tsunami.meta.epicenter, result: tsunami });
    if (wildfire) items.push({ kind: "wildfire", label: "野火蔓延推演", origin: wildfire.meta.ignition_point, result: wildfire });
    if (storm) items.push({ kind: "storm", label: `风暴影响推演 · ${storm.summary.category_label}`, origin: storm.meta.center, result: storm });
    if (asteroid) items.push({
      kind: "asteroid",
      label: `小行星撞击推演 · ${asteroid.summary.burst === "air" ? "空爆" : "触地"} ${asteroid.summary.yield_mt >= 1 ? `${asteroid.summary.yield_mt.toFixed(1)} Mt` : `${asteroid.summary.yield_kt.toFixed(0)} kt`}`,
      origin: asteroid.meta.impact_point, result: asteroid,
    });
    return items;
  }, [nuclear, earthquake, flood, tsunami, wildfire, storm, asteroid]);
  const selectedHazard = scenarios.find((scenario) => scenario.kind === hazardKind) ?? null;
  useEffect(() => {
    if (!hazardKind) return;
    if (!selectedHazard) { setHazardKind(null); useEvacuationProgressStore.getState().reset(); return; }
    if (hazardSourceResult && hazardSourceResult !== selectedHazard.result) { setResult(null); useEvacuationProgressStore.getState().reset(); }
    if (hazardSourceResult !== selectedHazard.result) setHazardSourceResult(selectedHazard.result);
  }, [hazardKind, selectedHazard, hazardSourceResult, setHazardKind, setHazardSourceResult, setResult]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0; let last = performance.now();
    const loop = (now: number) => { useEvacuationProgressStore.getState().tick((now - last) / 1000); last = now; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [playing]);
  const chooseHazard = (scenario: HazardScenario) => { setHazardKind(scenario.kind); setHazardSourceResult(scenario.result); setGroundZero(scenario.origin); useEvacuationProgressStore.getState().reset(); };
  const useMapCenter = () => { if (!map) { setError("地图尚未就绪"); return; } const center = map.getCenter(); setGroundZero({ lat: center.lat, lon: center.lng }); };
  const run = async () => {
    if (!groundZero) { setError("请先选取疏散起点"); return; }
    const hazard = selectedHazard && { kind: selectedHazard.kind, label: selectedHazard.label, features: filterHazardFeatures(selectedHazard.kind, selectedHazard.result.features) };
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.post("/simulation/evacuation/simulate", { lat: groundZero.lat, lon: groundZero.lon, radius_km: params.radiusKm, search_radius_km: params.searchRadiusKm, at: useHistorical ? params.historicalDate : null, ...(hazard ? { hazard } : {}) }, { timeout: EVACUATION_TIMEOUT_MS });
      setResult(data);
      const durations: number[] = Object.values(data?.summary?.by_category ?? {}).flatMap((items: unknown) => (items as EvacuationCandidate[]).map((candidate) => candidate.duration_s));
      useEvacuationProgressStore.getState().reset(); useEvacuationProgressStore.getState().setMax(durations.length ? Math.max(...durations) : 0);
    } catch (err: any) { setResult(null); setError(evacuationErrorMessage(err)); } finally { setLoading(false); }
  };
  const meta = result?.meta; const sum = result?.summary; const hazardSummary = sum?.hazard;
  const allCandidates = sum ? CATEGORY_ORDER.flatMap((category) => sum.by_category[category] ?? []) : [];
  return <div>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><ShieldAlert size={12} strokeWidth={1.8} />灾害情景</div>
    {scenarios.length === 0 ? <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>先完成任一灾害推演，才能按当前屏幕上的危险区评估疏散路线。</div> : <><div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>{scenarios.map((scenario) => <button key={scenario.kind} onClick={() => chooseHazard(scenario)} style={{ ...segBtn(hazardKind === scenario.kind), flex: "initial", padding: "5px 7px", fontSize: 9.5 }}>{scenario.label}</button>)}</div>{selectedHazard && <div style={{ borderLeft: "2px solid var(--accent)", paddingLeft: 6, fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.65 }}>危险区取自当前屏幕上的该推演结果，共 {filterHazardFeatures(selectedHazard.kind, selectedHazard.result.features).length} 个危险要素。起点已预填为作用点，仍可手动调整。</div>}</>}
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 14 }}><Crosshair size={12} strokeWidth={1.8} />疏散起点</div>
    <div style={{ display: "flex", gap: 1, marginBottom: 6 }}><button onClick={() => setPickMode(!pickMode)} style={segBtn(pickMode)}>{pickMode ? "点击地图选取…" : "在地图上取点"}</button><button onClick={useMapCenter} style={segBtn(false)}>用当前地图中心</button></div>
    <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>{groundZero ? <Row label="坐标" value={`${groundZero.lat.toFixed(4)}°, ${groundZero.lon.toFixed(4)}°`} /> : <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>尚未选取起点。取点后将按该处实时/历史气象与周边人口，估算疏散到各类目的地所需时间。</div>}</div>
    <div className="section-label" style={{ marginTop: 14 }}>待疏散区域半径</div><div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "4px 0 3px" }}><span>半径</span><span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.radiusKm.toFixed(1)} km</span></div><input type="range" min={0.5} max={15} step={0.5} value={params.radiusKm} onChange={(event) => setParams({ radiusKm: Number(event.target.value) })} style={{ width: "100%", accentColor: "var(--accent)" }} />
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}><span>目的地搜索半径</span><span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.searchRadiusKm.toFixed(0)} km</span></div><input type="range" min={5} max={30} step={1} value={params.searchRadiusKm} onChange={(event) => setParams({ searchRadiusKm: Number(event.target.value) })} style={{ width: "100%", accentColor: "var(--accent)" }} />
    <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={useHistorical} onChange={(event) => setUseHistorical(event.target.checked)} />使用历史气象（否则取实时）</div>{useHistorical && <input type="date" value={params.historicalDate ?? ""} onChange={(event) => setParams({ historicalDate: event.target.value || null })} style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11, marginTop: 4, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />}
    <button onClick={run} disabled={loading || !groundZero} style={{ ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700, borderColor: groundZero ? "var(--accent)" : "var(--border-2)", color: groundZero ? "var(--accent-hi)" : "var(--text-3)", cursor: groundZero && !loading ? "pointer" : "not-allowed" }}>{loading ? "正在推演…" : "运行推演"}</button>{error && <Note text={error} />}
    {result && meta && sum && <><ExportButton onClick={() => exportSimulationResult(result, "人员疏散推演", meta.origin.lat, meta.origin.lon)} /><DegradedNote sources={meta.sources} />{hazardSummary && <Card title="灾害条件"><Row label="情景" value={hazardSummary.label} /><Row label="危险区" value={`${hazardSummary.zone_count} 个（取自当前屏幕上的该推演结果）`} /><Row label="起点危险等级" value={formatSeverity(hazardSummary.origin_in_hazard)} /><Row label="起点时间窗" value={hazardSummary.hazard_already_present ? "危险已发生（无撤离时间窗）" : hazardSummary.deadline_s === null ? "无时间窗" : formatDuration(hazardSummary.deadline_s)} />{hazardSummary.deadline_note && <Note tone="warn" text={hazardSummary.deadline_note} />}<Note tone="info" text={hazardSummary.advisory} /></Card>}{selectedHazard && meta.sources.hazard === "unavailable" && <div style={{ marginTop: 12, padding: "8px 10px", border: "1px solid var(--red)", color: "var(--red)", fontSize: 11, lineHeight: 1.6, fontWeight: 700, display: "flex", gap: 6 }}><ShieldAlert size={17} strokeWidth={2} />本次未考虑灾害条件：当前推演结果没有可用的危险区几何。</div>}<Card title="总体评估"><Row label="域内人口" value={`${formatPeople(sum.population_estimate)} 人${sum.population_estimated ? "（估计）" : ""}`} /><Row label="气象状态" value={`${sum.weather.mode === "archive" ? "历史" : sum.weather.mode === "default" ? "缺省" : "实时"} · ${sum.weather.temperature_c.toFixed(0)}℃ · 降水 ${sum.weather.precipitation.toFixed(1)}mm`} />{sum.best_overall && <Row label={hazardSummary ? "综合优选目的地" : "综合最快目的地"} value={`${sum.best_overall.name}（${formatDuration(sum.best_overall.duration_s)}）`} />}</Card>
      {maxElapsedS > 0 && <Card title="疏散进度"><div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}><button onClick={() => (playing ? useEvacuationProgressStore.getState().pause() : useEvacuationProgressStore.getState().play())} style={{ ...segBtn(false), minWidth: 32, flexShrink: 0 }}>{playing ? "暂停" : "播放"}</button><div style={{ display: "flex", gap: 3, flexShrink: 0 }}>{SPEED_OPTIONS.map((value) => <button key={value} onClick={() => useEvacuationProgressStore.getState().setSpeed(value)} style={{ ...segBtn(speed === value), padding: "5px 6px", fontSize: 9 }}>{SPEED_LABEL[value]}</button>)}</div></div><input type="range" min={0} max={maxElapsedS} step={1} value={elapsedS} onChange={(event) => useEvacuationProgressStore.getState().seek(Number(event.target.value))} style={{ width: "100%", accentColor: "var(--accent)" }} /><div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: "var(--text-3)", marginTop: 2 }}><span>疏散开始</span><span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>已过 {formatDuration(elapsedS)}</span><span>全部到达（{formatDuration(maxElapsedS)}）</span></div></Card>}
      {hazardSummary ? groupCandidatesBySafety(allCandidates).map((group) => <Card key={group.safety} title={SAFETY_LABEL[group.safety]}><div style={{ color: safetyColor(group.safety), fontSize: 9.5, marginBottom: 3 }}>{group.safety === "unsafe" ? "仅供研判，目的地或路线存在明确危险。" : group.safety === "marginal" ? "存在边缘风险，请结合现场情况判断。" : "相对安全的候选，仍须核实现场路况。"}</div>{group.candidates.map((candidate, index) => <CandidateRow key={`${group.safety}-${candidate.category}-${index}`} c={candidate} elapsedS={elapsedS} deadlineS={hazardSummary.deadline_s} hazardActive alreadyPresent={hazardSummary.hazard_already_present} />)}</Card>) : CATEGORY_ORDER.map((category) => { const items = sum.by_category[category] ?? []; return items.length ? <Card key={category} title={meta.category_names[category] ?? category}>{items.map((candidate, index) => <CandidateRow key={`${category}-${index}`} c={candidate} elapsedS={elapsedS} deadlineS={null} hazardActive={false} />)}</Card> : null; })}{allCandidates.length === 0 && <Note text="搜索半径内未找到任何已知类别的疏散目的地，可尝试扩大搜索半径。" tone="info" />}<div style={{ fontSize: 9, lineHeight: 1.7, color: "var(--text-3)", marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)", display: "flex", gap: 6 }}><TriangleAlert size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} /><span>{meta.disclaimer}</span></div></>}
    {!result && <div style={{ fontSize: 9.5, lineHeight: 1.7, color: "var(--text-3)", marginTop: 16, paddingTop: 10, borderTop: "1px solid var(--border-2)", display: "flex", gap: 6 }}><LifeBuoy size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} /><span>基于道路网络路由（OSRM）与公开天气/人口数据的粗略估算，用于应急疏散预案研究与后果评估参考，不考虑人群拥堵与交通管制，不可作为官方应急响应的精确依据。</span></div>}
  </div>;
}
