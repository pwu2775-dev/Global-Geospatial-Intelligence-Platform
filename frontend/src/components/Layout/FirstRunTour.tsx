/**
 * 首次启动指引：镂空遮罩 + 步骤卡片。挂载在 Sidebar 里，位于 FirstRunNotice 之后。
 *
 * 启动条件：useUIStore.tourPending 为 true（FirstRunNotice 淡出后置位，或从「关于」重看）。
 * 挂载时另补查一次「声明已确认 且 指引未看过」，覆盖声明已确认、本次升级才新增指引的存量用户。
 * 目标元素不存在时不画镂空，卡片居中并提示「该入口当前未显示」。
 * 遮罩拦截点击：引导过程中不允许误操作界面；卡片上的按钮才可点。
 *
 * 动效：卡片 / 镂空 / 遮罩用同一时长与缓动，切步骤时一起平滑移动。
 * 首次出现分三步（measure → place → in），全在绘制前完成：先量目标位置，再按最终位置插入 DOM，
 * 最后强制回流后翻到可见——所以只会原地淡入，不会从别处飞进来。关闭时整层淡出，过渡结束再卸载。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAppearanceStore } from "../../store/appearanceStore";
import { useUIStore } from "../../store/uiStore";
import { useCatalog } from "../../i18n/catalog";
import { FIRST_RUN_TOUR_TEXT } from "../../i18n/catalogs/firstRunTour";
import { toCssPx, viewportH, viewportW } from "../../utils/pageZoom";
import { isDemo } from "../../demo";
import { DEMO_TEXT } from "../../i18n/catalogs/demo";
import type { Trio } from "../../i18n/catalog";
import {
  FIRST_RUN_TOUR_VERSION, collectTourSteps, maxStepSince, tourSeenVersion, writeTourSeen, type TourStep,
} from "./firstRunTourSteps";

const CARD_W = 320;
const NO_TEXT: Record<string, Trio> = {};
/** 卡片实际高度量到之前的估计值；量到后按实际高度夹在视口内 */
const CARD_H_MIN = 220;
const PAD = 6;
const GAP = 12;
const MOVE_MS = 240;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** 给一组属性套上统一时长与缓动 */
const moveT = (props: string) => props.split(" ").map((p) => `${p} ${MOVE_MS}ms ${EASE}`).join(", ");

interface Rect { top: number; left: number; width: number; height: number }

/** 视觉像素矩形 → CSS 像素（页面缩放下 getBoundingClientRect 返回视觉像素）。 */
function readRect(selector: string | null): Rect | null {
  if (!selector) return null;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  // 侧栏图标条可滚动，靠下的页签（密钥、智能体）在矮屏上会落在可视区外：先滚进来再量
  el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: toCssPx(r.top), left: toCssPx(r.left), width: toCssPx(r.width), height: toCssPx(r.height) };
}

function placeCard(rect: Rect | null, side: TourStep["side"], cardH: number): React.CSSProperties {
  const vw = viewportW();
  const vh = viewportH();
  const CARD_H_EST = Math.max(cardH, CARD_H_MIN);
  if (!rect || side === "center") {
    return { position: "fixed", left: Math.max(8, (vw - CARD_W) / 2), top: Math.max(16, (vh - CARD_H_EST) / 2), width: CARD_W };
  }
  const clampLeft = Math.min(Math.max(8, rect.left), Math.max(8, vw - CARD_W - 8));
  if (side === "bottom") {
    const below = rect.top + rect.height + GAP;
    return { position: "fixed", left: clampLeft, top: below + CARD_H_EST > vh ? Math.max(8, rect.top - CARD_H_EST - GAP) : below, width: CARD_W };
  }
  const right = rect.left + rect.width + GAP;
  const top = Math.min(Math.max(8, rect.top), Math.max(8, vh - CARD_H_EST));
  if (right + CARD_W + 8 <= vw) return { position: "fixed", left: right, top, width: CARD_W };
  return { position: "fixed", left: Math.max(8, rect.left - CARD_W - GAP), top, width: CARD_W };
}

/** 四块矩形拼出镂空（上 / 下 / 左 / 右），不用 SVG mask，零依赖。 */
function maskPieces(rect: Rect | null): React.CSSProperties[] {
  const base: React.CSSProperties = { position: "fixed", background: "rgba(0,0,0,0.55)" };
  if (!rect) return [{ ...base, inset: 0 }];
  const t = Math.max(0, rect.top - PAD);
  const l = Math.max(0, rect.left - PAD);
  const r = rect.left + rect.width + PAD;
  const b = rect.top + rect.height + PAD;
  return [
    { ...base, top: 0, left: 0, right: 0, height: t },
    { ...base, top: b, left: 0, right: 0, bottom: 0 },
    { ...base, top: t, left: 0, width: l, height: b - t },
    { ...base, top: t, left: r, right: 0, height: b - t },
  ];
}

type Phase = "enter" | "in";

export default function FirstRunTour() {
  const tx = useCatalog(FIRST_RUN_TOUR_TEXT, "firstRunTour");
  // 演示版两条文案放在 demo 目录里；普通构建下 isDemo 为 false，传入空表，DEMO_TEXT 引用被折叠后整张表随 DemoUi 一起摇掉
  const txDemo = useCatalog(isDemo ? DEMO_TEXT : NO_TEXT, "demo");
  const modalFx = useAppearanceStore((s) => s.modalFx);
  const tourPending = useUIStore((s) => s.tourPending);
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [replay, setReplay] = useState(false);
  const [phase, setPhase] = useState<Phase>("enter");
  const [closing, setClosing] = useState(false);
  const beganRef = useRef(false);

  const begin = useCallback((mode: "auto" | "full") => {
    // auto 只在挂载后自动触发一次；full（「关于」里重看）每次请求都播
    if (mode === "auto" && beganRef.current) return;
    beganRef.current = true;
    const list = mode === "full" ? collectTourSteps(0) : collectTourSteps(tourSeenVersion());
    useUIStore.setState({ tourPending: false });
    if (!list.length) return;
    setReplay(mode === "full");
    setSteps(list);
    setIndex(0);
    setPhase("enter");
    setClosing(false);
  }, []);

  useEffect(() => {
    if (tourPending === "full") { begin("full"); return; }
    // tourPending 为 false（挂载时）或 "auto"：声明已确认就按已看版本决定播哪些
    let accepted = false;
    try { accepted = localStorage.getItem("ggip-first-run-notice") !== null; } catch { /* 隐私模式 */ }
    if (accepted) begin("auto");
  }, [tourPending, begin]);

  const step = steps?.[index] ?? null;
  const selector = step?.selector ?? null;
  const side = step?.side ?? "center";

  const updateRect = useCallback(() => setRect(readRect(selector)), [selector]);

  // 每步在绘制前同步量一次目标位置：镂空和卡片在同一帧改到新位置，再由 CSS 过渡滑过去
  useLayoutEffect(() => {
    if (step) updateRect();
  }, [step, selector, updateRect]);

  // 工作区入口在侧栏内容面板里：侧栏收起时请求展开（Sidebar 的 externalTab effect 会处理），稍后重算位置
  useEffect(() => {
    if (!step) return;
    if (step.id === "workspace" && selector && !document.querySelector(selector)) {
      useUIStore.setState({ sidebarTab: "layers" });
    }
    const t = window.setTimeout(updateRect, 220);
    const onResize = () => updateRect();
    window.addEventListener("resize", onResize);
    return () => { window.clearTimeout(t); window.removeEventListener("resize", onResize); };
  }, [step, selector, updateRect]);

  const reduced = typeof document !== "undefined" && document.documentElement.dataset.motion === "reduced";
  const fx = modalFx && !reduced;
  const transition = fx ? `all ${MOVE_MS}ms ${EASE}` : "none";

  const finish = useCallback(() => {
    if (!steps || closing) return;
    // 重看不改已看记录
    if (!replay) writeTourSeen(Math.max(FIRST_RUN_TOUR_VERSION, maxStepSince(steps)));
    if (fx) { setClosing(true); return; }
    setSteps(null);
  }, [steps, replay, closing, fx]);

  // 淡出结束（transitionend 或兜底定时器）才卸载
  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(() => setSteps(null), MOVE_MS * 4);
    return () => window.clearTimeout(t);
  }, [closing]);

  const goKeys = () => {
    finish();
    useUIStore.setState({ sidebarTab: "keys", keysAnchor: "ai-connections" });
  };

  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (!steps || closing) return;
    if (e.key === "Escape") { e.preventDefault(); finish(); return; }
    if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); setIndex((i) => Math.min(steps.length - 1, i + 1)); }
    if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); setIndex((i) => Math.max(0, i - 1)); }
  }, [steps, closing, finish]);

  useEffect(() => {
    if (!steps) return;
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [steps, onKeyDown]);

  const layerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(CARD_H_MIN);
  // 量的是卡片内容区的自然高度（内容区自带 maxHeight，所以量到的就是最终高度）
  const measureCard = useCallback(() => {
    const el = cardRef.current;
    if (!el) return false;
    const h = Math.ceil(toCssPx(el.getBoundingClientRect().height));
    if (h > 0 && h !== cardH) { setCardH(h); return true; }
    return false;
  }, [cardH]);
  useLayoutEffect(() => { measureCard(); });

  // 入场：DOM 已按最终位置插入但还没绘制（整层 opacity 0）。高度量准后位置会按实际高度重算；
  // 等布局稳定再强制回流锁定起始样式，然后翻到可见——动画只剩淡入 + 轻微缩放，位置不变
  useLayoutEffect(() => {
    if (!step || phase !== "enter") return;
    if (measureCard()) return;
    if (fx) void layerRef.current?.offsetHeight;
    setPhase("in");
  }, [step, phase, fx, measureCard]);

  const cardStyle = useMemo(() => placeCard(rect, side, cardH), [rect, side, cardH]);
  const pieces = useMemo(() => maskPieces(rect), [rect]);

  if (!step) return null;

  const hidden = closing || (fx && phase === "enter");
  const isLast = index === (steps?.length ?? 0) - 1;
  const isFirst = index === 0;
  const targetMissing = !!selector && !rect;

  return (
    <div
      ref={layerRef}
      role="dialog" aria-modal="true" aria-labelledby="ggip-tour-title" aria-hidden={hidden ? true : undefined}
      data-testid="first-run-tour"
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && closing) setSteps(null); }}
      style={{ position: "fixed", inset: 0, zIndex: 600, opacity: hidden ? 0 : 1, transition: fx ? `opacity ${MOVE_MS}ms ${EASE}` : "none" }}
    >
      {pieces.map((style, i) => <div key={i} data-tour-mask style={{ ...style, transition }} />)}
      {rect && (
        <div data-tour-hole style={{
          position: "fixed", top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2,
          border: `1px solid var(--accent-hi)`, boxShadow: "0 0 0 2px rgba(0,0,0,0.35)", pointerEvents: "none", transition,
        }} />
      )}
      <div data-tour-card style={{
        ...cardStyle, height: cardH, overflow: "hidden",
        transform: fx && phase === "enter" ? "scale(0.98)" : "scale(1)",
        transition: fx ? moveT("left top width height transform") : "none",
        pointerEvents: closing ? "none" : "auto",
        background: "var(--panel-bg)", border: "1px solid var(--border)",
        boxShadow: "var(--shadow, 0 20px 60px rgba(0,0,0,0.5))",
      }}>
        <div data-tour-card-body ref={cardRef} style={{ maxHeight: "calc(80 * var(--zvh))", overflowY: "auto" }}>
          <div style={{ padding: "12px 16px 10px", borderBottom: "1px solid var(--border-2)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: "0.10em", textTransform: "uppercase" }}>{tx("tourTitle")}</div>
            <div style={{ fontSize: 10, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>{tx("stepOf", { n: index + 1, total: steps?.length ?? 0 })}</div>
          </div>
          <div style={{ padding: "12px 16px 14px" }}>
            <div id="ggip-tour-title" style={{ fontSize: 14, fontWeight: 700, color: "var(--text-1)", marginBottom: 8 }}>{tx(`${step.id}Title`)}</div>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.75, color: "var(--text-2)", overflowWrap: "anywhere" }}>
              {isDemo && step.id === "agent" ? txDemo("tourAgentBody") : tx(`${step.id}Body`)}
              {targetMissing && <span style={{ color: "var(--elevated, var(--text-3))", marginLeft: 4 }}>{tx("targetMissing")}</span>}
            </p>
            {step.id === "agent" && (isDemo
              // 演示版没有模型可配：按钮只做说明，不跳转
              ? <span data-tour-demo-note style={{
                  display: "inline-block", marginTop: 10, padding: "5px 10px", fontSize: 11, borderRadius: 3,
                  border: "1px dashed var(--border-2)", background: "transparent", color: "var(--text-3)",
                }}>{txDemo("tourAgentButton")}</span>
              : <button onClick={goKeys} style={{
                marginTop: 10, padding: "6px 12px", fontSize: 11, cursor: "pointer", borderRadius: 3,
                border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)",
              }}>{tx("goKeys")}</button>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, gap: 8 }}>
              <button onClick={finish} style={{
                padding: "5px 8px", fontSize: 11, cursor: "pointer", borderRadius: 3,
                border: "1px solid transparent", background: "transparent", color: "var(--text-3)",
              }}>{tx("skip")}</button>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={isFirst} style={{
                  padding: "5px 12px", fontSize: 11, cursor: isFirst ? "default" : "pointer", borderRadius: 3,
                  border: "1px solid var(--border-2)", background: "transparent", color: isFirst ? "var(--text-faint)" : "var(--text-2)",
                }}>{tx("back")}</button>
                <button onClick={() => (isLast ? finish() : setIndex((i) => Math.min((steps?.length ?? 1) - 1, i + 1)))} style={{
                  padding: "5px 14px", fontSize: 11, cursor: "pointer", borderRadius: 3,
                  border: "1px solid var(--accent)", background: "var(--bg-active)", color: "var(--accent-hi)",
                }}>{isLast ? tx("done") : tx("next")}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
