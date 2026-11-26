/**
 * 右下角通知横幅（历史回放按钮上方）：所有临时提示统一在这里显示。
 * 从右侧滑入、关闭或超时后滑回右侧；鼠标悬停暂停倒计时并显示 ×。
 * 用户开启「减少动效」时改为淡入淡出。
 */
import { useEffect, useRef, useState } from "react";
import { useNoticeStore, type Notice } from "../../store/noticeStore";
import { useCatalog } from "../../i18n/catalog";
import { ALERTS } from "../../i18n/catalogs/alerts";
import { noticeColor } from "../../utils/alertKinds";

export const NOTICE_EXIT_MS = 280;

const CSS = `
@keyframes ggip-notice-in { from { transform: translateX(calc(100% + 24px)); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes ggip-notice-out { from { transform: none; opacity: 1; } to { transform: translateX(calc(100% + 24px)); opacity: 0; } }
@keyframes ggip-notice-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ggip-notice-fade-out { from { opacity: 1; } to { opacity: 0; } }
.ggip-notice { animation: ggip-notice-in .32s cubic-bezier(.2,.8,.2,1) both; }
.ggip-notice[data-leaving] { animation: ggip-notice-out ${NOTICE_EXIT_MS}ms cubic-bezier(.4,0,1,1) both; }
@media (prefers-reduced-motion: reduce) {
  .ggip-notice { animation: ggip-notice-fade-in .2s ease both; }
  .ggip-notice[data-leaving] { animation: ggip-notice-fade-out ${NOTICE_EXIT_MS}ms ease both; }
}
`;

function NoticeCard({ n }: { n: Notice }) {
  const dismiss = useNoticeStore((s) => s.dismiss);
  const remove = useNoticeStore((s) => s.remove);
  const [hover, setHover] = useState(false);
  const t = useCatalog(ALERTS, "alerts");
  const color = noticeColor(n.tone, n.kind);
  const started = useRef(Date.now());
  const remaining = useRef(n.autoCloseMs ?? 0);

  // 自动关闭：悬停时暂停，移开后按剩余时间继续
  useEffect(() => {
    if (n.leaving || !n.autoCloseMs || hover) return;
    started.current = Date.now();
    const id = window.setTimeout(() => dismiss(n.id), remaining.current);
    return () => {
      window.clearTimeout(id);
      remaining.current = Math.max(800, remaining.current - (Date.now() - started.current));
    };
  }, [n.id, n.leaving, n.autoCloseMs, hover, dismiss]);

  // 内容更新（同 id 再次 push）时重置倒计时
  useEffect(() => { remaining.current = n.autoCloseMs ?? 0; }, [n.title, n.body, n.autoCloseMs]);

  // 离场动画结束后移除；动画事件不可用（测试环境/降级）时用定时器兜底
  useEffect(() => {
    if (!n.leaving) return;
    const id = window.setTimeout(() => remove(n.id), NOTICE_EXIT_MS + 40);
    return () => window.clearTimeout(id);
  }, [n.leaving, n.id, remove]);

  const kindLabel = n.tone === "alert" && n.kind ? t(`kind.${n.kind}`) : null;
  return (
    <div
      role={n.tone === "error" || n.tone === "alert" ? "alert" : "status"}
      className="ggip-notice"
      data-leaving={n.leaving ? "" : undefined}
      data-tone={n.tone}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{
        position: "relative", width: 300, boxSizing: "border-box", padding: "9px 30px 9px 12px",
        background: "var(--bg-1)", border: "1px solid var(--border-strong, var(--border))", borderLeft: `3px solid ${color}`,
        borderRadius: "var(--ui-r, 0px)", boxShadow: "var(--shadow)", fontSize: 11, lineHeight: 1.6, color: "var(--text-2)",
        overflowWrap: "break-word", pointerEvents: "auto",
      }}
    >
      {(kindLabel || n.source) && (
        <div style={{ fontSize: 9.5, letterSpacing: "0.06em", color, marginBottom: 1, fontWeight: 700 }}>
          {[kindLabel, n.source].filter(Boolean).join(" · ")}
        </div>
      )}
      <div style={{ fontWeight: 700, color: "var(--text-1)" }}>{n.title}</div>
      {n.body && <div>{n.body}</div>}
      {n.action && (
        <button type="button" onClick={() => { n.action?.run(); dismiss(n.id); }}
          style={{ marginTop: 5, padding: "2px 8px", fontSize: 10.5, cursor: "pointer", background: "transparent", color, border: `1px solid ${color}` }}>
          {n.action.label}
        </button>
      )}
      {hover && !n.leaving && (
        <button type="button" aria-label={t("dismiss")} title={t("close")} onClick={() => dismiss(n.id)}
          style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, lineHeight: "18px", padding: 0, cursor: "pointer",
            background: "transparent", border: "none", color: "var(--text-3)", fontSize: 15 }}>×</button>
      )}
    </div>
  );
}

export default function NoticeStack() {
  const notices = useNoticeStore((s) => s.notices);
  if (!notices.length) return null;
  return (
    <div
      aria-live="polite"
      className="ggip-notice-stack"
      style={{
        position: "absolute", zIndex: 40, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end",
        bottom: "calc(var(--status-h) + var(--ui-gap, 0px) + 156px)",
        // 让开右侧竖排地图工具栏（约 32px 宽、贴右 10px），堆叠向上增长时不会压住工具按钮
        right: "calc(var(--right-panel-w, 0px) + 54px)", transition: "right 0.18s ease",
        pointerEvents: "none", maxHeight: "calc(100% - var(--header-h) - var(--status-h) - 200px)", overflow: "visible",
      }}
    >
      <style>{CSS}</style>
      {notices.map((n) => <NoticeCard key={n.id} n={n} />)}
    </div>
  );
}
