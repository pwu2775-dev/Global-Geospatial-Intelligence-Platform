/**
 * 灾害推演面板共用的小型展示组件——从 NuclearPanel.tsx 沉淀出来，供地震/洪水/
 * 海啸/野火/风暴 5 个新面板复用，避免每个面板都各写一份一样的 Row/Note/Card。
 * NuclearPanel.tsx 自己的同名本地实现不动，避免动它引入回归风险。
 */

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

const SOURCE_ZH: Record<string, string> = {
  weather: "气象", elevation: "高程", population: "人口/设施", terrain_shielding: "地形通视",
};

export function sourceZh(key: string): string {
  return SOURCE_ZH[key] ?? key;
}

export function DegradedNote({ sources }: { sources: Record<string, string> }) {
  const bad = Object.entries(sources).filter(([, v]) => v !== "ok" && v !== "skipped");
  if (!bad.length) return null;
  return (
    <Note text={`部分信源不可用：${bad.map(([k]) => sourceZh(k)).join("、")}。核心计算仍按公开模型算出，但对应的增强项已降级或缺失。`} />
  );
}
