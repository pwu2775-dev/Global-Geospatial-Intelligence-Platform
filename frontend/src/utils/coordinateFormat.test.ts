import { describe, expect, it } from "vitest";
import {
  allCoordFormats, formatDD, formatDMS, formatMGRS, formatUTM,
} from "./coordinateFormat";
import { latLonToUTM, utmToLatLon, utmZone } from "./utm";

describe("formatDD", () => {
  it("按指定精度输出十进制度，纬经用逗号分隔", () => {
    expect(formatDD(39.90469, 116.40717, 5)).toBe("39.90469, 116.40717");
    expect(formatDD(-33.8688, 151.2093, 2)).toBe("-33.87, 151.21");
  });
});

describe("formatDMS", () => {
  it("39.9042°N 转换为度分秒，半球用 N/S/E/W 标注", () => {
    // 0.9042° = 54.252′ = 54′ + 0.252*60″ = 54′15.1″
    expect(formatDMS(39.9042, 0)).toBe("39°54′15.1″N 0°00′00.0″E");
  });

  it("南纬/西经使用 S/W 标注，且大小写坐标符号正确", () => {
    const s = formatDMS(-33.8688, -70.6483);
    expect(s).toMatch(/S /);
    expect(s).toMatch(/W$/);
  });

  it("大量采样点：度分秒重构回原始角度的误差 < 0.1 角秒（1e-5 度量级）", () => {
    const re = /^(\d+)°(\d{2})′(\d{2}\.\d)″([NS]) (\d+)°(\d{2})′(\d{2}\.\d)″([EW])$/;
    for (let lat = -89.5; lat <= 89.5; lat += 17.3) {
      for (let lon = -179.5; lon <= 179.5; lon += 41.7) {
        const out = formatDMS(lat, lon);
        const m = out.match(re);
        expect(m, `无法解析: ${out}`).not.toBeNull();
        const [, d1, m1, s1, hemiLat, d2, m2, s2, hemiLon] = m!;
        // 分/秒必须落在合法范围内（不能出现 "60′" 或 "60.0″" 这种未进位的非法写法）
        expect(Number(m1)).toBeLessThan(60);
        expect(Number(s1)).toBeLessThan(60);
        expect(Number(m2)).toBeLessThan(60);
        expect(Number(s2)).toBeLessThan(60);
        const recon = (d: string, mm: string, s: string) => Number(d) + Number(mm) / 60 + Number(s) / 3600;
        const latOut = recon(d1, m1, s1) * (hemiLat === "S" ? -1 : 1);
        const lonOut = recon(d2, m2, s2) * (hemiLon === "W" ? -1 : 1);
        expect(Math.abs(latOut - lat)).toBeLessThan(1 / 36000);
        expect(Math.abs(lonOut - lon)).toBeLessThan(1 / 36000);
      }
    }
  });
});

describe("formatMGRS", () => {
  it("赤道/本初子午线附近返回形如 <分带><纬度带><100km方格>+数字 的字符串", () => {
    const s = formatMGRS(0, 0);
    expect(s).not.toBeNull();
    expect(s).toMatch(/^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2}\d+$/);
  });

  it("超出 mgrs 库支持的极区范围（南纬<80° 或北纬>84°）返回 null", () => {
    expect(formatMGRS(85, 0)).toBeNull();
    expect(formatMGRS(-81, 0)).toBeNull();
  });
});

describe("formatUTM", () => {
  it("分带与纬度带跟 utmZone/纬度带规则一致，东坐标落在合法值域内", () => {
    const out = formatUTM(0, 0)!;
    expect(out).not.toBeNull();
    const m = out.match(/^(\d{1,2})([A-Z]) (\d+)E (\d+)N$/);
    expect(m, `格式不符: ${out}`).not.toBeNull();
    const [, zoneStr, band, eastingStr, northingStr] = m!;
    expect(Number(zoneStr)).toBe(utmZone(0));
    expect(band).toBe("N"); // 赤道属于北纬带 N
    expect(Number(eastingStr)).toBeGreaterThan(100000);
    expect(Number(eastingStr)).toBeLessThan(900000);
    // 赤道处的北坐标（北半球起算原点）应接近 0
    expect(Number(northingStr)).toBeLessThan(5);
  });

  it("极区之外返回 null", () => {
    expect(formatUTM(85, 0)).toBeNull();
    expect(formatUTM(-81, 0)).toBeNull();
  });

  it("与 latLonToUTM/utmToLatLon 的正反投影往返一致（东京，误差 < 1e-4°）", () => {
    const lat = 35.6812, lon = 139.7671;
    const zone = utmZone(lon);
    const { easting, northing } = latLonToUTM(lat, lon, zone);
    const [lon2, lat2] = utmToLatLon(easting, northing, zone, lat >= 0);
    expect(Math.abs(lat2 - lat)).toBeLessThan(1e-4);
    expect(Math.abs(lon2 - lon)).toBeLessThan(1e-4);
  });
});

describe("allCoordFormats", () => {
  it("固定顺序返回四种格式，key 齐全", () => {
    const list = allCoordFormats(39.9042, 116.4074);
    expect(list.map((f) => f.key)).toEqual(["dd", "dms", "mgrs", "utm"]);
    expect(list.every((f) => f.value.length > 0)).toBe(true);
  });

  it("极区坐标的 MGRS/UTM 显示占位文本而不是空字符串或抛异常", () => {
    const list = allCoordFormats(89, 10);
    const mgrsItem = list.find((f) => f.key === "mgrs")!;
    const utmItem = list.find((f) => f.key === "utm")!;
    expect(mgrsItem.value).toContain("不支持");
    expect(utmItem.value).toContain("不支持");
  });
});
