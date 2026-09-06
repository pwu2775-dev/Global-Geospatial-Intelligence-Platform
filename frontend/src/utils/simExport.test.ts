import { describe, expect, it } from "vitest";
import { buildSimExportFilename } from "./simExport";

describe("buildSimExportFilename", () => {
  it("builds a filename with sim name, lat/lon hemisphere suffixes, and a compact timestamp", () => {
    const name = buildSimExportFilename("人员疏散推演", 26.2322, 114.0502, "2026-09-06T13:44:13.123Z");
    expect(name).toBe("人员疏散推演_26.2322N_114.0502E_20260906-134413.json");
  });

  it("uses S/W hemisphere suffixes for negative coordinates", () => {
    const name = buildSimExportFilename("海啸传播推演", -33.45, -70.66, "2026-01-01T00:00:00.000Z");
    expect(name).toBe("海啸传播推演_33.4500S_70.6600W_20260101-000000.json");
  });
});
