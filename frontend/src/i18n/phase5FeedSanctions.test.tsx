/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useLanguageStore } from "./store";
import ActivityPanel from "../components/Activity/ActivityPanel";
import SanctionsPanel from "../components/Layout/SanctionsPanel";

afterEach(() => {
  cleanup();
  useLanguageStore.setState({ language: "zh-CN", manual: false });
});

it("translates the feed filters and keeps the active filter across language switches", () => {
  useLanguageStore.getState().setLanguage("zh-CN");
  render(<ActivityPanel />);
  fireEvent.click(screen.getByRole("button", { name: "灾害" }));
  act(() => useLanguageStore.getState().setLanguage("en"));
  expect(screen.getByRole("button", { name: "Disasters", pressed: true })).toBeTruthy();
  act(() => useLanguageStore.getState().setLanguage("ja"));
  expect(screen.getByRole("button", { name: "災害", pressed: true })).toBeTruthy();
});

it("translates a visible sanctions validation message without discarding the query", () => {
  useLanguageStore.getState().setLanguage("zh-CN");
  render(<SanctionsPanel />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "A" } });
  fireEvent.click(screen.getByRole("button", { name: "检索" }));
  expect(screen.getByRole("alert").textContent).toBe("查询至少需要 2 个字符");
  act(() => useLanguageStore.getState().setLanguage("en"));
  expect(screen.getByRole("alert").textContent).toBe("Enter at least two characters.");
  act(() => useLanguageStore.getState().setLanguage("ja"));
  expect(screen.getByRole("alert").textContent).toBe("2 文字以上入力してください。");
  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("A");
});
