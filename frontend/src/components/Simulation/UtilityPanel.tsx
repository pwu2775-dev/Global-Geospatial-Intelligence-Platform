/**
 * 供水供电异常推演控制面板：框选分析范围（或用当前视野）→ 指定故障类型与
 * 假设持续时长 → 调用 /simulation/utility/simulate → 展示供给侧（发电装机/
 * 燃料构成/水厂）、需求侧（医院/学校/工业/机场/充电站分级影响）、管网廊道
 * 统计与应急恢复要点。
 *
 * 支持与其它推演联动：风暴/洪水/海啸/野火/地震面板可把结果移交为本推演的
 * 灾害来源（source_kind），此时后端把"整体停运"上界假设切换为按灾害类型的
 * 损毁比例区间假设。
 */

import { useState } from "react";
import { PlugZap, TriangleAlert, X } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import {
  useUtilityStore, type UtilityBbox, type UtilityKind,
} from "../../store/utilityStore";
import {
  Card, DegradedNote, ExportButton, ListRow, Note, Row,
  exportSimulationResult, segBtn,
} from "./simUi";

/** 后端 bbox 跨度上限（南,西,北,东 各 0.5°，约 55 km）。 */
const MAX_SPAN_DEG = 0.5;

const KIND_LABEL: Record<UtilityKind, string> = {
  power: "断电", water: "停水", both: "断电 + 停水",
};

const HAZARD_ZH: Record<string, string> = {
  storm: "台风/风暴", flood: "洪水/山洪", tsunami: "海啸",
  wildfire: "野火", earthquake: "地震", asteroid: "小行星撞击",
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

const fmtPeople = (n: number) =>
  n >= 10000 ? `${(n / 10000).toFixed(1)} 万人` : `${Math.round(n).toLocaleString()} 人`;

export default function UtilityPanel() {
  const map = useMap();
  const {
    bbox, setBbox, drawMode, setDrawMode,
    hazardKind, clearHazard,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useUtilityStore();
  const [clampedNote, setClampedNote] = useState(false);

  const useCurrentView = () => {
    if (!map) { setError("地图尚未就绪"); return; }
    const b = map.getBounds();
    const { bbox: clamped, clamped: wasClamped } = clampBbox(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    setBbox(clamped);
    setClampedNote(wasClamped);
    setError("");
  };

  const run = async () => {
    if (!bbox) { setError("请先选取分析范围（地图框选或使用当前视野）"); return; }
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
        ? err?.response?.data?.error || "参数不合法：请检查分析范围跨度（不超过 0.5°）。"
        : "推演服务暂不可达，请稍后重试。");
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const supply = sum?.supply;
  const demand = sum?.demand;
  const network = sum?.network;

  return (
    <div>
      {hazardKind && (
        <Note tone="info" text={`联动来源：${HAZARD_ZH[hazardKind] ?? hazardKind}——供给侧假设将按该灾害的损毁比例区间估算，而非整体停运。`} />
      )}

      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <PlugZap size={12} strokeWidth={1.8} />分析范围
      </div>
      <div style={{ display: "flex", gap: 1, marginBottom: 6 }}>
        <button onClick={() => setDrawMode(!drawMode)} style={segBtn(drawMode)}>
          {drawMode ? "在地图上拖拽框选…" : "地图框选区域"}
        </button>
        <button onClick={useCurrentView} style={segBtn(false)}>使用当前视野</button>
      </div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>
        {bbox ? (
          <>
            <Row label="范围（南,西,北,东）" value={fmtBbox(bbox)} />
            {clampedNote && <Note tone="info" text="当前视野超出 0.5° 跨度上限，已按中心裁剪到允许范围。" />}
          </>
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
            尚未选取分析范围。推演会在范围内检索供水供电设施、医院/学校/工业等
            需求侧要素与电力线/管线廊道，跨度上限约 55 km。
          </div>
        )}
      </div>

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        故障类型
      </div>
      <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
        {(["power", "water", "both"] as UtilityKind[]).map((k) => (
          <button key={k} onClick={() => setParams({ kind: k })} style={segBtn(params.kind === k)}>
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>
        <span>假设停运持续时长</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{params.durationHours} 小时</span>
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
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && supply && demand && network && (
        <>
          <ExportButton onClick={() => exportSimulationResult(
            result, "供水供电异常推演",
            (meta.bbox.south + meta.bbox.north) / 2, (meta.bbox.west + meta.bbox.east) / 2)} />
          {hazardKind && (
            <button onClick={clearHazard} style={{
              ...segBtn(false), width: "100%", marginTop: 6,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            }}>
              <X size={13} strokeWidth={1.8} />清除联动来源，改为独立推演
            </button>
          )}
          <Card title="总体评估">
            <Row label="场景" value={hazardKind
              ? `${HAZARD_ZH[hazardKind] ?? hazardKind}导致${KIND_LABEL[params.kind]}（来源联动）`
              : `${KIND_LABEL[params.kind]}（整体停运假设）`} />
            <Row label="假设持续时长" value={`${sum.duration_hours} 小时`} />
            <Row label="分析面积" value={`${sum.area_km2} km²`} />
          </Card>

          {sum.hazard && (
            <Card title="灾害损毁假设">
              <Row label="损毁比例区间" value={`${(sum.hazard.damage_ratio_low * 100).toFixed(0)}% ~ ${(sum.hazard.damage_ratio_high * 100).toFixed(0)}%`} />
              {sum.hazard.affected_capacity_mw_low != null && sum.hazard.affected_capacity_mw_high != null && (
                <Row label="估算受损装机" value={`${sum.hazard.affected_capacity_mw_low} ~ ${sum.hazard.affected_capacity_mw_high} MW`} />
              )}
              <Note text={sum.hazard.note} tone="info" />
            </Card>
          )}

          <Card title="供给侧（停运假设对象）">
            {supply.power.wri_capacity_mw != null ? (
              <Row label="选区内装机容量（WRI 快照）" value={`${supply.power.wri_capacity_mw} MW`} />
            ) : supply.power.osm_capacity_mw != null ? (
              <Row label="选区内装机容量（OSM 自报）" value={`${supply.power.osm_capacity_mw} MW`} />
            ) : (
              <Row label="选区内装机容量" value="无容量数据" dim />
            )}
            {supply.power.wri_fuel_mix.slice(0, 5).map((f) => (
              <Row key={f.fuel}
                label={`${f.label ?? f.fuel}（${f.plants} 座）`}
                value={f.capacity_mw != null ? `${f.capacity_mw} MW` : "容量缺失"} dim />
            ))}
            {Object.entries(supply.power.counts).map(([k, v]) => (
              <Row key={`p-${k}`} label={k} value={`${v} 处`} />
            ))}
            {Object.entries(supply.water.counts).map(([k, v]) => (
              <Row key={`w-${k}`} label={k} value={`${v} 处`} />
            ))}
            {meta.wri_meta.attribution && (
              <Note tone="info" text={`电厂容量口径：${meta.wri_meta.attribution}（装机数据为快照年份值，非实时）`} />
            )}
          </Card>

          <Card title="需求侧影响">
            {demand.affected_population != null && demand.affected_population > 0 && (
              <Row label="受影响人口（聚落推算）" value={fmtPeople(demand.affected_population)} />
            )}
            {Object.entries(demand.counts).map(([k, v]) => (
              <Row key={k} label={k} value={`${v} 处`} />
            ))}
            {demand.assessed.length > 0 && (
              <div style={{ marginTop: 8 }}>
                {demand.assessed.slice(0, 30).map((f, i) => (
                  <ListRow key={`${f.name}-${i}`} left={f.name} sub={` · ${f.sector}`}
                    right={f.impact_level_label} />
                ))}
                {demand.assessed.length > 30 && (
                  <div style={{ fontSize: 9.5, color: "var(--text-3)", padding: "4px 0" }}>
                    其余 {demand.assessed.length - 30} 处同类影响未逐条列出，完整清单见导出 JSON。
                  </div>
                )}
              </div>
            )}
            {demand.assessed.some((f) => f.power_buffer_exceeded || f.water_buffer_exceeded) && (
              <Note text="部分设施的假设停运时长已超出常见备用缓冲（备用发电机/水箱），影响将升级。" />
            )}
          </Card>

          <Card title="管网与交通廊道">
            <Row label="电力线/电缆" value={network.network_failed ? "廊道查询失败" : `${network.power_line_km} km（${network.power_segments} 段）`} dim={network.network_failed} />
            <Row label="管线（含输水管道）" value={network.network_failed ? "廊道查询失败" : `${network.pipeline_km} km（${network.pipeline_segments} 段）`} dim={network.network_failed} />
            <Row label="电气化铁路（牵引供电依赖）" value={network.rail_failed ? "廊道查询失败" : `${network.electrified_rail_km} km（${network.rail_segments} 段）`} dim={network.rail_failed} />
            <Note tone="info" text="廊道只是选区内实际存在的线路/管道/电气化铁路，未建模连通性与供电臂分区——长度不代表停运规模；铁路停运范围取决于失电的牵引变电所供电臂。" />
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
            基于选区内 OSM 设施与管线、WRI 全球电厂清单（与能源面板同一数据链路）
            的依赖关系分级推演，备用时长与损毁比例为公开应急管理实践的量级参考，
            非工程仿真。可由台风/洪水/海啸/野火/地震推演联动触发。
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
