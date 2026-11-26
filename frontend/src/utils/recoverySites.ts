/**
 * 世界主要航天回收场/着陆场静态目录——SpacePanel"发射场/回收场"分区下半部的
 * 数据源（LaunchSites.tsx 渲染）。与发射场卡片同一套视觉（单侧淡化 + cover 裁切），
 * 但卡面只标国名/国旗（不放机构 Logo 与运营方文字）。
 *
 * 数据口径：
 *  - 坐标为回收场中心/着陆区的近似位置（flyTo 定位用）；
 *  - bgFile：Commons 精选实景/环境照片（2026-11 已逐一核验尺寸），无则回落
 *    维基条目主图；东风着陆场 Commons 无返回舱照片，用巴丹吉林沙漠（回收场
 *    所在地貌）作环境图；
 *  - wikiEn 可空：东风着陆场无英文维基条目（实测 404），此时英维链接隐藏；
 *  - users/operators 与 missions 为公开报道的定性说明，非穷举。
 *
 * 名称、国别、使用机构、说明与任务记录属于用户可见文案，统一放在
 * i18n/catalogs/launchSitesUi 的 RECOVERY_SITE_TEXT（按实体 id 的三语表）；
 * 本文件只保留与语言无关的结构字段，渲染期用 localizedRecoverySites(language)
 * 取当前语言，默认 zh-CN 与既有显示一致。
 */

import { RECOVERY_SITE_TEXT } from "../i18n/catalogs/launchSitesUi";
import type { Language } from "../i18n/types";

export interface RecoverySite {
  id: string;
  name: string;
  nameEn: string;
  country: string;
  flag: string;
  lat: number;
  lon: number;
  timeZone: string;
  /** 使用机构（定性说明，非穷举） */
  users: string;
  /** 代表性任务/回收记录 */
  missions: string[];
  desc: string;
  bgFile?: string;
  wikiEn?: string;
  wikiZh: string;
}

/** 与语言无关的结构字段；文案全部来自 RECOVERY_SITE_TEXT。 */
interface RecoverySiteShape {
  id: string;
  nameEn: string;
  flag: string;
  lat: number;
  lon: number;
  timeZone: string;
  bgFile?: string;
  wikiEn?: string;
  wikiZh: string;
}

const RECOVERY_SITE_SHAPE: RecoverySiteShape[] = [
  {
    id: "lz-12", nameEn: "Landing Zones 1 & 2 (LZ-1/LZ-2)", flag: "us",
    lat: 28.4858, lon: -80.5774, timeZone: "America/New_York",
    bgFile: "Falcon 9 first stage at LZ-1(two).jpg",
    wikiEn: "Landing_Zones_1_and_2", wikiZh: "卡纳维拉尔角太空军基地",
  },
  {
    id: "starbase", nameEn: "Starbase, Texas", flag: "us",
    lat: 25.9972, lon: -97.1554, timeZone: "America/Chicago",
    bgFile: "Starship Booster Return on Final Approach (54063904149).jpg",
    wikiEn: "Starbase,_Texas", wikiZh: "星际基地",
  },
  {
    id: "slf", nameEn: "Shuttle Landing Facility (SLF)", flag: "us",
    lat: 28.6272, lon: -80.7214, timeZone: "America/New_York",
    bgFile: "STS-135 Space Shuttle Atlantis makes its final landing 10.jpg",
    wikiEn: "Shuttle_Landing_Facility", wikiZh: "肯尼迪航天中心",
  },
  {
    id: "cornranch", nameEn: "Corn Ranch (Launch Site One)", flag: "us",
    lat: 31.4186, lon: -104.7593, timeZone: "America/Denver",
    wikiEn: "Corn_Ranch", wikiZh: "蓝色起源",
  },
  {
    id: "dongfeng", nameEn: "Dongfeng Landing Site", flag: "cn",
    lat: 41.0400, lon: 101.5700, timeZone: "Asia/Shanghai",
    bgFile: "Wüste Badai Jaran China.jpg",
    wikiZh: "东风着陆场",
  },
  {
    id: "siziwang", nameEn: "Siziwang Banner Landing Site", flag: "cn",
    lat: 41.6250, lon: 111.5450, timeZone: "Asia/Shanghai",
    wikiEn: "Siziwang_Banner", wikiZh: "四子王旗着陆场",
  },
  {
    id: "zhezkazgan", nameEn: "Zhezkazgan Landing Area", flag: "kz",
    lat: 47.8000, lon: 67.7833, timeZone: "Asia/Almaty",
    bgFile: "Expedition 42 Soyuz TMA-14M Landing (201503120102HQ).jpg",
    wikiEn: "Zhezkazgan", wikiZh: "杰兹卡兹甘",
  },
];

/** 按语言展开一条回收场记录（缺条目回退空串，由调用方按数据缺失处理）。 */
export function localizedRecoverySite(shape: RecoverySiteShape, language: Language): RecoverySite {
  const row = (RECOVERY_SITE_TEXT as Record<string, (typeof RECOVERY_SITE_TEXT)[string] | undefined>)[shape.id];
  const pick = (t: { "zh-CN": string; en: string; ja: string } | undefined): string =>
    !t ? "" : t[language] || t["zh-CN"];
  return {
    ...shape,
    name: pick(row?.name),
    country: pick(row?.country),
    users: pick(row?.users),
    missions: row ? row.missions.map(pick) : [],
    desc: pick(row?.desc),
  };
}

/** 回收场目录（zh-CN 基准；渲染期如需其它语言用 localizedRecoverySites）。 */
export const RECOVERY_SITES: RecoverySite[] = RECOVERY_SITE_SHAPE.map((shape) => localizedRecoverySite(shape, "zh-CN"));

/** 按语言取整个回收场目录。 */
export function localizedRecoverySites(language: Language): RecoverySite[] {
  return RECOVERY_SITE_SHAPE.map((shape) => localizedRecoverySite(shape, language));
}
