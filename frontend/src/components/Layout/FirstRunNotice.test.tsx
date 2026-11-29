/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import FirstRunNotice, { FIRST_RUN_NOTICE_KEY, FIRST_RUN_NOTICE_VERSION } from "./FirstRunNotice";
import { useLanguageStore } from "../../i18n/store";
import { FIRST_RUN_NOTICE_TEXT } from "../../i18n/catalogs/firstRunNotice";
import { incompleteIds } from "../../i18n/catalog";

beforeEach(() => {
  localStorage.clear();
  useLanguageStore.setState({ language: "zh-CN" });
});
afterEach(() => cleanup());

describe("首次进入地图页的使用声明", () => {
  it("首次进入时弹出，包含数据来源、使用范围、图层仅供参考、隐私四部分", () => {
    render(<FirstRunNotice />);
    const text = screen.getByRole("dialog").textContent ?? "";
    for (const s of ["数据来源", "使用范围", "图层与标注", "隐私", "不代表本项目或项目作者的立场"]) expect(text).toContain(s);
  });

  it("点「我已了解」后记录版本，再次进入不再弹出", () => {
    render(<FirstRunNotice />);
    fireEvent.click(screen.getByRole("button", { name: "我已了解" }));
    expect(localStorage.getItem(FIRST_RUN_NOTICE_KEY)).toBe(FIRST_RUN_NOTICE_VERSION);
    cleanup();
    render(<FirstRunNotice />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("确认过的是旧版本时，新版本声明会再弹一次", () => {
    localStorage.setItem(FIRST_RUN_NOTICE_KEY, "0");
    render(<FirstRunNotice />);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("英文界面全为英文", () => {
    useLanguageStore.setState({ language: "en" });
    render(<FirstRunNotice />);
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).toContain("Before you start");
    expect(text).not.toMatch(/[一-鿿]/);
  });

  it("三语齐全", () => {
    expect(incompleteIds(FIRST_RUN_NOTICE_TEXT)).toEqual([]);
  });
});
