/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import AppearancePanel from "../components/Appearance/AppearancePanel";
import { useLanguageStore } from "./store";

afterEach(() => { cleanup(); useLanguageStore.setState({ language: "zh-CN", manual: false }); });
it("localizes appearance color labels and switch hints", () => {
  useLanguageStore.setState({ language: "en", manual: true });
  render(<AppearancePanel />);
  expect(screen.queryByRole("radio", { name: "磷光绿" })).toBeNull();
  expect(screen.queryByTitle("点击开启")).toBeNull();
  expect(screen.queryByTitle("点击关闭")).toBeNull();
});
