/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const keyState = { has: false };
vi.mock("../../utils/maptilerKeys", () => ({ hasAnyMaptilerKey: () => keyState.has }));

import KeylessBasemapNotice from "./KeylessBasemapNotice";
import { useUIStore } from "../../store/uiStore";

afterEach(() => { cleanup(); useUIStore.setState({ sidebarTab: null }); keyState.has = false; });

describe("没有 MapTiler 密钥时的兜底底图提示", () => {
  it("没有密钥：说明已自动切到兜底底图，按钮跳到「密钥」面板", () => {
    render(<KeylessBasemapNotice />);
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("兜底");
    expect(note.textContent).toContain("MapTiler");
    fireEvent.click(screen.getByRole("button", { name: /密钥/ }));
    expect(useUIStore.getState().sidebarTab).toBe("keys");
  });

  it("有密钥：不显示", () => {
    keyState.has = true;
    render(<KeylessBasemapNotice />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
