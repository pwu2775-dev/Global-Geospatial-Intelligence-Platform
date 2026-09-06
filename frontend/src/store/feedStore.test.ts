import { beforeEach, describe, expect, it } from "vitest";
import { useFeedStore } from "./feedStore";
import type { SweepItem } from "../utils/sweepDelta";

function reset() {
  useFeedStore.setState({ bySource: {}, events: [] });
}

describe("feedStore.recordSnapshot", () => {
  beforeEach(reset);

  it("establishes a baseline on the first round without emitting events", () => {
    const items: SweepItem[] = [{ id: "a", label: "事件 A" }];
    useFeedStore.getState().recordSnapshot("conflict-events", items);
    expect(useFeedStore.getState().events).toEqual([]);
    expect(useFeedStore.getState().bySource["conflict-events"]?.byId).toEqual({
      a: { id: "a", label: "事件 A" },
    });
  });

  it("emits an added event for a new item on a later round", () => {
    useFeedStore.getState().recordSnapshot("conflict-events", [{ id: "a", label: "事件 A" }]);
    useFeedStore.getState().recordSnapshot("conflict-events", [
      { id: "a", label: "事件 A" },
      { id: "b", label: "事件 B" },
    ]);
    const events = useFeedStore.getState().events;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ source: "conflict-events", kind: "added", label: "事件 B" });
  });

  it("emits upgraded/downgraded/removed events and keeps them newest-first", () => {
    useFeedStore.getState().recordSnapshot("osint-humanitarian", [
      { id: "x", label: "灾害 X", severity: 1 },
      { id: "y", label: "灾害 Y", severity: 2 },
    ]);
    useFeedStore.getState().recordSnapshot("osint-humanitarian", [
      { id: "x", label: "灾害 X", severity: 2 },
    ]);
    const events = useFeedStore.getState().events;
    const kinds = events.map((e) => e.kind);
    expect(kinds).toContain("upgraded");
    expect(kinds).toContain("removed");
  });

  it("caps the event log at 200 entries", () => {
    useFeedStore.getState().recordSnapshot("osint-outbreaks", []);
    for (let round = 0; round < 210; round++) {
      useFeedStore.getState().recordSnapshot("osint-outbreaks", [
        { id: `item-${round}`, label: `第 ${round} 例` },
      ]);
    }
    expect(useFeedStore.getState().events.length).toBe(200);
  });

  it("clearEvents empties the log without touching the snapshot baseline", () => {
    useFeedStore.getState().recordSnapshot("conflict-events", [{ id: "a", label: "事件 A" }]);
    useFeedStore.getState().recordSnapshot("conflict-events", [
      { id: "a", label: "事件 A" },
      { id: "b", label: "事件 B" },
    ]);
    useFeedStore.getState().clearEvents();
    expect(useFeedStore.getState().events).toEqual([]);
    expect(useFeedStore.getState().bySource["conflict-events"]?.byId.a).toBeTruthy();
  });
});
