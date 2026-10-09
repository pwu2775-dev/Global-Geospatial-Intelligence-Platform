/** 外观设置面板：主题 / 强调色 / 字体 / 界面缩放，并可一键恢复默认。 */

import { useEffect, useRef, useState } from "react";
import { useAppearanceStore, ACCENT_PRESETS, FONT_LABELS, DEFAULTS, type ThemeMode } from "../../store/appearanceStore";
import { useMapStore } from "../../store/mapStore";
import { useStreetviewStore } from "../../store/streetviewStore";

function FxRow({ label, desc, on, onChange }: { label: string; desc: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
      <div>
        <div style={{ fontSize: 11, color: "var(--text-1)" }}>{label}</div>
        <div style={{ fontSize: 9, color: "var(--text-3)" }}>{desc}</div>
      </div>
      <button onClick={() => onChange(!on)} title={on ? "点击关闭" : "点击开启"} style={{
        flexShrink: 0, width: 34, height: 18, borderRadius: 9, cursor: "pointer", position: "relative",
        border: `1px solid ${on ? "var(--live)" : "var(--border-2)"}`,
        background: on ? "rgba(40,200,120,0.25)" : "var(--bg-2)",
      }}>
        <span style={{
          position: "absolute", top: 1.5, left: on ? 17 : 2, width: 13, height: 13,
          borderRadius: "50%", background: on ? "var(--live)" : "var(--text-3)", transition: "left 0.12s",
        }} />
      </button>
    </div>
  );
}

export default function AppearancePanel() {
  const { theme, accent, font, zoom, modalFx, setTheme, setAccent, setFont, setZoom, setModalFx, reset } = useAppearanceStore();
  const atmosphere = useMapStore((s) => s.globeAtmosphere);
  const starfield = useMapStore((s) => s.globeStarfield);
  const advancedFx = useMapStore((s) => s.globeAdvancedFx);
  const setGlobeAtmosphere = useMapStore((s) => s.setGlobeAtmosphere);
  const setGlobeStarfield = useMapStore((s) => s.setGlobeStarfield);
  const setGlobeAdvancedFx = useMapStore((s) => s.setGlobeAdvancedFx);
  const mapillaryProgressiveDetail = useStreetviewStore((s) => s.progressiveDetail);
  const setMapillaryProgressiveDetail = useStreetviewStore((s) => s.setProgressiveDetail);
  const [showPicker, setShowPicker] = useState(false);

  const isDefault = theme === DEFAULTS.theme && accent.toLowerCase() === DEFAULTS.accent
    && font === DEFAULTS.font && zoom === DEFAULTS.zoom && modalFx === DEFAULTS.modalFx;

  return (
    <div style={{ fontSize: 12 }}>
      {/* 三维视效（球面投影） */}
      <div className="section-label">三维视效（三维地球）</div>
      <FxRow label="大气辉光" desc="球缘蓝色渐晕与近地平线雾" on={atmosphere} onChange={setGlobeAtmosphere} />
      <FxRow label="星空" desc="随视角旋转的天球星点" on={starfield} onChange={setGlobeStarfield} />
      <FxRow label="高级视觉效果" desc="更密星空+银河带+闪烁、更细腻大气渐变、晨昏线暮光渐变带" on={advancedFx} onChange={setGlobeAdvancedFx} />
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 16 }}>
        高级视觉效果依赖大气辉光/星空/晨昏线三项开关分别生效；晨昏线（夜半球变暗）
        请在 图层 → 环境天象 → 晨昏线 中开关。星点更密、持续闪烁重绘对低配设备有一定开销。
      </div>

      {/* 主题 */}
      <div className="section-label">主题</div>
      <div style={{ display: "flex", gap: 1, marginBottom: 16 }}>
        {([["dark", "暗色", "近黑·情报终端"], ["light", "亮色", "浅色·日间"]] as [ThemeMode, string, string][]).map(([id, name, desc]) => {
          const active = theme === id;
          return (
            <button key={id} onClick={() => setTheme(id)} style={{
              flex: 1, padding: "8px 8px", cursor: "pointer",
              border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`,
              background: active ? "var(--accent-dim)" : "transparent",
              color: active ? "var(--accent-hi)" : "var(--text-2)", fontWeight: active ? 700 : 400,
              display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
            }}>
              <span>{name}</span>
              <span style={{ fontSize: 8, color: active ? "var(--accent-hi)" : "var(--text-3)" }}>{desc}</span>
            </button>
          );
        })}
      </div>

      {/* 强调色 */}
      <div className="section-label">强调色</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        {ACCENT_PRESETS.map((p) => {
          const active = accent.toLowerCase() === p.c.toLowerCase();
          return (
            <button key={p.c} onClick={() => setAccent(p.c)} title={p.name} style={{
              width: 26, height: 26, cursor: "pointer", borderRadius: "50%",
              background: p.c, border: `2px solid ${active ? "var(--text-1)" : "transparent"}`,
              boxShadow: active ? `0 0 0 2px ${p.c}` : "none",
            }} />
          );
        })}
        {/* 自定义颜色（页面内置色盘） */}
        <button onClick={() => setShowPicker((o) => !o)} title="自定义颜色" style={{
          width: 26, height: 26, cursor: "pointer", borderRadius: "50%",
          border: `1px dashed ${showPicker ? "var(--accent-hi)" : "var(--border-strong)"}`,
          background: "transparent", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={showPicker ? "var(--accent-hi)" : "var(--text-2)"} strokeWidth="1.4"><path d="M8 3 V13 M3 8 H13" /></svg>
        </button>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: showPicker ? 8 : 16 }}>
        当前 <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{accent.toUpperCase()}</span>
      </div>
      {showPicker && <ColorPicker value={accent} onChange={setAccent} onClose={() => setShowPicker(false)} />}

      {/* 字体 */}
      <div className="section-label">字体</div>
      <div style={{ display: "flex", gap: 1, marginBottom: 16 }}>
        {FONT_LABELS.map((f) => {
          const active = font === f.id;
          return (
            <button key={f.id} onClick={() => setFont(f.id)} style={{
              flex: 1, padding: "6px 4px", cursor: "pointer", fontSize: 11,
              border: `1px solid ${active ? "var(--accent-hi)" : "var(--border-2)"}`,
              background: active ? "var(--accent-dim)" : "transparent",
              color: active ? "var(--accent-hi)" : "var(--text-2)", fontWeight: active ? 700 : 400,
            }}>{f.name}</button>
          );
        })}
      </div>

      {/* 界面缩放 */}
      <div className="section-label" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>界面缩放</span>
        <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{zoom}%</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <button onClick={() => setZoom(Math.max(80, zoom - 5))} style={stepBtn}>−</button>
        <input type="range" min={80} max={130} step={5} value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          style={{ flex: 1, accentColor: "var(--accent-hi)", height: 3 }} />
        <button onClick={() => setZoom(Math.min(130, zoom + 5))} style={stepBtn}>+</button>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 18 }}>
        缩放整个平台界面（80%–130%）。
      </div>

      {/* 弹窗动效 */}
      <div className="section-label">界面动效</div>
      <FxRow label="弹窗淡入淡出" desc="「关于」等居中弹窗展开/关闭时的过渡动画" on={modalFx} onChange={setModalFx} />
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 16 }}>
        关闭后弹窗改为立即显示/消失，无过渡延迟。
      </div>

      {/* 街景覆盖显示方式 */}
      <div className="section-label">街景覆盖（Mapillary）</div>
      <FxRow label="低缩放合并显示" desc="仿 Google Earth：低缩放级别把密集影像点合并为聚合点/序列线，放大后细分为逐张精确点位"
        on={mapillaryProgressiveDetail} onChange={setMapillaryProgressiveDetail} />
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 16 }}>
        关闭后全程只显示精确点位图层，需放大到能看清具体位置的缩放级别才会出现覆盖标记。
      </div>

      {/* 恢复默认 */}
      <button onClick={reset} disabled={isDefault} style={{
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
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        默认即当前的暗色·磷光绿·情报终端外观。设置会自动保存并在下次打开时生效。
      </div>
    </div>
  );
}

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
