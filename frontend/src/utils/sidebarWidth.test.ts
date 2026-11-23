import { describe, expect, it } from "vitest";
import { PANEL_W_CLASSIC, PANEL_W_MODERN, defaultPanelW, parseStoredPanelW, railWidth } from "./sidebarWidth";

describe("左侧面板宽度", () => {
  it("图标条：经典 44，新风格 52（四字标签不贴边，也不臃肿）", () => {
    expect(railWidth("classic")).toBe(44);
    expect(railWidth("tactical")).toBe(52);
    expect(railWidth("hud")).toBe(52);
  });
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
