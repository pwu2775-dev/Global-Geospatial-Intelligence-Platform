import { describe, it, expect, vi } from "vitest";
import { parseMaptilerKeys, createKeyRotator } from "./maptilerKeys";

describe("parseMaptilerKeys", () => {
  it("splits comma-separated keys and trims whitespace", () => {
    expect(parseMaptilerKeys("abc, def ,ghi")).toEqual(["abc", "def", "ghi"]);
  });

  it("drops empty segments (trailing comma, blank string)", () => {
    expect(parseMaptilerKeys("abc,,def,")).toEqual(["abc", "def"]);
    expect(parseMaptilerKeys("")).toEqual([]);
  });

  it("returns a single-element array for a bare key with no comma", () => {
    expect(parseMaptilerKeys("onlykey")).toEqual(["onlykey"]);
  });
});

function fakeStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  return {
    getItem: vi.fn((k: string) => (k in store ? store[k] : null)),
    setItem: vi.fn((k: string, v: string) => { store[k] = v; }),
  };
}

describe("createKeyRotator", () => {
  it("starts on the first key when no index is persisted", () => {
    const rotator = createKeyRotator(["k1", "k2"], fakeStorage());
    expect(rotator.active()).toBe("k1");
  });

  it("advance() moves to the next key and persists the new index", () => {
    const storage = fakeStorage();
    const rotator = createKeyRotator(["k1", "k2", "k3"], storage);
    const hasMore = rotator.advance();
    expect(hasMore).toBe(true);
    expect(rotator.active()).toBe("k2");
    expect(storage.setItem).toHaveBeenCalledWith("ggip-maptiler-key-idx", "1");
  });

  it("uses the default MapTiler storage key unless a custom key is provided", () => {
    const defaultStorage = fakeStorage();
    const defaultRotator = createKeyRotator(["k1", "k2"], defaultStorage);
    defaultRotator.advance();
    expect(defaultStorage.setItem).toHaveBeenCalledWith("ggip-maptiler-key-idx", "1");

    const customStorage = fakeStorage();
    const customRotator = createKeyRotator(["k1", "k2"], customStorage, "ggip-mapillary-key-idx");
    customRotator.advance();
    expect(customStorage.setItem).toHaveBeenCalledWith("ggip-mapillary-key-idx", "1");
  });

  it("advance() returns false and active() returns empty string once all keys are exhausted", () => {
    const rotator = createKeyRotator(["k1", "k2"], fakeStorage());
    expect(rotator.advance()).toBe(true); // -> k2
    expect(rotator.advance()).toBe(false); // exhausted
    expect(rotator.active()).toBe("");
  });

  it("further advance() calls after exhaustion stay exhausted (no error, no wraparound)", () => {
    const rotator = createKeyRotator(["k1"], fakeStorage());
    expect(rotator.advance()).toBe(false);
    expect(rotator.advance()).toBe(false);
    expect(rotator.active()).toBe("");
  });

  it("resumes from a previously persisted index (simulating a page reload)", () => {
    const storage = fakeStorage({ "ggip-maptiler-key-idx": "1" });
    const rotator = createKeyRotator(["k1", "k2", "k3"], storage);
    expect(rotator.active()).toBe("k2");
  });

  it("falls back to index 0 when the persisted index is out of range for the current key list", () => {
    // 场景：上次会话记了"第 3 个密钥已失效"，但这次 .env 里只配了 2 个密钥
    const storage = fakeStorage({ "ggip-maptiler-key-idx": "5" });
    const rotator = createKeyRotator(["k1", "k2"], storage);
    expect(rotator.active()).toBe("k1");
  });

  it("with zero keys configured, active() is always empty and advance() is always false", () => {
    const rotator = createKeyRotator([], fakeStorage());
    expect(rotator.active()).toBe("");
    expect(rotator.advance()).toBe(false);
  });

  it("tolerates a storage that throws (e.g. privacy mode) without crashing", () => {
    const throwingStorage = {
      getItem: vi.fn(() => { throw new Error("blocked"); }),
      setItem: vi.fn(() => { throw new Error("blocked"); }),
    };
    const rotator = createKeyRotator(["k1", "k2"], throwingStorage);
    expect(rotator.active()).toBe("k1");
    expect(rotator.advance()).toBe(true);
    expect(rotator.active()).toBe("k2");
  });
});
