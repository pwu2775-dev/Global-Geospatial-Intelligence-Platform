/** 本地导览：跳转时间 + 可选回放速率与聚焦目标。位置仍由所选时刻的 DE440/Horizons
 * 计算，不伪造数据；target 只接受数字 DE440/Horizons id，无实时星历时静默跳过。
 *
 * 事件时刻取各任务公布的时间，并用 JPL Horizons 核对过：飞掠 / 入轨 / 近日点的时刻，
 * 探测器到天体中心的距离在该时刻前后确为极小值（见摘要里的数字）；韦布望远镜的星历
 * 从发射当天才开始，而后端按「月初前 15 天」取窗口，发射后头一个月的窗口会越过覆盖起点而失败，
 * 所以韦布的故事取在发射半年后。 */
export interface SolarStory {
  /** 稳定 id（跨语言不变），供按剧本精确查找。 */
  id: string;
  /** 中文标题：SOLAR_STORY_TEXT 的键，也是故事的身份（数据本身不翻译）。 */
  title: string;
  /** 摘要键：SOLAR_STORY_TEXT 的 note* 键。 */
  noteKey: string;
  date: string;
  /** 回放速率（模拟秒/现实秒），对应 solarClock 的倍率档位；缺省保持当前速率。 */
  rate?: number;
  /** 事件主角的 DE440/Horizons 数字 id；无可用星历时前端不聚焦。 */
  target?: number;
}

export const SOLAR_STORIES: SolarStory[] = [
  { id: "apollo11", title: "阿波罗 11 号登月", noteKey: "noteApollo11", date: "1969-07-20T20:17", target: 301, rate: 60 },
  { id: "apollo13", title: "阿波罗 13 号遇险", noteKey: "noteApollo13", date: "1970-04-14T03:08", target: 301, rate: 3600 },
  { id: "voyager2Launch", title: "旅行者 2 号发射", noteKey: "noteVoyager2Launch", date: "1977-08-20T14:29", target: -32, rate: 86400 },
  { id: "voyager1Launch", title: "旅行者 1 号发射", noteKey: "noteVoyager1Launch", date: "1977-09-05T12:56", target: -31, rate: 86400 },
  { id: "voyager1Jupiter", title: "旅行者 1 号飞掠木星", noteKey: "noteVoyager1Jupiter", date: "1979-03-05T12:05", target: -31, rate: 60 },
  { id: "voyager2Neptune", title: "旅行者 2 号飞掠海王星", noteKey: "noteVoyager2Neptune", date: "1989-08-25T03:56", target: -32, rate: 60 },
  { id: "halleyPerihelion", title: "哈雷彗星近日点", noteKey: "noteHalleyPerihelion", date: "1986-02-09T11:00", target: 1000001, rate: 86400 },
  { id: "halleyAphelion", title: "哈雷彗星远日点", noteKey: "noteHalleyAphelion", date: "2023-12-09T00:00", target: 1000001, rate: 86400 },
  { id: "paleBlueDot", title: "暗淡蓝点", noteKey: "notePaleBlueDot", date: "1990-02-14T04:48", target: -31, rate: 86400 },
  { id: "cassiniArrival", title: "卡西尼号抵达土星", noteKey: "noteCassiniArrival", date: "2004-07-01T03:00", target: 699, rate: 86400 },
  { id: "newHorizons", title: "新视野号飞掠冥王星", noteKey: "noteNewHorizons", date: "2015-07-14T11:49", target: -98, rate: 3600 },
  { id: "juno", title: "朱诺号入轨木星", noteKey: "noteJuno", date: "2016-07-05T02:51", target: -61, rate: 60 },
  { id: "cassiniFinale", title: "卡西尼号坠入土星", noteKey: "noteCassiniFinale", date: "2017-09-15T11:50", target: 699, rate: 60 },
  { id: "parker", title: "帕克探测器首次近日点", noteKey: "noteParker", date: "2018-11-06T03:27", target: -96, rate: 3600 },
  { id: "webb", title: "韦布望远镜首批图像", noteKey: "noteWebb", date: "2022-07-12T14:30", target: -170, rate: 3600 },
  { id: "backToNow", title: "回到现在", noteKey: "noteBackToNow", date: "" },
];

/** 导览故事的三语渲染：按稳定 id / 摘要键查 SOLAR_STORY_TEXT；键缺失时返回空串（数据不伪造）。 */
import type { Language } from "../../i18n/types";
import { textOf } from "../../i18n/catalog";
import { SOLAR_STORY_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

/** 按稳定 id 取剧本（跨语言不变）。 */
export function storyById(id: string): SolarStory | undefined {
  return SOLAR_STORIES.find((story) => story.id === id);
}

export function storyTitle(story: SolarStory, language: Language): string {
  const row = SOLAR_STORY_TEXT[story.title];
  return row ? textOf(language, row, "solarSystemWorkspace", `story:${story.title}`) : story.title;
}

export function storyNote(story: SolarStory, language: Language): string {
  const row = SOLAR_STORY_TEXT[story.noteKey];
  return row ? textOf(language, row, "solarSystemWorkspace", story.noteKey) : "";
}
