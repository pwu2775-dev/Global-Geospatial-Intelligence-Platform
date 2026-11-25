/** 航天面板入口：打开「统计与分析」浮窗工作台（与太阳工作区同款按钮）。 */

import { BarChart3 } from "lucide-react";
import { useLaunchAnalyticsStore } from "../../store/launchAnalyticsStore";
import { useI18n } from "../../i18n";

export default function LaunchAnalyticsOpenButton() {
  const { t } = useI18n();
  return (
    <button onClick={() => useLaunchAnalyticsStore.getState().show("overview")}
      title={t("workspace.launchAnalyticsTitle")}
      style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "9px 8px",
        marginBottom: 10, border: "1px solid var(--border-2)", background: "var(--bg-2)",
        color: "var(--accent-hi)", cursor: "pointer", borderRadius: 0, fontSize: 12 }}>
      <BarChart3 size={16} />{t("workspace.launchAnalytics")}
    </button>
  );
}
