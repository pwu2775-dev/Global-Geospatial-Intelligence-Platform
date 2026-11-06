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

export interface LaunchSite {
  id: string;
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

export const LAUNCH_SITES: LaunchSite[] = [
  {
    id: "wenchang", name: "文昌航天发射场", nameEn: "Wenchang Space Launch Site",
    country: "中国海南", flag: "cn", lat: 19.6146, lon: 110.9511, timeZone: "Asia/Shanghai",
    operator: "中国国家航天局", operatorEn: "CNSA", logoFile: "Insignia of CNSA.svg",
    wikiEn: "Wenchang_Space_Launch_Site", wikiZh: "文昌航天发射场",
    desc: "中国最南端的航天港，纬度低、运力大，长征五号/胖五的专属发射场，滨海装配、海运交付。",
    ll2Id: 8,
  },
  {
    id: "jiuquan", name: "酒泉卫星发射中心", nameEn: "Jiuquan Satellite Launch Center",
    country: "中国内蒙古/甘肃", flag: "cn", lat: 40.9606, lon: 100.2917, timeZone: "Asia/Shanghai",
    operator: "中国国家航天局", operatorEn: "CNSA", logoFile: "Insignia of CNSA.svg",
    wikiEn: "Jiuquan_Satellite_Launch_Center", wikiZh: "酒泉卫星发射中心",
    desc: "中国创建最早的综合性发射场，神舟载人飞船的摇篮，“东方红一号”从这里升空。",
    ll2Id: 17,
  },
  {
    id: "xichang", name: "西昌卫星发射中心", nameEn: "Xichang Satellite Launch Center",
    country: "中国四川", flag: "cn", lat: 28.2462, lon: 102.0269, timeZone: "Asia/Shanghai",
    operator: "中国国家航天局", operatorEn: "CNSA", logoFile: "Insignia of CNSA.svg",
    wikiEn: "Xichang_Satellite_Launch_Center", wikiZh: "西昌卫星发射中心",
    desc: "峡谷中的深空门户：嫦娥探月、北斗组网的主要工位，探月工程从这里出发。",
    ll2Id: 16,
  },
  {
    id: "taiyuan", name: "太原卫星发射中心", nameEn: "Taiyuan Satellite Launch Center",
    country: "中国山西", flag: "cn", lat: 38.8472, lon: 111.6083, timeZone: "Asia/Shanghai",
    operator: "中国国家航天局", operatorEn: "CNSA", logoFile: "Insignia of CNSA.svg",
    wikiEn: "Taiyuan_Satellite_Launch_Center", wikiZh: "太原卫星发射中心",
    desc: "黄土高原上的太阳同步轨道专列，气象与资源卫星、长征六号/系列从这里入轨。",
    ll2Id: 19,
  },
  {
    id: "baikonur", name: "拜科努尔航天发射场", nameEn: "Baikonur Cosmodrome",
    country: "哈萨克斯坦（俄租用）", flag: "kz", lat: 45.9650, lon: 63.3050, timeZone: "Asia/Qyzylorda",
    operator: "俄罗斯国家航天集团", operatorEn: "Roscosmos", logoFile: "Roscosmos logo en.svg",
    wikiEn: "Baikonur_Cosmodrome", wikiZh: "拜科努尔航天发射场",
    desc: "世界第一座航天发射场：加加林从这里进入太空，联盟号载人任务至今仍在进行。",
    ll2Id: 15,
  },
  {
    id: "plesetsk", name: "普列谢茨克航天发射场", nameEn: "Plesetsk Cosmodrome",
    country: "俄罗斯", flag: "ru", lat: 62.9256, lon: 40.5783, timeZone: "Europe/Moscow",
    operator: "俄罗斯国家航天集团", operatorEn: "Roscosmos", logoFile: "Roscosmos logo en.svg",
    wikiEn: "Plesetsk_Cosmodrome", wikiZh: "普列谢茨克航天发射场",
    desc: "全球发射总量最大的军用航天港，俄罗斯的军事卫星几乎全部从这里升空。",
    ll2Id: 6,
    bgFile: "Launch of the Angara-A5 from the Plesetsk cosmodrome (2025-06-19) 05.jpg",
  },
  {
    id: "vostochny", name: "东方航天发射场", nameEn: "Vostochny Cosmodrome",
    country: "俄罗斯（远东）", flag: "ru", lat: 51.8843, lon: 128.3381, timeZone: "Asia/Yakutsk",
    operator: "俄罗斯国家航天集团", operatorEn: "Roscosmos", logoFile: "Roscosmos logo en.svg",
    wikiEn: "Vostochny_Cosmodrome", wikiZh: "东方航天发射场",
    desc: "俄罗斯新建的本土民用航天港，意在摆脱对拜科努尔租用场的依赖。",
    ll2Id: 18,
  },
  {
    id: "ksc-39a", name: "肯尼迪航天中心 LC-39A", nameEn: "Kennedy Space Center LC-39A",
    country: "美国佛罗里达", flag: "us", lat: 28.6084, lon: -80.6043, timeZone: "America/New_York",
    operator: "美国国家航空航天局", operatorEn: "NASA", logoFile: "NASA logo.svg",
    wikiEn: "Kennedy_Space_Center_Launch_Complex_39A", wikiZh: "肯尼迪航天中心39号发射复合体",
    desc: "阿波罗登月与航天飞机的历史工位，如今租给 SpaceX，载人龙飞船与星舰级任务在此升空。",
    ll2Id: 27,
  },
  {
    id: "ccslc-40", name: "卡纳维拉尔角 SLC-40", nameEn: "Cape Canaveral SLC-40",
    country: "美国佛罗里达", flag: "us", lat: 28.5629, lon: -80.5772, timeZone: "America/New_York",
    operator: "SpaceX", operatorEn: "SpaceX", logoFile: "SpaceX-Logo.svg",
    wikiEn: "Cape_Canaveral_Space_Launch_Complex_40", wikiZh: "卡纳维拉尔角太空军基地",
    desc: "猎鹰 9 号东海岸主力工位，星链组网与商业卫星发射最繁忙的发射台之一。",
    ll2Id: 12,
  },
  {
    id: "vandenberg", name: "范登堡太空军基地 SLC-4E", nameEn: "Vandenberg SFB SLC-4E",
    country: "美国加利福尼亚", flag: "us", lat: 34.6322, lon: -120.6107, timeZone: "America/Los_Angeles",
    operator: "SpaceX", operatorEn: "SpaceX", logoFile: "SpaceX-Logo.svg",
    wikiEn: "Vandenberg_Space_Launch_Complex_4", wikiZh: "范登堡太空军基地",
    desc: "西海岸极轨/太阳同步轨道门户，猎鹰 9 号在这里向南飞越太平洋入轨。",
    ll2Id: 11,
  },
  {
    id: "kourou", name: "圭亚那太空中心", nameEn: "Guiana Space Centre",
    country: "法属圭亚那", flag: "gf", lat: 5.2389, lon: -52.7683, timeZone: "America/Cayenne",
    operator: "欧洲空间局 / CNES", operatorEn: "ESA / CNES", logoFile: "ESA logo.svg",
    wikiEn: "Guiana_Space_Centre", wikiZh: "圭亚那太空中心",
    desc: "欧洲的赤道航天港：阿丽亚娜系列的主场，纬度最接近赤道的大型发射场。",
    ll2Id: 13,
    bgFile: "Ariane 5ECA on its way to launch pad ELA-3.jpg",
  },
  {
    id: "tanegashima", name: "种子岛宇宙中心", nameEn: "Tanegashima Space Center",
    country: "日本鹿儿岛", flag: "jp", lat: 30.4009, lon: 130.9689, timeZone: "Asia/Tokyo",
    operator: "日本宇宙航空研究开发机构", operatorEn: "JAXA", logoFile: "Jaxa logo.svg",
    wikiEn: "Tanegashima_Space_Center", wikiZh: "种子岛宇宙中心",
    desc: "日本最大的发射场，H-IIA/H3 火箭的吉信工位，隼鸟号小行星探测器从这里出发。",
    ll2Id: 26,
    bgFile: "H-IIA F13 launching KAGUYA.jpg",
  },
  {
    id: "mahia", name: "玛希亚 LC-1", nameEn: "Rocket Lab Launch Complex 1",
    country: "新西兰", flag: "nz", lat: -39.2608, lon: 177.8653, timeZone: "Pacific/Auckland",
    operator: "Rocket Lab", operatorEn: "Rocket Lab", logoFile: "Rocket Lab logo.svg",
    wikiEn: "Rocket_Lab_Launch_Complex_1", wikiZh: "火箭实验室",
    desc: "全球首个私营轨道发射场，电子号小火箭高频次专车发射的主基地。",
    ll2Id: 10,
  },
];
