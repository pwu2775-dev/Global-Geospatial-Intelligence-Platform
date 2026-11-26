/**
 * 横向柱状排名：排放前 15 国 / 城市空气质量。行高固定、标签列固定宽度并截断，侧栏 400px 内不溢出。
 * 命中区为整行；onRowClick 存在时行可点击（键盘 Enter/空格同效）。
 */

import { useState } from "react";
import ChartFrame from "../../Analysis/urbanThermal/charts/ChartFrame";
import { useCatalog } from "../../../i18n/catalog";
import { CLIMATE_TRENDS_UI } from "../../../i18n/catalogs/climateTrendsUi";
import { SourceNote } from "./common";

export interface BarItem {
  key: string;
  label: string;
  value: number;
  /** 显示用的数值文本（已格式化、含单位或占比） */
  valueText: string;
  /** 缺省用 var(--ut-s1) */
  color?: string;
  /** 悬停/无障碍附加说明 */
  detail?: string;
}

export interface BarRankingProps {
  title: string;
  subtitle?: string;
  items: BarItem[];
  source: { name: string; url?: string | null; fetchedAt: string | null };
  footNote?: string | null;
  onRowClick?: (item: BarItem) => void;
  valueHead: string;
  /** 撑满父容器高度（等高卡片网格用）：行列表在实测高度内滚动。缺省 false。 */
  fill?: boolean;
}

const ROW_H = 22;
const LABEL_W = 92;
const VALUE_W = 92;

export default function BarRanking({ title, subtitle, items, source, footNote, onRowClick, valueHead, fill }: BarRankingProps) {
  const tx = useCatalog(CLIMATE_TRENDS_UI, "climateTrends");
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const max = Math.max(0, ...items.map((i) => i.value));
  const table = { head: [tx("colIndex"), tx("colName"), valueHead], rows: items.map((it, i) => [i + 1, it.label, it.valueText]) };
  return (
    <ChartFrame fill={fill} title={title} subtitle={subtitle} table={table}
      footnote={<SourceNote name={source.name} url={source.url} fetchedAt={source.fetchedAt} extra={footNote} />}>
      {() => (
        <div role="list" aria-label={title}
          style={fill ? { height: "100%", overflow: "auto", minHeight: 160 } : undefined}>
          {items.map((it, i) => {
            const pct = max > 0 ? Math.max(0, (it.value / max) * 100) : 0;
            const clickable = !!onRowClick;
            return (
              <div key={it.key} role="listitem" data-testid="bar-row" title={it.detail ?? tx("rowTitle", { label: it.label, value: it.valueText })}
                tabIndex={clickable ? 0 : undefined}
                onClick={clickable ? () => onRowClick!(it) : undefined}
                onKeyDown={clickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick!(it); } } : undefined}
                onMouseEnter={() => setHoverKey(it.key)} onMouseLeave={() => setHoverKey(null)}
                style={{
                  display: "flex", alignItems: "center", gap: 6, height: ROW_H, cursor: clickable ? "pointer" : "default",
                  background: hoverKey === it.key ? "var(--ut-grid)" : "transparent", padding: "0 2px",
                }}>
                <span style={{ width: 16, textAlign: "right", fontSize: 10, color: "var(--ut-muted)", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                <span style={{ width: LABEL_W, fontSize: 11, color: "var(--ut-ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flexShrink: 0 }}>{it.label}</span>
                <span style={{ flex: 1, minWidth: 20, height: 10, background: "var(--ut-grid)", position: "relative" }}>
                  <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct}%`, background: it.color ?? "var(--ut-s1)" }} />
                </span>
                <span style={{ width: VALUE_W, textAlign: "right", fontSize: 10.5, color: "var(--ut-ink2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{it.valueText}</span>
              </div>
            );
          })}
          {!items.length && <div role="status" style={{ fontSize: 11, color: "var(--ut-muted)", padding: "10px 0" }}>{tx("noRows")}</div>}
          </div>
      )}
    </ChartFrame>
  );
}
