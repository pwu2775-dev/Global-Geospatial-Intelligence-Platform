/**
 * "展开完整拓扑"：全屏弹层，逐个信源(左) ←→ 具体消费方(右)，用 SVG 连线表示
 * 依赖/影响关系，线的颜色跟随左侧信源当前状态。行高固定，用行号直接算坐标，
 * 不依赖 DOM 测量，滚动/数据变化都不会错位。
 */

import { useMemo, useState } from "react";
import { STATUS_COLOR, type Svc } from "../../utils/statusCategories";
import { buildFullTopologyLayout } from "../../utils/fullTopologyLayout";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { TOPOLOGY_UI } from "../../i18n/catalogs/visibleChrome";
import { statusSourceError, statusSourceName } from "../../i18n/statusNames";

const ROW_H = 22;
const COL_W = 230;
const GAP_W = 260;
const TOTAL_W = COL_W * 2 + GAP_W;
interface Props {
  services: Svc[];
  onClose: () => void;
}

export default function StatusFullTopology({ services, onClose }: Props) {
  const { language } = useI18n();
  const t = useCatalog(TOPOLOGY_UI, "topology");
  const sep = language === "zh-CN" ? "、" : ", ";
  const { rows, consumerRows, edges } = useMemo(() => buildFullTopologyLayout(services, language), [services, language]);
  const [hovered, setHovered] = useState<{ kind: "source" | "consumer"; id: string } | null>(null);
  const highlighted = edges.filter((e) => hovered?.kind === "source"
    ? (rows[e.serviceRow].id ?? rows[e.serviceRow].name) === hovered.id
    : hovered?.kind === "consumer" && (consumerRows[e.consumerRow].id ?? consumerRows[e.consumerRow].label) === hovered.id);
  const sourceRows = new Set(highlighted.map((e) => e.serviceRow));
  const targetRows = new Set(highlighted.map((e) => e.consumerRow));
  const highlightedKeys = new Set(highlighted.map((e) => e.key));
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
          width: TOTAL_W + 40, maxWidth: "calc(92 * var(--zvw))", maxHeight: "calc(88 * var(--zvh))", overflow: "auto", padding: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-1)", minWidth: 0 }}>{t("title")}</div>
          <button
            onClick={onClose}
            style={{ background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)", cursor: "pointer", padding: "3px 10px", fontSize: 11, flexShrink: 0 }}
          >
            {t("close")}
          </button>
        </div>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 10, lineHeight: 1.5 }}>
          {t("help")}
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
                  data-highlighted={highlightedKeys.has(e.key)}
                  stroke={highlightedKeys.has(e.key) ? "var(--accent)" : e.color}
                  strokeWidth={highlightedKeys.has(e.key) ? 2.5 : 1.2} fill="none"
                  opacity={hovered ? highlightedKeys.has(e.key) ? 1 : 0.08 : 0.55}
                />
              );
            })}
          </svg>

          {rows.map((s, i) => {
            const id = s.id ?? s.name;
            return (
            <div key={id} tabIndex={0} data-highlighted={sourceRows.has(i) || (hovered?.kind === "source" && hovered.id === id)}
              title={`${statusSourceName(s, language)}${s.error ? ` · ${statusSourceError(s, language)}` : ""}\n${t("consumers", { list: edges.filter((e) => e.serviceRow === i).map((e) => consumerRows[e.consumerRow].label).join(sep) || t("none") })}`}
              onMouseEnter={() => setHovered({ kind: "source", id })} onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered({ kind: "source", id })} onBlur={() => setHovered(null)} style={{
              position: "absolute", left: 0, top: i * ROW_H, width: COL_W - 10, height: ROW_H - 2,
              display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-1)",
              background: sourceRows.has(i) || (hovered?.kind === "source" && hovered.id === id) ? "var(--accent-dim)" : "var(--bg-2)",
              border: `1px solid ${sourceRows.has(i) || (hovered?.kind === "source" && hovered.id === id) ? "var(--accent)" : "var(--border-2)"}`,
              opacity: !hovered || sourceRows.has(i) || (hovered.kind === "source" && hovered.id === id) ? 1 : 0.35,
              padding: "0 6px", overflow: "hidden",
            }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: STATUS_COLOR[s.status] }} />
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{statusSourceName(s, language)}</span>
            </div>
            );
          })}

          {consumerRows.map((c, i) => {
            const id = c.id ?? c.label;
            return (
            <div key={id} tabIndex={0} data-highlighted={targetRows.has(i) || (hovered?.kind === "consumer" && hovered.id === id)}
              title={`${c.label}\n${t("sources", { list: edges.filter((e) => e.consumerRow === i).map((e) => statusSourceName(rows[e.serviceRow], language)).join(sep) })}`}
              onMouseEnter={() => setHovered({ kind: "consumer", id })} onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered({ kind: "consumer", id })} onBlur={() => setHovered(null)} style={{
              position: "absolute", left: COL_W + GAP_W, top: i * ROW_H, width: COL_W - 10, height: ROW_H - 2,
              display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-1)",
              background: targetRows.has(i) || (hovered?.kind === "consumer" && hovered.id === id) ? "var(--accent-dim)" : "var(--bg-2)",
              border: `1px solid ${targetRows.has(i) || (hovered?.kind === "consumer" && hovered.id === id) ? "var(--accent)" : "var(--border-2)"}`,
              opacity: !hovered || targetRows.has(i) || (hovered.kind === "consumer" && hovered.id === id) ? 1 : 0.35,
              padding: "0 6px", overflow: "hidden",
            }}>
              <span style={{ fontSize: 8, color: "var(--text-3)", border: "1px solid var(--border-2)", padding: "0 3px", flexShrink: 0 }}>
                {t(`kind_${c.kind}`)}
              </span>
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.label}</span>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
