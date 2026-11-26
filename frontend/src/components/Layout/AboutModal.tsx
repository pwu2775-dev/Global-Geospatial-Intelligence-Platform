/**
 * "关于"弹窗：侧栏图标条最下方、"首页"按钮上方的入口。展示项目图标、简介与
 * 主要数据信源分类清单。信源清单按 backend/app/api/v1/status.py 的真实分类
 * 与登记表整理（而非凭印象编），完整探测结果仍以「状态」标签页的实时列表为准。
 */

import { X } from "lucide-react";
import FadeModal from "../common/FadeModal";
import { LanguageSelect } from "../common/LanguageSwitcher";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { ABOUT_SOURCE_GROUPS, ABOUT_SOURCES } from "../../i18n/catalogs/aboutSources";

export default function AboutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const src = useCatalog(ABOUT_SOURCES, "aboutSources");
  return (
    <FadeModal open={open} onClose={onClose} maxWidth={560}>
      <div style={{
        display: "flex", alignItems: "flex-start", gap: 14, padding: "20px 22px 16px",
        borderBottom: "1px solid var(--border)",
      }}>
        <img src="/ggip-favicon.svg" alt="GGIP" width={48} height={48} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-1)", letterSpacing: "0.04em", overflowWrap: "anywhere", lineHeight: 1.35 }}>
            GGIP · {t("common.appSubtitle")}
          </div>
          <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 3, letterSpacing: "0.03em", overflowWrap: "anywhere" }}>
            Global Geospatial Intelligence Platform
          </div>
        </div>
        <LanguageSelect style={{ color: "var(--text-2)", borderColor: "var(--border-2)", fontSize: 10 }} />
        <button onClick={onClose} title={t("common.close")} style={{
          flexShrink: 0, border: "none", background: "transparent", color: "var(--text-3)", cursor: "pointer",
          padding: 4, display: "flex",
        }}>
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>

      <div style={{ padding: "16px 22px" }}>
        <div style={{ fontSize: 11.5, lineHeight: 1.85, color: "var(--text-2)", marginBottom: 18 }}>
          <p style={{ margin: "0 0 10px" }}>{t("about.intro1")}</p>
          <p style={{ margin: 0 }}>{t("about.intro2")}</p>
        </div>

        <div className="section-label" style={{ marginBottom: 8 }}>{t("about.sourcesLabel")}</div>
        {ABOUT_SOURCE_GROUPS.map((g) => (
            <div key={g.title} style={{ marginBottom: 9 }}>
              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3, overflowWrap: "anywhere" }}>{src(g.title)}</div>
              <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.7, overflowWrap: "anywhere" }}>
                {g.items.map((id) => src(id)).join(" · ")}
              </div>
            </div>
          ))}

          <div style={{
            fontSize: 9.5, lineHeight: 1.7, color: "var(--text-3)",
            marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-2)",
          }}>
            {t("about.thanks")}
          </div>
        </div>
    </FadeModal>
  );
}
