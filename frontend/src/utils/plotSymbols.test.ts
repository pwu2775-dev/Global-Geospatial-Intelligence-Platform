import ms from "milsymbol";
import { describe, expect, it } from "vitest";
import { AFFILIATIONS, UNIT_TYPES, buildSidc, parseSidc } from "./plotSymbols";

describe("plotSymbols", () => {
  it("SIDC 恒为 20 位数字", () => {
    for (const a of AFFILIATIONS) for (const u of UNIT_TYPES) expect(buildSidc(a.id, u, "16")).toMatch(/^\d{20}$/);
  });
  it("拼装后可反解出标识/单位/规模", () => {
    const u = UNIT_TYPES.find((x) => x.id === "armor")!;
    expect(parseSidc(buildSidc("hostile", u, "18"))).toEqual({ aff: "hostile", unitId: "armor", echelon: "18" });
  });
  it("非陆上单位忽略规模位", () => {
    const u = UNIT_TYPES.find((x) => x.id === "fixedwing")!;
    expect(buildSidc("friend", u, "16").slice(8, 10)).toBe("00");
  });
  it("每个预设都能被 milsymbol 渲染出真实图标（不是 MIL 占位）", () => {
    for (const u of UNIT_TYPES) {
      const svg = new ms.Symbol(buildSidc("friend", u, "00")).asSVG();
      expect(svg, u.id).not.toContain("MIL");
    }
  });
});
