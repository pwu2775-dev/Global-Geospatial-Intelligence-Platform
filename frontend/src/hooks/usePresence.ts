/**
 * 让「条件渲染」的元素有退场动画：open 变 false 后先保持挂载并标记 closing，
 * 等元素自身的 CSS 退场动画结束（onAnimationEnd）再卸载。
 *
 * 「减少动效」模式把动画时长压到 0.01ms（见 styles/index.css），animationend 照常触发，不会卡住。
 */
import { useCallback, useEffect, useState } from "react";

export function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => { if (open) setMounted(true); }, [open]);
  // 首帧 open 刚变 true 时 effect 还没跑：直接按 open 视为已挂载，避免空一帧
  const isMounted = open || mounted;

  const onAnimationEnd = useCallback((e: React.AnimationEvent<HTMLElement>) => {
    // 只认元素自身的动画；子元素冒泡上来的不算
    if (e.target !== e.currentTarget) return;
    if (!open) setMounted(false);
  }, [open]);

  return { mounted: isMounted, closing: isMounted && !open, onAnimationEnd };
}
