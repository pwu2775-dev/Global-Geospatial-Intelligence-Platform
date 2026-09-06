import { beforeEach, describe, expect, it } from "vitest";
import { useReplayStore } from "./replayStore";

function reset() {
  useReplayStore.setState({
    active: false, available: false, domains: {}, startTs: null, endTs: null,
    currentTs: null, playing: false, speed: 1,
  });
}

describe("replayStore", () => {
  beforeEach(reset);

  it("starts inactive with no known bounds", () => {
    const s = useReplayStore.getState();
    expect(s.active).toBe(false);
    expect(s.available).toBe(false);
    expect(s.currentTs).toBeNull();
  });

  it("setDomainBounds records the scrubbable range and marks it available", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    const s = useReplayStore.getState();
    expect(s.available).toBe(true);
    expect(s.startTs).toBe(1000);
    expect(s.endTs).toBe(1300);
  });

  it("setDomainBounds(domain, null) marks the range unavailable and clears the playhead when it was the only domain", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().seek(1200);
    useReplayStore.getState().setDomainBounds("aircraft", null);
    const s = useReplayStore.getState();
    expect(s.available).toBe(false);
    expect(s.startTs).toBeNull();
    expect(s.currentTs).toBeNull();
  });

  it("combines two domains into a wider union range", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().setDomainBounds("ships", { startTs: 900, endTs: 1200 });
    const s = useReplayStore.getState();
    expect(s.available).toBe(true);
    expect(s.startTs).toBe(900);
    expect(s.endTs).toBe(1300);
  });

  it("dropping one domain falls back to the remaining domain's own range", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().setDomainBounds("ships", { startTs: 900, endTs: 1200 });
    useReplayStore.getState().setDomainBounds("ships", null);
    const s = useReplayStore.getState();
    expect(s.available).toBe(true);
    expect(s.startTs).toBe(1000);
    expect(s.endTs).toBe(1300);
  });

  it("enter() seeds the playhead at the latest available instant when none is set", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().enter();
    const s = useReplayStore.getState();
    expect(s.active).toBe(true);
    expect(s.currentTs).toBe(1300);
  });

  it("enter() keeps an existing playhead instead of resetting it", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().seek(1100);
    useReplayStore.getState().enter();
    expect(useReplayStore.getState().currentTs).toBe(1100);
  });

  it("exit() turns off active and playing but keeps the playhead for next time", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().enter();
    useReplayStore.getState().play();
    useReplayStore.getState().exit();
    const s = useReplayStore.getState();
    expect(s.active).toBe(false);
    expect(s.playing).toBe(false);
    expect(s.currentTs).toBe(1300);
  });

  it("play() is a no-op without an available range", () => {
    useReplayStore.getState().play();
    expect(useReplayStore.getState().playing).toBe(false);
  });

  it("seek() clamps into [startTs, endTs] and pauses playback", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().play();
    useReplayStore.getState().seek(5000);
    expect(useReplayStore.getState().currentTs).toBe(1300);
    useReplayStore.getState().seek(-100);
    expect(useReplayStore.getState().currentTs).toBe(1000);
    expect(useReplayStore.getState().playing).toBe(false);
  });

  it("setSpeed accepts 1/2/8", () => {
    useReplayStore.getState().setSpeed(8);
    expect(useReplayStore.getState().speed).toBe(8);
  });

  it("tick() advances the playhead by delta*speed while playing", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().seek(1000);
    useReplayStore.getState().play();
    useReplayStore.getState().setSpeed(2);
    useReplayStore.getState().tick(10);
    expect(useReplayStore.getState().currentTs).toBe(1020);
  });

  it("tick() does nothing when not playing", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1300 });
    useReplayStore.getState().seek(1000);
    useReplayStore.getState().tick(10);
    expect(useReplayStore.getState().currentTs).toBe(1000);
  });

  it("tick() clamps at endTs and auto-pauses on reaching the end", () => {
    useReplayStore.getState().setDomainBounds("aircraft", { startTs: 1000, endTs: 1010 });
    useReplayStore.getState().seek(1005);
    useReplayStore.getState().play();
    useReplayStore.getState().tick(100);
    const s = useReplayStore.getState();
    expect(s.currentTs).toBe(1010);
    expect(s.playing).toBe(false);
  });
});
