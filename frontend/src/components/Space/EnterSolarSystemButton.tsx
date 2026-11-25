/**
 * 太阳系工作区入口。四处共用同一个组件，文案与图标一致：
 * - sidebar：侧栏「图层 › 视图模式」，与「三维地球 Cesium」入口并列；
 * - panel：航天面板顶部，与太阳活动 / 发射统计 / 天文观测工作台同款（图标 + 文字）；
 * - toolbar：天文观测工作台「行星天象」工具条里的紧凑按钮；
 * - overlay：地球 Cesium 工作区左上角，与「返回二维」并列。
 * target 可选：带上则进入后直接聚焦该天体（DE440 / Horizons 数字 id，经分享参数恢复）。
 */
import { Orbit } from "lucide-react";
import { useI18n } from "../../i18n";
import { useEngineStore } from "../../store/engineStore";

export type EnterSolarVariant = "sidebar" | "panel" | "toolbar" | "overlay";

export function enterSolarSystem(target?: number) {
  if (typeof target === "number") {
    const url = new URL(window.location.href);
    url.searchParams.set("engine", "solar-system");
    url.searchParams.set("target", String(target));
    window.history.replaceState(null, "", url.toString());
  }
  useEngineStore.getState().setEngine("solar-system");
}

const STYLES: Record<EnterSolarVariant, React.CSSProperties> = {
  sidebar: { display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 6, width: "100%", padding: "7px 8px", cursor: "pointer", fontSize: 11, border: "1px dashed var(--accent)", background: "transparent", color: "var(--accent-hi)", letterSpacing: "0.02em" },
  panel: { display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "9px 8px", marginBottom: 10, border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--accent-hi)", cursor: "pointer", borderRadius: 0, fontSize: 12 },
  toolbar: { display: "inline-flex", alignItems: "center", gap: 5 },
  overlay: { display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 12px", cursor: "pointer", color: "var(--text-1)", background: "color-mix(in srgb, var(--bg-1) 82%, transparent)", border: "1px solid var(--border-2)", fontSize: 12, fontWeight: 600, letterSpacing: "0.02em", backdropFilter: "blur(8px)" },
};

export default function EnterSolarSystemButton({ variant = "sidebar", label, target }: { variant?: EnterSolarVariant; label?: string; target?: number }) {
  const { t } = useI18n();
  const size = variant === "panel" ? 16 : variant === "overlay" ? 15 : 13;
  return (
    <button type="button" onClick={() => enterSolarSystem(target)} title={t("workspace.solarTitle")} style={STYLES[variant]}>
      <Orbit size={size} strokeWidth={1.6} aria-hidden />
      {label ?? (variant === "panel" ? t("workspace.solarPanelLabel") : t("workspace.solarLabel"))}
    </button>
  );
}
