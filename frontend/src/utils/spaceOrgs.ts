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

export interface SpaceOrg {
  id: string;
  name: string;
  nameEn: string;
  country: string;
  /** 本地国旗码 */
  flag: string;
  /** 机构类型 */
  kind: "政府机构" | "科研院所" | "私营企业" | "国企集团";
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

export const SPACE_ORGS: SpaceOrg[] = [
  {
    id: "nasa", name: "美国国家航空航天局", nameEn: "NASA",
    country: "美国", flag: "us", kind: "政府机构",
    hqName: "华盛顿总部", hqLat: 38.8776, hqLon: -77.0189,
    operator: "美国联邦政府", operatorEn: "NASA", logoFile: "NASA logo.svg",
    bgFile: "Artemis I Launch (NHQ202211160017).jpg",
    wikiEn: "NASA", wikiZh: "美国国家航空航天局",
    desc: "1958 年成立的美国民用航天机构：阿波罗登月、航天飞机、哈勃与韦布望远镜、阿尔忒弥斯重返月球计划的主持者，商业乘员项目则是它牵手 SpaceX 等私营力量的开端。",
    providers: ["NASA"], siteIds: ["ksc-39a"],
  },
  {
    id: "jpl", name: "喷气推进实验室", nameEn: "Jet Propulsion Laboratory (JPL)",
    country: "美国", flag: "us", kind: "科研院所",
    hqName: "帕萨迪纳实验室", hqLat: 34.2013, hqLon: -118.1717,
    operator: "加州理工 / NASA", operatorEn: "JPL", logoFile: "Jet Propulsion Laboratory logo.svg",
    bgFile: "Perseverance Landing Skycrane.jpg",
    wikiEn: "Jet_Propulsion_Laboratory", wikiZh: "喷气推进实验室",
    desc: "NASA 旗下深空探测主力实验室：旅行者号、火星车（毅力号/好奇号）、卡西尼土星探测与韦布望远镜管理均出自这里，被誉为“机器人探空圣地”。",
    providers: [], siteIds: [],
  },
  {
    id: "spacex", name: "太空探索技术公司", nameEn: "SpaceX",
    country: "美国", flag: "us", kind: "私营企业",
    hqName: "霍桑总部", hqLat: 33.9207, hqLon: -118.3280,
    operator: "SpaceX", operatorEn: "SpaceX", logoFile: "SpaceX-Logo.svg",
    bgFile: "Falcon 9 Starlink 6-38 Launch (8215018).jpg",
    wikiEn: "SpaceX", wikiZh: "太空探索技术公司",
    desc: "2002 年马斯克创立的私营航天公司：猎鹰 9 号复用火箭把入轨成本压低一个量级，载人龙飞船承担 NASA 商业乘员任务，星舰则在得州博卡奇卡迭代试飞。",
    providers: ["SpaceX"], siteIds: ["ccslc-40", "vandenberg", "ksc-39a"],
  },
  {
    id: "blueorigin", name: "蓝色起源", nameEn: "Blue Origin",
    country: "美国", flag: "us", kind: "私营企业",
    hqName: "肯特总部", hqLat: 47.3115, hqLon: -122.2225,
    operator: "Blue Origin", operatorEn: "Blue Origin", logoFile: "Blue Origin updated logo 2015.svg",
    bgFile: "New Shepard spacecraft.jpg",
    wikiEn: "Blue_Origin", wikiZh: "蓝色起源",
    desc: "2000 年贝索斯创立：新谢泼德亚轨道飞行器执行太空旅游，新格伦重型火箭从佛罗里达 LC-36 首飞， BE-4 发动机同时供应自身与 ULA 的火神火箭。",
    providers: ["Blue Origin"], siteIds: [],
  },
  {
    id: "ula", name: "联合发射联盟", nameEn: "United Launch Alliance (ULA)",
    country: "美国", flag: "us", kind: "私营企业",
    hqName: "森特尼尔总部", hqLat: 39.5807, hqLon: -104.8772,
    operator: "ULA", operatorEn: "ULA",
    bgFile: "Atlas V (401) ignition on Launch Pad 41.jpg",
    wikiEn: "United_Launch_Alliance", wikiZh: "联合发射联盟",
    desc: "2006 年由波音与洛克希德马丁的火箭业务合并而成：宇宙神 5 与德尔塔 4 曾是美国国家安全载荷的独家承运商，新一代火神半人马火箭已接棒首飞。",
    providers: ["United Launch Alliance"], siteIds: [],
  },
  {
    id: "rocketlab", name: "火箭实验室", nameEn: "Rocket Lab",
    country: "美国/新西兰", flag: "nz", kind: "私营企业",
    hqName: "长滩总部", hqLat: 33.7701, hqLon: -118.1937,
    operator: "Rocket Lab", operatorEn: "Rocket Lab", logoFile: "Rocket Lab logo.svg",
    bgFile: "Rocket Lab PREFIRE and Ice Launch (KSC-20240605-PH-RKL01 0003).jpg",
    wikiEn: "Rocket_Lab", wikiZh: "火箭实验室",
    desc: "电子号小火箭开创了小卫星高频次专车发射市场，从新西兰玛希亚 LC-1 起飞；正在研发的中子号中型复用火箭瞄准星座部署。",
    providers: ["Rocket Lab"], siteIds: ["mahia"],
  },
  {
    id: "cnsa", name: "中国国家航天局", nameEn: "CNSA",
    country: "中国", flag: "cn", kind: "政府机构",
    hqName: "北京总部", hqLat: 39.9075, hqLon: 116.3976,
    operator: "中国国家航天局", operatorEn: "CNSA", logoFile: "Insignia of CNSA.svg",
    bgFile: "Launch of Shenzhou 13.jpg",
    wikiEn: "China_National_Space_Administration", wikiZh: "中国国家航天局",
    desc: "中国民用航天的政府主管部门：嫦娥探月（月背采样返回）、天问一号火星探测、中国空间站建造与载人登月规划均在其工程体系内推进。",
    providers: ["CNSA", "China National Space Administration"], siteIds: ["wenchang", "jiuquan", "xichang", "taiyuan"],
  },
  {
    id: "casc", name: "中国航天科技集团", nameEn: "CASC",
    country: "中国", flag: "cn", kind: "国企集团",
    hqName: "北京总部", hqLat: 39.9490, hqLon: 116.3100,
    operator: "中国航天科技集团", operatorEn: "CASC",
    bgFile: "Shenzhou 22 CZ-2F Y22 launch 09.png",
    wikiEn: "China_Aerospace_Science_and_Technology_Corporation", wikiZh: "中国航天科技集团",
    desc: "长征系列运载火箭与中国空间器的研制主体：神舟载人飞船、北斗导航、风云气象卫星等绝大多数中国航天工程都由其各研究院承制并实施发射。",
    providers: ["China Aerospace Science and Technology Corporation", "CASC", "China Academy of Launch Vehicle Technology"],
    siteIds: ["wenchang", "jiuquan", "xichang", "taiyuan"],
  },
  {
    id: "landspace", name: "蓝箭航天", nameEn: "LandSpace",
    country: "中国", flag: "cn", kind: "私营企业",
    hqName: "北京亦庄总部", hqLat: 39.7827, hqLon: 116.5061,
    operator: "蓝箭航天空间科技股份有限公司", operatorEn: "LandSpace",
    bgFile: "世界首个成功入轨发射的液氧甲烷火箭升空 蓝箭航天CEO：中国民营航天站到世界第一梯队1.png",
    wikiEn: "LandSpace", wikiZh: "蓝箭航天",
    desc: "中国民营火箭头部企业：朱雀二号是全球首款成功入轨的液氧甲烷运载火箭（2023 年 7 月首飞成功），朱雀三号瞄准可复用甲烷火箭。",
    providers: ["LandSpace"], siteIds: ["jiuquan"],
  },
  {
    id: "ispace-cn", name: "星际荣耀", nameEn: "iSpace (China)",
    country: "中国", flag: "cn", kind: "私营企业",
    hqName: "北京总部", hqLat: 39.8650, hqLon: 116.2870,
    operator: "北京星际荣耀空间科技股份有限公司", operatorEn: "iSpace",
    wikiEn: "iSpace_(Chinese_company)", wikiZh: "星际荣耀",
    desc: "双曲线一号在 2019 年 7 月成为中国首款成功入轨的民营运载火箭；其可复用小型火箭与双曲线三号亦在研制中。",
    providers: ["iSpace"], siteIds: ["jiuquan"],
  },
  {
    id: "roscosmos", name: "俄罗斯国家航天集团", nameEn: "Roscosmos",
    country: "俄罗斯", flag: "ru", kind: "国企集团",
    hqName: "莫斯科总部", hqLat: 55.7996, hqLon: 37.6254,
    operator: "俄罗斯国家航天集团", operatorEn: "Roscosmos", logoFile: "Roscosmos logo en.svg",
    bgFile: "Soyuz TMA-09M spacecraft at the Baikonur Cosmodrome launch pad (4).jpg",
    wikiEn: "Roscosmos", wikiZh: "俄罗斯国家航天集团",
    desc: "继承苏联航天遗产的国家集团：联盟号载人飞船维持国际空间站运输，科学号实验舱与月球探测器计划并行，东方发射场是其摆脱拜科努尔依赖的本土基地。",
    providers: ["Roscosmos"], siteIds: ["baikonur", "plesetsk", "vostochny"],
  },
  {
    id: "esa", name: "欧洲空间局", nameEn: "European Space Agency (ESA)",
    country: "欧盟多国", flag: "eu", kind: "政府机构",
    hqName: "巴黎总部", hqLat: 48.8346, hqLon: 2.3680,
    operator: "欧洲空间局", operatorEn: "ESA", logoFile: "ESA logo.svg",
    bgFile: "Ariane 5 with James Webb Space Telescope Prelaunch (NHQ202112230018).jpg",
    wikiEn: "European_Space_Agency", wikiZh: "欧洲空间局",
    desc: "22 个成员国组成的跨国航天机构：阿丽亚娜系列运载火箭由其与 CNES 在库鲁运营，罗塞塔彗星着陆、盖亚巡天与木星冰月探测（JUICE）为其标志性任务。",
    providers: ["ESA", "Arianespace", "European Space Agency", "CNES"], siteIds: ["kourou"],
  },
  {
    id: "jaxa", name: "日本宇宙航空研究开发机构", nameEn: "JAXA",
    country: "日本", flag: "jp", kind: "政府机构",
    hqName: "东京调布总部", hqLat: 35.6514, hqLon: 139.5451,
    operator: "日本宇宙航空研究开发机构", operatorEn: "JAXA", logoFile: "Jaxa logo.svg",
    bgFile: "U S , Japan launch the QZSS-HP in first bilateral national security space cooperation effort (8853513).jpg",
    wikiEn: "JAXA", wikiZh: "日本宇宙航空研究开发机构",
    desc: "2003 年由三机构合并而成：隼鸟号小行星采样返回创世界纪录，H3 与 H-IIA 火箭在种子岛执行发射，与 NASA 深度参与国际空间站与阿尔忒弥斯载人登月。",
    providers: ["JAXA", "Mitsubishi Heavy Industries", "Mitsubishi Electric"], siteIds: ["tanegashima"],
  },
  {
    id: "isro", name: "印度空间研究组织", nameEn: "ISRO",
    country: "印度", flag: "in", kind: "政府机构",
    hqName: "班加罗尔总部", hqLat: 12.9719, hqLon: 77.5885,
    operator: "印度空间研究组织", operatorEn: "ISRO", logoFile: "Indian Space Research Organisation Logo.svg",
    bgFile: "LVM3 M4, Chandrayaan-3 - Launch vehicle lifting off from the Second Launch Pad (SLP) of SDSC-SHAR, Sriharikota (edit).jpg",
    wikiEn: "Indian_Space_Research_Organisation", wikiZh: "印度空间研究组织",
    desc: "以低成本著称的航天机构：月船三号在月球南极附近软着陆、太阳神-L1 日地探测与批量一箭多星发射为其亮点，LVM3 是其载人航天（加甘扬计划）的运载主力。",
    providers: ["ISRO", "Indian Space Research Organisation"], siteIds: [],
  },
];
