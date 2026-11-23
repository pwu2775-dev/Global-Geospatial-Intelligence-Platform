import { describe, expect, it } from "vitest";
import { DEFAULTS, EXTRA_DEFAULTS, FONT_VARS, buildAppearanceConfig, parseAppearanceConfig } from "./appearanceStore";

describe("外观配置导出 / 导入", () => {
  it("导出再导入得到同一份配置", () => {
    const cfg = buildAppearanceConfig({ ...DEFAULTS, theme: "light", accent: "#FF4D8D", font: "serif", zoom: 110, motion: "reduced" }, { ...EXTRA_DEFAULTS, globeAdvancedFx: true });
    const r = parseAppearanceConfig(JSON.stringify(cfg));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.config).toEqual(cfg); expect(r.ignored).toEqual([]); expect(r.config.accent).toBe("#ff4d8d"); }
  });
  it("缺省项用默认值，非法项丢弃并报告，缩放吸附到步长并夹在范围内", () => {
    const r = parseAppearanceConfig(JSON.stringify({ version: 1, theme: "neon", accent: "red", font: "comic", zoom: 999, modalFx: "yes", extra: { solarBloom: false, globeStarfield: 1 } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.theme).toBe(DEFAULTS.theme);
    expect(r.config.accent).toBe(DEFAULTS.accent);
    expect(r.config.font).toBe(DEFAULTS.font);
    expect(r.config.zoom).toBe(130);
    expect(r.config.modalFx).toBe(true);
    expect(r.config.extra.solarBloom).toBe(false);
    expect(r.config.extra.globeStarfield).toBe(true);
    expect(r.ignored).toEqual(expect.arrayContaining(["theme", "accent", "font", "modalFx", "extra.globeStarfield"]));
    expect(r.ignored).not.toContain("zoom");
  });
  it("界面风格随配置导出导入；旧配置没有该字段时按经典，非法值丢弃并报告", () => {
    const cfg = buildAppearanceConfig({ ...DEFAULTS, uiStyle: "hud" }, EXTRA_DEFAULTS);
    const r = parseAppearanceConfig(JSON.stringify(cfg));
    expect(r.ok && r.config.uiStyle).toBe("hud");
    const old = parseAppearanceConfig(JSON.stringify({ version: 1, theme: "dark" }));
    expect(old.ok && old.config.uiStyle).toBe("classic");
    const bad = parseAppearanceConfig(JSON.stringify({ version: 1, uiStyle: "neon" }));
    expect(bad.ok && bad.config.uiStyle).toBe("classic");
    expect(bad.ok && bad.ignored).toEqual(["uiStyle"]);
  });
  it("拒绝非 JSON、非对象与未知版本", () => {
    for (const bad of ["{oops", "[]", "42", JSON.stringify({ version: 2 }), JSON.stringify({})]) expect(parseAppearanceConfig(bad).ok, bad).toBe(false);
  });
});

describe("字体栈", () => {
  it("所有非默认字体栈里的中文先走打包的 Noto，系统雅黑 / 宋体只作兜底", () => {
    for (const [id, stack] of Object.entries(FONT_VARS)) {
      if (!stack) continue;
      const noto = stack.search(/Noto (Sans|Serif) SC Variable/);
      expect(noto, id).toBeGreaterThanOrEqual(0);
      for (const sys of ["Microsoft YaHei", "SimSun", "PingFang SC"]) { const i = stack.indexOf(sys); if (i >= 0) expect(i, `${id}:${sys}`).toBeGreaterThan(noto); }
    }
  });
});
