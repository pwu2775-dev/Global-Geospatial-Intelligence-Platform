/**
 * 图层过多提示：同时开启的图层达到 LAYER_WARN_THRESHOLD 个时，向统一通知中心推一条提示
 * （右下角滑入横幅，10 秒自动收回，悬停暂停并显示 ×，见 Notifications/NoticeStack）。
 * 关闭（手动或超时）后不再重复弹出，直到图层数回落到阈值以下再次升上去；回落时若还在显示就收回。
 */
import { useEffect, useRef } from "react";
import { useMapStore } from "../../store/mapStore";
import { useCatalog } from "../../i18n/catalog";
import { BANNER } from "../../i18n/catalogs/banner";
import { dismissNotice, pushNotice, NOTICE_AUTO_CLOSE_MS } from "../../store/noticeStore";

export const LAYER_WARN_THRESHOLD = 30;
export const LAYER_WARN_AUTO_CLOSE_MS = NOTICE_AUTO_CLOSE_MS;
export const LAYER_WARN_NOTICE_ID = "layer-load";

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
  const t = useCatalog(BANNER, "banner");
  // 本轮「超过阈值」是否已经提示过；回落到阈值以下才重置。
  const shown = useRef(false);

  useEffect(() => {
    if (!over) {
      if (shown.current) dismissNotice(LAYER_WARN_NOTICE_ID);
      shown.current = false;
      return;
    }
    if (shown.current) return;
    shown.current = true;
    pushNotice({ id: LAYER_WARN_NOTICE_ID, tone: "warn", title: t("title", { n: count }), body: t("body"), autoCloseMs: LAYER_WARN_AUTO_CLOSE_MS });
    // 只在跨过阈值那一刻推送；数量继续增加不重复弹出
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  return null;
}
