/**
 * 通用居中弹窗容器：遮罩 + 卡片，显示/关闭均带淡入淡出（+轻微缩放）过渡。
 * 动效开关来自外观设置（appearanceStore.modalFx）。
 *
 * 实现要点：`open` 变 false 后不能立刻卸载 DOM，否则看不到淡出——用
 * `rendered`（是否还在 DOM 里）与 `visible`（opacity 目标值）两个状态错开。
 *
 * 触发过渡不用 requestAnimationFrame/setTimeout 去"等一帧"——调试发现这类
 * 定时器/rAF 在某些场景（标签页切到后台、部分自动化/嵌入式渲染环境）会被
 * 节流甚至完全不触发，导致"挂载时是 opacity:0"和"翻到 opacity:1（或反过来
 * 翻回 0）"这两次状态更新被合并成同一次绘制，过渡直接跳过、肉眼看不到任何
 * 动画。改用**强制回流**：在翻转目标值之前，同步读一次布局属性
 * （`offsetHeight`），这会让浏览器立即计算并"锁定"当前样式作为过渡的起始值，
 * 不依赖后续是否真的排上一次动画帧——这是比 rAF 更可靠的触发 CSS 过渡的经典
 * 技巧。开、关两个方向用同一套逻辑，天然对称。
 *
 * 卸载时机同样不猜固定时长：监听遮罩自身的 `transitionend`，过渡真正结束
 * 才卸载；另加一个远大于过渡时长的兜底定时器，防止极端情况下
 * transitionend 没触发导致组件永远卡在"已关闭但还占着 DOM"。
 *
 * `onExited`：关闭且淡出结束、DOM 已卸载后调用一次；关掉动效开关时没有淡出，
 * 关闭即同步卸载并立刻回调。用于「A 弹窗关完再开 B」这类串行衔接，避免两者叠在一起。
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAppearanceStore } from "../../store/appearanceStore";

const DURATION = 180;

export default function FadeModal({
  open, onClose, onExited, maxWidth = 560, children,
}: {
  open: boolean;
  onClose: () => void;
  onExited?: () => void;
  maxWidth?: number;
  children: React.ReactNode;
}) {
  const fxEnabled = useAppearanceStore((s) => s.modalFx);
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(open);
  const overlayRef = useRef<HTMLDivElement>(null);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;
  const prevRenderedRef = useRef(rendered);
  useEffect(() => {
    if (prevRenderedRef.current && !rendered) onExitedRef.current?.();
    prevRenderedRef.current = rendered;
  }, [rendered]);

  // 第一步：决定是否挂载。打开时立即挂载（可见性交给下面第二步处理）；
  // 关闭时不在这里卸载——卸载交给 transitionend / 兜底定时器。
  useLayoutEffect(() => {
    if (open) setRendered(true);
  }, [open]);

  // 第二步：挂载已经生效（ref 拿得到节点）后，强制回流锁定当前样式，
  // 再翻转目标可见性，确保浏览器把这当成一次真实的数值变化去插值。
  useLayoutEffect(() => {
    if (!rendered) return;
    if (!fxEnabled) { setVisible(open); return; }
    const el = overlayRef.current;
    if (el) void el.offsetHeight; // 强制回流：读布局属性
    setVisible(open);
  }, [rendered, open, fxEnabled]);

  // 关闭且关掉了动效开关：没有过渡可等，直接同步卸载。
  useLayoutEffect(() => {
    if (!open && !fxEnabled) setRendered(false);
  }, [open, fxEnabled]);

  // 兜底定时器：正常情况下 onTransitionEnd 会先触发并卸载；这个只在
  // transitionend 没能如期触发时兜底，避免弹窗卡在"已关闭但还占着 DOM"。
  useLayoutEffect(() => {
    if (open || !fxEnabled || !rendered) return;
    const t = setTimeout(() => setRendered(false), DURATION * 4);
    return () => clearTimeout(t);
  }, [open, fxEnabled, rendered]);

  useLayoutEffect(() => {
    if (!rendered) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rendered, onClose]);

  if (!rendered) return null;

  const fxTransition = fxEnabled ? `opacity ${DURATION}ms ease, transform ${DURATION}ms ease` : "none";

  return (
    <div
      ref={overlayRef}
      onClick={onClose}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && !open) setRendered(false);
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 500,
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "rgba(0,0,0,0.6)", backdropFilter: "blur(3px)", padding: 24,
        opacity: visible || !fxEnabled ? 1 : 0,
        transition: fxEnabled ? `opacity ${DURATION}ms ease` : "none",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth, maxHeight: "calc(85 * var(--zvh))", overflowY: "auto",
          background: "var(--panel-bg)", border: "1px solid var(--border)",
          boxShadow: "var(--shadow, 0 20px 60px rgba(0,0,0,0.5))",
          opacity: visible || !fxEnabled ? 1 : 0,
          transform: fxEnabled && !visible ? "scale(0.97) translateY(6px)" : "scale(1) translateY(0)",
          transition: fxTransition,
        }}
      >
        {children}
      </div>
    </div>
  );
}
