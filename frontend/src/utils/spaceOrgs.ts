/**
 * 全球航天机构/企业静态目录——SpacePanel"机构"分区卡片的数据源。
 *
 * 数据口径：
 *  - hq：总部坐标（flyTo 定位用），为公开地址的近似位置；
 *  - logoFile：Wikimedia Commons 矢量/位图 Logo 文件名，已逐一验证存在
 *    （2026-11 实测）。ULA/CASC/蓝箭航天/星际荣耀在 Commons 无合规 Logo
 *    文件，卡片自动隐藏 Logo（仅国旗 + 文字）；
 *  - bgFile：精选背景照片（Commons，已核验尺寸与内容），无则回落维基条目主图；
 *  - providers：LL2（Launch Library 2）launch service provider 匹配词——
 *    从 /space/launches（30 分钟缓存）按 provider 内存过滤"承办发射"，
 *    不新增上游请求（LL2 免费层限流严格）；
 *  - siteIds：关联的发射场（LAUNCH_SITES 的 id），详情卡可一键定位；
 *  - 国旗复用项目本地 /media/macro/flag-{code}.svg。
 */

import type { Language } from "../i18n/types";
import { SPACE_ORG_KINDS, SPACE_ORG_TEXT } from "../i18n/catalogs/spaceOrgs";

export interface SpaceOrg {
  id: keyof typeof SPACE_ORG_TEXT;
  name: string;
  nameEn: string;
  country: string;
  /** 本地国旗码 */
  flag: string;
  /** 机构类型 */
  kind: keyof typeof SPACE_ORG_KINDS;
  /** 总部 */
  hqName: string;
  hqLat: number;
  hqLon: number;
  operator: string;
  operatorEn: string;
  /** Commons Logo 文件名；缺省 = Commons 无合规 Logo，卡片隐藏 */
  logoFile?: string;
  bgFile?: string;
  wikiEn: string;
  wikiZh: string;
  desc: string;
  /** LL2 launch service provider 匹配词（区分大小写的完整匹配） */
  providers: string[];
  /** 关联发射场（LAUNCH_SITES id） */
  siteIds: string[];
}

type SpaceOrgRecord = Omit<SpaceOrg, "name" | "country" | "hqName" | "operator" | "desc" | "nameEn">;

const orgs = [
  {
    id: "nasa", flag: "us", kind: "agency",
    hqLat: 38.8776, hqLon: -77.0189,
    operatorEn: "NASA", logoFile: "NASA logo.svg",
    bgFile: "Artemis I Launch (NHQ202211160017).jpg",
    wikiEn: "NASA", wikiZh: "美国国家航空航天局",
    providers: ["NASA"], siteIds: ["ksc-39a"],
  },
  {
    id: "jpl", flag: "us", kind: "research",
    hqLat: 34.2013, hqLon: -118.1717,
    operatorEn: "JPL", logoFile: "Jet Propulsion Laboratory logo.svg",
    bgFile: "Perseverance Landing Skycrane.jpg",
    wikiEn: "Jet_Propulsion_Laboratory", wikiZh: "喷气推进实验室",
    providers: [], siteIds: [],
  },
  {
    id: "spacex", flag: "us", kind: "private",
    hqLat: 33.9207, hqLon: -118.3280,
    operatorEn: "SpaceX", logoFile: "SpaceX-Logo.svg",
    bgFile: "Falcon 9 Starlink 6-38 Launch (8215018).jpg",
    wikiEn: "SpaceX", wikiZh: "太空探索技术公司",
    providers: ["SpaceX"], siteIds: ["ccslc-40", "vandenberg", "ksc-39a"],
  },
  {
    id: "blueorigin", flag: "us", kind: "private",
    hqLat: 47.3115, hqLon: -122.2225,
    operatorEn: "Blue Origin", logoFile: "Blue Origin updated logo 2015.svg",
    bgFile: "New Shepard spacecraft.jpg",
    wikiEn: "Blue_Origin", wikiZh: "蓝色起源",
    providers: ["Blue Origin"], siteIds: [],
  },
  {
    id: "ula", flag: "us", kind: "private",
    hqLat: 39.5807, hqLon: -104.8772,
    operatorEn: "ULA",
    bgFile: "Atlas V (401) ignition on Launch Pad 41.jpg",
    wikiEn: "United_Launch_Alliance", wikiZh: "联合发射联盟",
    providers: ["United Launch Alliance"], siteIds: [],
  },
  {
    id: "rocketlab", flag: "nz", kind: "private",
    hqLat: 33.7701, hqLon: -118.1937,
    operatorEn: "Rocket Lab", logoFile: "Rocket Lab logo.svg",
    bgFile: "Rocket Lab PREFIRE and Ice Launch (KSC-20240605-PH-RKL01 0003).jpg",
    wikiEn: "Rocket_Lab", wikiZh: "火箭实验室",
    providers: ["Rocket Lab"], siteIds: ["mahia"],
  },
  {
    id: "cnsa", flag: "cn", kind: "agency",
    hqLat: 39.9075, hqLon: 116.3976,
    operatorEn: "CNSA", logoFile: "Insignia of CNSA.svg",
    bgFile: "Launch of Shenzhou 13.jpg",
    wikiEn: "China_National_Space_Administration", wikiZh: "中国国家航天局",
    providers: ["CNSA", "China National Space Administration"], siteIds: ["wenchang", "jiuquan", "xichang", "taiyuan"],
  },
  {
    id: "casc", flag: "cn", kind: "stateOwned",
    hqLat: 39.9490, hqLon: 116.3100,
    operatorEn: "CASC",
    bgFile: "Shenzhou 22 CZ-2F Y22 launch 09.png",
    wikiEn: "China_Aerospace_Science_and_Technology_Corporation", wikiZh: "中国航天科技集团",
    providers: ["China Aerospace Science and Technology Corporation", "CASC", "China Academy of Launch Vehicle Technology"],
    siteIds: ["wenchang", "jiuquan", "xichang", "taiyuan"],
  },
  {
    id: "landspace", flag: "cn", kind: "private",
    hqLat: 39.7827, hqLon: 116.5061,
    operatorEn: "LandSpace",
    bgFile: "世界首个成功入轨发射的液氧甲烷火箭升空 蓝箭航天CEO：中国民营航天站到世界第一梯队1.png",
    wikiEn: "LandSpace", wikiZh: "蓝箭航天",
    providers: ["LandSpace"], siteIds: ["jiuquan"],
  },
  {
    id: "ispace-cn", flag: "cn", kind: "private",
    hqLat: 39.8650, hqLon: 116.2870,
    operatorEn: "iSpace",
    wikiEn: "iSpace_(Chinese_company)", wikiZh: "星际荣耀",
    providers: ["iSpace"], siteIds: ["jiuquan"],
  },
  {
    id: "roscosmos", flag: "ru", kind: "stateOwned",
    hqLat: 55.7996, hqLon: 37.6254,
    operatorEn: "Roscosmos", logoFile: "Roscosmos logo en.svg",
    bgFile: "Soyuz TMA-09M spacecraft at the Baikonur Cosmodrome launch pad (4).jpg",
    wikiEn: "Roscosmos", wikiZh: "俄罗斯国家航天集团",
    providers: ["Roscosmos"], siteIds: ["baikonur", "plesetsk", "vostochny"],
  },
  {
    id: "esa", flag: "eu", kind: "agency",
    hqLat: 48.8346, hqLon: 2.3680,
    operatorEn: "ESA", logoFile: "ESA logo.svg",
    bgFile: "Ariane 5 with James Webb Space Telescope Prelaunch (NHQ202112230018).jpg",
    wikiEn: "European_Space_Agency", wikiZh: "欧洲空间局",
    providers: ["ESA", "Arianespace", "European Space Agency", "CNES"], siteIds: ["kourou"],
  },
  {
    id: "jaxa", flag: "jp", kind: "agency",
    hqLat: 35.6514, hqLon: 139.5451,
    operatorEn: "JAXA", logoFile: "Jaxa logo.svg",
    bgFile: "U S , Japan launch the QZSS-HP in first bilateral national security space cooperation effort (8853513).jpg",
    wikiEn: "JAXA", wikiZh: "日本宇宙航空研究开发机构",
    providers: ["JAXA", "Mitsubishi Heavy Industries", "Mitsubishi Electric"], siteIds: ["tanegashima"],
  },
  {
    id: "isro", flag: "in", kind: "agency",
    hqLat: 12.9719, hqLon: 77.5885,
    operatorEn: "ISRO", logoFile: "Indian Space Research Organisation Logo.svg",
    bgFile: "LVM3 M4, Chandrayaan-3 - Launch vehicle lifting off from the Second Launch Pad (SLP) of SDSC-SHAR, Sriharikota (edit).jpg",
    wikiEn: "Indian_Space_Research_Organisation", wikiZh: "印度空间研究组织",
    providers: ["ISRO", "Indian Space Research Organisation"], siteIds: [],
  },
] satisfies SpaceOrgRecord[];

export const SPACE_ORGS: SpaceOrg[] = orgs.map((org) => {
  const row = SPACE_ORG_TEXT[org.id];
  return { ...org, name: row.name["zh-CN"], nameEn: row.name.en, country: row.country["zh-CN"],
    hqName: row.hqName["zh-CN"], operator: row.operator["zh-CN"], desc: row.desc["zh-CN"] };
});

export function localizeSpaceOrg(org: SpaceOrg, language: Language): SpaceOrg {
  const row = SPACE_ORG_TEXT[org.id];
  return { ...org, name: row.name[language], country: row.country[language], hqName: row.hqName[language],
    operator: row.operator[language], desc: row.desc[language] };
}
