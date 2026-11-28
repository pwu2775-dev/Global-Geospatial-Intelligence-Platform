/** @vitest-environment jsdom */

/**
 * 拉格朗日面板的三语回归：
 *  - 「韦布」「欧几里得」曾是硬编码中文按钮文本（其余航天器都是拉丁名），
 *    现在随语言取 P6C_SOLAR_UI 的 craftWebb / craftEuclid；
 *  - km() 的千分位分组曾写死 toLocaleString("zh-CN")，现在随当前语言。
 */

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { useLanguageStore } from "../../i18n/store";
import type { Language } from "../../i18n/types";
import { LagrangePanel } from "./LagrangePanel";

// jsdom 没有 2D canvas：ZeroVelocityChart 在 effect 里 getContext("2d") 后直接画，stub 成 no-op
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    setTransform: () => {}, fillRect: () => {}, beginPath: () => {}, moveTo: () => {},
    lineTo: () => {}, stroke: () => {}, fill: () => {}, arc: () => {}, fillText: () => {},
  } as unknown as CanvasRenderingContext2D);
});

const P = {
  system: "sun-earth",
  onSystem: () => {},
  // 太阳(10) 与地球(399) 相距 8.252444e-4 AU ≈ 123,456 km → 走 km() 的千分位分支
  positionAu: (id: number) => (id === 399 ? ([0, 0, 0] as [number, number, number]) : ([8.252444e-4, 0, 0] as [number, number, number])),
  windSpeed: null,
  onSelectCraft: () => {},
  onClose: () => {},
};

const CRAFT_BUTTONS = ["SOHO", "DSCOVR", "Wind", "ACE", "IMAP"];

describe("LagrangePanel 三语", () => {
  afterEach(() => {
    cleanup();
    useLanguageStore.setState({ language: "zh-CN", manual: false });
  });

  it("zh 界面显示通行中文译名", () => {
    useLanguageStore.setState({ language: "zh-CN", manual: true });
    const { container } = render(<LagrangePanel {...P} />);
    expect(container.textContent).toContain("韦布");
    expect(container.textContent).toContain("欧几里得");
    cleanup();
  });

  it("en / ja 界面不出现中文航天器名，取各语言译名", () => {
    for (const lang of ["en", "ja"] as Language[]) {
      useLanguageStore.setState({ language: lang, manual: true });
      const { container } = render(<LagrangePanel {...P} />);
      expect(container.textContent, `${lang} 漏出「韦布」`).not.toContain("韦布");
      expect(container.textContent, `${lang} 漏出「欧几里得」`).not.toContain("欧几里得");
      for (const name of CRAFT_BUTTONS) expect(container.textContent).toContain(name);
      if (lang === "en") {
        expect(container.textContent).toContain("James Webb");
        expect(container.textContent).toContain("Euclid");
      } else {
        expect(container.textContent).toContain("ジェームズ・ウェッブ");
        expect(container.textContent).toContain("エウクレイデス");
      }
      cleanup();
    }
  });

  it("读数走 formatNumber（en 下千分位分组），不再写死 zh-CN", () => {
    useLanguageStore.setState({ language: "en", manual: true });
    const { container } = render(<LagrangePanel {...P} />);
    // bodyDistance = |p−q|·AU_KM ≈ 123,455 km（千分位分支，formatNumber(Math.round(v), lang)）
    expect(container.textContent).toContain("123,455 km");
  });
});
