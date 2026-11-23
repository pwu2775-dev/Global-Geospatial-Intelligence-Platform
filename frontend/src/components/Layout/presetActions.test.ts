import { describe, expect, it } from "vitest";
import { applyPresetAction, presetOnCount } from "./presetActions";
import { PRESETS } from "./PresetSwitcher";

const BASE = ["terrain-hillshade"];
const HAZARD = ["osint-quakes", "osint-volcanoes", "weather-cyclones"];

describe("图层组合操作", () => {
  it("补齐这组：只补开缺的，其他已开图层保留，底层补上", () => {
    const r = applyPresetAction("fill", ["aircraft", "osint-quakes"], HAZARD, BASE);
    expect(new Set(r)).toEqual(new Set(["aircraft", "osint-quakes", "osint-volcanoes", "weather-cyclones", "terrain-hillshade"]));
  });
  it("只保留这组：其他图层全部关闭，只剩底层与组内图层", () => {
    const r = applyPresetAction("only", ["aircraft", "ships", "osint-quakes"], HAZARD, BASE);
    expect(new Set(r)).toEqual(new Set(["terrain-hillshade", ...HAZARD]));
  });
  it("关闭这组：只关组内图层，不动其他图层和底层", () => {
    const r = applyPresetAction("close", ["aircraft", "terrain-hillshade", "osint-quakes", "weather-cyclones"], HAZARD, BASE);
    expect(r).toEqual(["aircraft", "terrain-hillshade"]);
  });
  it("关闭这组时不会关掉底层，即使组内列了它", () => {
    expect(applyPresetAction("close", ["terrain-hillshade", "x"], ["terrain-hillshade", "x"], BASE)).toEqual(["terrain-hillshade"]);
  });
  it("统计组内已开数量", () => {
    expect(presetOnCount(new Set(["osint-quakes", "aircraft"]), HAZARD)).toBe(1);
    expect(presetOnCount(new Set(HAZARD), HAZARD)).toBe(3);
  });
});

describe("预设定义", () => {
  it("每个预设的显示条目与图层一一对应（弹层按下标显示每项开关状态）", () => {
    for (const p of PRESETS) expect(p.items.length, p.id).toBe(p.layers.length);
  });
});
