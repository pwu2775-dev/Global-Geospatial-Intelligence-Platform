/** @vitest-environment jsdom */
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useLanguageStore } from "../../i18n";
import KeysPanel from "./KeysPanel";

vi.mock("../../api/client", () => ({
  default: { get: vi.fn(async () => ({
    data: { sources: [{
      id: "maptiler", name_zh: "MapTiler 底图", docs_url: "https://example.test",
      note: "", fields: [], origin: "none", configured: false, can_rotate: false, keys: [],
    }] },
  })) },
}));

afterEach(() => useLanguageStore.setState({ language: "zh-CN", manual: false }));

it("localizes backend source names by ID immediately after switching languages", async () => {
  useLanguageStore.getState().setLanguage("zh-CN");
  render(<KeysPanel />);
  await screen.findByText("MapTiler 底图");
  act(() => useLanguageStore.getState().setLanguage("en"));
  expect(screen.getByText("MapTiler basemaps")).toBeTruthy();
  act(() => useLanguageStore.getState().setLanguage("ja"));
  expect(screen.getByText("MapTiler ベースマップ")).toBeTruthy();
});
