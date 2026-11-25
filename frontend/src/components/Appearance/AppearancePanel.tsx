/**
 * 外观设置面板：界面风格（经典 / 战术终端 / HUD 浮层）、主题（含跟随系统）/ 强调色（含可读性提示）/ 字体（带实际预览）/ 界面缩放 / 动效 / 三维视效 /
 * 街景 / 太阳系泛光，以及配置的导出导入与一键恢复默认。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAppearanceStore, ACCENT_PRESETS, FONT_LABELS, MOTION_LABELS, UI_STYLE_LABELS, DEFAULTS, EXTRA_DEFAULTS, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP,
  buildAppearanceConfig, parseAppearanceConfig, type AppearanceConfig, type ExtraAppearanceFlags, type MotionMode, type UiStyle,
} from "../../store/appearanceStore";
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

/** 开关：无障碍语义（role=switch），颜色跟随强调色。 */
function Switch({ label, desc, on, onChange }: { label: string; desc?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 9 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: "var(--text-1)", fontWeight: 600 }}>{label}</div>
        {desc && <div style={hint}>{desc}</div>}
      </div>
      <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} title={on ? "点击关闭" : "点击开启"} style={{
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
  const { theme, followSystemTheme, accent, font, zoom, modalFx, motion, uiStyle,
    setTheme, setFollowSystemTheme, setAccent, setFont, setZoom, setModalFx, setMotion, setUiStyle } = useAppearanceStore();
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
    applyExtra(c.extra);
  };

  const isDefault = theme === DEFAULTS.theme && followSystemTheme === DEFAULTS.followSystemTheme
    && accent.toLowerCase() === DEFAULTS.accent && font === DEFAULTS.font && zoom === DEFAULTS.zoom
    && modalFx === DEFAULTS.modalFx && motion === DEFAULTS.motion && uiStyle === DEFAULTS.uiStyle
    && (Object.keys(EXTRA_DEFAULTS) as (keyof ExtraAppearanceFlags)[]).every((k) => extra[k] === EXTRA_DEFAULTS[k]);
  const resetAll = () => {
    setTheme(DEFAULTS.theme); setAccent(DEFAULTS.accent); setFont(DEFAULTS.font); setZoom(DEFAULTS.zoom);
    setModalFx(DEFAULTS.modalFx); setMotion(DEFAULTS.motion); setUiStyle(DEFAULTS.uiStyle); applyExtra(EXTRA_DEFAULTS);
  };

  const shownAccent = themeAccent(accent, theme);
  const adjusted = accentAdjusted(accent, theme);
  const fontHint = FONT_LABELS.find((f) => f.id === font)?.hint ?? "";

  return (
    <div style={{ fontSize: 12 }}>
      {/* 界面风格 */}
      <div className="section-label">界面风格</div>
      <div role="radiogroup" aria-label="界面风格" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 6, marginBottom: 6 }}>
        {UI_STYLE_LABELS.map((u) => {
          const active = uiStyle === u.id;
          return (
            <button key={u.id} role="radio" aria-checked={active} onClick={() => setUiStyle(u.id)} title={u.hint} style={{
              padding: 6, cursor: "pointer", textAlign: "left", background: active ? "var(--accent-dim)" : "transparent",
              border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`, color: active ? "var(--accent-hi)" : "var(--text-2)",
              display: "flex", flexDirection: "column", gap: 6,
            }}>
              <StylePreview id={u.id} />
              <span style={{ fontSize: 12, fontWeight: active ? 700 : 400 }}>{u.name}</span>
            </button>
          );
        })}
      </div>
      <div style={{ ...hint, marginBottom: 16 }}>
        {UI_STYLE_LABELS.find((u) => u.id === uiStyle)?.hint}。只改视觉，不改功能和数据；主题、强调色、字体在三种风格下都可用。
      </div>

      {/* 主题 */}
      <div className="section-label">主题</div>
      <div style={{ marginBottom: 6 }}>
        <Segmented label="主题" value={followSystemTheme ? "system" : theme} columns={3}
          options={[
            { id: "dark", name: "暗色", sub: "近黑·情报终端" },
            { id: "light", name: "亮色", sub: "浅色·日间" },
            { id: "system", name: "跟随系统", sub: "随系统亮暗自动切换" },
          ]}
          onChange={(id) => (id === "system" ? setFollowSystemTheme(true) : setTheme(id))} />
      </div>
      <div style={{ ...hint, marginBottom: 16 }}>
        {followSystemTheme ? "已开启跟随：系统在亮色 / 暗色之间切换时，界面会自动同步。" : "地图底图仍由「底图」单独选择，不随主题变化。"}
      </div>

      {/* 强调色 */}
      <div className="section-label">强调色</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }} role="radiogroup" aria-label="强调色">
        {ACCENT_PRESETS.map((p) => {
          const active = accent.toLowerCase() === p.c.toLowerCase();
          return (
            <button key={p.c} role="radio" aria-checked={active} aria-label={p.name} onClick={() => setAccent(p.c)} title={p.name} style={{
              width: 26, height: 26, cursor: "pointer", borderRadius: "50%",
              background: p.c, border: `2px solid ${active ? "var(--text-1)" : "transparent"}`,
              boxShadow: active ? `0 0 0 2px ${p.c}` : "none",
            }} />
          );
        })}
        {/* 自定义颜色（页面内置色盘） */}
        <button onClick={() => setShowPicker((o) => !o)} title="自定义颜色" aria-label="自定义颜色" aria-expanded={showPicker} style={{
          width: 26, height: 26, cursor: "pointer", borderRadius: "50%",
          border: `1px dashed ${showPicker ? "var(--accent-hi)" : "var(--border-strong)"}`,
          background: "transparent", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={showPicker ? "var(--accent-hi)" : "var(--text-2)"} strokeWidth="1.4"><path d="M8 3 V13 M3 8 H13" /></svg>
        </button>
      </div>
      <div style={{ ...hint, marginBottom: showPicker ? 8 : 16 }}>
        当前 <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{accent.toUpperCase()}</span>
        {adjusted && (
          <span> · 在{theme === "dark" ? "暗色" : "亮色"}背景上对比度偏低，界面中显示为
            <span style={{ fontFamily: "var(--font-mono)", color: shownAccent }}> {shownAccent.toUpperCase()}</span>（已自动{theme === "dark" ? "提亮" : "压暗"}，保存的仍是你选的颜色）</span>
        )}
      </div>
      {showPicker && <ColorPicker value={accent} onChange={setAccent} onClose={() => setShowPicker(false)} />}

      {/* 字体 */}
      <div className="section-label">字体</div>
      <Segmented label="字体" value={font} columns={2}
        options={FONT_LABELS.map((f) => ({
          id: f.id, name: f.name,
          sub: "Aa 12.5 字体",
          style: { fontFamily: FONT_PREVIEW[f.id] },
        }))}
        onChange={setFont} />
      <div style={{ ...hint, margin: "6px 0 16px" }}>{fontHint}。所选字体只作用于界面文字；数值读数仍用等宽字体，地图与 Cesium 标签用统一的中文字体栈。</div>

      {/* 界面缩放 */}
      <div className="section-label" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>界面缩放</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{zoom}%</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <button onClick={() => setZoom(Math.max(ZOOM_MIN, zoom - ZOOM_STEP))} style={stepBtn} aria-label="缩小界面">−</button>
        <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP} value={zoom} aria-label="界面缩放"
          onChange={(e) => setZoom(Number(e.target.value))}
          style={{ flex: 1, accentColor: "var(--accent-hi)", height: 3 }} />
        <button onClick={() => setZoom(Math.min(ZOOM_MAX, zoom + ZOOM_STEP))} style={stepBtn} aria-label="放大界面">+</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        {[80, 90, 100, 110, 120, 130].map((z) => (
          <button key={z} onClick={() => setZoom(z)} aria-pressed={zoom === z} style={{
            flex: 1, padding: "3px 0", fontSize: 10, cursor: "pointer", fontFamily: "var(--font-mono)",
            border: `1px solid ${zoom === z ? "var(--accent-hi)" : "var(--border-2)"}`, background: zoom === z ? "var(--accent-dim)" : "transparent",
            color: zoom === z ? "var(--accent-hi)" : "var(--text-3)",
          }}>{z}%</button>
        ))}
      </div>
      <div style={{ ...hint, marginBottom: 18 }}>缩放整个平台界面（{ZOOM_MIN}%–{ZOOM_MAX}%）。高分屏上嫌字小可以调到 110%–120%。</div>

      {/* 动效 */}
      <div className="section-label">界面动效</div>
      <Segmented<MotionMode> label="动效" value={motion} columns={3}
        options={MOTION_LABELS.map((m) => ({ id: m.id, name: m.name }))} onChange={setMotion} />
      <div style={{ ...hint, margin: "6px 0 10px" }}>{MOTION_LABELS.find((m) => m.id === motion)?.hint}。</div>
      <Switch label="弹窗淡入淡出" desc="「关于」等居中弹窗展开 / 关闭时的过渡动画；关闭后立即显示 / 消失" on={modalFx} onChange={setModalFx} />
      <div style={{ marginBottom: 16 }} />

      {/* 三维视效（球面投影） */}
      <div className="section-label">三维视效（三维地球）</div>
      <Switch label="大气辉光" desc="球缘蓝色渐晕与近地平线雾" on={atmosphere} onChange={setGlobeAtmosphere} />
      <Switch label="星空" desc="随视角旋转的天球星点" on={starfield} onChange={setGlobeStarfield} />
      <Switch label="高级视觉效果" desc="更密星空 + 银河带 + 闪烁、更细腻大气渐变、晨昏线暮光渐变带" on={advancedFx} onChange={setGlobeAdvancedFx} />
      <div style={{ ...hint, marginBottom: 16 }}>
        高级视觉效果依赖大气辉光 / 星空 / 晨昏线三项开关分别生效；晨昏线（夜半球变暗）请在 图层 → 环境天象 → 晨昏线 中开关。
        星点更密、持续闪烁重绘对低配设备有一定开销。
      </div>

      {/* 太阳系工作区 */}
      <div className="section-label">太阳系工作区</div>
      <Switch label="恒星泛光" desc="太阳与亮星的辉光（后处理）；低配设备或需要更高帧率时可关闭，下次进入太阳系工作区生效" on={solarBloom} onChange={setSolarBloom} />
      <div style={{ marginBottom: 16 }} />

      {/* 街景覆盖显示方式 */}
      <div className="section-label">街景覆盖（Mapillary）</div>
      <Switch label="低缩放合并显示" desc="仿 Google Earth：低缩放级别把密集影像点合并为聚合点 / 序列线，放大后细分为逐张精确点位"
        on={mapillaryProgressiveDetail} onChange={setMapillaryProgressiveDetail} />
      <div style={{ ...hint, marginBottom: 16 }}>
        关闭后全程只显示精确点位图层，需放大到能看清具体位置的缩放级别才会出现覆盖标记。
      </div>

      {/* 配置备份 */}
      <div className="section-label">配置备份</div>
      <button onClick={() => setShowBackup((o) => !o)} aria-expanded={showBackup} style={{
        width: "100%", padding: "7px 10px", cursor: "pointer", textAlign: "left", fontSize: 11,
        border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)", marginBottom: showBackup ? 8 : 16,
      }}>{showBackup ? "▾" : "▸"} 导出 / 导入外观配置（换电脑或浏览器时一键带走）</button>
      {showBackup && <BackupBox config={buildAppearanceConfig({ theme, followSystemTheme, accent, font, zoom, modalFx, motion, uiStyle }, extra)} onApply={applyConfig} />}

      {/* 全部设置迁移 */}
      <div className="section-label">全部设置导出 / 导入</div>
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
        恢复默认外观
      </button>
      <div style={{ ...hint, marginTop: 8 }}>
        默认即经典风格·暗色·磷光绿，恢复时包含本页的三维视效、太阳系泛光与街景开关。设置会自动保存并在下次打开时生效。
      </div>
    </div>
  );
}

/** 配置备份：文本框里是当前配置 JSON，可复制；粘贴别处的配置后点「应用」。逐项校验，非法项丢弃并提示。 */
function BackupBox({ config, onApply }: { config: AppearanceConfig; onApply: (c: AppearanceConfig) => void }) {
  const current = useMemo(() => JSON.stringify(config, null, 2), [config]);
  const [text, setText] = useState(current);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (!dirty) setText(current); }, [current, dirty]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(current); setMsg({ ok: true, text: "已复制当前配置到剪贴板" }); }
    catch { setMsg({ ok: false, text: "浏览器拒绝访问剪贴板，请在文本框里全选后手动复制" }); }
  };
  const apply = () => {
    const r = parseAppearanceConfig(text);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    onApply(r.config); setDirty(false);
    setMsg({ ok: true, text: r.ignored.length ? `已应用；忽略了无效项：${r.ignored.join("、")}` : "已应用" });
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setDirty(true); setMsg(null); }} spellCheck={false}
        aria-label="外观配置 JSON" rows={9} style={{
          width: "100%", boxSizing: "border-box", resize: "vertical", padding: 7, fontSize: 10.5, lineHeight: 1.5,
          fontFamily: "var(--font-mono)", background: "var(--surface)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }} />
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <button onClick={copy} style={miniBtn}>复制当前配置</button>
        <button onClick={apply} disabled={!dirty} style={{ ...miniBtn, ...(dirty ? { borderColor: "var(--accent-hi)", color: "var(--accent-hi)" } : { opacity: 0.5, cursor: "default" }) }}>应用粘贴的配置</button>
        {dirty && <button onClick={() => { setText(current); setDirty(false); setMsg(null); }} style={miniBtn}>还原</button>}
      </div>
      {msg && <div role="status" style={{ ...hint, marginTop: 6, color: msg.ok ? "var(--accent-hi)" : "var(--critical)" }}>{msg.text}</div>}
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
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", color: "var(--text-3)" }}>自定义颜色</span>
        <button onClick={onClose} title="关闭色盘 (Esc)" style={{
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
      }}>完成</button>
    </div>
  );
}
