/**
 * 外观设置面板：界面风格（经典 / 战术终端 / HUD 浮层）、主题（含跟随系统）/ 强调色（含可读性提示）/ 字体（带实际预览）/ 界面缩放 / 动效 / 三维视效 /
 * 街景 / 太阳系泛光，以及配置的导出导入与一键恢复默认。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAppearanceStore, ACCENT_PRESETS, FONT_LABELS, MOTION_LABELS, UI_STYLE_LABELS, MAP_LABEL_LANGUAGE_LABELS, DEFAULTS, EXTRA_DEFAULTS, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP,
  buildAppearanceConfig, parseAppearanceConfig, type AppearanceConfig, type ExtraAppearanceFlags, type MapLabelLanguage, type MotionMode, type UiStyle, type UiLanguage,
} from "../../store/appearanceStore";
import { useLanguageStore, LANGUAGES, formatNumber, type Language } from "../../i18n";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { MAP_LABEL_OPTION_KEYS, P8_MAP_LABELS } from "../../i18n/catalogs/p8MapLabels";
import { useMapStore } from "../../store/mapStore";
import { useStreetviewStore } from "../../store/streetviewStore";
import { accentAdjusted, themeAccent } from "../../utils/themeContrast";
import SettingsTransfer from "./SettingsTransfer";

const SOLAR_BLOOM_KEY = "ggip-solar-bloom";
const readSolarBloom = (): boolean => {
  try { const v = window.localStorage.getItem(SOLAR_BLOOM_KEY); return v === null ? EXTRA_DEFAULTS.solarBloom : JSON.parse(v) === true; } catch { return EXTRA_DEFAULTS.solarBloom; }
};
const writeSolarBloom = (v: boolean) => { try { window.localStorage.setItem(SOLAR_BLOOM_KEY, JSON.stringify(v)); } catch { /* 隐私模式等 */ } };

const hint: React.CSSProperties = { fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 };

/** 枚举连接符：中文、日文用顿号，英文用逗号加空格。 */
const LIST_SEPARATOR: Record<Language, string> = { "zh-CN": "、", en: ", ", ja: "、" };

/** 开关：无障碍语义（role=switch），颜色跟随强调色。 */
function Switch({ label, desc, on, onChange }: { label: string; desc?: string; on: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 9 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: "var(--text-1)", fontWeight: 600 }}>{label}</div>
        {desc && <div style={hint}>{desc}</div>}
      </div>
      <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} title={on ? t("appearance.clickDisable") : t("appearance.clickEnable")} style={{
        flexShrink: 0, width: 36, height: 20, borderRadius: 10, cursor: "pointer", position: "relative",
        border: `1px solid ${on ? "var(--accent-hi)" : "var(--border-2)"}`,
        background: on ? "var(--accent-dim)" : "var(--bg-2)",
      }}>
        <span style={{
          position: "absolute", top: 2, left: on ? 18 : 2, width: 14, height: 14,
          borderRadius: "50%", background: on ? "var(--accent-hi)" : "var(--text-3)", transition: "left 0.12s",
        }} />
      </button>
    </div>
  );
}

/** 单选按钮组（分段）。 */
function Segmented<T extends string>({ label, value, options, onChange, columns }: {
  label: string; value: T | null; columns?: number;
  options: { id: T; name: string; sub?: string; style?: React.CSSProperties }[]; onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: "grid", gridTemplateColumns: `repeat(${columns ?? options.length}, 1fr)`, gap: 1 }}>
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button key={o.id} role="radio" aria-checked={active} onClick={() => onChange(o.id)} style={{
            padding: o.sub ? "8px 6px" : "7px 4px", cursor: "pointer", fontSize: 12,
            border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`,
            background: active ? "var(--accent-dim)" : "transparent",
            color: active ? "var(--accent-hi)" : "var(--text-2)", fontWeight: active ? 700 : 400,
            display: "flex", flexDirection: "column", alignItems: "center", gap: 2, ...o.style,
          }}>
            <span>{o.name}</span>
            {o.sub && <span style={{ fontSize: 9, fontWeight: 400, color: active ? "var(--accent-hi)" : "var(--text-3)" }}>{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 界面风格缩略图：用色块示意顶栏、侧栏、地图与面板的关系（不依赖当前主题，固定暗色示意）。 */
function StylePreview({ id }: { id: UiStyle }) {
  const map = "linear-gradient(135deg, #1b2a3a 0%, #24384d 55%, #16222f 100%)";
  const box = (s: React.CSSProperties): React.CSSProperties => ({ position: "absolute", ...s });
  if (id === "classic") {
    return (
      <span aria-hidden style={{ position: "relative", display: "block", height: 54, background: map, overflow: "hidden" }}>
        <span style={box({ left: 0, right: 0, top: 0, height: 7, background: "#0c0c0c", borderBottom: "1px solid #2a2a2a" })} />
        <span style={box({ left: 0, top: 7, bottom: 5, width: 30, background: "#0c0c0c", borderRight: "1px solid #2a2a2a" })} />
        <span style={box({ left: 4, top: 12, width: 22, height: 2, background: "#888" })} />
        <span style={box({ left: 4, top: 17, width: 16, height: 2, background: "#555" })} />
        <span style={box({ left: 21, top: 22, width: 6, height: 3, background: "#44ff88" })} />
        <span style={box({ left: 0, right: 0, bottom: 0, height: 5, background: "#050a14" })} />
      </span>
    );
  }
  if (id === "tactical") {
    return (
      <span aria-hidden style={{ position: "relative", display: "block", height: 54, background: map, overflow: "hidden" }}>
        <span style={box({ left: 0, right: 0, top: 0, height: 7, background: "#111419", borderBottom: "1px solid #262c35" })} />
        <span style={box({ left: 0, top: 7, bottom: 5, width: 32, background: "#111419", borderRight: "1px solid #262c35" })} />
        <span style={box({ left: 0, top: 11, width: 32, height: 6, background: "linear-gradient(90deg, rgba(68,255,136,.18), transparent)" })} />
        <span style={box({ left: 0, top: 11, width: 1.5, height: 6, background: "#44ff88" })} />
        <span style={box({ left: 4, top: 13, width: 16, height: 2, background: "#e6e9ee" })} />
        <span style={box({ left: 4, top: 21, width: 18, height: 2, background: "#868e99" })} />
        <span style={box({ left: 24, top: 12, width: 6, height: 4, borderRadius: 1, background: "#44ff88" })} />
        <span style={box({ left: 0, right: 0, bottom: 0, height: 5, background: "#0f1216" })} />
      </span>
    );
  }
  return (
    <span aria-hidden style={{ position: "relative", display: "block", height: 54, background: map, overflow: "hidden" }}>
      <span style={box({ left: 3, right: 3, top: 3, height: 6, borderRadius: 2, background: "rgba(15,18,23,.82)", border: "1px solid rgba(255,255,255,.1)" })} />
      <span style={box({ left: 3, top: 12, bottom: 10, width: 28, borderRadius: 2, background: "rgba(15,18,23,.82)", border: "1px solid rgba(255,255,255,.1)" })} />
      <span style={box({ left: 7, top: 16, width: 16, height: 2, background: "#e6e9ee" })} />
      <span style={box({ left: 7, top: 22, width: 12, height: 2, background: "#868e99" })} />
      <span style={box({ right: 3, top: 12, bottom: 10, width: 20, borderRadius: 2, background: "rgba(15,18,23,.82)", border: "1px solid rgba(255,255,255,.1)" })} />
      <span style={box({ left: 3, right: 3, bottom: 3, height: 4, borderRadius: 2, background: "rgba(15,18,23,.82)" })} />
    </span>
  );
}

// 字体预览用的实际字体栈（与 FONT_VARS 一致；默认项用 CSS 变量，随全局 --font-cn 变化）
const FONT_PREVIEW: Record<string, string> = {
  default: "var(--font-cn), sans-serif",
  sans: "'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,'Noto Sans SC Variable','PingFang SC','Microsoft YaHei UI',sans-serif",
  mono: "'Cascadia Code','JetBrains Mono','Consolas','Noto Sans SC Variable','PingFang SC','Microsoft YaHei UI',monospace",
  serif: "Georgia,'Times New Roman','Noto Serif SC Variable','Songti SC','Source Han Serif SC',serif",
};

export default function AppearancePanel() {
  const { theme, followSystemTheme, accent, font, zoom, modalFx, motion, uiStyle, mapLabelLanguage,
    setTheme, setFollowSystemTheme, setAccent, setFont, setZoom, setModalFx, setMotion, setUiStyle, setMapLabelLanguage } = useAppearanceStore();
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const { t } = useI18n();
  const tMapLabel = useCatalog(P8_MAP_LABELS, "p8MapLabels");
  const atmosphere = useMapStore((s) => s.globeAtmosphere);
  const starfield = useMapStore((s) => s.globeStarfield);
  const advancedFx = useMapStore((s) => s.globeAdvancedFx);
  const setGlobeAtmosphere = useMapStore((s) => s.setGlobeAtmosphere);
  const setGlobeStarfield = useMapStore((s) => s.setGlobeStarfield);
  const setGlobeAdvancedFx = useMapStore((s) => s.setGlobeAdvancedFx);
  const mapillaryProgressiveDetail = useStreetviewStore((s) => s.progressiveDetail);
  const setMapillaryProgressiveDetail = useStreetviewStore((s) => s.setProgressiveDetail);
  const [solarBloom, setSolarBloomState] = useState(readSolarBloom);
  const setSolarBloom = (v: boolean) => { setSolarBloomState(v); writeSolarBloom(v); };
  const [showPicker, setShowPicker] = useState(false);
  const [showBackup, setShowBackup] = useState(false);

  const extra: ExtraAppearanceFlags = {
    globeAtmosphere: atmosphere, globeStarfield: starfield, globeAdvancedFx: advancedFx,
    mapillaryProgressiveDetail, solarBloom,
  };
  const applyExtra = (e: ExtraAppearanceFlags) => {
    setGlobeAtmosphere(e.globeAtmosphere); setGlobeStarfield(e.globeStarfield); setGlobeAdvancedFx(e.globeAdvancedFx);
    setMapillaryProgressiveDetail(e.mapillaryProgressiveDetail); setSolarBloom(e.solarBloom);
  };
  const applyConfig = (c: AppearanceConfig) => {
    // 先设主题再设「跟随系统」：setTheme 会把跟随关掉，所以顺序不能反
    setTheme(c.theme); if (c.followSystemTheme) setFollowSystemTheme(true);
    setAccent(c.accent); setFont(c.font); setZoom(c.zoom); setModalFx(c.modalFx); setMotion(c.motion); setUiStyle(c.uiStyle);
    if (c.mapLabelLanguage) setMapLabelLanguage(c.mapLabelLanguage);
    if (c.language) setLanguage(c.language as UiLanguage);
    applyExtra(c.extra);
  };

  const isDefault = theme === DEFAULTS.theme && followSystemTheme === DEFAULTS.followSystemTheme
    && accent.toLowerCase() === DEFAULTS.accent && font === DEFAULTS.font && zoom === DEFAULTS.zoom
    && modalFx === DEFAULTS.modalFx && motion === DEFAULTS.motion && uiStyle === DEFAULTS.uiStyle
    && mapLabelLanguage === DEFAULTS.mapLabelLanguage && language === "zh-CN"
    && (Object.keys(EXTRA_DEFAULTS) as (keyof ExtraAppearanceFlags)[]).every((k) => extra[k] === EXTRA_DEFAULTS[k]);
  const resetAll = () => {
    setTheme(DEFAULTS.theme); setAccent(DEFAULTS.accent); setFont(DEFAULTS.font); setZoom(DEFAULTS.zoom);
    setModalFx(DEFAULTS.modalFx); setMotion(DEFAULTS.motion); setUiStyle(DEFAULTS.uiStyle); setMapLabelLanguage(DEFAULTS.mapLabelLanguage); setLanguage("zh-CN"); applyExtra(EXTRA_DEFAULTS);
  };

  const shownAccent = themeAccent(accent, theme);
  const adjusted = accentAdjusted(accent, theme);

  return (
    <div style={{ fontSize: 12 }}>
      {/* 界面风格 */}
      <div className="section-label">{t("appearance.uiStyle")}</div>
      <div role="radiogroup" aria-label={t("appearance.uiStyle")} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 6, marginBottom: 6 }}>
        {UI_STYLE_LABELS.map((u) => {
          const active = uiStyle === u.id;
          return (
            <button key={u.id} role="radio" aria-checked={active} onClick={() => setUiStyle(u.id)} title={t(`appearance.options.uiStyle.${u.id}.hint` as "appearance.options.uiStyle.classic.hint")} style={{
              padding: 6, cursor: "pointer", textAlign: "left", background: active ? "var(--accent-dim)" : "transparent",
              border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`, color: active ? "var(--accent-hi)" : "var(--text-2)",
              display: "flex", flexDirection: "column", gap: 6,
            }}>
              <StylePreview id={u.id} />
              <span style={{ fontSize: 12, fontWeight: active ? 700 : 400 }}>{t(`appearance.options.uiStyle.${u.id}.name` as "appearance.options.uiStyle.classic.name")}</span>
            </button>
          );
        })}
      </div>
      <div style={{ ...hint, marginBottom: 16 }}>
        {t(`appearance.options.uiStyle.${uiStyle}.hint` as "appearance.options.uiStyle.classic.hint")} {t("appearance.uiStyleNote")}
      </div>

      {/* 界面语言 */}
      <div className="section-label">{t("appearance.language")}</div>
      <div role="radiogroup" aria-label={t("appearance.language")} style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1, marginBottom: 6 }}>
        {LANGUAGES.map((l) => {
          const active = language === l.id;
          return (
            <button key={l.id} role="radio" aria-checked={active} onClick={() => setLanguage(l.id)}
              title={l.label} style={{
                padding: "7px 4px", cursor: "pointer", fontSize: 12,
                border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`,
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : "var(--text-2)", fontWeight: active ? 700 : 400,
              }}>
              {l.label}
            </button>
          );
        })}
      </div>
      <div style={{ ...hint, marginBottom: 16 }}>{t("appearance.languageHint")}</div>

      <div className="section-label">{tMapLabel("title")}</div>
      <Segmented<MapLabelLanguage> label={tMapLabel("title")} value={mapLabelLanguage} columns={3}
        options={MAP_LABEL_LANGUAGE_LABELS.map((l) => {
          const keys = MAP_LABEL_OPTION_KEYS[l.id];
          return { id: l.id, name: tMapLabel(keys.name), sub: tMapLabel(keys.sub) };
        })}
        onChange={setMapLabelLanguage} />
      <div style={{ ...hint, margin: "6px 0 16px" }}>{tMapLabel("note")}</div>

      {/* 主题 */}
      <div className="section-label">{t("appearance.theme")}</div>
      <div style={{ marginBottom: 6 }}>
        <Segmented label={t("appearance.theme")} value={followSystemTheme ? "system" : theme} columns={3}
          options={[
            { id: "dark", name: t("appearance.options.theme.dark.name"), sub: t("appearance.options.theme.dark.sub") },
            { id: "light", name: t("appearance.options.theme.light.name"), sub: t("appearance.options.theme.light.sub") },
            { id: "system", name: t("appearance.options.theme.system.name"), sub: t("appearance.options.theme.system.sub") },
          ]}
          onChange={(id) => (id === "system" ? setFollowSystemTheme(true) : setTheme(id))} />
      </div>
      <div style={{ ...hint, marginBottom: 16 }}>
        {followSystemTheme ? t("appearance.themeFollowOn") : t("appearance.themeFollowOff")}
      </div>

      {/* 强调色 */}
      <div className="section-label">{t("appearance.accent")}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }} role="radiogroup" aria-label={t("appearance.accent")}>
        {ACCENT_PRESETS.map((p) => {
          const active = accent.toLowerCase() === p.c.toLowerCase();
          return (
            <button key={p.c} role="radio" aria-checked={active} aria-label={t(`appearance.options.accent.${p.key}` as "appearance.options.accent.green")} onClick={() => setAccent(p.c)} title={t(`appearance.options.accent.${p.key}` as "appearance.options.accent.green")} style={{
              width: 26, height: 26, cursor: "pointer", borderRadius: "50%",
              background: p.c, border: `2px solid ${active ? "var(--text-1)" : "transparent"}`,
              boxShadow: active ? `0 0 0 2px ${p.c}` : "none",
            }} />
          );
        })}
        {/* 自定义颜色（页面内置色盘） */}
        <button onClick={() => setShowPicker((o) => !o)} title={t("appearance.customColor")} aria-label={t("appearance.customColor")} aria-expanded={showPicker} style={{
          width: 26, height: 26, cursor: "pointer", borderRadius: "50%",
          border: `1px dashed ${showPicker ? "var(--accent-hi)" : "var(--border-strong)"}`,
          background: "transparent", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={showPicker ? "var(--accent-hi)" : "var(--text-2)"} strokeWidth="1.4"><path d="M8 3 V13 M3 8 H13" /></svg>
        </button>
      </div>
      <div style={{ ...hint, marginBottom: showPicker ? 8 : 16 }}>
        <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{accent.toUpperCase()}</span>
        {adjusted && (
          <span> · {t("appearance.accentContrastLow", { theme: theme === "dark" ? t("appearance.darkWord") : t("appearance.lightWord"), shown: shownAccent.toUpperCase(), action: theme === "dark" ? t("appearance.brighten") : t("appearance.darken") })}</span>
        )}
      </div>
      {showPicker && <ColorPicker value={accent} onChange={setAccent} onClose={() => setShowPicker(false)} />}

      {/* 字体 */}
      <div className="section-label">{t("appearance.font")}</div>
      <Segmented label={t("appearance.font")} value={font} columns={2}
        options={FONT_LABELS.map((f) => ({
          id: f.id, name: t(`appearance.options.font.${f.id}.name` as "appearance.options.font.default.name"),
          sub: "Aa 12.5",
          style: { fontFamily: FONT_PREVIEW[f.id] },
        }))}
        onChange={setFont} />
      <div style={{ ...hint, margin: "6px 0 16px" }}>{t(`appearance.options.font.${font}.hint` as "appearance.options.font.default.hint")}{t("appearance.sentenceSeparator")}{t("appearance.fontNote")}</div>

      {/* 界面缩放 */}
      <div className="section-label" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{t("appearance.zoom")}</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatNumber(zoom, language)}%</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <button onClick={() => setZoom(Math.max(ZOOM_MIN, zoom - ZOOM_STEP))} style={stepBtn}
          aria-label={`${t("appearance.zoom")} −`} title={`${t("appearance.zoom")} −`}>−</button>
        <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP} value={zoom} aria-label={t("appearance.zoom")}
          onChange={(e) => setZoom(Number(e.target.value))}
          style={{ flex: 1, accentColor: "var(--accent-hi)", height: 3 }} />
        <button onClick={() => setZoom(Math.min(ZOOM_MAX, zoom + ZOOM_STEP))} style={stepBtn}
          aria-label={`${t("appearance.zoom")} +`} title={`${t("appearance.zoom")} +`}>+</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        {[80, 90, 100, 110, 120, 130].map((z) => (
          <button key={z} onClick={() => setZoom(z)} aria-pressed={zoom === z} style={{
            flex: 1, padding: "3px 0", fontSize: 10, cursor: "pointer", fontFamily: "var(--font-mono)",
            border: `1px solid ${zoom === z ? "var(--accent-hi)" : "var(--border-2)"}`, background: zoom === z ? "var(--accent-dim)" : "transparent",
            color: zoom === z ? "var(--accent-hi)" : "var(--text-3)",
          }}>{formatNumber(z, language)}%</button>
        ))}
      </div>
      <div style={{ ...hint, marginBottom: 18 }}>{t("appearance.zoomHint", { min: formatNumber(ZOOM_MIN, language), max: formatNumber(ZOOM_MAX, language) })}</div>

      {/* 动效 */}
      <div className="section-label">{t("appearance.motion")}</div>
      <Segmented<MotionMode> label={t("appearance.motion")} value={motion} columns={3}
        options={MOTION_LABELS.map((m) => ({ id: m.id, name: t(`appearance.options.motion.${m.id}.name` as "appearance.options.motion.system.name") }))} onChange={setMotion} />
      <div style={{ ...hint, margin: "6px 0 10px" }}>{t(`appearance.options.motion.${motion}.hint` as "appearance.options.motion.system.hint")}</div>
      <Switch label={t("appearance.modalFx")} desc={t("appearance.modalFxDesc")} on={modalFx} onChange={setModalFx} />
      <div style={{ marginBottom: 16 }} />

      {/* 三维视效（球面投影） */}
      <div className="section-label">{t("appearance.section3d")}</div>
      <Switch label={t("appearance.atmosphere")} desc={t("appearance.atmosphereDesc")} on={atmosphere} onChange={setGlobeAtmosphere} />
      <Switch label={t("appearance.starfield")} desc={t("appearance.starfieldDesc")} on={starfield} onChange={setGlobeStarfield} />
      <Switch label={t("appearance.advancedFx")} desc={t("appearance.advancedFxDesc")} on={advancedFx} onChange={setGlobeAdvancedFx} />
      <div style={{ ...hint, marginBottom: 16 }}>{t("appearance.advancedFxNote")}</div>

      {/* 太阳系工作区 */}
      <div className="section-label">{t("appearance.solarSection")}</div>
      <Switch label={t("appearance.solarBloom")} desc={t("appearance.solarBloomDesc")} on={solarBloom} onChange={setSolarBloom} />
      <div style={{ marginBottom: 16 }} />

      {/* 街景覆盖显示方式 */}
      <div className="section-label">{t("appearance.streetviewSection")}</div>
      <Switch label={t("appearance.streetviewMerge")} desc={t("appearance.streetviewMergeDesc")}
        on={mapillaryProgressiveDetail} onChange={setMapillaryProgressiveDetail} />
      <div style={{ ...hint, marginBottom: 16 }}>{t("appearance.streetviewNote")}</div>

      {/* 配置备份 */}
      <div className="section-label">{t("appearance.backupSection")}</div>
      <button onClick={() => setShowBackup((o) => !o)} aria-expanded={showBackup} style={{
        width: "100%", padding: "7px 10px", cursor: "pointer", textAlign: "left", fontSize: 11,
        border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", marginBottom: showBackup ? 8 : 16,
      }}>{showBackup ? "▾" : "▸"} {t("appearance.backupToggle")}</button>
      {showBackup && <BackupBox config={buildAppearanceConfig({ theme, followSystemTheme, accent, font, zoom, modalFx, motion, uiStyle, mapLabelLanguage }, extra, language)} onApply={applyConfig} />}

      {/* 全部设置迁移 */}
      <div className="section-label">{t("appearance.allSettingsSection")}</div>
      <SettingsTransfer />

      {/* 恢复默认 */}
      <button onClick={resetAll} disabled={isDefault} style={{
        width: "100%", padding: "9px 10px", cursor: isDefault ? "default" : "pointer",
        border: `1px solid ${isDefault ? "var(--border-2)" : "var(--border-strong)"}`,
        background: "transparent", color: isDefault ? "var(--text-3)" : "var(--text-1)",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
      }}>
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
          <path d="M3 8 a5 5 0 1 0 1.6 -3.7 M3 2.5 V5 H5.5" />
        </svg>
        {t("appearance.resetAppearance")}
      </button>
      <div style={{ ...hint, marginTop: 8 }}>{t("appearance.resetHint")}</div>
    </div>
  );
}

/** 配置备份：文本框里是当前配置 JSON，可复制；粘贴别处的配置后点「应用」。逐项校验，非法项丢弃并提示。 */
function BackupBox({ config, onApply }: { config: AppearanceConfig; onApply: (c: AppearanceConfig) => void }) {
  const { language, t } = useI18n();
  const current = useMemo(() => JSON.stringify(config, null, 2), [config]);
  const [text, setText] = useState(current);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{
    ok: boolean;
    id: "backupCopied" | "backupCopyFailed" | "backupApplied" | "backupIgnored" | "backupInvalidJson" | "backupInvalidObject" | "backupInvalidVersion";
    ignored?: string[];
  } | null>(null);
  useEffect(() => { if (!dirty) setText(current); }, [current, dirty]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(current); setMsg({ ok: true, id: "backupCopied" }); }
    catch { setMsg({ ok: false, id: "backupCopyFailed" }); }
  };
  const apply = () => {
    const r = parseAppearanceConfig(text);
    if (!r.ok) { setMsg({ ok: false, id: r.error }); return; }
    onApply(r.config); setDirty(false);
    setMsg({ ok: true, id: r.ignored.length ? "backupIgnored" : "backupApplied", ignored: r.ignored });
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setDirty(true); setMsg(null); }} spellCheck={false}
        aria-label={t("appearance.backupJson")} rows={9} style={{
          width: "100%", boxSizing: "border-box", resize: "vertical", padding: 7, fontSize: 10.5, lineHeight: 1.5,
          fontFamily: "var(--font-mono)", background: "var(--surface)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
        <button onClick={copy} style={miniBtn}>{t("appearance.backupCopy")}</button>
        <button onClick={apply} disabled={!dirty} style={{ ...miniBtn, ...(dirty ? { borderColor: "var(--accent-hi)", color: "var(--accent-hi)" } : { opacity: 0.5, cursor: "default" }) }}>{t("appearance.backupApply")}</button>
        {dirty && <button onClick={() => { setText(current); setDirty(false); setMsg(null); }} style={miniBtn}>{t("appearance.backupRestore")}</button>}
      </div>
      {msg && <div role="status" style={{ ...hint, marginTop: 6, color: msg.ok ? "var(--accent-hi)" : "var(--critical)" }}>{t(`appearance.${msg.id}`, { fields: msg.ignored?.length ? msg.ignored.join(LIST_SEPARATOR[language]) : "" })}</div>}
    </div>
  );
}

const miniBtn: React.CSSProperties = {
  padding: "5px 9px", fontSize: 11, cursor: "pointer", background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)",
};

const stepBtn: React.CSSProperties = {
  width: 24, height: 22, flexShrink: 0, cursor: "pointer", fontSize: 14, lineHeight: 1,
  background: "transparent", border: "1px solid var(--border-2)", color: "var(--text-2)",
  display: "flex", alignItems: "center", justifyContent: "center",
};

// ── 页面内置色盘（饱和度/明度方块 + 色相条 + HEX），不调用系统取色器 ────────────
function hexToRgb(hex: string) {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return { r: 68, g: 255, b: 136 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function hexToHsv(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb), d = max - min;
  let h = 0;
  if (d) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h = h * 60; if (h < 0) h += 360;
  }
  return { h: Math.round(h), s: max ? d / max : 0, v: max };
}
function hsvToHex(h: number, s: number, v: number) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  const to = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function ColorPicker({ value, onChange, onClose }: { value: string; onChange: (c: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const { h, s, v } = hexToHsv(value);
  const svRef = useRef<HTMLDivElement>(null);
  const [hexBuf, setHexBuf] = useState(value);
  useEffect(() => setHexBuf(value), [value]);

  // Esc 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const setSV = (cx: number, cy: number) => {
    const el = svRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    onChange(hsvToHex(h, clamp01((cx - r.left) / r.width), 1 - clamp01((cy - r.top) / r.height)));
  };
  const onSVDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setSV(e.clientX, e.clientY);
    const move = (ev: MouseEvent) => setSV(ev.clientX, ev.clientY);
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };

  return (
    <div style={{ marginBottom: 16, border: "1px solid var(--border-2)", padding: 8, background: "var(--bg-2)" }}>
      {/* 头部：标题 + 关闭 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", color: "var(--text-3)" }}>{t("appearance.customColor")}</span>
        <button onClick={onClose} title={t("appearance.colorClose")} aria-label={t("appearance.colorClose")} style={{
          width: 20, height: 20, cursor: "pointer", background: "transparent",
          border: "1px solid var(--border-2)", color: "var(--text-2)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 3 L13 13 M13 3 L3 13" /></svg>
        </button>
      </div>

      {/* 饱和度(横) × 明度(纵) 选择区 */}
      <div ref={svRef} onMouseDown={onSVDown} style={{
        position: "relative", width: "100%", height: 108, cursor: "crosshair", borderRadius: 2,
        background: `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, hsl(${h}, 100%, 50%))`,
      }}>
        <div style={{
          position: "absolute", left: `${s * 100}%`, top: `${(1 - v) * 100}%`, width: 12, height: 12,
          marginLeft: -6, marginTop: -6, borderRadius: "50%", border: "2px solid #fff",
          boxShadow: "0 0 2px rgba(0,0,0,0.85)", background: value,
        }} />
      </div>

      {/* 色相条 */}
      <input type="range" min={0} max={360} value={h}
        onChange={(e) => onChange(hsvToHex(Number(e.target.value), s || 1, v || 1))}
        style={{
          width: "100%", marginTop: 10, height: 12, cursor: "pointer",
          appearance: "none", WebkitAppearance: "none", borderRadius: 2,
          background: "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)",
        }} />

      {/* HEX 输入 + 预览 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
        <span style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 3, background: value, border: "1px solid var(--border-strong)" }} />
        <input value={hexBuf} onChange={(e) => {
          const t = e.target.value; setHexBuf(t);
          if (/^#[0-9a-fA-F]{6}$/.test(t)) onChange(t);
        }} spellCheck={false} style={{
          flex: 1, padding: "5px 7px", fontSize: 11, fontFamily: "var(--font-mono)", textTransform: "uppercase",
          background: "var(--surface)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }} />
      </div>

      <button onClick={onClose} style={{
        width: "100%", marginTop: 10, padding: "6px 0", cursor: "pointer", fontSize: 11,
        border: "1px solid var(--accent-hi)", background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700,
      }}>{t("appearance.colorDone")}</button>
    </div>
  );
}
