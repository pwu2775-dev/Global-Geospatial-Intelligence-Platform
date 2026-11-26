/**
 * 语言切换器：紧凑的下拉/分段控件，寄放在首页右上角状态区、外观面板等处。
 * 三种语言各自用本语言显示名（简体中文 / English / 日本語），不引入新视觉风格。
 *
 * 支持两种形态：
 *  - compact：无边框的极小下拉（适合顶栏 / 首页 HUD，不挤占城市时钟栏宽度）
 *  - segmented：与外观面板「主题」同款的分段单选（适合面板内与其他设置并列）
 */

import { useI18n } from "../../i18n";
import { LANGUAGES } from "../../i18n";
import type { Language } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { P6A_COMMON } from "../../i18n/catalogs/p6aCommon";

const NATIVE_LABEL: Record<Language, string> = {
  "zh-CN": "languageNativeZh",
  en: "languageNativeEn",
  ja: "languageNativeJa",
};

/** 紧凑下拉：一个当前语言缩写 + 原生语言名的选择框，鹤立不占宽度。 */
export function LanguageSelect({ style }: { style?: React.CSSProperties }) {
  const { language, setLanguage, t } = useI18n();
  const tx = useCatalog(P6A_COMMON, "p6aCommon");
  return (
    <select
      aria-label={t("appearance.language")}
      value={language}
      onChange={(e) => setLanguage(e.target.value as Language)}
      style={{
        appearance: "none",
        WebkitAppearance: "none",
        background: "transparent",
        color: "var(--accent-hi, var(--text-1))",
        border: "1px solid var(--border-strong, var(--border))",
        borderRadius: 0,
        padding: "3px 22px 3px 7px",
        fontSize: 10,
        fontFamily: "inherit",
        letterSpacing: "0.04em",
        cursor: "pointer",
        // 自绘下拉箭头，保持直角贴边的终端风格
        backgroundImage: "linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%)",
        backgroundPosition: "calc(100% - 9px) 55%, calc(100% - 5px) 55%",
        backgroundSize: "4px 4px, 4px 4px",
        backgroundRepeat: "no-repeat",
        ...style,
      }}
    >
      {LANGUAGES.map((l) => (
        <option key={l.id} value={l.id}>{tx(NATIVE_LABEL[l.id])}</option>
      ))}
    </select>
  );
}

/** 分段单选（外观面板用，与「主题」Segmented 视觉一致）。 */
export function LanguageSegmented() {
  const { language, setLanguage, t } = useI18n();
  const tx = useCatalog(P6A_COMMON, "p6aCommon");
  return (
    <div role="radiogroup" aria-label={t("appearance.language")} style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1 }}>
      {LANGUAGES.map((l) => {
        const active = language === l.id;
        return (
          <button
            key={l.id}
            role="radio"
            aria-checked={active}
            onClick={() => setLanguage(l.id)}
            style={{
              padding: "7px 4px",
              cursor: "pointer",
              fontSize: 12,
              border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`,
              background: active ? "var(--accent-dim)" : "transparent",
              color: active ? "var(--accent-hi)" : "var(--text-2)",
              fontWeight: active ? 700 : 400,
            }}
          >
            {tx(NATIVE_LABEL[l.id])}
          </button>
        );
      })}
    </div>
  );
}
