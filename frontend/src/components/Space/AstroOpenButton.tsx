/** 航天面板入口：打开「天文观测」浮窗工作台（与太阳工作区、发射统计同款按钮）。 */

import { MoonStar } from "lucide-react";
import { useAstroStore, type AstroTab } from "../../store/astroStore";

export default function AstroOpenButton({
  tab = "today",
  label = "天文观测工作台 · 日月事件 / 时序 / 光污染",
}: { tab?: AstroTab; label?: string }) {
  return (
    <button
      onClick={() => useAstroStore.getState().show(tab)}
      title="打开天文观测工作台：MET Norway 官方日月事件、未来逐日天文时间表、全球台址光污染对比"
      style={{
        display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "9px 8px",
        marginBottom: 10, border: "1px solid var(--border-2)", background: "var(--bg-2)",
        color: "var(--accent-hi)", cursor: "pointer", borderRadius: 0, fontSize: 12,
      }}
    >
      <MoonStar size={16} />{label}
    </button>
  );
}
