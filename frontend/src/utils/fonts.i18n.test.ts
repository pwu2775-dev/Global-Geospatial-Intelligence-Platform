import { afterEach, expect, it } from "vitest";
import { useLanguageStore } from "../i18n/store";
import { refreshLabelFont, ui } from "./fonts";

afterEach(() => useLanguageStore.setState({ language: "zh-CN", manual: false }));

it("changes the stack on an existing Cesium label and preserves font size and weight", () => {
  useLanguageStore.setState({ language: "zh-CN" });
  const original = ui("600 12px");
  expect(original).toMatch(/^600 12px "Noto Sans SC Variable"/);
  useLanguageStore.setState({ language: "ja" });
  const japanese = refreshLabelFont(original);
  expect(japanese).toMatch(/^600 12px "Noto Sans JP Variable"/);
  useLanguageStore.setState({ language: "en" });
  expect(refreshLabelFont(japanese)).toMatch(/^600 12px "Noto Sans SC Variable"/);
});
