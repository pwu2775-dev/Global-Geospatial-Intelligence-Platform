import { describe, expect, it } from "vitest";
import { mergePins, pinFromIpIntel, pinFromWhoisCountry } from "./reconPins";

const intel = {
  ip: "140.82.121.4", lat: 50.11, lon: 8.68, city: "Frankfurt am Main",
  country: "Germany", asn: 36459, org: "GitHub, Inc.", source: "ipwho.is",
};

describe("reconPins", () => {
  it("ipintel → city 精度 pin，含 ASN/来源口径", () => {
    const p = pinFromIntelWrap();
    expect(p).not.toBeNull();
    expect(p!.id).toBe("ip:140.82.121.4");
    expect(p!.precision).toBe("city");
    expect(p!.lon).toBeCloseTo(8.68);
    expect(p!.lines.some((l) => l.includes("AS36459"))).toBe(true);
    expect(p!.lines.some((l) => l.includes("城市级估算"))).toBe(true);
  });

  it("无坐标的 intel 返回 null", () => {
    expect(pinFromIntelWrap({ lat: null, lon: null })).toBeNull();
  });

  it("host 类 pin 用地名做 label，id 前缀为 host:", () => {
    const p = pinFromIntelWrap({}, "host")!;
    expect(p!.id).toBe("host:140.82.121.4");
    expect(p!.label).toContain("Frankfurt");
  });

  it("whois 注册国质心 → country 精度 pin 并声明口径", () => {
    const p = pinFromWhoisCountry(
      "Example.COM",
      { code: "US", country_name: "United States", lat: 39.76, lon: -98.5 },
      "MarkMonitor Inc.",
    )!;
    expect(p.id).toBe("whois:example.com");
    expect(p.precision).toBe("country");
    expect(p.label).toContain("United States");
    expect(p.lines.some((l) => l.includes("注册地≠实际运营地"))).toBe(true);
    expect(pinFromWhoisCountry("x.com", null)).toBeNull();
  });

  it("mergePins 按 id 去重、后到覆盖", () => {
    const a = pinFromIntelWrap()!;
    const b = { ...a, label: "updated" };
    const merged = mergePins([a], [b]);
    expect(merged).toHaveLength(1);
    expect(merged[0].label).toBe("updated");
  });
});

function pinFromIntelWrap(
  over: Partial<Parameters<typeof pinFromIpIntel>[0]> = {},
  kind: "ip" | "host" = "ip",
) {
  return pinFromIpIntel({ ...intel, ...over } as Parameters<typeof pinFromIpIntel>[0], kind);
}
