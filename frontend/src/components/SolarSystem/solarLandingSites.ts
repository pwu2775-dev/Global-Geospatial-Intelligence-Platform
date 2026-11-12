/**
 * 月球 / 火星表面的航天器着陆点、坠毁点与巡视器位置（东经为正，-180..180）。
 * 坐标取自各任务公布的着陆点 / LRO·MRO 影像确认值，精度约 0.01°–0.1°（几百米到几公里），
 * 仅用于地图定位，不是测绘成果；未公布精确位置的（如火星 3 号）标为「约」。
 */
export type SiteBody = "moon" | "mars";
/** crewed 载人 · lander 着陆器 · rover 巡视器 · sample 采样返回 · crash 坠毁/失联 · impact 撞击探测 */
export type SiteKind = "crewed" | "lander" | "rover" | "sample" | "crash" | "impact";

export interface LandingSite {
  id: string;
  body: SiteBody;
  name: string;
  zh: string;
  agency: string;
  year: number;
  lat: number;
  lon: number;
  kind: SiteKind;
  note: string;
  approximate?: boolean;
}

const m = (id: string, zh: string, name: string, agency: string, year: number, lat: number, lon: number, kind: SiteKind, note: string, approximate = false): LandingSite =>
  ({ id, body: "moon", name, zh, agency, year, lat, lon, kind, note, approximate });
const r = (id: string, zh: string, name: string, agency: string, year: number, lat: number, lon: number, kind: SiteKind, note: string, approximate = false): LandingSite =>
  ({ id, body: "mars", name, zh, agency, year, lat, lon, kind, note, approximate });

export const SITE_KIND_LABEL: Record<SiteKind, string> = {
  crewed: "载人登月", lander: "着陆器", rover: "巡视器", sample: "采样返回", crash: "坠毁 / 失联", impact: "撞击",
};
export const SITE_KIND_COLOR: Record<SiteKind, string> = {
  crewed: "#ffd166", lander: "#67e8f9", rover: "#7ee787", sample: "#c4b5fd", crash: "#ff7b72", impact: "#9aa4b2",
};

export const LANDING_SITES: LandingSite[] = [
  // ── 月球 ──
  m("a11", "静海基地（阿波罗 11 号）", "Tranquility Base · Apollo 11", "NASA", 1969, 0.674, 23.473, "crewed", "人类首次登月，7 月 20 日，静海西南部。"),
  m("a12", "阿波罗 12 号", "Apollo 12", "NASA", 1969, -3.012, -23.422, "crewed", "风暴洋，距「勘测者 3 号」约 180 米精确着陆。"),
  m("a14", "阿波罗 14 号", "Apollo 14", "NASA", 1971, -3.645, -17.471, "crewed", "弗拉·毛罗高地。"),
  m("a15", "阿波罗 15 号", "Apollo 15", "NASA", 1971, 26.132, 3.634, "crewed", "哈德利月溪畔、亚平宁山脚，首次使用月球车。"),
  m("a16", "阿波罗 16 号", "Apollo 16", "NASA", 1972, -8.973, 15.501, "crewed", "笛卡尔高地。"),
  m("a17", "阿波罗 17 号", "Apollo 17", "NASA", 1972, 20.191, 30.772, "crewed", "金牛-利特罗谷，最后一次载人登月。"),
  m("ce3", "嫦娥三号 · 玉兔号", "Chang'e 3 / Yutu", "CNSA", 2013, 44.121, -19.511, "rover", "虹湾以东、雨海北部；中国首次月面软着陆与巡视。"),
  m("ce4", "嫦娥四号 · 玉兔二号", "Chang'e 4 / Yutu-2", "CNSA", 2019, -45.456, 177.589, "rover", "南极-艾特肯盆地冯·卡门撞击坑；人类首次月球背面软着陆。"),
  m("ce5", "嫦娥五号", "Chang'e 5", "CNSA", 2020, 43.058, -51.916, "sample", "风暴洋吕姆克山北侧，带回 1731 克月壤。"),
  m("ce6", "嫦娥六号", "Chang'e 6", "CNSA", 2024, -41.639, -153.985, "sample", "阿波罗盆地，人类首次月球背面采样返回。"),
  m("ch3", "月船三号 · 智慧号", "Chandrayaan-3 Vikram / Pragyan", "ISRO", 2023, -69.373, 32.319, "rover", "南极高纬度（约 69°S），印度首次月面软着陆。"),
  m("slim", "SLIM", "SLIM", "JAXA", 2024, -13.316, 25.251, "lander", "神酒海边缘，日本首次月面着陆，精度约 55 米。"),
  m("im1", "奥德修斯（IM-1）", "Odysseus · IM-1", "Intuitive Machines", 2024, -80.130, 1.440, "lander", "马拉珀特 A 撞击坑附近，美国商业公司首次月面着陆。"),
  m("bg1", "蓝幽灵 1 号", "Blue Ghost Mission 1", "Firefly", 2025, 18.560, 61.810, "lander", "危海，美国商业着陆器。"),
  m("im2", "雅典娜（IM-2）", "Athena · IM-2", "Intuitive Machines", 2025, -84.800, 29.200, "lander", "近南极，着陆后倾倒。", true),
  m("l2", "月球 2 号", "Luna 2", "苏联", 1959, 29.100, 0.000, "impact", "首个到达月面的人造物体（硬着陆）。", true),
  m("l9", "月球 9 号", "Luna 9", "苏联", 1966, 7.080, -64.370, "lander", "风暴洋，首次月面软着陆。"),
  m("s1", "勘测者 1 号", "Surveyor 1", "NASA", 1966, -2.450, -43.340, "lander", "风暴洋。"),
  m("l13", "月球 13 号", "Luna 13", "苏联", 1966, 18.870, -62.050, "lander", "风暴洋。"),
  m("s3", "勘测者 3 号", "Surveyor 3", "NASA", 1967, -3.020, -23.420, "lander", "阿波罗 12 号宇航员曾取回其部件。"),
  m("s5", "勘测者 5 号", "Surveyor 5", "NASA", 1967, 1.460, 23.200, "lander", "静海。"),
  m("s6", "勘测者 6 号", "Surveyor 6", "NASA", 1967, 0.470, -1.370, "lander", "中央湾；首次从月面起飞「跳跃」。"),
  m("s7", "勘测者 7 号", "Surveyor 7", "NASA", 1968, -40.880, -11.470, "lander", "第谷坑北缘。"),
  m("l16", "月球 16 号", "Luna 16", "苏联", 1970, -0.680, 56.300, "sample", "丰富海，首次无人采样返回。"),
  m("l17", "月球 17 号 · 月球车 1 号", "Luna 17 / Lunokhod 1", "苏联", 1970, 38.280, -35.000, "rover", "雨海，首个月面遥控巡视器。"),
  m("l20", "月球 20 号", "Luna 20", "苏联", 1972, 3.570, 56.550, "sample", "阿波罗尼奥斯高地，采样返回。"),
  m("l21", "月球 21 号 · 月球车 2 号", "Luna 21 / Lunokhod 2", "苏联", 1973, 25.850, 30.450, "rover", "勒莫尼耶坑，累计行驶约 39 公里。"),
  m("l24", "月球 24 号", "Luna 24", "苏联", 1976, 12.750, 62.200, "sample", "危海，最后一次苏联月球采样返回。"),
  m("ch2", "月船二号 · 维克拉姆", "Chandrayaan-2 Vikram", "ISRO", 2019, -70.880, 22.780, "crash", "着陆最后阶段失联。"),
  m("bsh", "创世纪号", "Beresheet", "SpaceIL", 2019, 32.600, 19.350, "crash", "澄海，以色列私营着陆器，硬着陆。"),
  m("hk1", "白兔-R M1", "Hakuto-R M1", "ispace", 2023, 47.570, 44.000, "crash", "冷海，着陆失败。", true),
  m("l25", "月球 25 号", "Luna 25", "俄罗斯", 2023, -57.865, 61.360, "crash", "波古斯拉夫斯基坑附近，撞击坠毁。"),
  m("r7", "徘徊者 7 号", "Ranger 7", "NASA", 1964, -10.630, -20.580, "impact", "云海，传回首批近距离月面照片。"),
  m("r8", "徘徊者 8 号", "Ranger 8", "NASA", 1965, 2.640, 24.650, "impact", "静海。"),
  m("r9", "徘徊者 9 号", "Ranger 9", "NASA", 1965, -12.830, -2.360, "impact", "阿方索坑。"),
  // ── 火星 ──
  r("vk1", "海盗 1 号", "Viking 1", "NASA", 1976, 22.697, -48.222, "lander", "克律塞平原，首个成功运行的火星着陆器。"),
  r("vk2", "海盗 2 号", "Viking 2", "NASA", 1976, 47.967, 134.260, "lander", "乌托邦平原。"),
  r("m3", "火星 3 号", "Mars 3", "苏联", 1971, -45.000, -158.000, "crash", "首次火星软着陆，仅工作约 14.5 秒；位置为约值。", true),
  r("pf", "火星探路者 · 旅居者号", "Mars Pathfinder / Sojourner", "NASA", 1997, 19.130, -33.220, "rover", "阿瑞斯谷出口，首个火星巡视器。"),
  r("mpl", "火星极地着陆者", "Mars Polar Lander", "NASA", 1999, -76.000, -165.000, "crash", "南极层状地，着陆阶段失联；位置为估计值。", true),
  r("bg2", "小猎犬 2 号", "Beagle 2", "ESA", 2003, 11.530, 90.430, "lander", "伊西迪斯平原，2015 年由 MRO 影像确认其已展开。"),
  r("spirit", "勇气号", "Spirit", "NASA", 2004, -14.570, 175.473, "rover", "古谢夫坑。"),
  r("opp", "机遇号", "Opportunity", "NASA", 2004, -1.947, -5.527, "rover", "子午线高原，累计行驶约 45 公里。"),
  r("phx", "凤凰号", "Phoenix", "NASA", 2008, 68.219, -125.749, "lander", "北极平原，首次挖到水冰。"),
  r("msl", "好奇号", "Curiosity", "NASA", 2012, -4.590, 137.442, "rover", "盖尔坑，夏普山脚。"),
  r("sch", "斯基亚帕雷利", "Schiaparelli EDM", "ESA", 2016, -2.050, -6.210, "crash", "子午线高原，着陆阶段失败。"),
  r("ins", "洞察号", "InSight", "NASA", 2018, 4.502, 135.623, "lander", "埃律西昂平原，首个火星地震仪。"),
  r("per", "毅力号 · 机智号", "Perseverance / Ingenuity", "NASA", 2021, 18.445, 77.451, "rover", "杰泽罗坑三角洲；携带首架火星直升机。"),
  r("zhu", "天问一号 · 祝融号", "Tianwen-1 / Zhurong", "CNSA", 2021, 25.066, 109.926, "rover", "乌托邦平原南部；中国首次火星着陆。"),
];

export const sitesOf = (body: SiteBody) => LANDING_SITES.filter(s => s.body === body);
