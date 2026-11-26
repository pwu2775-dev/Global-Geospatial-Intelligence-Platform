/**
 * 图层过多提示：同时开启的图层达到 LAYER_WARN_THRESHOLD 个时，在地图右下角（历史回放按钮上方）弹出横幅，
 * 提醒可能在部分设备上出现严重卡顿、建议按需开启。10 秒不操作自动关闭；鼠标移上去会暂停倒计时并显示关闭 ×。
 * 关闭（手动或超时）后不再重复弹出，直到图层数回落到阈值以下再次升上去。
 */
import { useEffect, useRef, useState } from "react";
import { useMapStore } from "../../store/mapStore";
import { useCatalog } from "../../i18n/catalog";
import { BANNER } from "../../i18n/catalogs/banner";

export const LAYER_WARN_THRESHOLD = 30;
export const LAYER_WARN_AUTO_CLOSE_MS = 10_000;

/** 与状态栏「图层 N/总数」同口径：界面图层总表 ∩ 开关集合。 */
function useOpenLayerCount(): number {
  const available = useMapStore((s) => s.availableLayers);
  const active = useMapStore((s) => s.activeLayerIds);
  if (!available.length) return active.size;
  let n = 0;
  for (const l of available) if (active.has(l.id)) n++;
  return n;
}

export default function LayerLoadBanner() {
  const count = useOpenLayerCount();
  const over = count >= LAYER_WARN_THRESHOLD;
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const t = useCatalog(BANNER, "banner");
  // 本轮「超过阈值」是否已经提示过；回落到阈值以下才重置。
  const shown = useRef(false);

  useEffect(() => {
    if (!over) { shown.current = false; setVisible(false); return; }
    if (!shown.current) { shown.current = true; setVisible(true); }
  }, [over]);

  useEffect(() => {
    if (!visible || hover) return;
    const id = window.setTimeout(() => setVisible(false), LAYER_WARN_AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [visible, hover]);

  if (!visible) return null;
  return (
    <div
      role="status" aria-live="polite" className="ggip-layer-warn"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{
        position: "absolute", zIndex: 16, width: 300, boxSizing: "border-box", padding: "9px 30px 9px 12px",
        bottom: "calc(var(--status-h) + var(--ui-gap, 0px) + 156px)",
        right: "calc(var(--right-panel-w, 0px) + 14px)", transition: "right 0.18s ease",
        background: "var(--bg-1)", border: "1px solid var(--accent-warm, #d8a840)", borderLeftWidth: 3,
        borderRadius: "var(--ui-r, 0px)", boxShadow: "var(--shadow)", fontSize: 11, lineHeight: 1.6, color: "var(--text-2)",
        minWidth: 0, overflowWrap: "break-word",
      }}
    >
      <div style={{ fontWeight: 700, color: "var(--text-1)", marginBottom: 2, minWidth: 0, overflowWrap: "break-word" }}>{t("title", { n: count })}</div>
      {t("body")}
      {hover && (
        <button type="button" aria-label={t("dismiss")} title={t("close")} onClick={() => setVisible(false)}
          style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, lineHeight: "18px", padding: 0, cursor: "pointer",
            background: "transparent", border: "none", color: "var(--text-3)", fontSize: 15 }}>×</button>
      )}
    </div>
  );
}
