/**
 * Canvas / Cesium 标签用的中文字体栈，与 CSS 的 --font-cn 保持一致（Noto Sans SC 可变字体打头，系统字体兜底）。
 *
 * 为什么不能直接写 "11px sans-serif"：generic sans-serif 在中文 Windows 上会落到系统默认 CJK 字体，
 * 粗体小字号下有点阵 hinting，笔画方正（见 memory: cjk-font-noto-sans-sc）。
 *
 * 网页字体是按 unicode-range 分片、用到才加载的。DOM 文字会自动触发加载并重排，但 canvas / Cesium 标签的字形画一次就缓存：
 * 字体没就绪时画出来的是回退字形，之后不会自己换。所以：
 *   · `ui("600 12px")` 生成字体串；
 *   · Cesium 的标签用 installCjkFontSync(viewer)：扫描标签文字 → 只加载它们用到的分片 → 分片就绪后让所有标签重绘一次；
 *   · DOM 里的 canvas 图表用 useFontsVersion() 当依赖，字体分片加载完成后重画。
 */

import { useEffect, useState } from "react";
import { JulianDate, LabelCollection, PrimitiveCollection, type Viewer } from "cesium";
import { currentLanguage, useLanguageStore } from "../i18n/store";

/** 简体界面的汉字栈。 */
export const CJK_SANS = '"Noto Sans SC Variable","PingFang SC","Microsoft YaHei UI","Microsoft YaHei"';
const JAPANESE_SANS = '"Noto Sans JP Variable","Hiragino Sans","Yu Gothic","Meiryo","Noto Sans SC Variable","PingFang SC","Microsoft YaHei UI"';
/**
 * 日文界面把 Noto Sans JP 放在最前，避免汉字落到简体字形（Han 统一）。
 * 调用时读当前语言，canvas / Cesium 重绘才会换栈。
 */
export function cjkStack(): string {
  return currentLanguage() === "ja" ? JAPANESE_SANS : CJK_SANS;
}

export const UI_SANS = `${CJK_SANS},sans-serif`;

function webFace(): string {
  return currentLanguage() === "ja" ? '"Noto Sans JP Variable"' : '"Noto Sans SC Variable"';
}

/** 同步轮次：奇数时字体串末尾多一个空格。字体串内容不变，但字符串不同，Cesium 才会重新生成字形。 */
let epoch = 0;
/** ui("600 12px") → 当前语言的字体栈。日文为 Noto Sans JP 优先。 */
export const ui = (spec: string): string => `${spec} ${cjkStack()},sans-serif${epoch % 2 ? " " : ""}`;

export function refreshLabelFont(font: string): string {
  const oldStack = font.includes(JAPANESE_SANS) ? JAPANESE_SANS : CJK_SANS;
  const updated = font.replace(oldStack, cjkStack());
  return updated.endsWith(" ") ? updated.trimEnd() : `${updated} `;
}

/** 网页字体分片加载完成的次数；canvas 图表把它放进 effect 依赖里，字体到位后重画。 */
export function useFontsVersion(): number {
  const [v, setV] = useState(0);
  const language = useLanguageStore((s) => s.language);
  useEffect(() => { setV((n) => n + 1); }, [language]);
  useEffect(() => {
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts?.addEventListener) return;
    const on = () => setV((n) => n + 1);
    fonts.addEventListener("loadingdone", on);
    return () => fonts.removeEventListener("loadingdone", on);
  }, []);
  return v;
}

interface LabelRef { text: string; refont: () => void }

/** 收集 Viewer 里所有标签（实体标签 + 图元里的 LabelCollection，递归 PrimitiveCollection）。 */
function collectLabels(viewer: Viewer): LabelRef[] {
  const out: LabelRef[] = [];
  const now = JulianDate.now();
  for (const e of viewer.entities.values) {
    const l = e.label;
    if (!l) continue;
    const text = l.text?.getValue(now);
    const f = l.font as unknown as { getValue?: (t: JulianDate) => unknown; setValue?: (v: string) => void } | undefined;
    if (typeof text === "string" && f?.setValue && typeof f.getValue?.(now) === "string") {
      out.push({ text, refont: () => f.setValue!(refreshLabelFont(f.getValue!(now) as string)) });
    }
  }
  const walk = (c: PrimitiveCollection | LabelCollection) => {
    if (c instanceof LabelCollection) {
      for (let i = 0; i < c.length; i++) {
        const lb = c.get(i);
        if (lb.font && lb.text) out.push({ text: lb.text, refont: () => { lb.font = refreshLabelFont(lb.font); } });
      }
    } else {
      for (let i = 0; i < c.length; i++) {
        const p = c.get(i);
        if (p instanceof PrimitiveCollection || p instanceof LabelCollection) walk(p);
      }
    }
  };
  walk(viewer.scene.primitives);
  return out;
}

/**
 * 保持 Cesium 标签的中文字形与网页字体一致。每 2 秒扫一次（标签数 / 文字总长不变就跳过），
 * 对没见过的文字调用 document.fonts.load 只拉用到的分片，随后让全部标签重绘。
 * 加载失败（离线等）的文字只试一次，之后保持系统字体，不反复重绘。
 */
export function installCjkFontSync(viewer: Viewer): () => void {
  const attempted = new Set<string>();
  let lastSig = "";
  let busy = false;
  let disposed = false;

  const run = async () => {
    if (busy || disposed || viewer.isDestroyed() || !document.fonts?.load) return;
    const labels = collectLabels(viewer);
    const language = currentLanguage();
    const sig = labels.map((label) => label.text).join("\0");
    if (sig === lastSig) return;
    const fresh = [...new Set(labels.map((l) => l.text).filter((t) => !attempted.has(t)))];
    if (!fresh.length) { lastSig = sig; return; }
    busy = true;
    try {
      for (const t of fresh) attempted.add(t);
      const joined = fresh.join("");
      // 只在确有分片缺失时才等待加载（check 返回 false 表示用到的字符还有未加载的分片）
      const face = webFace();
      if (!document.fonts.check(`400 12px ${face}`, joined)) {
        await Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 12px ${face}`, joined).catch(() => [])));
      }
      if (disposed || viewer.isDestroyed() || currentLanguage() !== language) return;
      epoch++;
      for (const l of collectLabels(viewer)) l.refont();
      viewer.scene.requestRender();
      lastSig = sig;
    } finally { busy = false; }
  };

  const timer = window.setInterval(() => { void run(); }, 2000);
  const first = window.setTimeout(() => { void run(); }, 600);
  const unsub = useLanguageStore.subscribe((state, prev) => {
    if (state.language === prev.language) return;
    epoch++;
    attempted.clear();
    lastSig = "";
    void run();
  });
  return () => { disposed = true; unsub(); window.clearInterval(timer); window.clearTimeout(first); };
}
