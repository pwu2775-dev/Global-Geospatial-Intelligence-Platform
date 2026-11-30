/**
 * AI 的统一视觉符号与「思考中」指示。
 *
 * - 图标：自绘四角星芒（通用「AI / 智能」符号形状）+ 右上小星，蓝→紫→粉渐变填充，深浅主题都醒目。
 *   所有 AI 入口（智能体页签、对话、AI 简报、「问 AI」按钮）都用它。
 * - 思考动画：星芒旋转呼吸 + 文字渐变光带扫过 + 三个依次跳动的渐变圆点；
 *   正在生成的消息框外圈是一道流动的渐变光边（AiLiveFrame）。
 *   纯 CSS / SVG 实现，无第三方依赖；系统开启「减少动态效果」时全部静止。
 */

import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";

const C1 = "#4f8cff";
const C2 = "#a66cff";
const C3 = "#ff6fb1";

const STYLE = `
@property --ggip-ai-angle { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
@keyframes ggip-ai-breathe { 0%,100% { transform: rotate(0deg) scale(1) } 50% { transform: rotate(45deg) scale(1.15) } }
@keyframes ggip-ai-twinkle { 0%,100% { opacity: .35; transform: scale(.6) } 50% { opacity: 1; transform: scale(1) } }
@keyframes ggip-ai-shimmer { from { background-position: 200% 0 } to { background-position: -200% 0 } }
@keyframes ggip-ai-dot { 0%,80%,100% { transform: translateY(0); opacity: .45 } 40% { transform: translateY(-4px); opacity: 1 } }
@keyframes ggip-ai-spin { to { --ggip-ai-angle: 360deg } }
.ggip-ai-star--busy .ggip-ai-main { animation: ggip-ai-breathe 2.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center }
.ggip-ai-star--busy .ggip-ai-mini { animation: ggip-ai-twinkle 1.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center }
.ggip-ai-star--busy { filter: drop-shadow(0 0 5px ${C2}aa) }
.ggip-ai-shimmer {
  background: linear-gradient(90deg, var(--text-2) 0%, var(--text-2) 35%, ${C1} 45%, ${C2} 50%, ${C3} 55%, var(--text-2) 65%, var(--text-2) 100%);
  background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
  animation: ggip-ai-shimmer 2s linear infinite; font-weight: 600;
}
.ggip-ai-dots { display: inline-flex; gap: 3px; align-items: center }
.ggip-ai-dots i { width: 4px; height: 4px; border-radius: 50%; display: block; animation: ggip-ai-dot 1.2s ease-in-out infinite }
.ggip-ai-dots i:nth-child(1) { background: ${C1} }
.ggip-ai-dots i:nth-child(2) { background: ${C2}; animation-delay: .15s }
.ggip-ai-dots i:nth-child(3) { background: ${C3}; animation-delay: .3s }
.ggip-ai-live { position: relative; border-color: transparent !important }
.ggip-ai-live::before {
  content: ""; position: absolute; inset: -1px; padding: 1px; pointer-events: none; border-radius: inherit;
  background: conic-gradient(from var(--ggip-ai-angle), ${C1}, ${C2}, ${C3}, ${C1});
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
          mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  animation: ggip-ai-spin 2.8s linear infinite;
}
.ggip-ai-live::after {
  content: ""; position: absolute; inset: -6px; z-index: -1; pointer-events: none; border-radius: inherit;
  background: conic-gradient(from var(--ggip-ai-angle), ${C1}33, ${C2}33, ${C3}33, ${C1}33);
  filter: blur(8px); animation: ggip-ai-spin 2.8s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .ggip-ai-star--busy .ggip-ai-main, .ggip-ai-star--busy .ggip-ai-mini, .ggip-ai-dots i,
  .ggip-ai-live::before, .ggip-ai-live::after { animation: none }
  .ggip-ai-shimmer { animation: none; background: none; color: var(--text-2) }
}
`;

let styleInjected = false;
function useAiStyles(): void {
  useEffect(() => {
    if (styleInjected || typeof document === "undefined") return;
    styleInjected = true;
    const el = document.createElement("style");
    el.setAttribute("data-ggip-ai", "");
    el.textContent = STYLE;
    document.head.appendChild(el);
  }, []);
}

/** 四角星芒：四条边向内凹的菱形。cx, cy 为中心，r 为半径。 */
function starPath(cx: number, cy: number, r: number): string {
  const k = r * 0.18; // 凹进程度：越小越尖
  return `M${cx} ${cy - r} C${cx + k} ${cy - k} ${cx + k} ${cy - k} ${cx + r} ${cy}`
    + ` C${cx + k} ${cy + k} ${cx + k} ${cy + k} ${cx} ${cy + r}`
    + ` C${cx - k} ${cy + k} ${cx - k} ${cy + k} ${cx - r} ${cy}`
    + ` C${cx - k} ${cy - k} ${cx - k} ${cy - k} ${cx} ${cy - r} Z`;
}

/** AI 图标。busy 时星芒旋转呼吸、小星闪烁、外发光。 */
export function AiIcon({ size = 12, busy = false, title }: { size?: number; busy?: boolean; title?: string }) {
  useAiStyles();
  const gradientId = `ggip-ai-g-${useId().replace(/:/g, "")}`;
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24"
      role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}
      className={busy ? "ggip-ai-star ggip-ai-star--busy" : "ggip-ai-star"}
      style={{ flexShrink: 0, overflow: "visible" }}
    >
      <defs>
        <linearGradient id={gradientId} x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={C1} />
          <stop offset="0.55" stopColor={C2} />
          <stop offset="1" stopColor={C3} />
        </linearGradient>
      </defs>
      <path className="ggip-ai-main" d={starPath(10.5, 13.5, 9.5)} fill={`url(#${gradientId})`} />
      <path className="ggip-ai-mini" d={starPath(19.5, 4.5, 3.8)} fill={`url(#${gradientId})`} />
    </svg>
  );
}

/** 「思考中…」：星芒动画 + 渐变光带文字 + 跳动圆点 + 已等待秒数（≥ 3 秒才显示）。
 *  旁边已有会动的 AI 头像时传 icon={false}，避免同一处出现两个星芒。 */
export function AiThinking({ label, startedAt, size = 14, icon = true }: { label: string; startedAt?: number; size?: number; icon?: boolean }) {
  useAiStyles();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  const seconds = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  return (
    <span role="status" aria-live="polite" style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11 }}>
      {icon && <AiIcon size={size} busy />}
      <span className="ggip-ai-shimmer">{label}</span>
      <span className="ggip-ai-dots" aria-hidden><i /><i /><i /></span>
      {seconds >= 3 && <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-3)" }}>{seconds}s</span>}
    </span>
  );
}

/** 正在生成内容的容器：live 时外圈一道流动的渐变光边 + 柔和光晕。 */
export function AiLiveFrame({ live, style, children }: { live: boolean; style?: CSSProperties; children: ReactNode }) {
  useAiStyles();
  return <div className={live ? "ggip-ai-live" : undefined} style={style}>{children}</div>;
}
