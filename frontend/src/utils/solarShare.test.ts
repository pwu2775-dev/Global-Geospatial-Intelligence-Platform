/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { buildSolarShareUrl, parseSolarShare, applySolarShareLink } from "./solarShare";
import { useEngineStore } from "../store/engineStore";
import { useUIStore } from "../store/uiStore";

afterEach(() => {
  useEngineStore.setState({ engine: "maplibre", cameraHandoff: null });
  useUIStore.setState({ view: "landing" });
});

describe("太阳系分享链接", () => {
  it("普通链接返回 null，不改变视图", () => {
    expect(parseSolarShare("?view=map")).toBeNull();
    applySolarShareLink("?view=map");
    expect(useUIStore.getState().view).toBe("landing");
  });
  it("解析引擎/时刻/倍率/模式/目标，并恢复两个 store", () => {
    const state = parseSolarShare("?engine=solar-system&at=2015-07-14T11:49:00.000Z&rate=-86400&mode=moon&target=-31");
    expect(state).toEqual({
      epochMs: Date.parse("2015-07-14T11:49:00Z"), rate: -86400, mode: "moon", target: -31,
    });
    expect(applySolarShareLink("?engine=solar-system&at=2015-07-14T11:49:00.000Z")).not.toBeNull();
    expect(useUIStore.getState().view).toBe("map");
    expect(useEngineStore.getState().engine).toBe("solar-system");
  });
  it("非法倍率/模式被忽略，不把脏值带进场景", () => {
    const state = parseSolarShare("?engine=solar-system&rate=999999&mode=venus&at=garbage");
    expect(state).toEqual({});
  });
  it("生成与解析可往返，且清空其它查询参数", () => {
    const url = buildSolarShareUrl("https://example.test/app?foo=bar", {
      epochMs: Date.parse("2030-01-01T00:00:00Z"), rate: 3600, mode: "mars", target: 499,
    });
    expect(url).not.toContain("foo=bar");
    expect(parseSolarShare(new URL(url).search)).toEqual({
      epochMs: Date.parse("2030-01-01T00:00:00Z"), rate: 3600, mode: "mars", target: 499,
    });
  });
});
