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
 */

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

export const RECOVERY_SITES: RecoverySite[] = [
  {
    id: "lz-12", name: "卡纳维拉尔角着陆区 LZ-1/LZ-2", nameEn: "Landing Zones 1 & 2 (LZ-1/LZ-2)",
    country: "美国佛罗里达", flag: "us", lat: 28.4858, lon: -80.5774, timeZone: "America/New_York",
    users: "SpaceX（原 LC-13，2015 年改建为着陆区）",
    missions: [
      "猎鹰 9 反推返回（RTLS）一级着陆：Crew-1 等载人任务与大批星链任务",
      "猎鹰重型两侧助推器 2018 年 2 月同步精确着陆（Thaicom-8、Arabsat-6A 等任务）",
    ],
    desc: "大西洋边的两块水泥着陆坪：猎鹰 9 号/重型完成入轨任务后飞回原发射场附近的垂直着陆区，是复用火箭“飞回去”模式的标志性现场。",
    bgFile: "Falcon 9 first stage at LZ-1(two).jpg",
    wikiEn: "Landing_Zones_1_and_2", wikiZh: "卡纳维拉尔角太空军基地",
  },
  {
    id: "starbase", name: "星际基地（博卡奇卡）", nameEn: "Starbase, Texas",
    country: "美国得克萨斯", flag: "us", lat: 25.9972, lon: -97.1554, timeZone: "America/Chicago",
    users: "SpaceX",
    missions: [
      "超重型助推器由发射塔“筷子”机械臂半空捕获回收（IFT-5 起多次成功）",
      "星舰/超重型组合体组合试飞（IFT 系列集成飞行试验）",
    ],
    desc: "得州最南端墨西哥湾畔的星舰基地：超重型助推器不落地面，由发射塔机械臂在半空“夹住”回收——迄今最大的复用飞行器回收方式。",
    bgFile: "Starship Booster Return on Final Approach (54063904149).jpg",
    wikiEn: "Starbase,_Texas", wikiZh: "星际基地",
  },
  {
    id: "slf", name: "航天飞机着陆设施 SLF", nameEn: "Shuttle Landing Facility (SLF)",
    country: "美国佛罗里达", flag: "us", lat: 28.6272, lon: -80.7214, timeZone: "America/New_York",
    users: "NASA（肯尼迪航天中心），现亦供 SpaceX、美国空军等使用",
    missions: [
      "航天飞机时代绝大多数 KSC 直接着陆（亚特兰蒂斯号 STS-135 于 2011 年在此谢幕）",
      "X-37B 空天飞机等自主返回着陆",
    ],
    desc: "肯尼迪航天中心 4.6 公里跑道——全球最长的单一跑道之一，航天飞机 30 年间从这里滑翔返回地面，如今仍是各类再入飞行器的着陆场。",
    bgFile: "STS-135 Space Shuttle Atlantis makes its final landing 10.jpg",
    wikiEn: "Shuttle_Landing_Facility", wikiZh: "肯尼迪航天中心",
  },
  {
    id: "cornranch", name: "一号发射场（西得州）", nameEn: "Corn Ranch (Launch Site One)",
    country: "美国得克萨斯", flag: "us", lat: 31.4186, lon: -104.7593, timeZone: "America/Denver",
    users: "蓝色起源",
    missions: [
      "新谢泼德亚轨道任务助推器垂直回收（NS 系列多次成功）",
      "载人舱降落伞着陆于附近的沙漠平地",
    ],
    desc: "范霍恩以西的沙漠航天港：新谢泼德火箭升空后助推器垂直落回发射场附近的着陆坪，载人舱则由降落伞送回沙漠——亚轨道旅游的完整闭环在这里完成。",
    wikiEn: "Corn_Ranch", wikiZh: "蓝色起源",
  },
  {
    id: "dongfeng", name: "东风着陆场", nameEn: "Dongfeng Landing Site",
    country: "中国内蒙古", flag: "cn", lat: 41.0400, lon: 101.5700, timeZone: "Asia/Shanghai",
    users: "中国载人航天工程（酒泉卫星发射中心搜索回收分队）",
    missions: [
      "神舟十二号起历次载人飞船返回（神舟十二/十三/十四/十五…）",
      "新一代载人飞船试验船返回（2020 年）",
    ],
    desc: "巴丹吉林沙漠东南缘的广阔戈壁：神舟一号至十一号曾落于四子王旗，自神舟十二号起载人返回任务东移至东风着陆场——搜救力量与发射场同区部署，响应更快。",
    bgFile: "Wüste Badai Jaran China.jpg",
    wikiZh: "东风着陆场",
  },
  {
    id: "siziwang", name: "四子王旗着陆场", nameEn: "Siziwang Banner Landing Site",
    country: "中国内蒙古", flag: "cn", lat: 41.6250, lon: 111.5450, timeZone: "Asia/Shanghai",
    users: "中国载人航天工程（原主用着陆场，现保留备用）",
    missions: [
      "神舟一号至十一号载人飞船返回（1999–2016）",
      "嫦娥五号月球样品返回舱着陆（2020 年 12 月）",
    ],
    desc: "阿木古郎草原——“阿木古郎”蒙语意为“平安”：神舟飞船前 11 次任务的经典着陆场，嫦娥五号带回的月球样品也降落在阿木古郎草原。",
    wikiEn: "Siziwang_Banner", wikiZh: "四子王旗着陆场",
  },
  {
    id: "zhezkazgan", name: "哈萨克草原回收区（杰兹卡兹甘）", nameEn: "Zhezkazgan Landing Area",
    country: "哈萨克斯坦", flag: "kz", lat: 47.8000, lon: 67.7833, timeZone: "Asia/Almaty",
    users: "Roscosmos / 哈萨克斯坦（俄方搜索回收部队越境作业）",
    missions: [
      "联盟号载人飞船历代草原着陆（远征队轮换返回）",
      "进步号货运飞船等无人器的受控离轨落区",
    ],
    desc: "哈萨克中部半干旱草原：联盟号半个多世纪的返回落区——返回舱以伞降+反冲火箭软着陆，地面搜索队与直升机随即赶赴现场开舱。",
    bgFile: "Expedition 42 Soyuz TMA-14M Landing (201503120102HQ).jpg",
    wikiEn: "Zhezkazgan", wikiZh: "杰兹卡兹甘",
  },
];
