/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import BoundaryDisclaimer, { BOUNDARY_DISCLAIMER_HIDE_KEY } from "./BoundaryDisclaimer";
import { useMapStore } from "../../store/mapStore";
import { useLanguageStore } from "../../i18n/store";
import { BOUNDARY_DISCLAIMER_TEXT } from "../../i18n/catalogs/boundaryDisclaimer";
import { incompleteIds } from "../../i18n/catalog";

const setLayers = (ids: string[]) => act(() => { useMapStore.setState({ activeLayerIds: new Set(ids) }); });

beforeEach(() => {
  localStorage.clear();
  useLanguageStore.setState({ language: "zh-CN" });
  useMapStore.setState({ activeLayerIds: new Set(["aircraft"]) });
});
afterEach(() => cleanup());

describe("边界类图层免责提示", () => {
  it("开启南海争议声索线时弹出，说明不代表项目或作者立场", () => {
    render(<BoundaryDisclaimer />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    setLayers(["aircraft", "admin-disputed"]);
    const dlg = screen.getByRole("alertdialog");
    expect(dlg.textContent).toContain("南海争议声索线");
    expect(dlg.textContent).toContain("不代表本项目或项目作者的立场");
  });

  it("开启天地图官方边界注记同样弹出；两者同时开启时一并列出", () => {
    render(<BoundaryDisclaimer />);
    setLayers(["admin-disputed", "admin-tianditu-boundary"]);
    const text = screen.getByRole("alertdialog").textContent ?? "";
    expect(text).toContain("南海争议声索线");
    expect(text).toContain("官方边界注记");
  });

  it("页面加载时已开启的不弹；开启无关图层不弹", () => {
    useMapStore.setState({ activeLayerIds: new Set(["admin-disputed"]) });
    render(<BoundaryDisclaimer />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    setLayers(["admin-disputed", "ships"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("关闭后再开启会再次提示；勾选「不再提示」后不再弹出", () => {
    render(<BoundaryDisclaimer />);
    setLayers(["admin-disputed"]);
    fireEvent.click(screen.getByRole("button", { name: "知道了" }));
    setLayers([]);
    setLayers(["admin-disputed"]);
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: "不再提示" }));
    fireEvent.click(screen.getByRole("button", { name: "知道了" }));
    expect(localStorage.getItem(BOUNDARY_DISCLAIMER_HIDE_KEY)).toBe("1");
    // 重新挂载（相当于之后任意时刻）：刚关掉的弹窗淡出期间 DOM 仍在，避免与之混淆
    cleanup();
    setLayers([]);
    render(<BoundaryDisclaimer />);
    setLayers(["admin-tianditu-boundary"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("英文界面显示英文提示与英文图层名，不出现中文", () => {
    useLanguageStore.setState({ language: "en" });
    render(<BoundaryDisclaimer />);
    setLayers(["admin-disputed"]);
    const text = screen.getByRole("alertdialog").textContent ?? "";
    expect(text).toContain("South China Sea claim lines");
    expect(text).toContain("do not represent the position of this project or its author");
    expect(text).not.toMatch(/[一-鿿]/);
  });

  it("三语齐全", () => {
    expect(incompleteIds(BOUNDARY_DISCLAIMER_TEXT)).toEqual([]);
  });
});
