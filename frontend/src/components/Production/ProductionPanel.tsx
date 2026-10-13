import { Factory, Sprout, Cog, Construction } from "lucide-react";

export default function ProductionPanel() {
  return <section style={{ padding: 14, color: "var(--text-1)", fontSize: 12 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}><Factory size={20} /><strong>生产与生产力</strong></div>
    <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: 14, lineHeight: 1.8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-2)" }}><Construction size={16} />建设中</div>
      <p>用于展示农业、工业及生产力要素，逐步加入生产活动监测与分析。</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, color: "var(--text-2)" }}><span><Sprout size={14} style={{ verticalAlign: "middle" }} /> 农业</span><span><Cog size={14} style={{ verticalAlign: "middle" }} /> 工业</span><span>生产力要素</span></div>
    </div>
  </section>;
}
