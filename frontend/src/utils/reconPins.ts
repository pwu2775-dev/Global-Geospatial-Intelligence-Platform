/**
 * RECON 查询结果 → 地图 pin 的纯函数（无副作用，配测试）。
 *
 * 只把有真实坐标的结果转 pin：
 *  - IP 情报 / DNS A·AAAA（经 IP 情报定位）→ city 精度
 *  - WHOIS 注册国质心 → country 精度（诚实口径：注册地≠实际运营地）
 * CVE / 钱包交易无地理属性，永不产生 pin。
 */

export interface ReconPin {
  id: string;
  kind: "ip" | "whois" | "host";
  label: string;
  lon: number;
  lat: number;
  precision: "city" | "country";
  lines: string[];
}

interface IpIntelLike {
  ip: string;
  lat: number | null;
  lon: number | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  asn?: number | null;
  org?: string | null;
  source?: string;
}

export function pinFromIpIntel(ip: IpIntelLike, kind: "ip" | "host" = "ip"): ReconPin | null {
  if (ip.lat == null || ip.lon == null) return null;
  const place = [ip.city, ip.country].filter(Boolean).join(", ") || ip.ip;
  return {
    id: `${kind}:${ip.ip}`,
    kind,
    label: kind === "host" ? place : ip.ip,
    lon: ip.lon,
    lat: ip.lat,
    precision: "city",
    lines: [
      place,
      ip.asn != null ? `AS${ip.asn} ${ip.org ?? ""}`.trim() : (ip.org ?? ""),
      `来源 ${ip.source ?? "—"} · 城市级估算`,
    ].filter(Boolean),
  };
}

export function pinFromWhoisCountry(
  query: string,
  centroid: { code: string; country_name: string; lat: number; lon: number } | null,
  registrar?: string | null,
): ReconPin | null {
  if (!centroid) return null;
  return {
    id: `whois:${query.toLowerCase()}`,
    kind: "whois",
    label: `${query} · ${centroid.country_name}`,
    lon: centroid.lon,
    lat: centroid.lat,
    precision: "country",
    lines: [
      `注册地：${centroid.country_name}${registrar ? ` · 注册商 ${registrar}` : ""}`,
      "注册地≠实际运营地（国家级口径）",
    ],
  };
}

/** 批量去重：同 id 后到者覆盖先到者（重复查询同一 IP 时刷新详情）。 */
export function mergePins(pins: ReconPin[], incoming: ReconPin[]): ReconPin[] {
  const byId = new Map(pins.map((p) => [p.id, p]));
  for (const p of incoming) byId.set(p.id, p);
  return [...byId.values()];
}
