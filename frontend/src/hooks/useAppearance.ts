/** 将外观设置应用到根元素（覆盖 CSS 设计变量 + 页面缩放）。在 App 顶层调用一次。 */

import { useEffect } from "react";
import { themeAccent } from "../utils/themeContrast";
import {
  useAppearanceStore, LIGHT_VARS, FONT_VARS, MANAGED_VARS, systemTheme,
} from "../store/appearanceStore";

function hexToRgba(hex: string, a: number): string {
  let h = hex.replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return `rgba(68,255,136,${a})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function useApplyAppearance() {
  const theme = useAppearanceStore((s) => s.theme);
  const accent = useAppearanceStore((s) => s.accent);
  const font = useAppearanceStore((s) => s.font);
  const zoom = useAppearanceStore((s) => s.zoom);
  const follow = useAppearanceStore((s) => s.followSystemTheme);
  const motion = useAppearanceStore((s) => s.motion);
  const uiStyle = useAppearanceStore((s) => s.uiStyle);

  // 界面风格：styles/uiStyles.css 按 data-ui-style 叠加整套视觉；classic 时那份样式完全不生效
  useEffect(() => { document.documentElement.dataset.uiStyle = uiStyle; }, [uiStyle]);

  // 主题跟随系统：开启时立即对齐一次，之后系统亮暗变化自动同步（直接 setState，不走 setTheme，免得把「跟随」关掉）
  useEffect(() => {
    if (!follow) return;
    const sync = () => {
      const t = systemTheme();
      if (useAppearanceStore.getState().theme !== t) useAppearanceStore.setState({ theme: t });
    };
    sync();
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    mq?.addEventListener?.("change", sync);
    return () => mq?.removeEventListener?.("change", sync);
  }, [follow]);

  // 动效：data-motion="reduced" 时由 index.css 统一关掉过渡与动画
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const apply = () => {
      const reduced = motion === "reduced" || (motion === "system" && !!mq?.matches);
      document.documentElement.dataset.motion = reduced ? "reduced" : "full";
    };
    apply();
    if (motion !== "system") return;
    mq?.addEventListener?.("change", apply);
    return () => mq?.removeEventListener?.("change", apply);
  }, [motion]);

  useEffect(() => {
    const st = document.documentElement.style;
    document.documentElement.dataset.theme = theme;
    st.colorScheme = theme;
    // 先清空受管变量与缩放，保证切回默认时恢复 index.css 基线
    MANAGED_VARS.forEach((k) => st.removeProperty(k));
    st.removeProperty("zoom");
    st.removeProperty("--app-zoom");

    // 主题
    if (theme === "light") {
      for (const [k, v] of Object.entries(LIGHT_VARS)) st.setProperty(k, v);
    }
    // 强调色（重点高亮 / 激活态 / 在线绿）
    const readableAccent = themeAccent(accent, theme);
    st.setProperty("--live", readableAccent);
    st.setProperty("--green", readableAccent);
    st.setProperty("--accent-hi", readableAccent);
    st.setProperty("--accent-dim", hexToRgba(readableAccent, 0.10));
    // 字体
    const f = FONT_VARS[font];
    if (f) st.setProperty("--font-body", f);
    // 页面缩放（Chromium 原生 zoom）
    // 同时写 --app-zoom，供 --zvh/--zvw 抵消 zoom 对视口单位的缩放（见 index.css）
    if (zoom !== 100) { st.setProperty("zoom", String(zoom / 100)); st.setProperty("--app-zoom", String(zoom / 100)); }
  }, [theme, accent, font, zoom]);
}
