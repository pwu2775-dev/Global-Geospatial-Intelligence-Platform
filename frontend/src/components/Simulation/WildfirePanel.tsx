/**
 * 野火蔓延推演控制面板：选取起火点与含水率（或情景预设）→
 * 调用 /simulation/wildfire/simulate → 展示多时间步火场蔓延与沿途影响。
 *
 * 多语言：文案全部走 WILDFIRE_PANEL_TEXT 三语目录；后端返回的原始字符串
 * （聚落/设施名、meta.disclaimer）保留为数据不做中文匹配，已知枚举
 * （燃料/含水率情景 id）用 id→译名映射；数字/日期/单位按语言走 Intl。
 * 时间步进度条在本文件里按当前语言渲染——simUi 的 TimeStepSlider 文案是
 * 中文口径（「时间进度」「小时」），直接复用会让英日界面漏出中文。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Flame, PlugZap, TriangleAlert, Wind } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useWildfireStore, type WildfireScenario } from "../../store/wildfireStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { openUtilityFrom } from "./UtilityPanel";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { useLanguage } from "../../i18n/createI18n";
import { formatDateTime, formatDecimal, formatNumber } from "../../i18n/format";
import { WILDFIRE_PANEL_TEXT, WILDFIRE_SCENARIO_NAME, WILDFIRE_SCENARIO_NOTE } from "../../i18n/catalogs/wildfirePanelUi";
import { fmtCompass, fmtDistance, fmtPeople } from "../../utils/simPanelFormat";
import { sortedUniqueSteps } from "../../utils/timeStepFilter";
import { Card, DegradedNote, ExportButton, ListRow, Note, Row, exportSimulationResult, segBtn } from "./simUi";

/**
 * 时间步进度条：只停在后端真实给出的时间点上（[1,3,6,12]），不编造中间值。
 * 文案（标题与单位）由调用方按当前语言传入。
 */
function StepSlider({ steps: rawSteps, value, onChange, unit, label, numFmt }: {
  steps: number[]; value: number | null; onChange: (v: number) => void;
  unit: string; label: string; numFmt: (v: number) => string;
}) {
  const steps = sortedUniqueSteps(rawSteps);
  if (steps.length <= 1) return null;
  const current = value ?? steps[steps.length - 1];
  const index = Math.max(0, steps.indexOf(current));
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
        <span>{label}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{numFmt(current)} {unit}</span>
      </div>
      <input type="range" min={0} max={steps.length - 1} step={1} value={index}
        aria-label={label}
        onChange={(e) => onChange(steps[Number(e.target.value)])}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>
        <span>{numFmt(steps[0])} {unit}</span>
        <span>{numFmt(steps[steps.length - 1])} {unit}</span>
      </div>
    </div>
  );
}

export default function WildfirePanel() {
  const map = useMap();
  const tx = useCatalog(WILDFIRE_PANEL_TEXT, "wildfirePanelUi");
  const language = useLanguage();
  // 数字/时刻随语言（en/ja 各自的分组与日期顺序由 Intl 决定）
  const nInt = (v: number): string => formatNumber(v, language);
  const nDec = (v: number, digits: number): string => formatDecimal(v, language, digits);
  const timeText = (iso: string | null): string => {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : formatDateTime(d, language, { dateStyle: "short", timeStyle: "short", hour12: false });
  };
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

  /** 情景名称/说明：已知 id → 三语；未知 id 原样保留（是数据不是界面文案）。 */
  const scenarioName = (s: WildfireScenario): string => {
    const tri = WILDFIRE_SCENARIO_NAME[s.id];
    return tri ? tri[language] || s.name : s.name;
  };
  const scenarioNote = (s: WildfireScenario): string => {
    const tri = WILDFIRE_SCENARIO_NOTE[s.id];
    return tri ? tri[language] || s.note : s.note;
  };

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoIgnition")); return; }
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
      setError(err?.response?.status === 400 ? tx("errorInvalidParams") : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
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
        <Crosshair size={12} strokeWidth={1.8} />{tx("ignitionPoint")}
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
            {tx("emptyGroundZero")}
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14 }}>{tx("fuelMoisture")}</div>
      <select
        value={params.scenarioId ?? ""}
        onChange={(e) => setParams({ scenarioId: e.target.value || null })}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">{tx("customMoisture")}</option>
        {scenarios.map((s) => (
          <option key={s.id} value={s.id}>
            {tx("scenarioOption", { name: scenarioName(s), pct: nInt(s.fuel_moisture_pct) })}
          </option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>{scenarioNote(selected)}</div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("moistureLabel")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{nInt(params.fuelMoisturePct)}%</span>
          </div>
          <input type="range" min={0} max={40} step={1} value={params.fuelMoisturePct}
            aria-label={tx("moistureLabel")}
            onChange={(e) => setParams({ fuelMoisturePct: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </>
      )}

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />{tx("weatherConditions")}
      </div>
      <div style={{ display: "flex", gap: 1 }}>
        <button onClick={() => setParams({ useHistorical: false })} style={segBtn(!params.useHistorical)}>{tx("realtime")}</button>
        <button onClick={() => setParams({ useHistorical: true })} style={segBtn(params.useHistorical)}>{tx("historical")}</button>
      </div>
      {params.useHistorical && (
        <input type="date" value={params.historicalDate} max={new Date().toISOString().slice(0, 10)}
          aria-label={tx("historical")}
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
        {loading ? tx("running") : tx("runSimulation")}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />{tx("openEvacuation")}
          </button>
          <button onClick={() => openUtilityFrom("wildfire", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />{tx("openUtility")}
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportName"), meta.ignition_point.lat, meta.ignition_point.lon)} />
          <DegradedNote sources={meta.sources} />
          <Card title={tx("spreadProgress")}>
            <StepSlider steps={sum.steps.map((s) => s.hours)} value={stepValue} onChange={setStepValue}
              unit={tx("hoursUnit")} label={tx("timeProgress")} numFmt={nInt} />
          </Card>
          <Card title={tx("spreadRate")}>
            <Row label={tx("headFire")} value={`${nInt(sum.spread_rates.head_mh)} m/h`} />
            <Row label={tx("flankFire")} value={`${nInt(sum.spread_rates.flank_mh)} m/h`} />
            <Row label={tx("backingFire")} value={`${nInt(sum.spread_rates.backing_mh)} m/h`} />
            <Row label={tx("lbRatio")} value={nDec(sum.spread_rates.lb_ratio, 2)} />
            <Row label={tx("downwind")} value={tx("compassValue", {
              dir: fmtCompass(meta.downwind_bearing, language),
              deg: nInt(meta.downwind_bearing),
            })} />
          </Card>
          <Card title={tx("windObserved")}>
            <Row label={tx("observedAt")} value={timeText(meta.weather.observed_at)} dim={meta.sources.weather !== "ok"} />
            <Row label={tx("windSpeedFrom")} value={`${nInt(meta.weather.wind_speed_kmh)} km/h / ${tx("windFrom", { dir: fmtCompass(meta.weather.wind_from_deg, language) })}`} />
            {meta.sources.weather !== "ok" && <Note text={tx("weatherUnavailableNote")} />}
          </Card>
          <Card title={tx("burnedArea")}>
            {sum.steps.map((s) => (
              <Row key={s.hours} label={tx("stepHours", { h: nInt(s.hours) })} value={`${nDec(s.area_km2, 2)} km²`}
                dim={stepValue != null && s.hours > stepValue} />
            ))}
          </Card>
          {sum.affected_places.length > 0 && (
            <Card title={tx("placesInPerimeter", { count: nInt(sum.affected_places.length) })}>
              {sum.affected_places.slice(0, 25).map((p, i) => (
                <ListRow key={`${p.name}-${i}`} left={p.name}
                  right={`${fmtDistance(p.distance_km, language)} · ${tx("peopleValue", { n: fmtPeople(p.population, language) })}`} />
              ))}
            </Card>
          )}
          {sum.affected_facilities.length > 0 && (
            <Card title={tx("facilitiesInPerimeter", { count: nInt(sum.affected_facilities.length) })}>
              {sum.affected_facilities.slice(0, 25).map((f, i) => (
                <ListRow key={`${f.name}-${i}`}
                  left={<><span style={{ color: "var(--text-3)", marginRight: 5 }}>{f.category}</span>{f.name}</>}
                  right={fmtDistance(f.distance_km, language)} />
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
            {tx("idleDisclaimer")}
          </span>
        </div>
      )}
    </div>
  );
}
