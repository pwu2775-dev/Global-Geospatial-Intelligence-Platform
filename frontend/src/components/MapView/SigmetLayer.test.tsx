import { describe, expect, it } from "vitest";
import {
  SIGMET_FILL, SIGMET_FILL_PAINT, SIGMET_LAYER_ID, SIGMET_LINE, SIGMET_LINE_PAINT,
  SIGMET_PICK_LAYERS, SIGMET_SRC, sigmetPopup,
} from "./SigmetLayer";
import { HAZARD_COLORS, UNKNOWN_HAZARD_COLOR, hazardColor } from "../../utils/aviationWeather";

const SAMPLE = {
  hazard: "VA", hazard_zh: "火山灰", qualifier: "ERUPTION MT KRAKATAU",
  fir: "WIIF", fir_name: "WIIF JAKARTA", series: "05",
  valid_from: 1791540840, valid_to: 1791562440,
  base_ft: 0, top_ft: 6000, raw: "WVID20 WIII 091014",
};

describe("SigmetLayer", () => {
  it("图层 id、source id 与拾取层", () => {
    expect(SIGMET_LAYER_ID).toBe("weather-aviation-sigmet");
    expect(SIGMET_SRC.endsWith("-src")).toBe(true);
    expect(SIGMET_PICK_LAYERS).toEqual([SIGMET_FILL, SIGMET_LINE]);
  });

  it("fill 与 line 都按 hazard 着色", () => {
    for (const paint of [SIGMET_FILL_PAINT, SIGMET_LINE_PAINT]) {
      const key = "fill-color" in paint ? "fill-color" : "line-color";
      const c = paint[key] as unknown[];
      expect(c[0]).toBe("match");
      expect(c[1]).toEqual(["get", "hazard"]);
      expect(c).toContain("VA");
      expect(c).toContain(hazardColor("VA"));
      expect(c).toContain(hazardColor("TS"));
      expect(c).toContain(UNKNOWN_HAZARD_COLOR);
    }
  });

  it("危险区配色与共用色表一致", () => {
    const c = SIGMET_FILL_PAINT["fill-color"] as unknown[];
    expect(c).toContain(HAZARD_COLORS.VA);
    expect(c).toContain(HAZARD_COLORS.TS);
  });

  it("火山灰与热带气旋比其他类型更不透明", () => {
    const o = SIGMET_FILL_PAINT["fill-opacity"] as unknown[];
    expect(o[0]).toBe("match");
    expect(o).toContain("VA");
    expect(o).toContain("TC");
    expect(o).toContain(0.42);
    expect(o).toContain(0.28);
  });

  it("弹窗给出中文名、有效期、高度层、签发区、原始报文与聚合说明", () => {
    const html = sigmetPopup(SAMPLE);
    expect(html).toContain("火山灰");
    expect(html).toContain("WIIF");
    expect(html).toContain("WVID20");
    expect(html).toContain("SFC");
    expect(html).toContain("6000 ft");
    expect(html).toContain("签发");
    expect(html).toContain("AWC");
  });

  it("缺失的有效期或高度不渲染成 null/NaN", () => {
    const html = sigmetPopup({ hazard: "TS", fir: "YBBB", valid_from: null, valid_to: null, base_ft: null, top_ft: null, raw: "x" });
    expect(html).not.toContain("null");
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("undefined");
  });

  it("弹窗内容做 HTML 转义", () => {
    const html = sigmetPopup({ ...SAMPLE, qualifier: "<img src=x onerror=alert(1)>", raw: "<b>bad</b>" });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>bad</b>");
  });
});