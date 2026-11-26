/**
 * 城市地标照片的显示名（三语）。
 *
 * 设计要点：
 *  - **稳定 id + 名称映射**：照片数据（`utils/cityLandmarks.ts`）只记 `landmarkId`，
 *    中文名不再写进数据，也不在模块顶层取词——语言切换后仍能取到当前语言。
 *  - **渲染期取名**：组件里调 `landmarkName(language, id)`，或用 `useCatalog(LANDMARK_NAMES, "cityLandmarks")`。
 *    不要在模块顶层调用：语言切换不会刷新。
 *  - **缺条目回退并告警**：走 `textOf`，缺 id 或该语言为空时回退中文，开发环境每个 `id@lang` 只警告一次。
 *  - 地标用通行译名（艾菲尔铁塔 = Eiffel Tower / エッフェル塔）；拿不准的专名在
 *    `docs/i18n-glossary.md` 登记，日文不自造简体字形。
 */

import type { Language } from "../types";
import { textOf, type Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/** 地标 id → 三语通行名。id 与 `utils/cityWatch.ts` 的城市 id 一一对应。 */
export const LANDMARK_NAMES: Record<string, Trio> = {
  beijing: r("天坛祈年殿", "Hall of Prayer for Good Harvests", "天壇・祈年殿"),
  shanghai: r("陆家嘴天际线", "Lujiazui skyline", "陸家嘴のスカイライン"),
  guangzhou: r("广州塔", "Canton Tower", "広州塔"),
  shenzhen: r("平安金融中心", "Ping An Finance Centre", "平安国際金融中心"),
  hongkong: r("维多利亚港", "Victoria Harbour", "ビクトリア・ハーバー"),
  macau: r("大三巴牌坊", "Ruins of St. Paul's", "聖ポール天主堂跡"),
  taipei: r("台北101", "Taipei 101", "台北101"),
  chengdu: r("安顺廊桥", "Anshun Bridge", "安順廊橋"),
  chongqing: r("洪崖洞", "Hongyadong", "洪崖洞"),
  wuhan: r("黄鹤楼", "Yellow Crane Tower", "黄鶴楼"),
  hangzhou: r("雷峰塔", "Leifeng Pagoda", "雷峰塔"),
  nanjing: r("紫峰大厦", "Zifeng Tower", "紫峰タワー"),
  xian: r("大雁塔", "Giant Wild Goose Pagoda", "大雁塔"),
  tianjin: r("天津之眼", "Tianjin Eye", "天津の目"),
  qingdao: r("栈桥回澜阁", "Zhanqiao Pier", "桟橋・回瀾閣"),
  urumqi: r("国际大巴扎", "International Grand Bazaar", "国際大バザール"),
  tokyo: r("东京晴空塔", "Tokyo Skytree", "東京スカイツリー"),
  seoul: r("景福宫", "Gyeongbokgung", "景福宮"),
  singapore: r("滨海湾金沙", "Marina Bay Sands", "マリーナベイ・サンズ"),
  bangkok: r("郑王庙", "Wat Arun", "ワット・アルン"),
  kualalumpur: r("双子塔", "Petronas Towers", "ペトロナスツインタワー"),
  hanoi: r("镇国寺", "Tran Quoc Pagoda", "チャン・クオック寺"),
  manila: r("马尼拉大教堂", "Manila Cathedral", "マニラ大聖堂"),
  jakarta: r("国家纪念碑", "National Monument (Monas)", "国家記念塔（モナス）"),
  delhi: r("印度门", "India Gate", "インディア・ゲート"),
  mumbai: r("印度之门", "Gateway of India", "インド門"),
  kathmandu: r("博达哈大佛塔", "Boudhanath", "ボダナート"),
  dubai: r("哈利法塔", "Burj Khalifa", "ブルジュ・ハリファ"),
  riyadh: r("王国中心", "Kingdom Centre", "キングダム・センター"),
  istanbul: r("圣索菲亚大教堂", "Hagia Sophia", "アヤソフィア"),
  moscow: r("圣瓦西里大教堂", "Saint Basil's Cathedral", "聖ワシリイ大聖堂"),
  london: r("威斯敏斯特宫", "Palace of Westminster", "ウェストミンスター宮殿"),
  paris: r("埃菲尔铁塔", "Eiffel Tower", "エッフェル塔"),
  berlin: r("勃兰登堡门", "Brandenburg Gate", "ブランデンブルク門"),
  rome: r("罗马斗兽场", "Colosseum", "コロッセオ"),
  madrid: r("大都会大厦", "Metropolis Building", "メトロポリス・ビル"),
  newyork: r("帝国大厦", "Empire State Building", "エンパイア・ステート・ビル"),
  losangeles: r("洛杉矶天际线", "Los Angeles skyline", "ロサンゼルスのスカイライン"),
  sanfrancisco: r("金门大桥", "Golden Gate Bridge", "ゴールデンゲートブリッジ"),
  chicago: r("威利斯大厦", "Willis Tower", "ウィリスタワー"),
  toronto: r("加拿大国家电视塔", "CN Tower", "CNタワー"),
  vancouver: r("加拿大广场", "Canada Place", "カナダ・プレイス"),
  mexicocity: r("艺术宫", "Palacio de Bellas Artes", "ベジャス・アルテス宮殿"),
  saopaulo: r("奥克塔维奥·弗里亚斯大桥", "Octávio Frias de Oliveira Bridge", "オクタヴィオ・フリアス橋"),
  buenosaires: r("布宜诺斯艾利斯方尖碑", "Obelisk of Buenos Aires", "ブエノスアイレスのオベリスク"),
  cairo: r("开罗塔", "Cairo Tower", "カイロ・タワー"),
  nairobi: r("肯雅塔国际会议中心", "Kenyatta International Convention Centre", "ケニヤッタ国際会議場"),
  johannesburg: r("庞特城市公寓", "Ponte City", "ポンテ・シティ"),
  capetown: r("桌山", "Table Mountain", "テーブルマウンテン"),
  sydney: r("悉尼歌剧院", "Sydney Opera House", "シドニー・オペラハウス"),
  melbourne: r("弗林德斯街车站", "Flinders Street Station", "フリンダース・ストリート駅"),
  auckland: r("天空塔", "Sky Tower", "スカイタワー"),
};

/** 映射表覆盖的全部稳定地标 id。 */
export const LANDMARK_IDS: string[] = Object.keys(LANDMARK_NAMES);

/**
 * 按语言取地标显示名。**只能在渲染期调用**（语言切换后需重新取名）。
 * 缺条目或该语言为空时回退中文，开发环境警告一次；中文也缺时回退 id 本身。
 */
export function landmarkName(lang: Language, id: string): string {
  return textOf(lang, LANDMARK_NAMES[id], "cityLandmarks", id, id);
}
