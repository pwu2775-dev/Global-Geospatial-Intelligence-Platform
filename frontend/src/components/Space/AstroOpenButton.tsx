/** 航天面板入口：打开「天文观测」浮窗工作台（与太阳工作区、发射统计同款按钮）。 */

import { MoonStar } from "lucide-react";
import { useAstroStore, type AstroTab } from "../../store/astroStore";
import { useI18n } from "../../i18n";

export default function AstroOpenButton({
  tab = "today",
  label,
}: { tab?: AstroTab; label?: string }) {
  const { t } = useI18n();
  return (
    <button
      onClick={() => useAstroStore.getState().show(tab)}
      title={t("workspace.astroTitle")}
      style={{
        display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "9px 8px",
        marginBottom: 10, border: "1px solid var(--border-2)", background: "var(--bg-2)",
        color: "var(--accent-hi)", cursor: "pointer", borderRadius: 0, fontSize: 12,
      }}
    >
      <MoonStar size={16} />{label ?? t("workspace.astroLabel")}
    </button>
  );
}
