import { beforeEach, describe, expect, it } from "vitest";
import { useEvacuationProgressStore } from "./evacuationProgressStore";

function reset() {
  useEvacuationProgressStore.setState({ elapsedS: 0, maxElapsedS: 0, playing: false, speed: 60 });
}

describe("evacuationProgressStore", () => {
  beforeEach(reset);

  it("starts at zero elapsed with nothing playing", () => {
    const s = useEvacuationProgressStore.getState();
    expect(s.elapsedS).toBe(0);
    expect(s.playing).toBe(false);
  });

  it("setMax records the new ceiling", () => {
    useEvacuationProgressStore.getState().setMax(7200);
    expect(useEvacuationProgressStore.getState().maxElapsedS).toBe(7200);
  });

  it("play() is a no-op without a positive max (nothing to animate yet)", () => {
    useEvacuationProgressStore.getState().play();
    expect(useEvacuationProgressStore.getState().playing).toBe(false);
  });

  it("play() starts once a max is set", () => {
    useEvacuationProgressStore.getState().setMax(7200);
    useEvacuationProgressStore.getState().play();
    expect(useEvacuationProgressStore.getState().playing).toBe(true);
  });

  it("seek clamps into [0, maxElapsedS] and pauses playback", () => {
    useEvacuationProgressStore.getState().setMax(1000);
    useEvacuationProgressStore.getState().play();
    useEvacuationProgressStore.getState().seek(5000);
    expect(useEvacuationProgressStore.getState().elapsedS).toBe(1000);
    useEvacuationProgressStore.getState().seek(-50);
    expect(useEvacuationProgressStore.getState().elapsedS).toBe(0);
    expect(useEvacuationProgressStore.getState().playing).toBe(false);
  });

  it("tick advances elapsedS by delta*speed while playing", () => {
    useEvacuationProgressStore.getState().setMax(10000);
    useEvacuationProgressStore.getState().setSpeed(60);
    useEvacuationProgressStore.getState().play();
    useEvacuationProgressStore.getState().tick(2);
    expect(useEvacuationProgressStore.getState().elapsedS).toBe(120);
  });

  it("tick does nothing when not playing", () => {
    useEvacuationProgressStore.getState().setMax(10000);
    useEvacuationProgressStore.getState().tick(2);
    expect(useEvacuationProgressStore.getState().elapsedS).toBe(0);
  });

  it("tick clamps at maxElapsedS and auto-pauses on reaching it", () => {
    useEvacuationProgressStore.getState().setMax(100);
    useEvacuationProgressStore.getState().setSpeed(60);
    useEvacuationProgressStore.getState().play();
    useEvacuationProgressStore.getState().tick(10);
    const s = useEvacuationProgressStore.getState();
    expect(s.elapsedS).toBe(100);
    expect(s.playing).toBe(false);
  });

  it("reset zeroes elapsed and pauses, but keeps maxElapsedS (set separately on new results)", () => {
    useEvacuationProgressStore.getState().setMax(1000);
    useEvacuationProgressStore.getState().seek(500);
    useEvacuationProgressStore.getState().reset();
    const s = useEvacuationProgressStore.getState();
    expect(s.elapsedS).toBe(0);
    expect(s.playing).toBe(false);
    expect(s.maxElapsedS).toBe(1000);
  });
});
