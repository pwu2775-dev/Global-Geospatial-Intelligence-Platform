/** @vitest-environment jsdom */
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useLanguageStore } from "../../i18n";
import { incompleteIds } from "../../i18n/catalog";
import { OVERPASS_TEXT } from "../../i18n/catalogs/overpass";
import OverpassPanel, { PRESETS } from "./OverpassPanel";

vi.mock("../MapView/MapView", () => ({ useMap: () => null }));

afterEach(() => useLanguageStore.setState({ language: "zh-CN", manual: false }));

it("covers all query presets in each language", () => {
  expect(incompleteIds(OVERPASS_TEXT)).toEqual([]);
  expect(new Set(PRESETS.map(({ id }) => id))).toHaveProperty("size", PRESETS.length);
  for (const { id } of PRESETS) expect(OVERPASS_TEXT[`preset.${id}`], id).toBeDefined();
});

it("updates presets and the query editor label without remounting", () => {
  useLanguageStore.getState().setLanguage("zh-CN");
  render(<OverpassPanel />);
  expect(screen.getByRole("button", { name: "医院" })).toBeTruthy();
  act(() => useLanguageStore.getState().setLanguage("en"));
  expect(screen.getByRole("button", { name: "Hospital" })).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Overpass query" })).toBeTruthy();
  act(() => useLanguageStore.getState().setLanguage("ja"));
  expect(screen.getByRole("button", { name: "病院" })).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Overpass クエリ" })).toBeTruthy();
});
