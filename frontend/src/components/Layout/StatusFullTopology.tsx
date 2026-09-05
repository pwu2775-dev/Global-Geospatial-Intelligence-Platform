/**
 * "展开完整拓扑"：全屏弹层，逐个信源(左) ←→ 具体消费方(右)，用 SVG 连线表示
 * 依赖/影响关系，线的颜色跟随左侧信源当前状态。行高固定，用行号直接算坐标，
 * 不依赖 DOM 测量，滚动/数据变化都不会错位。
 */

import { useMemo } from "react";
import { STATUS_COLOR, type Svc } from "../../utils/statusCategories";
import { buildFullTopologyLayout } from "../../utils/fullTopologyLayout";

const ROW_H = 22;
const COL_W = 230;
const GAP_W = 260;
const TOTAL_W = COL_W * 2 + GAP_W;
const KIND_ZH: Record<string, string> = { layer: "图层", basemap: "底图", panel: "面板", tool: "工具" };

interface Props {
  services: Svc[];
  onClose: () => void;
}

export default function StatusFullTopology({ services, onClose }: Props) {
  const { rows, consumerRows, edges } = useMemo(() => buildFullTopologyLayout(services), [services]);
  const height = Math.max(rows.length, consumerRows.length, 1) * ROW_H + 8;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 2000,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg-1)", border: "1px solid var(--border)",
          width: TOTAL_W + 40, maxWidth: "92vw", maxHeight: "88vh", overflow: "auto", padding: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>完整拓扑 — 信源 → 具体消费方</div>
          <button
            onClick={onClose}
            style={{ background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)", cursor: "pointer", padding: "3px 10px", fontSize: 11 }}
          >
            关闭 ✕
          </button>
        </div>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 10 }}>
          左：每个外部信源（圆点按实时状态着色）；右：已核实的具体图层/底图/面板/工具。
          连线颜色跟随左侧信源当前状态；未连线的信源节点表示尚未核实具体消费方，不代表没有影响。
        </div>
        <div style={{ position: "relative", width: TOTAL_W, height }}>
          <svg width={TOTAL_W} height={height} style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none" }}>
            {edges.map((e) => {
              const y1 = e.serviceRow * ROW_H + ROW_H / 2;
              const y2 = e.consumerRow * ROW_H + ROW_H / 2;
              const x1 = COL_W, x2 = COL_W + GAP_W;
              const midX = (x1 + x2) / 2;
              return (
                <path
                  key={e.key}
                  d={`M ${x1} ${y1} C ${midX} ${y1} ${midX} ${y2} ${x2} ${y2}`}
                  stroke={e.color} strokeWidth={1.2} fill="none" opacity={0.55}
                />
              );
            })}
          </svg>

          {rows.map((s, i) => (
            <div key={s.name} style={{
              position: "absolute", left: 0, top: i * ROW_H, width: COL_W - 10, height: ROW_H - 2,
              display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-1)",
              background: "var(--bg-2)", border: "1px solid var(--border-2)", padding: "0 6px", overflow: "hidden",
            }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: STATUS_COLOR[s.status] }} />
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</span>
            </div>
          ))}

          {consumerRows.map((c, i) => (
            <div key={c.label} style={{
              position: "absolute", left: COL_W + GAP_W, top: i * ROW_H, width: COL_W - 10, height: ROW_H - 2,
              display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-1)",
              background: "var(--bg-2)", border: "1px solid var(--border-2)", padding: "0 6px", overflow: "hidden",
            }}>
              <span style={{ fontSize: 8, color: "var(--text-3)", border: "1px solid var(--border-2)", padding: "0 3px", flexShrink: 0 }}>
                {KIND_ZH[c.kind]}
              </span>
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
