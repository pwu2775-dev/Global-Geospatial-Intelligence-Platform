/** @vitest-environment jsdom */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { incompleteIds, textOf, type Trio } from "./catalog";
import { CITIES, CITY_UI, REGIONS, WEATHER, cityName } from "./catalogs/cities";
import { LANDMARK_NAMES } from "./catalogs/cityLandmarks";
import { SETTINGS_GROUP_TEXT, SETTINGS_UI } from "./catalogs/settingsUi";
import { weatherLabel } from "../utils/cityWatch";
import { useLanguageStore } from "./store";

describe("目录三语齐全", () => {
  it("城市、地区、地标、天气、城市栏、设置导出的每个 id 都有 en 与 ja", () => {
    expect(incompleteIds(CITIES)).toEqual([]);
    expect(incompleteIds(REGIONS)).toEqual([]);
    expect(incompleteIds(LANDMARK_NAMES)).toEqual([]);
    expect(incompleteIds(WEATHER)).toEqual([]);
    expect(incompleteIds(CITY_UI)).toEqual([]);
    expect(incompleteIds(SETTINGS_UI)).toEqual([]);
    for (const id of Object.keys(CITIES)) {
      expect(LANDMARK_NAMES[id], id).toBeTruthy();
      expect(REGIONS[CITIES[id].region], id).toBeTruthy();
    }
    for (const id of Object.keys(SETTINGS_GROUP_TEXT)) {
      expect(incompleteIds({
        [`${id}.label`]: SETTINGS_GROUP_TEXT[id as keyof typeof SETTINGS_GROUP_TEXT].label,
        [`${id}.hint`]: SETTINGS_GROUP_TEXT[id as keyof typeof SETTINGS_GROUP_TEXT].hint,
      })).toEqual([]);
    }
  });

  it("缺键回退中文，并在开发环境警告一次", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const row = { "zh-CN": "图层", en: "", ja: "レイヤー" } as Trio;
    expect(textOf("en", row, "probe", "missing")).toBe("图层");
    expect(textOf("en", row, "probe", "missing")).toBe("图层");
    const hits = spy.mock.calls.filter((c) => String(c[0]).includes("probe.missing"));
    expect(hits.length).toBe(1);
    spy.mockRestore();
  });

  it("城市名与天气随语言变化，中文基准不变", () => {
    expect(cityName("beijing", "zh-CN")).toBe("北京");
    expect(cityName("beijing", "en")).toBe("Beijing");
    expect(cityName("guangzhou", "ja")).toBe("広州");
    expect(cityName("tokyo", "ja")).toBe("東京");
    expect(weatherLabel(0)).toBe("晴");
    expect(weatherLabel(null)).toBe("天气未知");
    expect(weatherLabel(95)).toBe("雷暴");
    expect(weatherLabel(0, "en")).toBe("Clear");
    expect(weatherLabel(95, "ja")).toBe("雷雨");
  });
});

describe("切换语言后城市栏与设置导出卡片", () => {
  afterEach(() => {
    cleanup();
    useLanguageStore.setState({ language: "zh-CN", manual: false });
  });

  it("英文：添加城市与导出按钮不再是中文", async () => {
    useLanguageStore.setState({ language: "en", manual: true });
    const { default: CityWatchBar } = await import("../components/Layout/CityWatchBar");
    const { default: SettingsTransfer } = await import("../components/Appearance/SettingsTransfer");
    render(<><CityWatchBar /><SettingsTransfer /></>);
    expect(screen.getByRole("button", { name: "Manage watched cities" })).toBeTruthy();
    expect(screen.getByText("Add city")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export all settings" })).toBeTruthy();
    expect(screen.queryByText("添加城市")).toBeNull();
    expect(screen.queryByText("导出全部设置")).toBeNull();
  });

  it("日文：同一组按钮换成日文", async () => {
    useLanguageStore.setState({ language: "ja", manual: true });
    const { default: CityWatchBar } = await import("../components/Layout/CityWatchBar");
    const { default: SettingsTransfer } = await import("../components/Appearance/SettingsTransfer");
    render(<><CityWatchBar /><SettingsTransfer /></>);
    expect(screen.getByText("都市を追加")).toBeTruthy();
    expect(screen.getByRole("button", { name: "すべての設定を書き出す" })).toBeTruthy();
    expect(screen.queryByText("添加城市")).toBeNull();
  });
});
