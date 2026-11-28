/** @vitest-environment jsdom */

/**
 * 事故检索空态回归：空态文案「没有符合条件的记录。」曾是硬编码中文，
 * en/ja 界面直接漏出。现在走 p6aCommon 的 accidentSearchEmpty 三语条目。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/aviation", () => ({
  fetchAccidents: vi.fn(() => Promise.resolve({
    type: "FeatureCollection",
    attribution: "Wikidata（CC0）",
    stale: false,
    features: [{
      type: "Feature",
      geometry: { type: "Point", coordinates: [0, 0] },
      properties: { qid: "Q1", name: "HMS Example", date: "1941-01-01", deaths: 10, url: null },
    }],
  })),
}));

import { useLanguageStore } from "../../i18n/store";
import type { Language } from "../../i18n/types";
import AccidentSearchView from "./AccidentSearchView";

describe("AccidentSearchView 空态", () => {
  afterEach(() => {
    cleanup();
    useLanguageStore.setState({ language: "zh-CN", manual: false });
  });

  it("过滤无命中时按语言显示空态，en / ja 不漏出中文", async () => {
    const EMPTY: Record<Language, string> = {
      "zh-CN": "没有符合条件的记录。",
      en: "No records match the filters.",
      ja: "条件に一致する記録はありません。",
    };
    for (const lang of ["zh-CN", "en", "ja"] as Language[]) {
      useLanguageStore.setState({ language: lang, manual: true });
      render(<AccidentSearchView kind="maritime" />);
      await waitFor(() => expect(screen.getByText("HMS Example")).toBeTruthy());
      // 输入一个必然无命中的查询（页面有 3 个输入框，第一个是检索框）
      const q = document.querySelector("input")!;
      fireEvent.change(q, { target: { value: "zz-no-match-zz" } });
      await waitFor(() => expect(screen.getByText(EMPTY[lang])).toBeTruthy());
      if (lang !== "zh-CN") expect(document.body.textContent).not.toContain("没有符合条件的记录。");
      cleanup();
    }
  });
});
