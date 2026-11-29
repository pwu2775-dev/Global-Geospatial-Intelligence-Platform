/**
 * 边界类图层免责提示：南海争议声索线（admin-disputed）与天地图官方边界注记
 * （admin-tianditu-boundary）从关闭变为开启时弹出，说明仅供参考、不代表项目或作者立场。
 *
 * 监听 mapStore.activeLayerIds 的变化而不是挂在某个开关上：图层可以从图层面板、
 * 顶栏预设组、设置导入等多处打开，监听状态才能一处覆盖全部入口。
 * 页面加载时已经开着的不弹（以挂载时的状态为基线），免得每次刷新都打断。
 * 勾选「不再提示」后写 localStorage，之后不再弹出。
 */

import { useEffect, useRef, useState } from "react";
import FadeModal from "../common/FadeModal";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { BOUNDARY_DISCLAIMER_TEXT } from "../../i18n/catalogs/boundaryDisclaimer";
import { LAYER_ZH } from "../../i18n/catalogs/layerZh";
import { localizedLayerName } from "../../i18n/layerNames";
import { useMapStore } from "../../store/mapStore";

export const BOUNDARY_LAYER_IDS = ["admin-disputed", "admin-tianditu-boundary"] as const;
export const BOUNDARY_DISCLAIMER_HIDE_KEY = "ggip-boundary-disclaimer-hide";

function hidden(): boolean {
  try { return localStorage.getItem(BOUNDARY_DISCLAIMER_HIDE_KEY) === "1"; } catch { return false; }
}

export default function BoundaryDisclaimer() {
  const { language } = useI18n();
  const tx = useCatalog(BOUNDARY_DISCLAIMER_TEXT, "boundaryDisclaimer");
  const [pending, setPending] = useState<string[]>([]);
  const [dontShow, setDontShow] = useState(false);
  const prev = useRef<Set<string>>(new Set(
    BOUNDARY_LAYER_IDS.filter((id) => useMapStore.getState().activeLayerIds.has(id)),
  ));

  useEffect(() => useMapStore.subscribe((s) => {
    const now = new Set<string>(BOUNDARY_LAYER_IDS.filter((id) => s.activeLayerIds.has(id)));
    const turnedOn = [...now].filter((id) => !prev.current.has(id));
    prev.current = now;
    if (turnedOn.length && !hidden()) {
      setPending((cur) => [...cur, ...turnedOn.filter((id) => !cur.includes(id))]);
    }
  }), []);

  const close = () => {
    if (dontShow) {
      try { localStorage.setItem(BOUNDARY_DISCLAIMER_HIDE_KEY, "1"); } catch { /* 隐私模式：本次关闭即可 */ }
    }
    setPending([]);
    setDontShow(false);
  };

  const names = pending
    .map((id) => localizedLayerName(id, language, LAYER_ZH[id]?.name, id))
    .join(tx("separator"));

  return (
    <FadeModal open={pending.length > 0} onClose={close} maxWidth={460}>
      <div role="alertdialog" aria-labelledby="ggip-boundary-disclaimer-title" style={{ padding: "18px 22px 16px" }}>
        <div id="ggip-boundary-disclaimer-title" style={{ fontSize: 14, fontWeight: 700, color: "var(--text-1)", marginBottom: 10 }}>
          {tx("title")}
        </div>
        <p style={{ margin: "0 0 16px", fontSize: 12, lineHeight: 1.8, color: "var(--text-2)", overflowWrap: "anywhere" }}>
          {tx("body", { layers: names })}
        </p>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-3)", cursor: "pointer" }}>
            <input type="checkbox" checked={dontShow} onChange={(e) => setDontShow(e.target.checked)} />
            {tx("dontShowAgain")}
          </label>
          <button onClick={close} style={{
            padding: "6px 18px", fontSize: 12, cursor: "pointer", borderRadius: 3,
            border: "1px solid var(--accent)", background: "var(--bg-active)", color: "var(--accent-hi)",
          }}>
            {tx("ok")}
          </button>
        </div>
      </div>
    </FadeModal>
  );
}
