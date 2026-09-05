import { describe, it, expect } from "vitest";
import { summarizeByCategory, type Svc } from "./statusCategories";

function svc(name: string, category: string, status: Svc["status"]): Svc {
  return { name, category, status, http: 200, latency_ms: 100 };
}

describe("summarizeByCategory", () => {
  it("groups services by category and preserves them all", () => {
    const services = [
      svc("A", "weather", "up"),
      svc("B", "weather", "up"),
      svc("C", "space", "up"),
    ];
    const cats = summarizeByCategory(services);
    expect(cats).toHaveLength(2);
    const weather = cats.find((c) => c.category === "weather")!;
    expect(weather.services.map((s) => s.name)).toEqual(["A", "B"]);
  });

  it("computes worst status as down > slow > up within a category", () => {
    const services = [svc("A", "geo", "up"), svc("B", "geo", "slow"), svc("C", "geo", "down")];
    const cats = summarizeByCategory(services);
    expect(cats[0].worst).toBe("down");
  });

  it("a category with only 'up' services has worst 'up'", () => {
    const services = [svc("A", "geo", "up"), svc("B", "geo", "up")];
    const cats = summarizeByCategory(services);
    expect(cats[0].worst).toBe("up");
  });

  it("sorts categories worst-first (down categories before slow/up categories)", () => {
    const services = [
      svc("A", "cat-ok", "up"),
      svc("B", "cat-slow", "slow"),
      svc("C", "cat-down", "down"),
    ];
    const cats = summarizeByCategory(services);
    expect(cats.map((c) => c.category)).toEqual(["cat-down", "cat-slow", "cat-ok"]);
  });

  it("returns an empty array for an empty service list", () => {
    expect(summarizeByCategory([])).toEqual([]);
  });

  it("attaches the Chinese label from CAT_ZH when known, falls back to the raw key otherwise", () => {
    const services = [svc("A", "weather", "up"), svc("B", "some-unknown-category", "up")];
    const cats = summarizeByCategory(services);
    expect(cats.find((c) => c.category === "weather")!.label).toBe("气象");
    expect(cats.find((c) => c.category === "some-unknown-category")!.label).toBe("some-unknown-category");
  });
});
