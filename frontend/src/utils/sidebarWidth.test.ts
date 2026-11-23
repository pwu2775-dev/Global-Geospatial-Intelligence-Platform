import { describe, expect, it } from "vitest";
import { PANEL_W_CLASSIC, PANEL_W_MODERN, defaultPanelW, parseStoredPanelW } from "./sidebarWidth";

describe("左侧面板宽度", () => {
  it("经典风格默认 252，新风格默认 420", () => {
    expect(defaultPanelW("classic")).toBe(PANEL_W_CLASSIC);
    expect(defaultPanelW("tactical")).toBe(PANEL_W_MODERN);
    expect(defaultPanelW("hud")).toBe(PANEL_W_MODERN);
  });
  it("用户拖过的宽度照用；旧版写入的默认 252、越界值与空值都视为没拖过", () => {
    expect(parseStoredPanelW("540")).toBe(540);
    expect(parseStoredPanelW("252")).toBeNull();
    expect(parseStoredPanelW("100")).toBeNull();
    expect(parseStoredPanelW("900")).toBeNull();
    expect(parseStoredPanelW(null)).toBeNull();
    expect(parseStoredPanelW("abc")).toBeNull();
  });
});
