import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { P6B_ANALYSIS_TEXT } from "./catalogs/p6bAnalysis";
import { P6B_URBAN_THERMAL_TEXT } from "./catalogs/p6bAnalysisUrbanThermal";
import { P6B_AVIATION_TEXT } from "./catalogs/p6bAviation";
import { P6B_MARITIME_TEXT } from "./catalogs/p6bMaritime";
import { P6B_POWER_TEXT } from "./catalogs/p6bPower";
import { P6B_POWER_MACRO_TEXT } from "./catalogs/p6bPowerMacro";
import { P6B_SIM_UI_TEXT } from "./catalogs/p6bSimUi";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "P6B_POWER_TEXT", table: P6B_POWER_TEXT },
  { name: "P6B_SIM_UI_TEXT", table: P6B_SIM_UI_TEXT },
  { name: "P6B_AVIATION_TEXT", table: P6B_AVIATION_TEXT },
  { name: "P6B_MARITIME_TEXT", table: P6B_MARITIME_TEXT },
  { name: "P6B_POWER_MACRO_TEXT", table: P6B_POWER_MACRO_TEXT },
  { name: "P6B_URBAN_THERMAL_TEXT", table: P6B_URBAN_THERMAL_TEXT },
  { name: "P6B_ANALYSIS_TEXT", table: P6B_ANALYSIS_TEXT },
];

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
}

describe("phase6B catalogs", () => {
  for (const { name, table } of TABLES) {
    it(`${name} 三语齐全`, () => {
      expect(incompleteIds(table)).toEqual([]);
    });

    it(`${name} 的英日占位符与中文一致`, () => {
      for (const [id, row] of Object.entries(table)) {
        const zh = placeholders(row["zh-CN"]);
        expect(placeholders(row.en), `${id} en`).toEqual(zh);
        expect(placeholders(row.ja), `${id} ja`).toEqual(zh);
      }
    });
  }
});
