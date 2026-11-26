/**
 * 全球航天天文科研设施静态目录——SpacePanel"发射场/回收场"分区第三组的
 * 数据源（LaunchSites.tsx 渲染）：地面科研设施（射电/深空网/光学）+ 在轨空间望远镜。
 *
 * 数据口径：
 *  - **地面设施清单与坐标来自项目半静态图层预设表**（backend/app/api/v1/osint_data.py
 *    的 RADIO / OBSERVATORY 两表，与地图"射电望远镜/天文台"图层同一数据源），
 *    详情文字为本组件补充；
 *  - 坐标为望远镜/台址的近似位置（flyTo 定位用）；在轨空间望远镜为运行中的
 *    航天器，**不提供地图定位**（无地面固定位置），也无当地时间/天气；
 *  - 卡片背景 = 维基条目主图（天文台条目主图均为实景照片），部分设施无维基
 *    条目（如佳木斯/喀什深空站）则回落纯渐变卡面；
 *  - wikiEn / wikiZh 可空：条目不存在（实测 404）时对应维基按钮自动隐藏；
 *  - 建设中/已坍塌设施在名称后标注，如实呈现。
 */

import type { Language } from "../i18n/types";
import { RESEARCH_SITE_KINDS, RESEARCH_SITE_TEXT } from "../i18n/catalogs/researchSites";

export interface ResearchFacility {
  id: keyof typeof RESEARCH_SITE_TEXT;
  name: string;
  nameEn: string;
  country: string;
  flag: string;
  /** 射电阵列 / 单体射电 / 深空网测控站 / 光学天文台 / 在轨空间望远镜 */
  kind: keyof typeof RESEARCH_SITE_KINDS;
  lat?: number;
  lon?: number;
  timeZone?: string;
  /** 在轨空间望远镜无地面坐标，不定位 */
  inOrbit?: boolean;
  operators: string;
  /** 卡片右下角机构 Logo（Commons 文件名）；缺省 = Commons 无合规 Logo，自动隐藏 */
  logoFile?: string;
  /** 卡片上的机构简称（完整名单在详情 operators） */
  operatorShort?: string;
  /** 发射它的发射场（LAUNCH_SITES id）——在轨望远镜详情可跳转 */
  launchSiteId?: string;
  /** 关键参数一句话 */
  spec: string;
  desc: string;
  wikiEn?: string;
  wikiZh?: string;
}

type ResearchFacilityRecord = Omit<ResearchFacility, "name" | "nameEn" | "country" | "operators" | "operatorShort" | "spec" | "desc">;

const sites = [
  // ── 射电（预设表 RADIO，坐标同源）──────────────────────────────────────────
  {
    id: "fast",
    flag: "cn", kind: "singleRadio",
    lat: 25.65, lon: 106.86, timeZone: "Asia/Shanghai",
    wikiEn: "Five_hundred_meter_Aperture_Spherical_Telescope", wikiZh: "500米口径球面射电望远镜",
  },
  {
    id: "gbt",
    flag: "us", kind: "singleRadio",
    lat: 38.43, lon: -79.84, timeZone: "America/New_York",
    wikiEn: "Green_Bank_Telescope", wikiZh: "绿岸望远镜",
  },
  {
    id: "effelsberg",
    flag: "de", kind: "singleRadio",
    lat: 50.52, lon: 6.88, timeZone: "Europe/Berlin",
    logoFile: "Max Planck Forschung Logo.svg",
    wikiEn: "Effelsberg_100-metre_Radio_Telescope", wikiZh: "埃费尔斯贝格射电望远镜",
  },
  {
    id: "arecibo",
    flag: "us", kind: "singleRadio",
    lat: 18.34, lon: -66.75, timeZone: "America/Puerto_Rico",
    logoFile: "NSF logo.svg",
    wikiEn: "Arecibo_Observatory", wikiZh: "阿雷西博天文台",
  },
  {
    id: "vla",
    flag: "us", kind: "radioArray",
    lat: 34.08, lon: -107.62, timeZone: "America/Denver",
    wikiEn: "Very_Large_Array", wikiZh: "甚大天线阵",
  },
  {
    id: "alma",
    flag: "cl", kind: "radioArray",
    lat: -23.02, lon: -67.75, timeZone: "America/Santiago",
    logoFile: "European Southern Observatory (ESO) logo.svg",
    wikiEn: "Atacama_Large_Millimeter_Array", wikiZh: "阿塔卡马大型毫米波/亚毫米波阵列",
  },
  {
    id: "meerkat",
    flag: "za", kind: "radioArray",
    lat: -30.71, lon: 21.44, timeZone: "Africa/Johannesburg",
    wikiEn: "MeerKAT", wikiZh: "MeerKAT",
  },
  {
    id: "ska-low",
    flag: "au", kind: "radioArray",
    lat: -26.7, lon: 116.63, timeZone: "Australia/Perth",
    wikiEn: "Square_Kilometre_Array", wikiZh: "平方公里阵列",
  },
  {
    id: "askap",
    flag: "au", kind: "radioArray",
    lat: -26.69, lon: 116.63, timeZone: "Australia/Perth",
    wikiEn: "Australian_Square_Kilometre_Array_Pathfinder",
  },
  {
    id: "lofar",
    flag: "nl", kind: "radioArray",
    lat: 52.91, lon: 6.87, timeZone: "Europe/Amsterdam",
    logoFile: "ASTRON logo.svg",
    wikiEn: "LOFAR",
  },
  {
    id: "tianma",
    flag: "cn", kind: "singleRadio",
    lat: 30.9, lon: 121.14, timeZone: "Asia/Shanghai",
  },
  {
    id: "qitai",
    flag: "cn", kind: "singleRadio",
    lat: 43.5, lon: 89.7, timeZone: "Asia/Shanghai",
    wikiEn: "Qitai_Radio_Telescope",
  },
  {
    id: "dsn-goldstone",
    flag: "us", kind: "deepSpace",
    lat: 35.43, lon: -116.89, timeZone: "America/Los_Angeles",
    logoFile: "Jet Propulsion Laboratory logo.svg",
    wikiEn: "Goldstone_Deep_Space_Communications_Complex", wikiZh: "深空网络",
  },
  {
    id: "dsn-madrid",
    flag: "es", kind: "deepSpace",
    lat: 40.43, lon: -4.25, timeZone: "Europe/Madrid",
    logoFile: "Jet Propulsion Laboratory logo.svg",
    wikiEn: "Madrid_Deep_Space_Communications_Complex", wikiZh: "深空网络",
  },
  {
    id: "dsn-canberra",
    flag: "au", kind: "deepSpace",
    lat: -35.4, lon: 148.98, timeZone: "Australia/Sydney",
    logoFile: "Jet Propulsion Laboratory logo.svg",
    wikiEn: "Canberra_Deep_Space_Communication_Complex", wikiZh: "深空网络",
  },
  {
    id: "jiamusi",
    flag: "cn", kind: "deepSpace",
    lat: 46.5, lon: 130.77, timeZone: "Asia/Shanghai",
  },
  {
    id: "kashi",
    flag: "cn", kind: "deepSpace",
    lat: 38.4, lon: 76.7, timeZone: "Asia/Shanghai",
  },
  {
    id: "nanshan",
    flag: "cn", kind: "singleRadio",
    lat: 43.47, lon: 87.18, timeZone: "Asia/Shanghai",
  },
  // ── 光学（预设表 OBSERVATORY，坐标同源）──────────────────────────────────
  {
    id: "maunakea",
    flag: "us", kind: "optical",
    lat: 19.82, lon: -155.47, timeZone: "Pacific/Honolulu",
    wikiEn: "Maunakea_Observatories",
  },
  {
    id: "keck",
    flag: "us", kind: "optical",
    lat: 19.83, lon: -155.48, timeZone: "Pacific/Honolulu",
    logoFile: "Caltech Logo.svg",
    wikiEn: "W._M._Keck_Observatory", wikiZh: "凯克天文台",
  },
  {
    id: "subaru",
    flag: "jp", kind: "optical",
    lat: 19.825, lon: -155.48, timeZone: "Pacific/Honolulu",
    logoFile: "National Astronomical Observatory of Japan.svg",
    wikiEn: "Subaru_Telescope", wikiZh: "昴星团望远镜",
  },
  {
    id: "vlt",
    flag: "cl", kind: "optical",
    lat: -24.63, lon: -70.4, timeZone: "America/Santiago",
    logoFile: "European Southern Observatory (ESO) logo.svg",
    wikiEn: "Very_Large_Telescope", wikiZh: "甚大望远镜",
  },
  {
    id: "elt",
    flag: "cl", kind: "optical",
    lat: -24.59, lon: -70.19, timeZone: "America/Santiago",
    logoFile: "European Southern Observatory (ESO) logo.svg",
    wikiEn: "Extremely_Large_Telescope", wikiZh: "极大望远镜",
  },
  {
    id: "gtc",
    flag: "es", kind: "optical",
    lat: 28.76, lon: -17.89, timeZone: "Atlantic/Canary",
    logoFile: "Logotipo del Instituto de Astrofísica de Canarias.svg",
    wikiEn: "Gran_Telescopio_Canarias", wikiZh: "加纳利大型望远镜",
  },
  {
    id: "ctio",
    flag: "cl", kind: "optical",
    lat: -30.17, lon: -70.81, timeZone: "America/Santiago",
    logoFile: "NOIRLab logo.svg",
    wikiEn: "Cerro_Tololo_Inter-American_Observatory", wikiZh: "托洛洛山美洲际天文台",
  },
  {
    id: "lco",
    flag: "cl", kind: "optical",
    lat: -29.0, lon: -70.7, timeZone: "America/Santiago",
    wikiEn: "Las_Campanas_Observatory", wikiZh: "拉斯坎帕纳斯天文台",
  },
  {
    id: "kittpeak",
    flag: "us", kind: "optical",
    lat: 31.96, lon: -111.6, timeZone: "America/Phoenix",
    logoFile: "NOIRLab logo.svg",
    wikiEn: "Kitt_Peak_National_Observatory", wikiZh: "基特峰天文台",
  },
  {
    id: "palomar",
    flag: "us", kind: "optical",
    lat: 33.36, lon: -116.86, timeZone: "America/Los_Angeles",
    logoFile: "Caltech Logo.svg",
    wikiEn: "Palomar_Observatory", wikiZh: "帕洛马天文台",
  },
  {
    id: "lijiang",
    flag: "cn", kind: "optical",
    lat: 26.7, lon: 100.03, timeZone: "Asia/Shanghai",
  },
  {
    id: "lamost",
    flag: "cn", kind: "optical",
    lat: 40.39, lon: 117.58, timeZone: "Asia/Shanghai",
    wikiEn: "LAMOST", wikiZh: "郭守敬望远镜",
  },
  {
    id: "lenghu",
    flag: "cn", kind: "optical",
    lat: 38.6, lon: 93.9, timeZone: "Asia/Shanghai",
  },
  {
    id: "salt",
    flag: "za", kind: "optical",
    lat: -32.38, lon: 20.81, timeZone: "Africa/Johannesburg",
    wikiEn: "Southern_African_Large_Telescope",
  },
  {
    id: "sidingspring",
    flag: "au", kind: "optical",
    lat: -31.27, lon: 149.07, timeZone: "Australia/Sydney",
    wikiEn: "Siding_Spring_Observatory",
  },
  // ── 在轨空间望远镜：无地面坐标，不提供地图定位 ─────────────────────────
  {
    id: "hubble",
    flag: "us", kind: "orbital", inOrbit: true,
    logoFile: "NASA logo.svg",
    launchSiteId: "ksc-39a",
    wikiEn: "Hubble_Space_Telescope", wikiZh: "哈勃空间望远镜",
  },
  {
    id: "jwst",
    flag: "us", kind: "orbital", inOrbit: true,
    logoFile: "NASA logo.svg",
    launchSiteId: "kourou",
    wikiEn: "James_Webb_Space_Telescope", wikiZh: "詹姆斯·韦伯空间望远镜",
  },
  {
    id: "chandra",
    flag: "us", kind: "orbital", inOrbit: true,
    logoFile: "NASA logo.svg",
    launchSiteId: "ksc-39a",
    wikiEn: "Chandra_X-ray_Observatory", wikiZh: "钱德拉X射线天文台",
  },
  {
    id: "gaia",
    flag: "eu", kind: "orbital", inOrbit: true,
    logoFile: "ESA logo.svg",
    launchSiteId: "kourou",
    wikiEn: "Gaia_(spacecraft)", wikiZh: "盖亚空间望远镜",
  },
  {
    id: "tess",
    flag: "us", kind: "orbital", inOrbit: true,
    logoFile: "NASA logo.svg",
    launchSiteId: "ccslc-40",
    wikiEn: "Transiting_Exoplanet_Survey_Satellite", wikiZh: "凌日系外行星巡天卫星",
  },
  {
    id: "euclid",
    flag: "eu", kind: "orbital", inOrbit: true,
    logoFile: "ESA logo.svg",
    launchSiteId: "ccslc-40",
    wikiEn: "Euclid_(spacecraft)", wikiZh: "欧几里得空间望远镜",
  },
  {
    id: "roman",
    flag: "us", kind: "orbital", inOrbit: true,
    wikiEn: "Nancy_Grace_Roman_Telescope", wikiZh: "罗曼空间望远镜",
    logoFile: "NASA logo.svg",
    launchSiteId: "ksc-39a",
  },
] satisfies ResearchFacilityRecord[];

export const RESEARCH_FACILITIES: ResearchFacility[] = sites.map((site) => {
  const row = RESEARCH_SITE_TEXT[site.id];
  return {
    ...site, name: row.name["zh-CN"], nameEn: row.name.en, country: row.country["zh-CN"],
    operators: row.operators["zh-CN"], operatorShort: "operatorShort" in row ? row.operatorShort["zh-CN"] : undefined,
    spec: row.spec["zh-CN"], desc: row.desc["zh-CN"],
  };
});

export function localizeResearchSite(site: ResearchFacility, language: Language): ResearchFacility {
  const row = RESEARCH_SITE_TEXT[site.id];
  return {
    ...site, name: row.name[language], country: row.country[language], operators: row.operators[language],
    operatorShort: "operatorShort" in row ? row.operatorShort[language] : undefined,
    spec: row.spec[language], desc: row.desc[language],
  };
}
