/** 本地导览：跳转时间 + 可选回放速率与聚焦目标。位置仍由所选时刻的 DE440/Horizons
 * 计算，不伪造数据；target 只接受数字 DE440/Horizons id，无实时星历时静默跳过。
 *
 * 事件时刻取各任务公布的时间，并用 JPL Horizons 核对过：飞掠 / 入轨 / 近日点的时刻，
 * 探测器到天体中心的距离在该时刻前后确为极小值（见 note 里的数字）；韦布望远镜的星历
 * 从发射当天才开始，而后端按「月初前 15 天」取窗口，发射后头一个月的窗口会越过覆盖起点而失败，
 * 所以韦布的故事取在发射半年后。 */
export interface SolarStory {
  title: string;
  note: string;
  date: string;
  /** 回放速率（模拟秒/现实秒），对应 solarClock 的倍率档位；缺省保持当前速率。 */
  rate?: number;
  /** 事件主角的 DE440/Horizons 数字 id；无可用星历时前端不聚焦。 */
  target?: number;
}

export const SOLAR_STORIES: SolarStory[] = [
  { title: "阿波罗 11 号登月", note: "1969 · 静海基地着陆", date: "1969-07-20T20:17", target: 301, rate: 60 },
  { title: "阿波罗 13 号遇险", note: "1970 · 氧气罐爆炸，绕月返航", date: "1970-04-14T03:08", target: 301, rate: 3600 },
  { title: "旅行者 2 号发射", note: "1977 · 大巡游先发一步", date: "1977-08-20T14:29", target: -32, rate: 86400 },
  { title: "旅行者 1 号发射", note: "1977 · 大巡游起点", date: "1977-09-05T12:56", target: -31, rate: 86400 },
  { title: "旅行者 1 号飞掠木星", note: "1979 · 距木星中心约 34.8 万公里", date: "1979-03-05T12:05", target: -31, rate: 60 },
  { title: "旅行者 2 号飞掠海王星", note: "1989 · 距海王星中心约 3 万公里", date: "1989-08-25T03:56", target: -32, rate: 60 },
  { title: "哈雷彗星近日点", note: "1986 · 一个月后乔托号距彗核 596 km 飞过", date: "1986-02-09T11:00", target: 1000001, rate: 86400 },
  { title: "哈雷彗星远日点", note: "2023 · 海王星轨道外 35 AU 处折返，2061 年回归", date: "2023-12-09T00:00", target: 1000001, rate: 86400 },
  { title: "暗淡蓝点", note: "1990 · 旅行者 1 号回望，距地 40.5 AU", date: "1990-02-14T04:48", target: -31, rate: 86400 },
  { title: "卡西尼号抵达土星", note: "2004 · 入轨 SOI", date: "2004-07-01T03:00", target: 699, rate: 86400 },
  { title: "新视野号飞掠冥王星", note: "2015 · 柯伊伯带之前", date: "2015-07-14T11:49", target: -98, rate: 3600 },
  { title: "朱诺号入轨木星", note: "2016 · 近木点（距木星中心约 7.6 万公里）", date: "2016-07-05T02:51", target: -61, rate: 60 },
  { title: "卡西尼号坠入土星", note: "2017 · 终曲，任务终点", date: "2017-09-15T11:50", target: 699, rate: 60 },
  { title: "帕克探测器首次近日点", note: "2018 · 距太阳中心约 2480 万公里", date: "2018-11-06T03:27", target: -96, rate: 3600 },
  { title: "韦布望远镜首批图像", note: "2022 · 日地 L2 的首批全彩图像发布", date: "2022-07-12T14:30", target: -170, rate: 3600 },
  { title: "回到现在", note: "恢复实时时刻", date: "" },
];

/** 导览故事的三语渲染：标题与摘要按已知中文标题精确映射，未知原样显示（数据不伪造）。 */
import type { Language } from "../../i18n/types";
import { textOf } from "../../i18n/catalog";
import { SOLAR_STORY_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

const STORY_NOTE_KEYS: Record<string, string> = {
  "阿波罗 11 号登月": "noteApollo11",
  "阿波罗 13 号遇险": "noteApollo13",
  "旅行者 2 号发射": "noteVoyager2Launch",
  "旅行者 1 号发射": "noteVoyager1Launch",
  "旅行者 1 号飞掠木星": "noteVoyager1Jupiter",
  "旅行者 2 号飞掠海王星": "noteVoyager2Neptune",
  "哈雷彗星近日点": "noteHalleyPerihelion",
  "哈雷彗星远日点": "noteHalleyAphelion",
  "暗淡蓝点": "notePaleBlueDot",
  "卡西尼号抵达土星": "noteCassiniArrival",
  "新视野号飞掠冥王星": "noteNewHorizons",
  "朱诺号入轨木星": "noteJuno",
  "卡西尼号坠入土星": "noteCassiniFinale",
  "帕克探测器首次近日点": "noteParker",
  "韦布望远镜首批图像": "noteWebb",
  "回到现在": "noteBackToNow",
};

export function storyTitle(story: SolarStory, language: Language): string {
  const row = SOLAR_STORY_TEXT[story.title];
  return row ? textOf(language, row, "solarSystemWorkspace", `story:${story.title}`) : story.title;
}

export function storyNote(story: SolarStory, language: Language): string {
  const key = STORY_NOTE_KEYS[story.title];
  if (!key) return story.note;
  const row = SOLAR_STORY_TEXT[key];
  return row ? textOf(language, row, "solarSystemWorkspace", key) : story.note;
}
