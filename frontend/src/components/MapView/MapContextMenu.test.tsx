/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import MapContextMenu from "./MapContextMenu";
import { openContextMenu } from "../../utils/contextMenuBus";
import { DEFAULTS, useAppearanceStore } from "../../store/appearanceStore";
import { useDataStore } from "../../store/dataStore";
import { usePinStore } from "../../store/pinStore";

afterEach(() => { cleanup(); useAppearanceStore.setState(DEFAULTS); useDataStore.setState({ selected: null }); });

const open = (engine: "maplibre" | "cesium" = "maplibre") =>
  act(() => openContextMenu({ screenX: 300, screenY: 200, lon: 121.4737, lat: 31.2304, engine }));

describe("地图右键菜单", () => {
  it("经典风格保持原平铺菜单，不显示分组与快捷键", () => {
    useAppearanceStore.setState({ uiStyle: "classic" });
    render(<MapContextMenu />);
    open();
    expect(screen.getByRole("button", { name: "查询气象" })).toBeTruthy();
    expect(document.querySelector(".ggip-context-group")).toBeNull();
    expect(document.querySelector(".ggip-context-kbd")).toBeNull();
    // 经典风格下字母键不触发菜单项
    fireEvent.keyDown(window, { key: "w" });
    expect(useDataStore.getState().selected).toBeNull();
  });

  it("新风格：查询 / 标注 / 外部三组，每项标出快捷键", () => {
    useAppearanceStore.setState({ uiStyle: "tactical" });
    render(<MapContextMenu />);
    open();
    const groups = [...document.querySelectorAll(".ggip-context-group")].map((g) => g.textContent);
    expect(groups).toEqual(["查询", "标注", "外部"]);
    expect(screen.getByRole("button", { name: /此处气象/ }).getAttribute("aria-keyshortcuts")).toBe("W");
    expect(screen.getByRole("button", { name: /添加图钉/ }).getAttribute("aria-keyshortcuts")).toBe("P");
  });

  it("新风格：按 W 查询气象并关闭菜单，按 P 添加图钉", () => {
    useAppearanceStore.setState({ uiStyle: "hud" });
    render(<MapContextMenu />);
    open();
    fireEvent.keyDown(window, { key: "w" });
    expect(useDataStore.getState().selected).toMatchObject({ kind: "weather", lat: 31.2304, lon: 121.4737 });
    expect(screen.queryByLabelText("地图位置操作")).toBeNull();
    const before = usePinStore.getState().pins.length;
    open();
    fireEvent.keyDown(window, { key: "P" });
    expect(usePinStore.getState().pins.length).toBe(before + 1);
  });

  it("新风格：带修饰键时不拦截；按 S 展开搜索子菜单", () => {
    useAppearanceStore.setState({ uiStyle: "tactical" });
    render(<MapContextMenu />);
    open();
    fireEvent.keyDown(window, { key: "w", ctrlKey: true });
    expect(useDataStore.getState().selected).toBeNull();
    fireEvent.keyDown(window, { key: "s" });
    expect(screen.getByRole("button", { name: /搜索该位置/ }).getAttribute("aria-expanded")).toBe("true");
  });

  it("新风格三维（Cesium）下不显示图钉等二维专属项，对应快捷键也不生效", () => {
    useAppearanceStore.setState({ uiStyle: "tactical" });
    render(<MapContextMenu />);
    const before = usePinStore.getState().pins.length;
    open("cesium");
    expect(screen.queryByRole("button", { name: /添加图钉/ })).toBeNull();
    expect([...document.querySelectorAll(".ggip-context-group")].map((g) => g.textContent)).toEqual(["查询", "外部"]);
    fireEvent.keyDown(window, { key: "p" });
    expect(usePinStore.getState().pins.length).toBe(before);
  });
});
