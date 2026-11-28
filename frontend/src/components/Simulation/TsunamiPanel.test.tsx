/** @vitest-environment jsdom */

/**
 * 海啸预警等级回归。
 *
 * 后端 warning_level() 返回的是长句文案（如「海啸咨询（Advisory）— 建议远离海滩
 * 与港口」）且仍在调整中，前端一度按 警报/警戒/注意 四个短词查颜色和译名——除
 * 「无明显威胁」外全部匹配不上：没有颜色，英日界面直接漏出中文原文。
 * 现在等级由前端按 runup_m 数值推导（阈值与后端保持一致），这里把四个档位
 * （含边界值 0.3 / 1.0 / 3.0）的颜色与三语译名全部锁死。
 */

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/client", () => ({
  default: {
    get: vi.fn(() => Promise.reject(new Error("offline"))),
    post: vi.fn(() => Promise.reject(new Error("offline"))),
  },
}));
vi.mock("../MapView/MapView", () => ({ useMap: () => null }));
vi.mock("./UtilityPanel", () => ({ openUtilityFrom: vi.fn() }));

import { useLanguageStore } from "../../i18n/store";
import type { Language } from "../../i18n/types";
import { textOf } from "../../i18n/catalog";
import { TSUNAMI_PANEL_TEXT } from "../../i18n/catalogs/tsunamiPanelUi";
import TsunamiPanel, { tsunamiWarningLevel } from "./TsunamiPanel";
import { useTsunamiStore, type TsunamiResult } from "../../store/tsunamiStore";

// 后端 tsunami_simulation.py 的 runup_estimates 组装：warning_level 是长句，
// runup_m 是 round(r, 2) 后的数值。等级判定以 runup_m 为准。
const LEVELS = [
  { runup_m: 0.0, zh: "无明显威胁", en: "No significant threat", ja: "顕著な脅威なし", color: "#5fbf7a" },
  { runup_m: 0.3, zh: "注意", en: "Advisory", ja: "注意", color: "#ffd166" },
  { runup_m: 1.0, zh: "警戒", en: "Watch", ja: "警戒", color: "#ff8c2b" },
  { runup_m: 3.0, zh: "警报", en: "Warning", ja: "警報", color: "#ff3b30" },
] as const;

/** 找到「<runup> m」那个数值 span，返回同一行末尾的等级标签 span。 */
function warningLabelOf(container: HTMLElement, runupM: number): HTMLElement | null {
  const value = [...container.querySelectorAll("span")]
    .find((s) => s.textContent === `${runupM.toFixed(2)} m`);
  if (!value) return null;
  const row = value.parentElement!;
  const spans = row.querySelectorAll("span");
  return spans[spans.length - 1];
}

/** jsdom 的 CSSOM 会把颜色规范化为 rgb(...)，统一成该形式比较。 */
function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe("tsunamiWarningLevel 阈值（与后端 warning_level() 保持一致）", () => {
  it("四个档位与边界值", () => {
    expect(tsunamiWarningLevel(0)).toBe("noThreat");
    expect(tsunamiWarningLevel(0.29)).toBe("noThreat");
    expect(tsunamiWarningLevel(0.3)).toBe("advisory"); // 边界：0.3 起算 注意
    expect(tsunamiWarningLevel(0.99)).toBe("advisory");
    expect(tsunamiWarningLevel(1.0)).toBe("watch"); // 边界：1.0 起算 警戒
    expect(tsunamiWarningLevel(2.99)).toBe("watch");
    expect(tsunamiWarningLevel(3.0)).toBe("warning"); // 边界：3.0 起算 警报
    expect(tsunamiWarningLevel(10)).toBe("warning");
  });

  it("每个等级在目录里三语齐全", () => {
    const keys = { noThreat: "warningNoThreat", advisory: "warningAdvisory", watch: "warningWatch", warning: "warningAlert" } as const;
    for (const [level, id] of Object.entries(keys)) {
      const trio = TSUNAMI_PANEL_TEXT[id];
      expect(trio, id).toBeTruthy();
      for (const lang of ["zh-CN", "en", "ja"] as const) {
        expect(textOf(lang, trio, "tsunamiPanelUi", id), `${level}/${lang}`).not.toBe(id);
      }
    }
  });
});

function makeResult(): TsunamiResult {
  return {
    type: "FeatureCollection",
    features: [],
    summary: {
      nearfield_runup_m: 3.2, tsunami_magnitude: 8.6, produces_tsunami: true,
      runup_estimates: LEVELS.map((l, i) => ({
        distance_km: 100 * (i + 1),
        runup_m: l.runup_m,
        // 后端原文长句——修复前按它查表全部落空；修复后不再读它
        warning_level: "海啸警报（Warning）— 沿岸地区立即撤离至高地",
      })),
      note: null,
    },
    meta: {
      epicenter: { lat: 38.3, lon: 142.4 }, magnitude: 8.6, depth_km: 20, is_undersea: true,
      tsunami: null, assumed_ocean_depth_m: 4000, sources: {} as TsunamiResult["meta"]["sources"],
      degraded: false, disclaimer: "仅用于科普教育场景。",
    },
  };
}

function renderPanel(): HTMLElement {
  useTsunamiStore.setState({ result: makeResult(), loading: false, error: "", stepValue: null });
  const { container } = render(<TsunamiPanel />);
  return container;
}

describe("TsunamiPanel 渲染：颜色与三语译名按 runup_m 判定", () => {
  afterEach(() => {
    cleanup();
    useTsunamiStore.getState().reset();
    useLanguageStore.setState({ language: "zh-CN", manual: false });
  });

  it("四个档位各自显示对应颜色与译名（含边界值 0.3 / 1.0 / 3.0）", () => {
    for (const lang of ["zh-CN", "en", "ja"] as Language[]) {
      useLanguageStore.setState({ language: lang, manual: true });
      const container = renderPanel();
      for (const l of LEVELS) {
        const label = warningLabelOf(container, l.runup_m);
        expect(label, `${lang} @ ${l.runup_m}m`).toBeTruthy();
        expect(label!.textContent).toBe(l[lang === "zh-CN" ? "zh" : lang === "en" ? "en" : "ja"]);
        // jsdom 里 React 内联样式不回写 style 属性，读 CSSOM 的 style.color
        expect(label!.style.color, `${lang} @ ${l.runup_m}m 颜色`).toBe(hexToRgb(l.color));
      }
      cleanup();
    }
  });

  it("英文与日文界面不出现中文等级文字", () => {
    // 「警戒」「注意」在日语里是同一写法的汉字词，不能当残留判据；
    // 这几串含简化字/中文专有词，日文界面一旦漏出必含其中之一。
    const zhOnly = ["警报", "海啸咨询", "海啸警报", "无明显威胁", "建议远离", "撤离"];
    for (const lang of ["en", "ja"] as Language[]) {
      useLanguageStore.setState({ language: lang, manual: true });
      const container = renderPanel();
      for (const zh of zhOnly) {
        expect(container.textContent, `${lang} 出现了「${zh}」`).not.toContain(zh);
      }
      // 且每一档都取到了对应语言的译名（不是原文回退）
      for (const l of LEVELS) {
        expect(container.textContent, `${lang} @ ${l.runup_m}m`).toContain(l[lang === "en" ? "en" : "ja"]);
      }
      cleanup();
    }
  });

  it("不依赖后端 warning_level 文本：换成任意未知长句仍有颜色与译名", () => {
    useLanguageStore.setState({ language: "en", manual: true });
    const container = renderPanel();
    const labels = [...container.querySelectorAll("span")].filter((s) => /^rgb\(/.test(s.style.color));
    expect(labels.length).toBeGreaterThanOrEqual(4);
    for (const l of LEVELS) expect(container.textContent).toContain(l.en);
    cleanup();
  });
});
