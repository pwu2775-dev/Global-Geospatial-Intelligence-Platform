/**
 * 月球 / 火星表面的航天器着陆点、坠毁点与巡视器位置（东经为正，-180..180）。
 * 坐标取自各任务公布的着陆点 / LRO·MRO 影像确认值，精度约 0.01°–0.1°（几百米到几公里），
 * 仅用于地图定位，不是测绘成果；未公布精确位置的（如火星 3 号）标为「约」。
 */
import type { Language } from "../../i18n/types";
import { LANDING_AGENCY_TEXT, LANDING_KIND_TEXT, LANDING_SITE_TEXT } from "../../i18n/catalogs/landingSites";

export type SiteBody = "moon" | "mars";
/** crewed 载人 · lander 着陆器 · rover 巡视器 · sample 采样返回 · crash 坠毁/失联 · impact 撞击探测 */
export type SiteKind = "crewed" | "lander" | "rover" | "sample" | "crash" | "impact";

export interface LandingSite {
  id: keyof typeof LANDING_SITE_TEXT;
  body: SiteBody;
  name: string;
  zh: string;
  agency: string;
  agencyCode: string;
  year: number;
  lat: number;
  lon: number;
  kind: SiteKind;
  note: string;
  approximate?: boolean;
}

type SiteArgs = [id: LandingSite["id"], agencyCode: string, year: number, lat: number, lon: number, kind: SiteKind, approximate?: boolean];

function createSite(body: SiteBody, ...[id, agencyCode, year, lat, lon, kind, approximate = false]: SiteArgs): LandingSite {
  const text = LANDING_SITE_TEXT[id];
  return { id, body, name: text.name.en, zh: text.name["zh-CN"], agency: landingAgencyName(agencyCode, "zh-CN"), agencyCode, year, lat, lon, kind, note: text.note["zh-CN"], approximate };
}

const m = (...values: SiteArgs) => createSite("moon", ...values);
const r = (...values: SiteArgs) => createSite("mars", ...values);

export function landingAgencyName(code: string, language: Language): string {
  const row = LANDING_AGENCY_TEXT[code as keyof typeof LANDING_AGENCY_TEXT];
  return row?.[language] ?? code;
}

export const landingSiteName = (site: LandingSite, language: Language) => LANDING_SITE_TEXT[site.id].name[language];
export const landingSiteNote = (site: LandingSite, language: Language) => LANDING_SITE_TEXT[site.id].note[language];
export const landingSiteKind = (kind: SiteKind, language: Language) => LANDING_KIND_TEXT[kind][language];

export const SITE_KIND_COLOR: Record<SiteKind, string> = {
  crewed: "#ffd166", lander: "#67e8f9", rover: "#7ee787", sample: "#c4b5fd", crash: "#ff7b72", impact: "#9aa4b2",
};

export const LANDING_SITES: LandingSite[] = [
  // ── 月球 ──
  m("a11", "NASA", 1969, 0.674, 23.473, "crewed"),
  m("a12", "NASA", 1969, -3.012, -23.422, "crewed"),
  m("a14", "NASA", 1971, -3.645, -17.471, "crewed"),
  m("a15", "NASA", 1971, 26.132, 3.634, "crewed"),
  m("a16", "NASA", 1972, -8.973, 15.501, "crewed"),
  m("a17", "NASA", 1972, 20.191, 30.772, "crewed"),
  m("ce3", "CNSA", 2013, 44.121, -19.511, "rover"),
  m("ce4", "CNSA", 2019, -45.456, 177.589, "rover"),
  m("ce5", "CNSA", 2020, 43.058, -51.916, "sample"),
  m("ce6", "CNSA", 2024, -41.639, -153.985, "sample"),
  m("ch3", "ISRO", 2023, -69.373, 32.319, "rover"),
  m("slim", "JAXA", 2024, -13.316, 25.251, "lander"),
  m("im1", "Intuitive Machines", 2024, -80.130, 1.440, "lander"),
  m("bg1", "Firefly", 2025, 18.560, 61.810, "lander"),
  m("im2", "Intuitive Machines", 2025, -84.800, 29.200, "lander", true),
  m("l2", "ussr", 1959, 29.100, 0.000, "impact", true),
  m("l9", "ussr", 1966, 7.080, -64.370, "lander"),
  m("s1", "NASA", 1966, -2.450, -43.340, "lander"),
  m("l13", "ussr", 1966, 18.870, -62.050, "lander"),
  m("s3", "NASA", 1967, -3.020, -23.420, "lander"),
  m("s5", "NASA", 1967, 1.460, 23.200, "lander"),
  m("s6", "NASA", 1967, 0.470, -1.370, "lander"),
  m("s7", "NASA", 1968, -40.880, -11.470, "lander"),
  m("l16", "ussr", 1970, -0.680, 56.300, "sample"),
  m("l17", "ussr", 1970, 38.280, -35.000, "rover"),
  m("l20", "ussr", 1972, 3.570, 56.550, "sample"),
  m("l21", "ussr", 1973, 25.850, 30.450, "rover"),
  m("l24", "ussr", 1976, 12.750, 62.200, "sample"),
  m("ch2", "ISRO", 2019, -70.880, 22.780, "crash"),
  m("bsh", "SpaceIL", 2019, 32.600, 19.350, "crash"),
  m("hk1", "ispace", 2023, 47.570, 44.000, "crash", true),
  m("l25", "russia", 2023, -57.865, 61.360, "crash"),
  m("r7", "NASA", 1964, -10.630, -20.580, "impact"),
  m("r8", "NASA", 1965, 2.640, 24.650, "impact"),
  m("r9", "NASA", 1965, -12.830, -2.360, "impact"),
  // ── 火星 ──
  r("vk1", "NASA", 1976, 22.697, -48.222, "lander"),
  r("vk2", "NASA", 1976, 47.967, 134.260, "lander"),
  r("m3", "ussr", 1971, -45.000, -158.000, "crash", true),
  r("pf", "NASA", 1997, 19.130, -33.220, "rover"),
  r("mpl", "NASA", 1999, -76.000, -165.000, "crash", true),
  r("bg2", "ESA", 2003, 11.530, 90.430, "lander"),
  r("spirit", "NASA", 2004, -14.570, 175.473, "rover"),
  r("opp", "NASA", 2004, -1.947, -5.527, "rover"),
  r("phx", "NASA", 2008, 68.219, -125.749, "lander"),
  r("msl", "NASA", 2012, -4.590, 137.442, "rover"),
  r("sch", "ESA", 2016, -2.050, -6.210, "crash"),
  r("ins", "NASA", 2018, 4.502, 135.623, "lander"),
  r("per", "NASA", 2021, 18.445, 77.451, "rover"),
  r("zhu", "CNSA", 2021, 25.066, 109.926, "rover"),
];

export const sitesOf = (body: SiteBody) => LANDING_SITES.filter(s => s.body === body);
