/**
 * 组件里「有就显示、没了就收回」的通知：message 非空时推到右下角通知中心，变空或组件卸载时滑出收回。
 * 同一 message 只推一次（自动关闭后不会因为重渲染再弹出），内容变化时更新。
 */
import { useEffect } from "react";
import { dismissNotice, pushNotice, type NoticeTone } from "../store/noticeStore";

export function useNotice(id: string, message: string | null | undefined, opts: { tone?: NoticeTone; source?: string } = {}) {
  const { tone = "warn", source } = opts;
  useEffect(() => {
    if (!message) { dismissNotice(id); return; }
    pushNotice({ id, tone, title: message, source });
  }, [id, message, tone, source]);
  useEffect(() => () => dismissNotice(id), [id]);
}
