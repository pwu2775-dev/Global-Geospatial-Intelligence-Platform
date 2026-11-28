/**
 * 没有 MapTiler 密钥时，底图目录会自动换成免密钥的兜底底图（CARTO 等，见 utils/basemapCatalog）。
 * 以前这个切换是静默的，用户只看到「旧底图」而不知道原因；这里写明是自动兜底，并给出去「密钥」面板填写的入口。
 * 桌面版安装包不再内置开发者的 VITE_MAPTILER_API_KEY，首次运行一定会走到这里。
 */
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import { useUIStore } from "../../store/uiStore";
import { useI18n } from "../../i18n";

export default function KeylessBasemapNotice({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  if (hasAnyMaptilerKey()) return null;
  return (
    <div role="note" className="ggip-keyless-basemap" style={{
      fontSize: compact ? 10 : 11, lineHeight: 1.55, color: "var(--text-3)",
      padding: compact ? "0 2px" : "6px 8px", margin: compact ? "-6px 0 12px" : "0 0 6px",
      border: compact ? "none" : "1px dashed var(--border-2)", minWidth: 0, overflowWrap: "break-word",
    }}>
      {t("basemap.keyless")}{" "}
      <button
        onClick={() => useUIStore.setState({ sidebarTab: "keys" })}
        style={{
          padding: 0, border: "none", background: "transparent", cursor: "pointer",
          color: "var(--accent-hi)", fontSize: "inherit", textDecoration: "underline", textUnderlineOffset: 2,
        }}
      >{t("basemap.keylessGo")}</button>
    </div>
  );
}
