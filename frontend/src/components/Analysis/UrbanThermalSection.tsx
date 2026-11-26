/**
 * 分析面板——城市热环境分析区块（设计见 docs/urban-thermal-analysis-design.md）。
 * 控制项 + 摘要读数；地图渲染在 MapView/UrbanThermalLayer，图表在 urbanThermal/Dashboard。
 * 性质：诊断降尺度估算，非实测地表温度——该标注常驻。
 */

import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { URBAN_THERMAL_SECTION_TEXT } from "../../i18n/catalogs/urbanThermalSectionUi";
import { useEffect, useMemo } from "react";
import { Thermometer } from "lucide-react";
import { useMap } from "../MapView/MapView";
import { useMapStore } from "../../store/mapStore";
import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { HOURS, type AreaKind, type ScenarioParams, type SourceKey } from "../../utils/urbanThermal/types";
import { bboxSizeKm, ringAreaKm2, validateAreaBBox } from "../../utils/urbanThermal/polygonMask";
import { cancelAreaDraw, finishPolygonDraft, undoDraftVertex } from "../../utils/urbanThermal/areaDraw";

const RADII = [5, 10, 15, 25];
const AREA_MODES: { key: AreaKind; label: string }[] = [
  { key: "circle", label: "圆形" }, { key: "rect", label: "矩形" }, { key: "polygon", label: "多边形" },
];

const SLIDERS: { key: keyof ScenarioParams; label: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { key: "green_delta", label: "绿化（硬化转植被）", min: -0.5, max: 0.5, step: 0.05, fmt: (v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%` },
  { key: "albedo_delta", label: "硬化地表反照率", min: -0.2, max: 0.2, step: 0.01, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}` },
  { key: "anthro_mult", label: "人为热倍数", min: 0, max: 2, step: 0.05, fmt: (v) => `×${v.toFixed(2)}` },
  { key: "wind_mult", label: "风速倍数", min: 0.25, max: 3, step: 0.05, fmt: (v) => `×${v.toFixed(2)}` },
  { key: "water_mult", label: "水面比例倍数", min: 0, max: 2, step: 0.05, fmt: (v) => `×${v.toFixed(2)}` },
  { key: "sst_delta", label: "海温偏移", min: -3, max: 3, step: 0.1, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} °C` },
];

const SOURCE_LABEL: Record<SourceKey, string> = {
  landcover: "土地利用", osm: "OSM 要素", weather: "气象", sst: "海温", dem: "地形", coast: "海岸线",
};

const box: React.CSSProperties = { border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" };
const btn = (active = false, disabled = false): React.CSSProperties => ({
  padding: "4px 8px", fontSize: 10, cursor: disabled ? "not-allowed" : "default", opacity: disabled ? 0.5 : 1,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim, var(--bg-2))" : "var(--bg-2)",
  color: active ? "var(--accent)" : "var(--text-2)",
});
const rowLabel: React.CSSProperties = { fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" };

function Hint({ text, tone = "warn" }: { text: string; tone?: "warn" | "error" }) {
  const c = tone === "error" ? "var(--danger, #ff5a5a)" : "var(--elevated)";
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: c, borderLeft: `2px solid ${c}`, paddingLeft: 6, marginTop: 6 }}>{text}</div>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "7px 6px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
    </div>
  );
}

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
const deg = (v: number) => `${v.toFixed(1)} °C`;
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

function isoDay(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function UrbanThermalSection() {
  const tx = usePanelCatalog(URBAN_THERMAL_SECTION_TEXT, "urbanThermalSectionUi");
  const map = useMap();
  const viewLng = useMapStore((s) => s.longitude);
  const viewLat = useMapStore((s) => s.latitude);

  const center = useUrbanThermalStore((s) => s.center);
  const radiusKm = useUrbanThermalStore((s) => s.radiusKm);
  const date = useUrbanThermalStore((s) => s.date);
  const status = useUrbanThermalStore((s) => s.status);
  const error = useUrbanThermalStore((s) => s.error);
  const inputs = useUrbanThermalStore((s) => s.inputs);
  const result = useUrbanThermalStore((s) => s.result);
  const scenario = useUrbanThermalStore((s) => s.scenario);
  const hour = useUrbanThermalStore((s) => s.hour);
  const playing = useUrbanThermalStore((s) => s.playing);
  const colorMode = useUrbanThermalStore((s) => s.colorMode);
  const showWind = useUrbanThermalStore((s) => s.showWind);
  const showUpdraft = useUrbanThermalStore((s) => s.showUpdraft);
  const transect = useUrbanThermalStore((s) => s.transect);
  const pickingCenter = useUrbanThermalStore((s) => s.pickingCenter);
  const areaMode = useUrbanThermalStore((s) => s.areaMode);
  const drawnArea = useUrbanThermalStore((s) => s.drawnArea);
  const drawingArea = useUrbanThermalStore((s) => s.drawingArea);
  const draftRing = useUrbanThermalStore((s) => s.draftRing);
  const drawingTransect = useUrbanThermalStore((s) => s.drawingTransect);
  const dashboardOpen = useUrbanThermalStore((s) => s.dashboardOpen);
  const st = useUrbanThermalStore.getState;

  // 播放：每 500 ms 前进 1 小时（= 2 h/s）；暂停/卸载即清理
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const s = st();
      s.setHour((s.hour + 1) % HOURS);
    }, 500);
    return () => clearInterval(t);
  }, [playing, st]);

  // 卸载时退出所有地图交互模式，避免面板已隐藏而地图仍停在选点状态
  useEffect(() => () => {
    const s = st();
    s.setPlaying(false);
    s.setPickingCenter(false);
    s.setDrawingTransect(false);
  }, [st]);

  const todayISO = useMemo(() => isoDay(0), []);
  const maxDate = useMemo(() => isoDay(7), []);
  const loading = status === "loading";
  const ready = status === "ready" && !!result && !!inputs;
  const ok = (n: number) => Number.isFinite(n);

  const summary = useMemo(() => {
    if (!result) return null;
    const s = result.summary;
    const cell = (c: number) => (result.cols > 0 ? `第 ${Math.floor(c / result.cols) + 1} 行 ${(c % result.cols) + 1} 列` : "");
    return { s, cell };
  }, [result]);

  const areaInfo = useMemo(() => {
    if (areaMode === "circle" || !drawnArea || drawnArea.kind !== areaMode) return null;
    try {
      const size = bboxSizeKm(drawnArea.bbox);
      const check = validateAreaBBox(drawnArea.bbox);
      const area = areaMode === "polygon" ? ringAreaKm2(drawnArea.ring) : null;
      return { size, check, area, failed: false };
    } catch {
      return { size: null, check: { ok: false as const, reason: "范围尺寸计算失败" }, area: null, failed: true };
    }
  }, [areaMode, drawnArea]);

  const canStart = !loading && (areaMode === "circle"
    ? !!center
    : !!areaInfo && areaInfo.check.ok && !drawingArea);
  const hasArea = areaMode !== "circle" && !!drawnArea && drawnArea.kind === areaMode;

  const unavailable = inputs ? (Object.keys(SOURCE_LABEL) as SourceKey[]).filter((k) => inputs.sources[k] === "unavailable") : [];

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Thermometer size={12} strokeWidth={1.8} />{tx("messageUrbanHeatIslandAnalysis")}
      </div>
      <div style={{ fontSize: 10, color: "var(--elevated)", border: "1px solid var(--elevated)", padding: "3px 6px", marginTop: 5, marginBottom: 6, lineHeight: 1.5 }}>
        {tx("messageDiagnosticDownscalingEstimationNotActualSurface")}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginBottom: 6 }}>
        {tx("messageRegionalAverageTemperatureIsTakenFrom")}
      </div>

      <div style={box}>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>{tx("messageAnalysisRange")}</div>
        <div style={{ display: "flex", gap: 0, marginBottom: 8 }} role="group" aria-label={tx("messageAnalysisRangeType")}>
          {AREA_MODES.map((m) => (
            <button
              key={m.key}
              style={{ ...btn(areaMode === m.key), flex: 1 }}
              onClick={() => { st().setAreaMode(m.key); st().setDrawingArea(null); st().setPickingCenter(false); }}
            >{m.label}</button>
          ))}
        </div>

        {areaMode !== "circle" && (
          <div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {!drawingArea && (
                <button style={btn()} onClick={() => st().setDrawingArea(areaMode)}>
                  {hasArea ? tx("messageRedrawRange") : tx("messageBoxSelectRange")}
                </button>
              )}
              {hasArea && !drawingArea && <button style={btn()} onClick={() => st().setDrawnArea(null)}>{tx("clear")}</button>}
              {drawingArea === "polygon" && (
                <>
                  <button style={btn(false, draftRing.length < 3)} disabled={draftRing.length < 3} onClick={() => finishPolygonDraft()}>{tx("messageComplete")}</button>
                  <button style={btn(false, draftRing.length === 0)} disabled={draftRing.length === 0} onClick={() => undoDraftVertex()}>{tx("messageUndoLastPoint")}</button>
                  <button style={btn()} onClick={() => cancelAreaDraw()}>{tx("cancel")}</button>
                </>
              )}
              {drawingArea === "rect" && <button style={btn()} onClick={() => cancelAreaDraw()}>{tx("cancel")}</button>}
            </div>
            {drawingArea === "rect" && (
              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
                {draftRing.length === 0 ? tx("messageClickTheFirstCornerOfThe") : tx("messageClickTheOppositeCornerToComplete")}
              </div>
            )}
            {drawingArea === "polygon" && (
              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
                {tx("messageSelected") + " "} {draftRing.length} 个顶点；逐点点击地图，双击或点“完成”闭合（至少 3 个，Esc 取消）
              </div>
            )}
            {!drawingArea && hasArea && areaInfo && (
              <div style={{ marginTop: 6 }}>
                {areaInfo.size && (
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-1)" }}>
                    {areaInfo.size.widthKm.toFixed(1)} × {areaInfo.size.heightKm.toFixed(1)} km
                    {areaInfo.area != null && <span>　面积 {areaInfo.area.toFixed(1)} km²</span>}
                  </div>
                )}
                {!areaInfo.check.ok && <Hint tone="error" text={areaInfo.check.reason} />}
              </div>
            )}
          </div>
        )}

        {areaMode === "circle" && (<>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>分析中心点</div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: center ? "var(--text-1)" : "var(--text-faint)" }}>
          {center ? `${center.lat.toFixed(4)}, ${center.lon.toFixed(4)}` : "未选择"}
        </div>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 5 }}>
          <button style={btn(pickingCenter)} onClick={() => st().setPickingCenter(!pickingCenter)}>
            {pickingCenter ? "取消选点（点击地图）" : "在地图上选点"}
          </button>
          <button style={btn()} onClick={() => st().setCenter({ lat: viewLat, lon: viewLng })}>使用当前视野中心</button>
        </div>

        <div style={rowLabel}>{tx("analysisRadius")}</div>
        <div style={{ display: "flex", gap: 4 }}>
          {RADII.map((r) => (
            <button key={r} style={btn(radiusKm === r)} onClick={() => st().setRadiusKm(r)}>{r} km</button>
          ))}
        </div>
        </>)}

        <div style={rowLabel}>日期（缺省为今天，预报）</div>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input
            type="date" value={date ?? ""} max={maxDate}
            onChange={(e) => st().setDate(e.target.value || null)}
            style={{ fontSize: 10, background: "var(--bg-1)", color: "var(--text-1)", border: "1px solid var(--border-2)", padding: "2px 4px", colorScheme: "dark" }}
          />
          <button style={btn(date == null)} onClick={() => st().setDate(null)}>今天（预报）</button>
        </div>
        {date && date < todayISO && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{tx("pastDateUseReanalysisData")}</div>}

        <button
          style={{ ...btn(false, !canStart), width: "100%", marginTop: 9, padding: "6px 8px", color: "var(--accent)", borderColor: "var(--accent)" }}
          disabled={!canStart}
          onClick={() => { void st().load(); }}
        >
          {loading ? tx("assemblingLandUseWeatherTerrainData") : tx("startAnalysis")}
        </button>
        {(ready || loading) && (
          <button
            style={{ ...btn(), width: "100%", marginTop: 6 }}
            onClick={() => st().clear()}
            title={tx("clearGridSelectionBoundariesAndResultsExitAnalysis")}
          >
            {tx("exitAnalysisClearGrid")}
          </button>
        )}
        {status === "error" && <Hint tone="error" text={error || "分析失败"} />}
        {areaMode === "circle" && !center && status !== "error" && <Hint text="请先选择中心点，再开始分析。" />}
        {areaMode !== "circle" && !hasArea && !drawingArea && <Hint text="请先框选分析范围，再开始分析。" />}
      </div>

      {ready && result && inputs && summary && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", background: "var(--bg-2)", margin: "8px 0" }}>
            <Kpi
              value={summary.s.uhiPeak != null ? `${signed(summary.s.uhiPeak)} °C` : "—"}
              label={summary.s.uhiPeak != null && summary.s.uhiPeakHour != null ? tx("heatIslandPeakV1", { v1: String(hh(summary.s.uhiPeakHour)) }) : tx("heatIslandIntensityNoControl")}
            />
            <Kpi value={deg(summary.s.taRange)} label={tx("areaAverageDiurnalRange")} />
            <Kpi value={hh(summary.s.circulationPeakHour)} label={tx("circulationPeakTime")} />
          </div>
          <div style={box}>
            <Row k="最热格" v={`${deg(summary.s.hottest.temp)} · ${hh(summary.s.hottest.hour)}`} sub={summary.cell(summary.s.hottest.cell)} />
            <Row k="最冷格" v={`${deg(summary.s.coolest.temp)} · ${hh(summary.s.coolest.hour)}`} sub={summary.cell(summary.s.coolest.cell)} />
            <Row k="数据模式" v={inputs.meteo.mode === "archive" ? "再分析（历史）" : "预报"} />
            {summary.s.uhiPeak == null && <Hint text="域内缺少高硬化或低硬化地表，无法给出热岛强度（无对照）。" />}
          </div>

          <div style={rowLabel}>{tx("timeline") + " "} {hh(hour)}{tx("localTime")}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button style={{ ...btn(playing), minWidth: 42 }} onClick={() => st().setPlaying(!playing)}>{playing ? tx("pause") : tx("play")}</button>
            <input
              type="range" min={0} max={HOURS - 1} step={1} value={hour}
              onChange={(e) => st().setHour(Number(e.target.value))}
              style={{ flex: 1 }} aria-label={tx("hour")}
            />
          </div>
          {ok(result.ta[hour]) && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{tx("areaAverageTemperature") + " "} {deg(result.ta[hour])}{tx("weatherActualValues")}</div>
          )}

          <div style={rowLabel}>{tx("show")}</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            <button style={btn(colorMode === "relative")} onClick={() => st().setColorMode("relative")}>{tx("relativeHumidity")}</button>
            <button style={btn(colorMode === "absolute")} onClick={() => st().setColorMode("absolute")}>{tx("absoluteTemperature")}</button>
            <button style={btn(showWind)} onClick={() => st().setShowWind(!showWind)}>{tx("windVector")}</button>
            <button style={btn(showUpdraft)} onClick={() => st().setShowUpdraft(!showUpdraft)}>{tx("updraft")}</button>
          </div>
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 3, lineHeight: 1.5 }}>
            {colorMode === "relative" ? tx("relativeAreaAverageColdBlueHotRed") : tx("absoluteTemperatureRange")}
          </div>

          <div style={rowLabel}>{tx("profileAndDashboard")}</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            <button style={btn(drawingTransect)} onClick={() => st().setDrawingTransect(!drawingTransect)}>
              {drawingTransect ? tx("cancelDrawing") : tx("drawProfileLine")}
            </button>
            {transect && <button style={btn()} onClick={() => st().setTransect(null)}>{tx("clearProfileLine")}</button>}
            <button
              style={btn()}
              onClick={() => { try { map?.fitBounds(inputs.grid.bbox, { padding: 60, duration: 800, maxZoom: 13 }); } catch { /* 忽略 */ } }}
            >{tx("locateToAnalysisRange")}</button>
            <button style={btn(dashboardOpen)} onClick={() => st().setDashboardOpen(!dashboardOpen)}>
              {dashboardOpen ? tx("closeAnalysisBoard") : tx("openAnalysisBoard")}
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "10px 0 2px" }}>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("assumptionScenarioInstantRecalculation")}</div>
            <button style={btn()} onClick={() => st().resetScenario()}>{tx("reset")}</button>
          </div>
          {SLIDERS.map((sl) => (
            <div key={sl.key} style={{ marginTop: 5 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10 }}>
                <span style={{ color: "var(--text-3)" }}>{sl.label}</span>
                <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{sl.fmt(scenario[sl.key])}</span>
              </div>
              <input
                type="range" min={sl.min} max={sl.max} step={sl.step} value={scenario[sl.key]}
                onChange={(e) => st().setScenario({ [sl.key]: Number(e.target.value) } as Partial<ScenarioParams>)}
                style={{ width: "100%" }} aria-label={sl.label}
              />
            </div>
          ))}

          <div style={rowLabel}>{tx("dataSourceStatus")}</div>
          <div style={box}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px" }}>
              {(Object.keys(SOURCE_LABEL) as SourceKey[]).map((k) => {
                const good = inputs.sources[k] === "ok";
                return (
                  <span key={k} style={{ fontSize: 10, color: good ? "var(--text-2)" : "var(--elevated)" }}>
                    <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", marginRight: 4, background: good ? "var(--accent)" : "var(--text-faint)" }} />
                    {SOURCE_LABEL[k]}{good ? "" : tx("unavailable")}
                  </span>
                );
              })}
            </div>
            {unavailable.length > 0 && <Hint text="灰色数据源已缺失，对应影响项按缺失处理，结果需谨慎解读。" />}
            {inputs.notes.map((n, i) => (
              <div key={i} style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginTop: 4 }}>· {n}</div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Row({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
      <span style={{ color: "var(--text-3)" }}>{k}</span>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", textAlign: "right" }}>
        {v}{sub ? <span style={{ color: "var(--text-faint)", fontSize: 9 }}>　{sub}</span> : null}
      </span>
    </div>
  );
}
