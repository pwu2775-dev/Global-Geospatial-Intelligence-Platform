/** 地图覆盖预设快捷切换（顶栏）。悬停显示该预设功能概览。 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMapStore } from "../../store/mapStore";
import { useAppearanceStore } from "../../store/appearanceStore";
import { applyPresetAction, presetOnCount, type PresetAction } from "./presetActions";
import { useCatalog } from "../../i18n/catalog";
import { PRESET_UI } from "../../i18n/catalogs/preset";
import { toCssPx, viewportW } from "../../utils/pageZoom";
import { DEMO_HIDDEN_PRESETS, DEMO_HIDDEN_LAYERS, isDemo } from "../../demo";

const BASE = ["terrain-hillshade"]; // 始终保留的底层（地形阴影）

interface Preset {
  id: string;
  layers: string[];
  items: string[];
}

function preset(id: string, layers: string[]): Preset {
  return { id, layers, items: layers.slice() };
}

export const PRESETS: Preset[] = [
  preset("aviation", ["aircraft", "routes-air", "infrastructure-airports"]),
  preset("maritime", ["ships", "routes-sea", "infrastructure-ports", "infrastructure-seamarks", "weather-waves", "weather-ocean-current"]),
  preset("weather", ["weather-wind", "weather-temperature", "weather-clouds", "osint-radar", "weather-cyclones", "weather-alerts", "osint-airquality"]),
  preset("climate", ["weather-temperature", "weather-sea-ice", "weather-ocean-current", "osint-airquality", "weather-cyclones"]),
  preset("space", ["space-satellites", "space-launch", "space-launch-events"]),
  preset("infra", ["infrastructure-airports", "infrastructure-ports", "infrastructure-railways", "strategic-cables", "strategic-datacenters", "strategic-nuclear"]),
  preset("military", ["mil-aircraft", "mil-bases", "mil-nuclear"]),
  preset("hazard", ["osint-quakes", "osint-volcanoes", "weather-cyclones", "osint-fires", "osint-eonet", "weather-alerts"]),
  preset("energy", ["energy-wind", "energy-solar", "energy-thermal", "strategic-nuclear", "strategic-oil", "strategic-offshore", "energy-grid-lines", "energy-live-power"]),
  preset("surveillance", ["osint-cctv", "road-tms"]),
  preset("research", ["research-polar", "research-radio", "research-observatory", "space-launch", "strategic-special"]),
];

/** 演示版：整组隐藏的预设（军事）不显示；其余预设里被隐藏的图层也不列出来。 */
const VISIBLE_PRESETS: Preset[] = isDemo
  ? PRESETS
      .filter((p) => !DEMO_HIDDEN_PRESETS.has(p.id))
      .map((p) => { const layers = p.layers.filter((l) => !DEMO_HIDDEN_LAYERS.has(l)); return { ...p, layers, items: layers.slice() }; })
      .filter((p) => p.layers.length > 0)
  : PRESETS;

export default function PresetSwitcher() {
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const setActiveLayers = useMapStore((s) => s.setActiveLayers);
  const [hover, setHover] = useState<string | null>(null);
  // 弹层锚点（按钮的视觉像素矩形）。弹层经 portal 挂到 body、按它 fixed 定位：
  // 按钮行（.header-tools > :first-child）为长语言设了 overflow-x: auto，挂在行内会被纵向裁掉。
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pending, setPending] = useState<Preset | null>(null);
  const previousRef = useRef<string[] | null>(null);
  // 弹层内首个按钮 + 触发它的预设按钮，用于开合时的焦点交接
  const firstDialogBtnRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  // 战术终端 / HUD 浮层风格：点击弹出组内图层状态 + 补齐 / 只保留 / 关闭三个操作；经典风格保持原「叠加 / 替换」对话框
  const modern = useAppearanceStore((s) => s.uiStyle) !== "classic";
  const popRef = useRef<HTMLDivElement | null>(null);
  const t = useCatalog(PRESET_UI, "preset");
  const labelOf = (p: Preset) => t(`${p.id}.label`);
  const descOf = (p: Preset) => t(`${p.id}.desc`);
  const itemOf = (p: Preset, layerId: string) => t(`${p.id}.i.${layerId}`);

  const closePending = useCallback(() => {
    setPending(null);
    // 关闭后把焦点还给触发它的预设按钮，键盘用户不会掉回文档开头
    triggerRef.current?.focus();
  }, []);

  // 弹层打开时把焦点移入，并支持 Escape 关闭
  useEffect(() => {
    if (!pending) return;
    firstDialogBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closePending();
      }
    };
    window.addEventListener("keydown", onKey);
    // 新风格的弹层挂在按钮下方，点弹层和按钮以外的地方关闭
    const onDown = (e: MouseEvent) => {
      const tnode = e.target as Node;
      if (popRef.current?.contains(tnode) || triggerRef.current?.contains(tnode)) return;
      setPending(null);
    };
    if (modern) document.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [pending, closePending, modern]);

  const runAction = (presetRow: Preset, action: PresetAction) => {
    previousRef.current = Array.from(activeLayerIds);
    setActiveLayers(applyPresetAction(action, activeLayerIds, presetRow.layers, BASE));
    closePending();
  };
  // 经典风格的两个选项：叠加 = 补齐，替换 = 只保留
  const applyPreset = (presetRow: Preset, mode: "replace" | "merge") => runAction(presetRow, mode === "replace" ? "only" : "fill");

  const undo = () => {
    if (!previousRef.current) return;
    setActiveLayers(previousRef.current);
    previousRef.current = null;
  };

  // 判断某预设是否正是当前激活组合（其全部图层都开启）
  const isActive = (p: Preset) => p.layers.every((l) => activeLayerIds.has(l));
  // 组内已开启的比例（经典外观只用「全开」高亮；新外观据此画部分开启的进度底线）
  const coverage = (p: Preset) => p.layers.filter((l) => activeLayerIds.has(l)).length / p.layers.length;

  return (
    <div className="ggip-preset-row" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 2, minWidth: 0 }}>
      {previousRef.current && (
        <button onClick={undo} title={t("undoTitle")} style={{
          fontSize: 10, padding: "3px 7px", cursor: "pointer", border: "1px solid var(--border-2)",
          background: "transparent", color: "var(--text-3)", minWidth: 0,
        }}>{t("undo")}</button>
      )}
      {VISIBLE_PRESETS.map((p, idx) => {
        const active = isActive(p);
        const cov = coverage(p);
        const onCount = presetOnCount(activeLayerIds, p.layers);
        const popOpen = modern && pending?.id === p.id;
        const label = labelOf(p);
        return (
          <div key={p.id} style={{ position: "relative", minWidth: 0 }}
            onMouseEnter={(e) => { setAnchor(e.currentTarget.getBoundingClientRect()); setHover(p.id); }}
            onMouseLeave={() => setHover(null)}>
            <button
              onClick={(e) => { triggerRef.current = e.currentTarget; setAnchor(e.currentTarget.getBoundingClientRect()); setPending(p); }}
              className="ggip-preset"
              data-state={active ? "full" : cov > 0 ? "part" : "off"}
              aria-haspopup="dialog"
              aria-expanded={pending?.id === p.id}
              style={{
                fontSize: 11, padding: "3px 8px", cursor: "pointer",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : "var(--text-2)",
                whiteSpace: "nowrap", lineHeight: 1.4,
                transition: "all 0.12s",
                ["--cov" as string]: String(cov),
              }}
            >
              {label}
            </button>

            {hover === p.id && !popOpen && anchor && createPortal(
              <div className="ggip-preset-pop" style={{
                position: "fixed", ...popPlacement(anchor, 5, 320, false), zIndex: 1000, pointerEvents: "none",
                minWidth: 180, maxWidth: 320, background: "var(--bg-1)", border: "1px solid var(--border-strong)",
                boxShadow: "var(--shadow)", backdropFilter: "blur(20px)", padding: "8px 10px",
                animation: "fadeSlideIn 0.12s ease",
              }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--accent-hi)", marginBottom: 2, minWidth: 0 }}>
                  {t("named", { label })}
                  <span className="ggip-preset-cov">{t("onCount", { on: p.layers.filter((l) => activeLayerIds.has(l)).length, total: p.layers.length })}</span>
                </div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 6, minWidth: 0, overflowWrap: "break-word" }}>{descOf(p)}</div>
                {p.layers.map((layerId) => (
                  <div key={layerId} className="ggip-preset-item" data-on={activeLayerIds.has(layerId) || undefined} style={{ display: "flex", alignItems: "flex-start", flexWrap: "wrap", gap: 6, fontSize: 10, color: "var(--text-2)", padding: "1px 0", minWidth: 0 }}>
                    <span style={{ width: 4, height: 4, borderRadius: "50%", background: "var(--live)", flexShrink: 0, marginTop: 4 }} />
                    <span style={{ minWidth: 0, overflowWrap: "break-word" }}>{itemOf(p, layerId)}</span>
                  </div>
                ))}
                <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 6, minWidth: 0 }}>{modern ? t("clickActions") : t("clickSwitch")}</div>
              </div>,
              document.body,
            )}

            {popOpen && anchor && createPortal(
              <div ref={popRef} role="dialog" aria-label={t("combo", { label })} className="ggip-preset-actions" style={{
                position: "fixed", ...popPlacement(anchor, 6, 290, idx >= VISIBLE_PRESETS.length - 4), zIndex: 1000, width: 290,
                background: "var(--bg-1)", border: "1px solid var(--border-strong)", boxShadow: "var(--shadow)",
                minWidth: 0,
              }}>
                <div style={{ padding: "10px 12px 8px", borderBottom: "1px solid var(--border)", minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 8, minWidth: 0 }}>
                    <strong style={{ fontSize: 13, color: "var(--text-1)", minWidth: 0 }}>{label}</strong>
                    <span style={{ marginLeft: "auto", fontFamily: "var(--font-mono)", fontSize: 11, color: onCount === p.layers.length ? "var(--accent-hi)" : "var(--info)" }}>
                      {t("onCount", { on: onCount, total: p.layers.length })}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2, minWidth: 0, overflowWrap: "break-word" }}>{descOf(p)}</div>
                </div>
                <div style={{ padding: "6px 12px", minWidth: 0 }}>
                  {p.layers.map((layerId) => {
                    const on = activeLayerIds.has(layerId);
                    return (
                      <div key={layerId} style={{ display: "flex", alignItems: "flex-start", flexWrap: "wrap", gap: 8, padding: "3px 0", fontSize: 12, color: on ? "var(--text-1)" : "var(--text-3)", minWidth: 0 }}>
                        <span style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, marginTop: 5, background: on ? "var(--accent-hi)" : "var(--text-faint)" }} />
                        <span style={{ minWidth: 0, flex: "1 1 120px", overflowWrap: "break-word" }}>{itemOf(p, layerId)}</span>
                        <span style={{ marginLeft: "auto", fontSize: 11, color: on ? "var(--accent-hi)" : "var(--text-faint)" }}>{on ? t("stateOn") : t("stateOff")}</span>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: "8px 12px", borderTop: "1px solid var(--border)", minWidth: 0 }}>
                  <button ref={firstDialogBtnRef} onClick={() => runAction(p, "fill")} disabled={onCount === p.layers.length}
                    className="ggip-preset-act ggip-preset-act--primary" style={{ gridColumn: "1 / -1", ...actBtn(true, onCount === p.layers.length) }}>
                    {onCount === p.layers.length ? t("allOn") : onCount === 0 ? t("openSet", { n: p.layers.length }) : t("fillSet", { n: p.layers.length - onCount })}
                  </button>
                  <button onClick={() => runAction(p, "only")} className="ggip-preset-act" style={actBtn(false, false)}>{t("only")}</button>
                  <button onClick={() => runAction(p, "close")} disabled={onCount === 0} className="ggip-preset-act" style={actBtn(false, onCount === 0)}>{t("closeSet")}</button>
                </div>
                <div style={{ padding: "0 12px 10px", fontSize: 11, color: "var(--text-3)", lineHeight: 1.6, minWidth: 0, overflowWrap: "break-word" }}>
                  {t("note")}
                </div>
              </div>,
              document.body,
            )}
          </div>
        );
      })}
      {pending && !modern && (
        <div role="dialog" aria-modal="true" aria-label={t("chooseMode")} style={{
          position: "absolute", top: 38, right: 12, zIndex: 80, padding: 10, maxWidth: 360,
          background: "var(--bg-1)", border: "1px solid var(--border-strong)", boxShadow: "var(--shadow)",
          minWidth: 0,
        }}>
          <div style={{ fontSize: 11, color: "var(--text-1)", marginBottom: 7, minWidth: 0, overflowWrap: "break-word" }}>{t("applyNamed", { label: labelOf(pending) })}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, minWidth: 0 }}>
            <button ref={firstDialogBtnRef} onClick={() => applyPreset(pending, "merge")} style={{ fontSize: 10, padding: "5px 9px", cursor: "pointer", minWidth: 0 }}>{t("merge")}</button>
            <button onClick={() => applyPreset(pending, "replace")} style={{ fontSize: 10, padding: "5px 9px", cursor: "pointer", minWidth: 0 }}>{t("replace")}</button>
            <button onClick={closePending} style={{ fontSize: 10, padding: "5px 9px", cursor: "pointer", minWidth: 0 }}>{t("cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 弹层贴在按钮下方：fixed 定位，视觉像素换算成 CSS 像素（页面缩放），并夹在视口内。 */
function popPlacement(r: DOMRect, gap: number, width: number, alignRight: boolean): React.CSSProperties {
  const vw = viewportW();
  const top = toCssPx(r.bottom) + gap;
  const left = alignRight ? toCssPx(r.right) - width : toCssPx(r.left);
  return { top, left: Math.max(8, Math.min(left, vw - width - 8)) };
}

/** 新风格弹层里的操作按钮：主按钮为强调色实底，禁用时变灰。 */
function actBtn(primary: boolean, disabled: boolean): React.CSSProperties {
  return {
    height: "auto", minHeight: 30, padding: "4px 10px", fontSize: 12, cursor: disabled ? "default" : "pointer",
    whiteSpace: "normal", minWidth: 0, overflowWrap: "break-word", lineHeight: 1.35,
    border: `1px solid ${primary && !disabled ? "var(--accent-hi)" : "var(--border-strong)"}`,
    background: primary && !disabled ? "var(--accent-hi)" : "transparent",
    color: disabled ? "var(--text-faint)" : primary ? "var(--on-accent, #062b14)" : "var(--text-1)",
    fontWeight: primary ? 600 : 400, opacity: disabled ? 0.7 : 1,
  };
}
