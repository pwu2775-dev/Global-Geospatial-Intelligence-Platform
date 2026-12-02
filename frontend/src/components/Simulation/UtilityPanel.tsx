/**
 * 供水供电异常推演控制面板：框选分析范围（或用当前视野）→ 指定故障类型与
 * 假设持续时长 → 调用 /simulation/utility/simulate → 展示供给侧（发电装机/
 * 燃料构成/水厂）、需求侧（医院/学校/工业/机场/充电站分级影响）、管网廊道
 * 统计与应急恢复要点。
 *
 * 支持与其它推演联动：风暴/洪水/海啸/野火/地震面板可把结果移交为本推演的
 * 灾害来源（source_kind），此时后端把"整体停运"上界假设切换为按灾害类型的
 * 损毁比例区间假设。
 *
 * 多语言：文案全部走 UTILITY_PANEL_TEXT 三语目录；后端返回的原始字符串
 * （设施类别键、燃料名、attribution、disclaimer、notes、impact_level_label）
 * 保留为数据不做中文字符串匹配，已知枚举（故障类型、联动灾害来源 source_kind）
 * 用 id→译名映射。数字随语言走 Intl。
 */

import { useState } from "react";
import { PlugZap, TriangleAlert, X } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import {
  useUtilityStore, type UtilityBbox, type UtilityKind,
} from "../../store/utilityStore";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { useLanguage } from "../../i18n/createI18n";
import {
  UTILITY_PANEL_TEXT, UTILITY_HAZARD_KEY, UTILITY_PANEL_HAZARDS,
} from "../../i18n/catalogs/utilityPanelUi";
import {
  Card, DegradedNote, ExportButton, ListRow, Note, Row,
  exportSimulationResult, segBtn,
} from "./simUi";

/** 后端 bbox 跨度上限（南,西,北,东 各 0.5°，约 55 km）。 */
const MAX_SPAN_DEG = 0.5;

const KIND_KEY: Record<UtilityKind, string> = {
  power: "kindPower", water: "kindWater", both: "kindBoth",
};

/** 把任意视野裁成后端允许的最大跨度，返回范围与是否被裁过。 */
function clampBbox(south: number, west: number, north: number, east: number): {
  bbox: UtilityBbox; clamped: boolean;
} {
  let s = south, w = west, n = north, e = east;
  const midLat = (s + n) / 2, midLng = (w + e) / 2;
  let clamped = false;
  if (n - s > MAX_SPAN_DEG) {
    s = midLat - MAX_SPAN_DEG / 2; n = midLat + MAX_SPAN_DEG / 2; clamped = true;
  }
  if (e - w > MAX_SPAN_DEG) {
    w = midLng - MAX_SPAN_DEG / 2; e = midLng + MAX_SPAN_DEG / 2; clamped = true;
  }
  return { bbox: { south: s, west: w, north: n, east: e }, clamped };
}

const fmtBbox = (b: UtilityBbox) =>
  `${b.south.toFixed(3)}, ${b.west.toFixed(3)}, ${b.north.toFixed(3)}, ${b.east.toFixed(3)}`;

export default function UtilityPanel() {
  const map = useMap();
  const tx = useCatalog(UTILITY_PANEL_TEXT, "utilityPanel");
  const language = useLanguage();

  // 人数随语言：中文用万/人，en/ja 用 Intl 千分位
  const fmtPeople = (n: number): string => {
    if (language === "zh-CN") {
      return n >= 10000 ? `${(n / 10000).toFixed(1)} 万人` : `${Math.round(n).toLocaleString("zh-CN")} 人`;
    }
    return Math.round(n).toLocaleString(language);
  };
  const nInt = (v: number): string => v.toLocaleString(language === "zh-CN" ? "zh-CN" : language);

  const {
    bbox, setBbox, drawMode, setDrawMode,
    hazardKind, clearHazard,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useUtilityStore();
  const [clampedNote, setClampedNote] = useState(false);

  /** 联动灾害来源：已知 source_kind → 译名；未知值原样展示（保留为数据）。 */
  const hazardName = (kind: string): string => {
    const key = UTILITY_HAZARD_KEY[kind];
    if (!key) return kind;
    const row = UTILITY_PANEL_HAZARDS[key];
    return row ? (row[language] || row["zh-CN"]) : kind;
  };

  const useCurrentView = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const b = map.getBounds();
    const { bbox: clamped, clamped: wasClamped } = clampBbox(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    setBbox(clamped);
    setClampedNote(wasClamped);
    setError("");
  };

  const run = async () => {
    if (!bbox) { setError(tx("errorNoBbox")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/utility/simulate", {
        params: {
          bbox: `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`,
          kind: params.kind, duration_hours: params.durationHours,
          source_kind: hazardKind ?? undefined,
        },
        timeout: 150000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400
        ? err?.response?.data?.error || tx("errorInvalidParams")
        : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const supply = sum?.supply;
  const demand = sum?.demand;
  const network = sum?.network;
  const linkedHazardName = hazardKind ? hazardName(hazardKind) : null;

  return (
    <div>
      {hazardKind && (
        <Note tone="info" text={tx("linkedSource", { kind: linkedHazardName ?? hazardKind })} />
      )}

      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <PlugZap size={12} strokeWidth={1.8} />{tx("analysisScope")}
      </div>
      <div style={{ display: "flex", gap: 1, marginBottom: 6 }}>
        <button onClick={() => setDrawMode(!drawMode)} style={segBtn(drawMode)}>
          {drawMode ? tx("drawingOnMap") : tx("drawOnMap")}
        </button>
        <button onClick={useCurrentView} style={segBtn(false)}>{tx("useCurrentView")}</button>
      </div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>
        {bbox ? (
          <>
            <Row label={tx("labelBbox")} value={fmtBbox(bbox)} />
            {clampedNote && <Note tone="info" text={tx("clampedNote")} />}
          </>
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
            {tx("emptyBbox")}
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        {tx("faultKind")}
      </div>
      <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
        {(["power", "water", "both"] as UtilityKind[]).map((k) => (
          <button key={k} onClick={() => setParams({ kind: k })} style={segBtn(params.kind === k)}>
            {tx(KIND_KEY[k])}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>
        <span>{tx("outageDuration")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{nInt(params.durationHours)} {tx("hoursUnit")}</span>
      </div>
      <input type="range" min={6} max={168} step={6} value={params.durationHours}
        onChange={(e) => setParams({ durationHours: Number(e.target.value) })}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />

      <button onClick={run} disabled={loading || !bbox}
        style={{
          ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700,
          borderColor: bbox ? "var(--accent)" : "var(--border-2)",
          color: bbox ? "var(--accent-hi)" : "var(--text-3)",
          cursor: bbox && !loading ? "pointer" : "not-allowed",
        }}>
        {loading ? tx("running") : tx("runSimulation")}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && supply && demand && network && (
        <>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportName"),
            (meta.bbox.south + meta.bbox.north) / 2, (meta.bbox.west + meta.bbox.east) / 2)} />
          {hazardKind && (
            <button onClick={clearHazard} style={{
              ...segBtn(false), width: "100%", marginTop: 6,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            }}>
              <X size={13} strokeWidth={1.8} />{tx("clearHazardSource")}
            </button>
          )}
          <Card title={tx("overallAssessment")}>
            <Row label={tx("scenario")} value={hazardKind
              ? tx("scenarioLinked", { hazard: linkedHazardName ?? hazardKind, kind: tx(KIND_KEY[params.kind]) })
              : tx("scenarioStandalone", { kind: tx(KIND_KEY[params.kind]) })} />
            <Row label={tx("assumedDuration")} value={`${nInt(sum.duration_hours)} ${tx("hoursUnit")}`} />
            <Row label={tx("areaKm2")} value={`${nInt(sum.area_km2)} km²`} />
          </Card>

          {sum.hazard && (
            <Card title={tx("hazardAssumption")}>
              <Row label={tx("damageRatioRange")} value={`${(sum.hazard.damage_ratio_low * 100).toFixed(0)}% ~ ${(sum.hazard.damage_ratio_high * 100).toFixed(0)}%`} />
              {sum.hazard.affected_capacity_mw_low != null && sum.hazard.affected_capacity_mw_high != null && (
                <Row label={tx("estDamagedCapacity")} value={`${nInt(sum.hazard.affected_capacity_mw_low)} ~ ${nInt(sum.hazard.affected_capacity_mw_high)} MW`} />
              )}
              <Note text={sum.hazard.note} tone="info" />
            </Card>
          )}

          <Card title={tx("supplyCard")}>
            {supply.power.wri_capacity_mw != null ? (
              <Row label={tx("wriCapacity")} value={`${nInt(supply.power.wri_capacity_mw)} MW`} />
            ) : supply.power.osm_capacity_mw != null ? (
              <Row label={tx("osmCapacity")} value={`${nInt(supply.power.osm_capacity_mw)} MW`} />
            ) : (
              <Row label={tx("capacity")} value={tx("noCapacityData")} dim />
            )}
            {supply.power.wri_fuel_mix.slice(0, 5).map((f) => (
              <Row key={f.fuel}
                label={tx("fuelRow", { label: f.label ?? f.fuel, n: nInt(f.plants) })}
                value={f.capacity_mw != null ? `${nInt(f.capacity_mw)} MW` : tx("capacityMissing")} dim />
            ))}
            {Object.entries(supply.power.counts).map(([k, v]) => (
              <Row key={`p-${k}`} label={k} value={tx("countSites", { n: nInt(v) })} />
            ))}
            {Object.entries(supply.water.counts).map(([k, v]) => (
              <Row key={`w-${k}`} label={k} value={tx("countSites", { n: nInt(v) })} />
            ))}
            {meta.wri_meta.attribution && (
              <Note tone="info" text={tx("capacityAttribution", { source: meta.wri_meta.attribution })} />
            )}
          </Card>

          <Card title={tx("demandCard")}>
            {demand.affected_population != null && demand.affected_population > 0 && (
              <Row label={tx("affectedPopulation")} value={fmtPeople(demand.affected_population)} />
            )}
            {Object.entries(demand.counts).map(([k, v]) => (
              <Row key={k} label={k} value={tx("countSites", { n: nInt(v) })} />
            ))}
            {demand.assessed.length > 0 && (
              <div style={{ marginTop: 8 }}>
                {demand.assessed.slice(0, 30).map((f, i) => (
                  <ListRow key={`${f.name}-${i}`} left={f.name} sub={` · ${f.sector}`}
                    right={f.impact_level_label} />
                ))}
                {demand.assessed.length > 30 && (
                  <div style={{ fontSize: 9.5, color: "var(--text-3)", padding: "4px 0" }}>
                    {tx("remainingList", { n: nInt(demand.assessed.length - 30) })}
                  </div>
                )}
              </div>
            )}
            {demand.assessed.some((f) => f.power_buffer_exceeded || f.water_buffer_exceeded) && (
              <Note text={tx("bufferExceededNote")} />
            )}
          </Card>

          <Card title={tx("networkCard")}>
            <Row label={tx("powerLines")} value={network.network_failed ? tx("corridorFailed") : tx("kmSegments", { km: network.power_line_km, n: nInt(network.power_segments) })} dim={network.network_failed} />
            <Row label={tx("pipelines")} value={network.network_failed ? tx("corridorFailed") : tx("kmSegments", { km: network.pipeline_km, n: nInt(network.pipeline_segments) })} dim={network.network_failed} />
            <Row label={tx("electrifiedRail")} value={network.rail_failed ? tx("corridorFailed") : tx("kmSegments", { km: network.electrified_rail_km, n: nInt(network.rail_segments) })} dim={network.rail_failed} />
            <Note tone="info" text={tx("corridorNote")} />
          </Card>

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
          <PlugZap size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {tx("idleDisclaimer")}
          </span>
        </div>
      )}
    </div>
  );
}

/** 供其他灾害面板联动调用的辅助：移交结果并跳到本面板。 */
export function openUtilityFrom(hazardKind: string, sourceResult: unknown): void {
  const utility = useUtilityStore.getState();
  utility.setHazard(hazardKind, sourceResult);
  utility.setResult(null);
}
