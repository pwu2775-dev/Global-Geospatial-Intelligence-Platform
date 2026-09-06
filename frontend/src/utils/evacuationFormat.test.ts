import { describe, expect, it } from "vitest";
import { formatDuration } from "./evacuationFormat";

describe("formatDuration", () => {
  it("shows under a minute for very short durations", () => {
    expect(formatDuration(30)).toBe("<1 分钟");
  });

  it("formats whole minutes under an hour", () => {
    expect(formatDuration(180)).toBe("3 分钟");
    expect(formatDuration(59 * 60)).toBe("59 分钟");
  });

  it("formats hours and minutes at or beyond an hour", () => {
    expect(formatDuration(60 * 60)).toBe("1 小时 0 分钟");
    expect(formatDuration(80 * 60)).toBe("1 小时 20 分钟");
  });

  it("rounds to the nearest minute", () => {
    expect(formatDuration(89)).toBe("1 分钟");
    expect(formatDuration(91)).toBe("2 分钟");
  });
});
