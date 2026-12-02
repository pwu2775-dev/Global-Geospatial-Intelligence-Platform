/**
 * 首次进入地图页的使用声明：数据来源、使用范围、图层与标注仅供参考、隐私。
 * 点「我已了解」后写 localStorage，之后不再弹出。声明内容有实质修改时提高版本号，
 * 让已确认过旧版的用户再看一次新版。
 */

import { useState } from "react";
import FadeModal from "../common/FadeModal";
import { useCatalog } from "../../i18n/catalog";
import { FIRST_RUN_NOTICE_TEXT } from "../../i18n/catalogs/firstRunNotice";
import { useUIStore } from "../../store/uiStore";

export const FIRST_RUN_NOTICE_KEY = "ggip-first-run-notice";
export const FIRST_RUN_NOTICE_VERSION = "1";

function accepted(): boolean {
  try { return localStorage.getItem(FIRST_RUN_NOTICE_KEY) === FIRST_RUN_NOTICE_VERSION; } catch { return false; }
}

const SECTIONS = [
  ["dataTitle", "dataBody"],
  ["useTitle", "useBody"],
  ["layersTitle", "layersBody"],
  ["privacyTitle", "privacyBody"],
] as const;

export default function FirstRunNotice({ hold = false }: { hold?: boolean }) {
  const tx = useCatalog(FIRST_RUN_NOTICE_TEXT, "firstRunNotice");
  const [want, setOpen] = useState(() => !accepted());
  // 演示站的欢迎弹窗在前：它关闭之前先不弹使用声明
  const open = want && !hold;

  const accept = () => {
    try { localStorage.setItem(FIRST_RUN_NOTICE_KEY, FIRST_RUN_NOTICE_VERSION); } catch { /* 隐私模式：本次关闭即可 */ }
    setOpen(false);
  };

  // 声明淡出结束、DOM 卸载后再接入门指引（指引自己判断是否已看过），
  // 否则淡出的半秒里两个弹窗会叠在一起；关掉动效时 FadeModal 关闭即卸载、不用等
  const startTour = () => useUIStore.setState({ tourPending: "auto" });

  return (
    <FadeModal open={open} onClose={accept} onExited={startTour} maxWidth={560}>
      <div role="dialog" aria-labelledby="ggip-first-run-title" style={{ padding: "20px 22px 18px" }}>
        <div id="ggip-first-run-title" style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)", marginBottom: 8 }}>
          {tx("title")}
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 12, lineHeight: 1.7, color: "var(--text-2)" }}>{tx("intro")}</p>
        {SECTIONS.map(([title, body]) => (
          <div key={title} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--accent-hi)", marginBottom: 3 }}>{tx(title)}</div>
            <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.75, color: "var(--text-2)", overflowWrap: "anywhere" }}>{tx(body)}</p>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={accept} style={{
            padding: "7px 22px", fontSize: 12, cursor: "pointer", borderRadius: 3,
            border: "1px solid var(--accent)", background: "var(--bg-active)", color: "var(--accent-hi)",
          }}>
            {tx("accept")}
          </button>
        </div>
      </div>
    </FadeModal>
  );
}
