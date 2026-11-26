/**
 * RECON 查询结果 → 地图 pin 的纯函数（无副作用，配测试）。
 *
 * 只把有真实坐标的结果转 pin：
 *  - IP 情报 / DNS A·AAAA（经 IP 情报定位）→ city 精度
 *  - WHOIS 注册国质心 → country 精度（诚实口径：注册地≠实际运营地）
 * CVE / 钱包交易无地理属性，永不产生 pin。
 *
 * 多语言：pin 行内固定口径文案（来源、注册地说明）用 RECON_PIN_TEXT 目录按
 * 语言取名；city/country/机构名等后端原始值保留为数据。lang 缺省取当前语言。
 */

import { textOf } from "../i18n/catalog";
import { RECON_PIN_TEXT } from "../i18n/catalogs/reconPanelUi";
import type { Language } from "../i18n/types";
import { currentLanguage } from "../i18n/store";

function pinText(
  id: keyof typeof RECON_PIN_TEXT & string,
  lang: Language,
  values?: Record<string, string | number>,
): string {
  const raw = textOf(lang, RECON_PIN_TEXT[id], "reconPanel", id);
  return raw.replace(/\{\{(\w+)\}\}/g, (_m, k: string) =>
    values && k in values ? String(values[k]) : `{{${k}}}`);
}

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

/** 非组件环境的语言兜底：store 不可用/未探测时回退中文基准。 */
function defaultLang(): Language {
  try {
    return currentLanguage();
  } catch {
    return "zh-CN";
  }
}

export function pinFromIpIntel(
  ip: IpIntelLike, kind: "ip" | "host" = "ip", lang: Language = defaultLang(),
): ReconPin | null {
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
      ip.source != null && ip.source !== ""
        ? pinText("ipSourceLine", lang, { src: ip.source })
        : pinText("ipSourceLine", lang, { src: "—" }),
    ].filter(Boolean),
  };
}

export function pinFromWhoisCountry(
  query: string,
  centroid: { code: string; country_name: string; lat: number; lon: number } | null,
  registrar?: string | null,
  lang: Language = defaultLang(),
): ReconPin | null {
  if (!centroid) return null;
  const registrantLine = pinText("whoisRegistrantLine", lang, { country: centroid.country_name })
    + (registrar ? pinText("whoisRegistrarSuffix", lang, { registrar }) : "");
  return {
    id: `whois:${query.toLowerCase()}`,
    kind: "whois",
    label: `${query} · ${centroid.country_name}`,
    lon: centroid.lon,
    lat: centroid.lat,
    precision: "country",
    lines: [
      registrantLine,
      pinText("whoisCaliber", lang),
    ],
  };
}

/** 批量去重：同 id 后到者覆盖先到者（重复查询同一 IP 时刷新详情）。 */
export function mergePins(pins: ReconPin[], incoming: ReconPin[]): ReconPin[] {
  const byId = new Map(pins.map((p) => [p.id, p]));
  for (const p of incoming) byId.set(p.id, p);
  return [...byId.values()];
}
