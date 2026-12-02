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
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { useLanguage } from "../../i18n/createI18n";
import { formatDecimal, formatNumber } from "../../i18n/format";
import {
  EVACUATION_PANEL_TEXT, CANDIDATE_SAFETY_KEY, CANDIDATE_SAFETY_NOTE_KEY,
  EVACUATION_CATEGORY_KEY, HAZARD_SEVERITY_KEY,
} from "../../i18n/catalogs/evacuationPanelUi";
import type { Language } from "../../i18n/types";
import { filterHazardFeatures, groupCandidatesBySafety, type CandidateSafety, type HazardKind } from "../../utils/evacuationHazard";
import { formatYield } from "../../utils/nuclearSim";
import { fmtDistance, fmtPeople } from "../../utils/simPanelFormat";
import { Card, DegradedNote, ExportButton, Note, Row, exportSimulationResult, segBtn } from "./simUi";

/**
 * 多语言：文案全部走 EVACUATION_PANEL_TEXT 三语目录。后端返回的原始字符串
 * （候选点/聚落名、safety_reason、deadline_note、advisory、disclaimer、
 * category_names）保留为数据不做中文匹配；已知枚举（目的地类别、危险等级、
 * 天气模式、安全分组、播放倍速）用 id→译名映射。时长/距离/人数/日期随语言
 * 走 Intl，模块顶层不放任何翻译调用。
 */

type Tx = (id: string, values?: Record<string, string | number>) => string;

/** 播放倍速（simulation 秒 / 真实秒）→ 目录键。 */
const SPEED_KEY: Record<number, string> = { 60: "speedSlow", 300: "speedMedium", 1200: "speedFast" };
const CATEGORY_ORDER = ["shelter", "plaza", "station", "airport", "highway"] as const;
/**
 * 一次疏散推演要串行向 OSRM 逐候选请求路由（每个上限 15 秒），再加上 Overpass
 * 取域内人口与候选目的地——路网覆盖较弱的地区实测会超过一分钟。客户端超时若比
 * 真实耗时还短，用户看到的是「服务不可达」，而服务端其实正常在算，这属于误导。
 */
const EVACUATION_TIMEOUT_MS = 150000;
interface HazardScenario { kind: HazardKind; label: string; origin: { lat: number; lon: number }; result: { features: GeoJSON.Feature[] }; }
const safetyColor = (safety: CandidateSafety | undefined) => safety === "unsafe" ? "var(--red)" : safety === "marginal" ? "var(--accent-hi)" : "var(--text-1)";

/** 候选行需要的最小本地化上下文——由面板按当前语言装配后传入。 */
interface RowL10n {
  tx: Tx;
  language: Language;
  durationText: (seconds: number) => string;
}

/**
 * 时间窗说明：危险已经作用在起点、与「这个灾种没有时间维度」必须分开说——
 * 前者快慢都无济于事，后者只是没有可比的截止时刻。
 */
function timeWindowText(
  tx: Tx, durationText: (seconds: number) => string,
  durationS: number, deadlineS: number | null,
  inTime: boolean | null | undefined, marginS: number | null | undefined,
  alreadyPresent?: boolean,
): { text: string; late: boolean } {
  if (alreadyPresent) return { text: tx("timeWindowAlreadyPresent"), late: false };
  if (deadlineS === null || inTime === null || inTime === undefined) return { text: tx("noTimeWindow"), late: false };
  const margin = marginS ?? durationS - deadlineS;
  const signedMargin = `${margin < 0 ? "-" : ""}${durationText(Math.abs(margin))}`;
  return {
    text: tx("timeWindowValue", {
      duration: durationText(durationS),
      window: durationText(deadlineS),
      margin: signedMargin,
    }) + (inTime ? "" : tx("tooLate")),
    late: inTime === false,
  };
}

/** 路线穿越的危险区：`null`（未知，没有真实路由几何）与空数组（未穿越）含义不同。 */
function routeCrossingText(
  tx: Tx, language: Language,
  crosses: { label: string }[] | null | undefined,
  totalCount?: number | null,
): string {
  if (crosses === null || crosses === undefined) return tx("routeCrossUnknown");
  if (crosses.length === 0) return tx("routeCrossNone");
  const separator = language === "ja" ? "、" : language === "en" ? ", " : "、";
  const labels = crosses.map((zone) => zone.label).join(separator);
  const more = totalCount != null && totalCount > crosses.length
    ? tx("routeCrossMore", { count: formatNumber(totalCount, language) })
    : "";
  return tx("routeCrossList", { zones: labels, more });
}

function CandidateRow({ c, elapsedS, deadlineS, hazardActive, alreadyPresent, l10n }: {
  c: EvacuationCandidate; elapsedS: number; deadlineS: number | null;
  hazardActive: boolean; alreadyPresent?: boolean; l10n: RowL10n;
}) {
  const { tx, language, durationText } = l10n;
  const arrived = c.duration_s > 0 && elapsedS >= c.duration_s;
  const inProgress = elapsedS > 0 && !arrived;
  const timing = timeWindowText(tx, durationText, c.duration_s, deadlineS, c.in_time, c.time_margin_s, alreadyPresent);
  const meta = [
    fmtDistance(c.distance_km, language),
    c.profile === "walking" ? tx("profileWalk") : tx("profileDrive"),
  ];
  if (!c.routed) meta.push(tx("straightLineEstimate"));
  if (inProgress) meta.push(tx("enRoute", { pct: formatNumber(Math.round((elapsedS / c.duration_s) * 100), language) }));
  return <div style={{ fontSize: 10.5, padding: "5px 0", borderBottom: "1px solid var(--border-2)" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span style={{ color: safetyColor(c.safety), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span><span style={{ fontFamily: "var(--font-mono)", color: arrived ? "var(--live)" : "var(--accent-hi)", flexShrink: 0 }}>{arrived ? tx("arrived") : durationText(c.duration_s)}</span></div>
    <div style={{ color: "var(--text-3)", fontSize: 9.5, marginTop: 1 }}>{meta.join(" · ")}</div>
    {hazardActive && <>{c.safety_reason && <div style={{ color: safetyColor(c.safety), fontSize: 9.5, marginTop: 2 }}>{c.safety_reason}</div>}{c.route_crosses !== undefined && <div style={{ color: "var(--text-3)", fontSize: 9.5, marginTop: 2 }}>{routeCrossingText(tx, language, c.route_crosses, c.route_crosses_count)}</div>}<div style={{ color: timing.late ? "var(--red)" : "var(--text-3)", fontSize: 9.5, marginTop: 2 }}>{timing.text}</div></>}
  </div>;
}

export default function EvacuationPanel() {
  const map = useMap();
  const tx = useCatalog(EVACUATION_PANEL_TEXT, "evacuationPanelUi");
  const language = useLanguage();
  const nInt = (v: number): string => formatNumber(v, language);
  const nDec = (v: number, digits: number): string => formatDecimal(v, language, digits);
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

  /** 时长随语言：单位与语序都进目录，数字走 Intl。 */
  const durationText = (seconds: number): string => {
    if (seconds < 60) return tx("durationLessThanMinute");
    const totalMinutes = Math.round(seconds / 60);
    if (totalMinutes < 60) return tx("durationMinutes", { n: nInt(totalMinutes) });
    return tx("durationHoursMinutes", { h: nInt(Math.floor(totalMinutes / 60)), m: nInt(totalMinutes % 60) });
  };
  /** 震级读数：固定 1 位小数（Mw 的写法）。 */
  const magText = (v: number | null | undefined): string => (v == null ? "—" : nDec(v, 1));

  const scenarios = useMemo(() => {
    const items: HazardScenario[] = [];
    if (nuclear) items.push({
      kind: "nuclear",
      label: tx("hazardNuclear", {
        yield: formatYield(nuclear.meta.yield_kt),
        burst: nuclear.meta.burst === "air" ? tx("burstAir") : tx("burstSurface"),
      }),
      origin: nuclear.meta.ground_zero, result: nuclear,
    });
    if (earthquake) items.push({
      kind: "earthquake", label: tx("hazardEarthquake", { mag: magText(earthquake.meta.magnitude) }),
      origin: earthquake.meta.epicenter, result: earthquake,
    });
    if (flood) items.push({
      kind: "flood", label: tx("hazardFlood", { rise: `${nDec(flood.meta.rise_m, 1)} m` }),
      origin: flood.meta.center, result: flood,
    });
    if (tsunami) items.push({
      kind: "tsunami", label: tx("hazardTsunami", { mag: magText(tsunami.meta.magnitude) }),
      origin: tsunami.meta.epicenter, result: tsunami,
    });
    if (wildfire) items.push({ kind: "wildfire", label: tx("hazardWildfire"), origin: wildfire.meta.ignition_point, result: wildfire });
    if (storm) items.push({
      kind: "storm", label: tx("hazardStorm", { category: storm.summary.category_label }),
      origin: storm.meta.center, result: storm,
    });
    if (asteroid) items.push({
      kind: "asteroid",
      label: tx("hazardAsteroid", {
        burst: asteroid.summary.burst === "air" ? tx("burstAir") : tx("groundImpact"),
        yield: formatYield(asteroid.summary.yield_kt),
      }),
      origin: asteroid.meta.impact_point, result: asteroid,
    });
    return items;
    // nDec / magText 都依赖 language，与 tx 同步更新
  }, [nuclear, earthquake, flood, tsunami, wildfire, storm, asteroid, tx, language]);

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
  const useMapCenter = () => { if (!map) { setError(tx("errorMapNotReady")); return; } const center = map.getCenter(); setGroundZero({ lat: center.lat, lon: center.lng }); };
  const run = async () => {
    if (!groundZero) { setError(tx("errorNoOrigin")); return; }
    const hazard = selectedHazard && { kind: selectedHazard.kind, label: selectedHazard.label, features: filterHazardFeatures(selectedHazard.kind, selectedHazard.result.features) };
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.post("/simulation/evacuation/simulate", { lat: groundZero.lat, lon: groundZero.lon, radius_km: params.radiusKm, search_radius_km: params.searchRadiusKm, at: useHistorical ? params.historicalDate : null, ...(hazard ? { hazard } : {}) }, { timeout: EVACUATION_TIMEOUT_MS });
      setResult(data);
      const durations: number[] = Object.values(data?.summary?.by_category ?? {}).flatMap((items: unknown) => (items as EvacuationCandidate[]).map((candidate) => candidate.duration_s));
      useEvacuationProgressStore.getState().reset(); useEvacuationProgressStore.getState().setMax(durations.length ? Math.max(...durations) : 0);
    } catch (err: any) {
      setResult(null);
      // 超时与「服务不可达」必须分开说：疏散推演本来就可能跑一两分钟
      const timedOut = err?.code === "ECONNABORTED" || (typeof err?.message === "string" && /timeout/i.test(err.message));
      setError(err?.response?.status === 400 ? tx("errorInvalidParams") : timedOut ? tx("errorTimeout") : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };
  const meta = result?.meta; const sum = result?.summary; const hazardSummary = sum?.hazard;
  const allCandidates = sum ? CATEGORY_ORDER.flatMap((category) => sum.by_category[category] ?? []) : [];
  const l10n: RowL10n = { tx, language, durationText };
  /** 目的地类别：已知 category id → 译名；未知回退后端 category_names 原文。 */
  const categoryLabel = (category: string): string => {
    const key = EVACUATION_CATEGORY_KEY[category];
    if (key) return tx(key);
    const names = meta?.category_names as Record<string, string> | undefined;
    return names?.[category] ?? category;
  };
  /** 危险等级：已知枚举 id → 译名；null 表示不在危险区。 */
  const severityName = (severity: string | null | undefined): string => {
    if (!severity) return tx("severityNone");
    const key = HAZARD_SEVERITY_KEY[severity];
    return key ? tx(key) : severity;
  };
  const weatherModeName = (mode: string): string =>
    mode === "archive" ? tx("weatherModeArchive") : mode === "default" ? tx("weatherModeDefault") : tx("weatherModeCurrent");
  const weatherText = (): string => tx("weatherValue", {
    mode: weatherModeName(sum!.weather.mode),
    temp: nDec(sum!.weather.temperature_c, 0),
    precip: nDec(sum!.weather.precipitation, 1),
  });
  return <div>
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><ShieldAlert size={12} strokeWidth={1.8} />{tx("hazardScenario")}</div>
    {scenarios.length === 0 ? <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>{tx("emptyScenarios")}</div> : <><div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>{scenarios.map((scenario) => <button key={scenario.kind} onClick={() => chooseHazard(scenario)} style={{ ...segBtn(hazardKind === scenario.kind), flex: "initial", padding: "5px 7px", fontSize: 9.5 }}>{scenario.label}</button>)}</div>{selectedHazard && <div style={{ borderLeft: "2px solid var(--accent)", paddingLeft: 6, fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.65 }}>{tx("hazardZoneNote", { count: nInt(filterHazardFeatures(selectedHazard.kind, selectedHazard.result.features).length) })}</div>}</>}
    <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 14 }}><Crosshair size={12} strokeWidth={1.8} />{tx("evacuationOrigin")}</div>
    <div style={{ display: "flex", gap: 1, marginBottom: 6 }}><button onClick={() => setPickMode(!pickMode)} style={segBtn(pickMode)}>{pickMode ? tx("pickingOnMap") : tx("pickOnMap")}</button><button onClick={useMapCenter} style={segBtn(false)}>{tx("useMapCenter")}</button></div>
    <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>{groundZero ? <Row label={tx("labelCoordinates")} value={`${groundZero.lat.toFixed(4)}°, ${groundZero.lon.toFixed(4)}°`} /> : <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>{tx("emptyGroundZero")}</div>}</div>
    <div className="section-label" style={{ marginTop: 14 }}>{tx("evacRadius")}</div><div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "4px 0 3px" }}><span>{tx("radiusLabel")}</span><span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{nDec(params.radiusKm, 1)} km</span></div><input type="range" min={0.5} max={15} step={0.5} value={params.radiusKm} aria-label={tx("evacRadius")} onChange={(event) => setParams({ radiusKm: Number(event.target.value) })} style={{ width: "100%", accentColor: "var(--accent)" }} />
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}><span>{tx("destinationSearchRadius")}</span><span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{nInt(params.searchRadiusKm)} km</span></div><input type="range" min={5} max={30} step={1} value={params.searchRadiusKm} aria-label={tx("destinationSearchRadius")} onChange={(event) => setParams({ searchRadiusKm: Number(event.target.value) })} style={{ width: "100%", accentColor: "var(--accent)" }} />
    <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={useHistorical} onChange={(event) => setUseHistorical(event.target.checked)} />{tx("useHistoricalWeather")}</div>{useHistorical && <input type="date" value={params.historicalDate ?? ""} aria-label={tx("useHistoricalWeather")} onChange={(event) => setParams({ historicalDate: event.target.value || null })} style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11, marginTop: 4, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />}
    <button onClick={run} disabled={loading || !groundZero} style={{ ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700, borderColor: groundZero ? "var(--accent)" : "var(--border-2)", color: groundZero ? "var(--accent-hi)" : "var(--text-3)", cursor: groundZero && !loading ? "pointer" : "not-allowed" }}>{loading ? tx("running") : tx("runSimulation")}</button>{error && <Note text={error} />}
    {result && meta && sum && <><ExportButton onClick={() => exportSimulationResult(result, tx("exportName"), meta.origin.lat, meta.origin.lon)} /><DegradedNote sources={meta.sources} />{hazardSummary && <Card title={tx("hazardCard")}><Row label={tx("hazardScenarioRow")} value={hazardSummary.label} /><Row label={tx("hazardZoneRow")} value={tx("hazardZoneValue", { count: nInt(hazardSummary.zone_count) })} /><Row label={tx("originSeverity")} value={severityName(hazardSummary.origin_in_hazard)} /><Row label={tx("originTimeWindow")} value={hazardSummary.hazard_already_present ? tx("hazardAlreadyPresent") : hazardSummary.deadline_s === null ? tx("noTimeWindow") : durationText(hazardSummary.deadline_s)} />{hazardSummary.deadline_note && <Note tone="warn" text={hazardSummary.deadline_note} />}<Note tone="info" text={hazardSummary.advisory} /></Card>}{selectedHazard && meta.sources.hazard === "unavailable" && <div style={{ marginTop: 12, padding: "8px 10px", border: "1px solid var(--red)", color: "var(--red)", fontSize: 11, lineHeight: 1.6, fontWeight: 700, display: "flex", gap: 6 }}><ShieldAlert size={17} strokeWidth={2} />{tx("hazardUnavailable")}</div>}<Card title={tx("overallAssessment")}><Row label={tx("populationInArea")} value={tx("populationValue", { n: fmtPeople(sum.population_estimate, language), estimated: sum.population_estimated ? tx("populationEstimatedTag") : "" })} /><Row label={tx("weatherStatus")} value={weatherText()} />{sum.best_overall && <Row label={hazardSummary ? tx("bestOverallHazard") : tx("bestOverallFastest")} value={tx("bestOverallValue", { name: sum.best_overall.name, duration: durationText(sum.best_overall.duration_s) })} />}</Card>
      {maxElapsedS > 0 && <Card title={tx("evacProgressCard")}><div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}><button onClick={() => (playing ? useEvacuationProgressStore.getState().pause() : useEvacuationProgressStore.getState().play())} style={{ ...segBtn(false), minWidth: 32, flexShrink: 0 }}>{playing ? tx("pause") : tx("play")}</button><div style={{ display: "flex", gap: 3, flexShrink: 0 }}>{SPEED_OPTIONS.map((value) => <button key={value} onClick={() => useEvacuationProgressStore.getState().setSpeed(value)} style={{ ...segBtn(speed === value), padding: "5px 6px", fontSize: 9 }}>{SPEED_KEY[value] ? tx(SPEED_KEY[value]) : String(value)}</button>)}</div></div><input type="range" min={0} max={maxElapsedS} step={1} value={elapsedS} aria-label={tx("evacProgressCard")} onChange={(event) => useEvacuationProgressStore.getState().seek(Number(event.target.value))} style={{ width: "100%", accentColor: "var(--accent)" }} /><div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: "var(--text-3)", marginTop: 2 }}><span>{tx("progressStart")}</span><span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{tx("progressElapsed", { duration: durationText(elapsedS) })}</span><span>{tx("progressAllArrived", { duration: durationText(maxElapsedS) })}</span></div></Card>}
      {hazardSummary ? groupCandidatesBySafety(allCandidates).map((group) => <Card key={group.safety} title={CANDIDATE_SAFETY_KEY[group.safety] ? tx(CANDIDATE_SAFETY_KEY[group.safety]) : group.safety}><div style={{ color: safetyColor(group.safety), fontSize: 9.5, marginBottom: 3 }}>{CANDIDATE_SAFETY_NOTE_KEY[group.safety] ? tx(CANDIDATE_SAFETY_NOTE_KEY[group.safety]) : ""}</div>{group.candidates.map((candidate, index) => <CandidateRow key={`${group.safety}-${candidate.category}-${index}`} c={candidate} elapsedS={elapsedS} deadlineS={hazardSummary.deadline_s} hazardActive alreadyPresent={hazardSummary.hazard_already_present} l10n={l10n} />)}</Card>) : CATEGORY_ORDER.map((category) => { const items = sum.by_category[category] ?? []; return items.length ? <Card key={category} title={categoryLabel(category)}>{items.map((candidate, index) => <CandidateRow key={`${category}-${index}`} c={candidate} elapsedS={elapsedS} deadlineS={null} hazardActive={false} l10n={l10n} />)}</Card> : null; })}{allCandidates.length === 0 && <Note text={tx("emptyDestinations")} tone="info" />}<div style={{ fontSize: 9, lineHeight: 1.7, color: "var(--text-3)", marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)", display: "flex", gap: 6 }}><TriangleAlert size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} /><span>{meta.disclaimer}</span></div></>}
    {!result && <div style={{ fontSize: 9.5, lineHeight: 1.7, color: "var(--text-3)", marginTop: 16, paddingTop: 10, borderTop: "1px solid var(--border-2)", display: "flex", gap: 6 }}><LifeBuoy size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} /><span>{tx("idleDisclaimer")}</span></div>}
  </div>;
}
