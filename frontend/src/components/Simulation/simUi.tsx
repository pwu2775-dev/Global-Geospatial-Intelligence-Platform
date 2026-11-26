/**
 * 灾害推演面板共用的小型展示组件——从 NuclearPanel.tsx 沉淀出来，供地震/洪水/
 * 海啸/野火/风暴 5 个新面板复用，避免每个面板都各写一份一样的 Row/Note/Card。
 * NuclearPanel.tsx 自己的同名本地实现不动，避免动它引入回归风险。
 */

import { Download } from "lucide-react";
import { sortedUniqueSteps } from "../../utils/timeStepFilter";
import { buildSimExportFilename } from "../../utils/simExport";
import { useCatalog } from "../../i18n/catalog";
import { P6B_SIM_UI_TEXT, P6B_SOURCE_KEY } from "../../i18n/catalogs/p6bSimUi";

export const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 11, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-2)",
});

export function Row({ label, value, dim }: { label: string; value: string; dim?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 11, padding: "3px 0" }}>
      <span style={{ color: "var(--text-3)", flexShrink: 0 }}>{label}</span>
      <span style={{
        fontFamily: "var(--font-mono)", color: dim ? "var(--text-3)" : "var(--text-1)",
        textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>{value}</span>
    </div>
  );
}

export function Note({ text, tone = "warn" }: { text: string; tone?: "warn" | "info" }) {
  const color = tone === "warn" ? "var(--elevated, #d8a840)" : "var(--text-3)";
  return (
    <div style={{ fontSize: 9.5, lineHeight: 1.65, color, borderLeft: `2px solid ${color}`, paddingLeft: 6, marginTop: 8 }}>
      {text}
    </div>
  );
}

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 14 }}>
      <div className="section-label">{title}</div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
        {children}
      </div>
    </div>
  );
}

export function ListRow({ left, right, sub }: { left: React.ReactNode; right: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", gap: 8,
      fontSize: 11, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
    }}>
      <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {left}{sub}
      </span>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)", flexShrink: 0 }}>{right}</span>
    </div>
  );
}

/**
 * 时间步进度条——用于海啸到达时间环/野火多时间步蔓延这类"后端本来就按多个
 * 时间点一次性返回全部要素"的推演：拖动只是在前端筛选已经算好的要素，
 * 不发新请求也不用重算物理。`steps` 是从结果里提取出的真实时间点（如
 * [1,3,6,12]），滑块只能停在这些真实存在的时间点上，不编造中间值。
 */
export function TimeStepSlider({ steps: rawSteps, value, onChange, unit }: {
  steps: number[]; value: number | null; onChange: (v: number) => void; unit?: string;
}) {
  const tx = useCatalog(P6B_SIM_UI_TEXT, "p6bSimUi");
  const unitText = unit ?? tx("hoursUnit");
  // 调用方传入的顺序不一定是升序（部分推演的 features 数组本来就按"由外向内"
  // 即由大到小排布，是为了渲染时外圈不遮挡内圈）——tsunami 的 features 顺序
  // 就是反的，曾经因为进度条直接按索引取值导致拖动对应到错误的时间点，
  // 见 utils/timeStepFilter.ts 的 sortedUniqueSteps
  const steps = sortedUniqueSteps(rawSteps);
  if (steps.length <= 1) return null;
  const current = value ?? steps[steps.length - 1];
  const idx = Math.max(0, steps.indexOf(current));
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
        <span>{tx("timeProgress")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{current} {unitText}</span>
      </div>
      <input type="range" min={0} max={steps.length - 1} step={1} value={idx}
        onChange={(e) => onChange(steps[Number(e.target.value)])}
        style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>
        <span>{steps[0]} {unitText}</span>
        <span>{steps[steps.length - 1]} {unitText}</span>
      </div>
    </div>
  );
}

export function DegradedNote({ sources }: { sources: Record<string, string> }) {
  const tx = useCatalog(P6B_SIM_UI_TEXT, "p6bSimUi");
  const bad = Object.entries(sources).filter(([, v]) => v !== "ok" && v !== "skipped");
  if (!bad.length) return null;
  const names = bad
    .map(([k]) => (P6B_SOURCE_KEY[k] ? tx(P6B_SOURCE_KEY[k]) : k))
    .join(tx("listSep"));
  return <Note text={tx("degradedNote", { sources: names })} />;
}

/**
 * 导出完整推演结果为 JSON——地震/洪水/海啸/野火/风暴/人员疏散六个面板共用，
 * 与 NuclearPanel.tsx 自己的本地实现（因当量/爆炸方式等专属字段独立保留）
 * 是同一套文件命名规则与 payload 外壳（exported_at/export_source + 原始
 * 结果全量字段），保持导出文件在不同推演类型之间的格式一致。
 */
export function exportSimulationResult(
  result: unknown, simNameZh: string, lat: number, lon: number,
): void {
  const exportedAt = new Date().toISOString();
  const payload = { exported_at: exportedAt, export_source: `GGIP ${simNameZh}`, ...(result as object) };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = buildSimExportFilename(simNameZh, lat, lon, exportedAt);
  a.click();
  URL.revokeObjectURL(a.href);
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  const tx = useCatalog(P6B_SIM_UI_TEXT, "p6bSimUi");
  return (
    <button onClick={onClick} style={{
      ...segBtn(false), width: "100%", marginTop: 14, display: "flex",
      alignItems: "center", justifyContent: "center", gap: 6,
    }}>
      <Download size={13} strokeWidth={1.8} />{tx("exportButton")}
    </button>
  );
}
