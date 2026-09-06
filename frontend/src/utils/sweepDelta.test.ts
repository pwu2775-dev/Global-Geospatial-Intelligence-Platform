import { describe, expect, it } from "vitest";
import { diffSweep, type SweepItem } from "./sweepDelta";

function item(id: string, extra: Partial<SweepItem> = {}): SweepItem {
  return { id, label: id, ...extra };
}

describe("diffSweep", () => {
  it("marks every current item as added when there is no prior snapshot", () => {
    const { changes, nextById } = diffSweep({}, [item("a"), item("b")]);
    expect(changes).toEqual([
      { kind: "added", item: item("a") },
      { kind: "added", item: item("b") },
    ]);
    expect(nextById).toEqual({ a: item("a"), b: item("b") });
  });

  it("reports no change for an item present in both rounds with the same severity", () => {
    const prev = { a: item("a", { severity: 5 }) };
    const { changes } = diffSweep(prev, [item("a", { severity: 5 })]);
    expect(changes).toEqual([]);
  });

  it("reports upgraded when severity increases", () => {
    const prev = { a: item("a", { severity: 5 }) };
    const { changes } = diffSweep(prev, [item("a", { severity: 12 })]);
    expect(changes).toEqual([
      { kind: "upgraded", item: item("a", { severity: 12 }), prevSeverity: 5 },
    ]);
  });

  it("reports downgraded when severity decreases", () => {
    const prev = { a: item("a", { severity: 12 }) };
    const { changes } = diffSweep(prev, [item("a", { severity: 5 })]);
    expect(changes).toEqual([
      { kind: "downgraded", item: item("a", { severity: 5 }), prevSeverity: 12 },
    ]);
  });

  it("does not compare severity when either side lacks it", () => {
    const prev = { a: item("a") };
    const { changes } = diffSweep(prev, [item("a", { severity: 5 })]);
    expect(changes).toEqual([]);
  });

  it("reports removed for an item missing from the current round", () => {
    const prev = { a: item("a"), b: item("b") };
    const { changes, nextById } = diffSweep(prev, [item("a")]);
    expect(changes).toEqual([{ kind: "removed", item: item("b") }]);
    expect(nextById).toEqual({ a: item("a") });
  });

  it("handles a mixed round: one added, one removed, one upgraded, one unchanged", () => {
    const prev = {
      keep: item("keep", { severity: 1 }),
      gone: item("gone"),
      rise: item("rise", { severity: 2 }),
    };
    const current = [
      item("keep", { severity: 1 }),
      item("rise", { severity: 9 }),
      item("new", { severity: 3 }),
    ];
    const { changes, nextById } = diffSweep(prev, current);
    expect(changes).toEqual([
      { kind: "upgraded", item: item("rise", { severity: 9 }), prevSeverity: 2 },
      { kind: "added", item: item("new", { severity: 3 }) },
      { kind: "removed", item: item("gone") },
    ]);
    expect(Object.keys(nextById).sort()).toEqual(["keep", "new", "rise"]);
  });
});
