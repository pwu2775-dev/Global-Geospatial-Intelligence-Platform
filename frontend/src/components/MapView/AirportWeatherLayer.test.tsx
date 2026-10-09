import { describe, expect, it } from "vitest";
import {
  AWX_LAYER_ID, AWX_PAINT, AWX_PICK_LAYERS, AWX_POINT, AWX_SRC, awxPopup,
} from "./AirportWeatherLayer";
import { FLIGHT_CATEGORY_COLORS } from "../../utils/aviationWeather";

describe("AirportWeatherLayer", () => {
  it("图层 id 与 source id 符合项目约定", () => {
    expect(AWX_LAYER_ID).toBe("weather-aviation-metar");
    expect(AWX_SRC.endsWith("-src")).toBe(true);
    expect(AWX_PICK_LAYERS).toEqual([AWX_POINT]);
  });

  it("circle-color 是 match 表达式，四类都有各自的颜色", () => {
    const c = AWX_PAINT["circle-color"] as unknown[];
    expect(c[0]).toBe("match");
    expect(c[1]).toEqual(["get", "flight_category"]);
    for (const cat of ["VFR", "MVFR", "IFR", "LIFR"]) {
      expect(c).toContain(cat);
      expect(c).toContain(FLIGHT_CATEGORY_COLORS[cat as keyof typeof FLIGHT_CATEGORY_COLORS]);
    }
  });

  it("未收录类别回退为透明，而不是 VFR 的颜色", () => {
    const c = AWX_PAINT["circle-color"] as unknown[];
    const fallback = c[c.length - 1];
    expect(String(fallback)).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)/);
    expect(fallback).not.toBe(FLIGHT_CATEGORY_COLORS.VFR);
  });

  it("弹窗给出站号、类别中文名、观测时刻与原始报文", () => {
    const html = awxPopup({
      station: "VHHH", flight_category: "VFR",
      observed_at: "2026-10-09T16:00:00.000Z",
      temp_c: 27, dewp_c: 19, wind_dir: 100, wind_kt: 9, gust_kt: null,
      visibility: "6+", qnh_hpa: 1016, elev_m: 9,
      raw: "METAR VHHH 091600Z 10009KT 9999 FEW040 27/19 Q1016",
    });
    expect(html).toContain("VHHH");
    expect(html).toContain("目视飞行");
    expect(html).toContain("METAR VHHH 091600Z");
    expect(html).toContain("观测");
    expect(html).not.toContain("2026-10-09T16:00:00.000Z");
    expect(html).toContain("Aviation Weather Center");
  });

  it("缺失类别时不显示任何类别中文名，并明说未给出", () => {
    const html = awxPopup({
      station: "XXXX", flight_category: "null", observed_at: null, raw: "METAR XXXX 091600Z",
    });
    expect(html).not.toContain("目视飞行");
    expect(html).not.toContain("仪表飞行");
    expect(html).toContain("未给出");
  });

  it("缺失数值不渲染成 null", () => {
    const html = awxPopup({ station: "YYYY", flight_category: "VFR", temp_c: null, raw: "x" });
    expect(html).not.toContain("null");
  });

  it("弹窗内容做 HTML 转义", () => {
    const html = awxPopup({
      station: "<img src=x onerror=alert(1)>", flight_category: "VFR", raw: "<script>bad()</script>",
    });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;");
  });
});