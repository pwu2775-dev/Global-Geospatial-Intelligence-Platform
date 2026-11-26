/**
 * 世界主要航天发射场静态目录——SpacePanel"发射场"分区卡片的数据源。
 *
 * 数据口径：
 *  - ll2Id：Launch Library 2 的 location id（实测 /location/?mode=list），用于
 *    从 /space/launches（30 分钟缓存）按场过滤历史/未来发射，不额外打上游；
 *  - logo：Wikimedia Commons 矢量文件名（经后端 /space/launch-site/logo 代理），
 *    已逐一在 Commons 验证存在（2026-11 实测）：Insignia of CNSA.svg、
 *    Roscosmos logo en.svg、NASA logo.svg、SpaceX-Logo.svg、ESA logo.svg、
 *    Jaxa logo.svg、Rocket Lab logo.svg；
 *  - 国旗：项目本地 /media/macro/flag-{code}.svg（宏观面板同源）；
 *  - 背景：en.wikipedia REST summary 主图（经 /space/launch-site/media 代理）；
 *  - wikiZh 为中文维基条目名（跳转用），wikiEn 为英文条目 slug（主图 + 链接）。
 */

import type { Language } from "../i18n/types";
import { LAUNCH_SITE_TEXT } from "../i18n/catalogs/launchSites";

export interface LaunchSite {
  id: keyof typeof LAUNCH_SITE_TEXT;
  name: string;
  nameEn: string;
  country: string;
  /** 本地国旗码：/media/macro/flag-{flag}.svg */
  flag: string;
  lat: number;
  lon: number;
  timeZone: string;
  operator: string;
  operatorEn: string;
  /** Commons 文件名（不带 File: 前缀） */
  logoFile: string;
  wikiEn: string;
  wikiZh: string;
  /** 一句话简介（卡片背面/详情） */
  desc: string;
  ll2Id: number;
  /** 精选背景图（Commons 文件名）：当维基条目主图是场徽/地图而非实景照片时
   *  用它覆盖（2026-11 实测：普列谢茨克条目主图=场徽、库鲁=场区地图、
   *  种子岛=空旷测控站照，均不适合做卡片背景）。仅收录横幅实景照片。 */
  bgFile?: string;
}

type LaunchSiteRecord = Omit<LaunchSite, "name" | "country" | "operator" | "desc" | "nameEn" | "operatorEn">;

const sites = [
  {
    id: "wenchang",
    flag: "cn", lat: 19.6146, lon: 110.9511, timeZone: "Asia/Shanghai",
    logoFile: "Insignia of CNSA.svg",
    wikiEn: "Wenchang_Space_Launch_Site", wikiZh: "文昌航天发射场",
    ll2Id: 8,
  },
  {
    id: "jiuquan",
    flag: "cn", lat: 40.9606, lon: 100.2917, timeZone: "Asia/Shanghai",
    logoFile: "Insignia of CNSA.svg",
    wikiEn: "Jiuquan_Satellite_Launch_Center", wikiZh: "酒泉卫星发射中心",
    ll2Id: 17,
  },
  {
    id: "xichang",
    flag: "cn", lat: 28.2462, lon: 102.0269, timeZone: "Asia/Shanghai",
    logoFile: "Insignia of CNSA.svg",
    wikiEn: "Xichang_Satellite_Launch_Center", wikiZh: "西昌卫星发射中心",
    ll2Id: 16,
  },
  {
    id: "taiyuan",
    flag: "cn", lat: 38.8472, lon: 111.6083, timeZone: "Asia/Shanghai",
    logoFile: "Insignia of CNSA.svg",
    wikiEn: "Taiyuan_Satellite_Launch_Center", wikiZh: "太原卫星发射中心",
    ll2Id: 19,
  },
  {
    id: "baikonur",
    flag: "kz", lat: 45.9650, lon: 63.3050, timeZone: "Asia/Qyzylorda",
    logoFile: "Roscosmos logo en.svg",
    wikiEn: "Baikonur_Cosmodrome", wikiZh: "拜科努尔航天发射场",
    ll2Id: 15,
  },
  {
    id: "plesetsk",
    flag: "ru", lat: 62.9256, lon: 40.5783, timeZone: "Europe/Moscow",
    logoFile: "Roscosmos logo en.svg",
    wikiEn: "Plesetsk_Cosmodrome", wikiZh: "普列谢茨克航天发射场",
    ll2Id: 6,
    bgFile: "Launch of the Angara-A5 from the Plesetsk cosmodrome (2025-06-19) 05.jpg",
  },
  {
    id: "vostochny",
    flag: "ru", lat: 51.8843, lon: 128.3381, timeZone: "Asia/Yakutsk",
    logoFile: "Roscosmos logo en.svg",
    wikiEn: "Vostochny_Cosmodrome", wikiZh: "东方航天发射场",
    ll2Id: 18,
  },
  {
    id: "ksc-39a",
    flag: "us", lat: 28.6084, lon: -80.6043, timeZone: "America/New_York",
    logoFile: "NASA logo.svg",
    wikiEn: "Kennedy_Space_Center_Launch_Complex_39A", wikiZh: "肯尼迪航天中心39号发射复合体",
    ll2Id: 27,
  },
  {
    id: "ccslc-40",
    flag: "us", lat: 28.5629, lon: -80.5772, timeZone: "America/New_York",
    logoFile: "SpaceX-Logo.svg",
    wikiEn: "Cape_Canaveral_Space_Launch_Complex_40", wikiZh: "卡纳维拉尔角太空军基地",
    ll2Id: 12,
  },
  {
    id: "vandenberg",
    flag: "us", lat: 34.6322, lon: -120.6107, timeZone: "America/Los_Angeles",
    logoFile: "SpaceX-Logo.svg",
    wikiEn: "Vandenberg_Space_Launch_Complex_4", wikiZh: "范登堡太空军基地",
    ll2Id: 11,
  },
  {
    id: "kourou",
    flag: "gf", lat: 5.2389, lon: -52.7683, timeZone: "America/Cayenne",
    logoFile: "ESA logo.svg",
    wikiEn: "Guiana_Space_Centre", wikiZh: "圭亚那太空中心",
    ll2Id: 13,
    bgFile: "Ariane 5ECA on its way to launch pad ELA-3.jpg",
  },
  {
    id: "tanegashima",
    flag: "jp", lat: 30.4009, lon: 130.9689, timeZone: "Asia/Tokyo",
    logoFile: "Jaxa logo.svg",
    wikiEn: "Tanegashima_Space_Center", wikiZh: "种子岛宇宙中心",
    ll2Id: 26,
    bgFile: "H-IIA F13 launching KAGUYA.jpg",
  },
  {
    id: "mahia",
    flag: "nz", lat: -39.2608, lon: 177.8653, timeZone: "Pacific/Auckland",
    logoFile: "Rocket Lab logo.svg",
    wikiEn: "Rocket_Lab_Launch_Complex_1", wikiZh: "火箭实验室",
    ll2Id: 10,
  },
] satisfies LaunchSiteRecord[];

export const LAUNCH_SITES: LaunchSite[] = sites.map((site) => {
  const row = LAUNCH_SITE_TEXT[site.id];
  return {
    ...site, name: row.name["zh-CN"], nameEn: row.name.en, country: row.country["zh-CN"],
    operator: row.operator["zh-CN"], operatorEn: row.operator.en, desc: row.desc["zh-CN"],
  };
});

export function localizeLaunchSite(site: LaunchSite, language: Language): LaunchSite {
  const row = LAUNCH_SITE_TEXT[site.id];
  return { ...site, name: row.name[language], country: row.country[language], operator: row.operator[language], desc: row.desc[language] };
}
