import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

type LaunchSiteText = { name: Trio; country: Trio; operator: Trio; desc: Trio };

export const LAUNCH_SITE_TEXT = {
  "wenchang": {
    name: r("文昌航天发射场", "Wenchang Space Launch Site", "文昌宇宙発射場"),
    country: r("中国海南", "Hainan, China", "中国・海南"),
    operator: r("中国国家航天局", "China National Space Administration (CNSA)", "中国国家航天局（CNSA）"),
    desc: r("中国最南端的航天港，纬度低、运力大，长征五号/胖五的专属发射场，滨海装配、海运交付。", "China’s southernmost spaceport hosts Long March 5 launches. Its coastal location allows hardware to arrive by sea for assembly.", "中国最南端の発射場です。長征5号の打ち上げを担い、機材は海上輸送で搬入して沿岸部で組み立てます。"),
  },
  "jiuquan": {
    name: r("酒泉卫星发射中心", "Jiuquan Satellite Launch Center", "酒泉衛星発射センター"),
    country: r("中国内蒙古/甘肃", "Inner Mongolia / Gansu, China", "中国・内モンゴル／甘粛"),
    operator: r("中国国家航天局", "China National Space Administration (CNSA)", "中国国家航天局（CNSA）"),
    desc: r("中国创建最早的综合性发射场，神舟载人飞船的摇篮，“东方红一号”从这里升空。", "China’s earliest multipurpose launch site. It is home to crewed Shenzhou missions and launched Dong Fang Hong 1.", "中国初の総合発射場です。有人宇宙船「神舟」の拠点で、「東方紅1号」もここから打ち上げられました。"),
  },
  "xichang": {
    name: r("西昌卫星发射中心", "Xichang Satellite Launch Center", "西昌衛星発射センター"),
    country: r("中国四川", "Sichuan, China", "中国・四川"),
    operator: r("中国国家航天局", "China National Space Administration (CNSA)", "中国国家航天局（CNSA）"),
    desc: r("峡谷中的深空门户：嫦娥探月、北斗组网的主要工位，探月工程从这里出发。", "This launch site in a mountain valley has supported Chang’e lunar missions and deployment of the BeiDou constellation.", "山間の谷にある発射場で、嫦娥月探査計画や北斗衛星測位網の構築を支えてきました。"),
  },
  "taiyuan": {
    name: r("太原卫星发射中心", "Taiyuan Satellite Launch Center", "太原衛星発射センター"),
    country: r("中国山西", "Shanxi, China", "中国・山西"),
    operator: r("中国国家航天局", "China National Space Administration (CNSA)", "中国国家航天局（CNSA）"),
    desc: r("黄土高原上的太阳同步轨道专列，气象与资源卫星、长征六号/系列从这里入轨。", "The site on the Loess Plateau supports sun-synchronous orbits and launches weather and Earth observation satellites, including on Long March 6 vehicles.", "黄土高原にある太陽同期軌道向けの発射場です。長征6号などで気象衛星や地球観測衛星を打ち上げます。"),
  },
  "baikonur": {
    name: r("拜科努尔航天发射场", "Baikonur Cosmodrome", "バイコヌール宇宙基地"),
    country: r("哈萨克斯坦（俄租用）", "Kazakhstan (leased by Russia)", "カザフスタン（ロシアが租借）"),
    operator: r("俄罗斯国家航天集团", "Roscosmos", "ロスコスモス"),
    desc: r("世界第一座航天发射场：加加林从这里进入太空，联盟号载人任务至今仍在进行。", "The world’s first spaceport launched Yuri Gagarin and still hosts crewed Soyuz missions.", "世界初の宇宙発射場です。ユーリイ・ガガーリンがここから出発し、現在も有人ソユーズの打ち上げに使われています。"),
  },
  "plesetsk": {
    name: r("普列谢茨克航天发射场", "Plesetsk Cosmodrome", "プレセツク宇宙基地"),
    country: r("俄罗斯", "Russia", "ロシア"),
    operator: r("俄罗斯国家航天集团", "Roscosmos", "ロスコスモス"),
    desc: r("全球发射总量最大的军用航天港，俄罗斯的军事卫星几乎全部从这里升空。", "One of the busiest spaceports in history and a major site for Russian military satellite launches.", "打ち上げ実績が多く、ロシアの軍事衛星打ち上げの主要拠点です。"),
  },
  "vostochny": {
    name: r("东方航天发射场", "Vostochny Cosmodrome", "ボストチヌイ宇宙基地"),
    country: r("俄罗斯（远东）", "Russian Far East", "ロシア極東"),
    operator: r("俄罗斯国家航天集团", "Roscosmos", "ロスコスモス"),
    desc: r("俄罗斯新建的本土民用航天港，意在摆脱对拜科努尔租用场的依赖。", "Russia built this civilian spaceport on its own territory to reduce reliance on the leased Baikonur site.", "バイコヌール宇宙基地への依存を減らすためにロシア国内に建設された民間宇宙発射場です。"),
  },
  "ksc-39a": {
    name: r("肯尼迪航天中心 LC-39A", "Kennedy Space Center LC-39A", "ケネディ宇宙センター LC-39A"),
    country: r("美国佛罗里达", "Florida, United States", "米国・フロリダ州"),
    operator: r("美国国家航空航天局", "NASA", "NASA"),
    desc: r("阿波罗登月与航天飞机的历史工位，如今租给 SpaceX，载人龙飞船与星舰级任务在此升空。", "The historic Apollo and Space Shuttle pad is leased to SpaceX and supports crewed Dragon missions.", "アポロ計画とスペースシャトルの発射台でした。現在は SpaceX に貸与され、有人ドラゴンのミッションに使われています。"),
  },
  "ccslc-40": {
    name: r("卡纳维拉尔角 SLC-40", "Cape Canaveral SLC-40", "ケープカナベラル SLC-40"),
    country: r("美国佛罗里达", "Florida, United States", "米国・フロリダ州"),
    operator: r("SpaceX", "SpaceX", "SpaceX"),
    desc: r("猎鹰 9 号东海岸主力工位，星链组网与商业卫星发射最繁忙的发射台之一。", "A busy east-coast Falcon 9 pad for Starlink and commercial satellite launches.", "ファルコン9の米国東海岸の主要発射台です。スターリンク衛星や商用衛星の打ち上げに使われます。"),
  },
  "vandenberg": {
    name: r("范登堡太空军基地 SLC-4E", "Vandenberg SFB SLC-4E", "ヴァンデンバーグ宇宙軍基地 SLC-4E"),
    country: r("美国加利福尼亚", "California, United States", "米国・カリフォルニア州"),
    operator: r("SpaceX", "SpaceX", "SpaceX"),
    desc: r("西海岸极轨/太阳同步轨道门户，猎鹰 9 号在这里向南飞越太平洋入轨。", "A west-coast site for Falcon 9 missions to polar and sun-synchronous orbits.", "ファルコン9を極軌道や太陽同期軌道へ打ち上げる米国西海岸の拠点です。"),
  },
  "kourou": {
    name: r("圭亚那太空中心", "Guiana Space Centre", "ギアナ宇宙センター"),
    country: r("法属圭亚那", "French Guiana", "フランス領ギアナ"),
    operator: r("欧洲空间局 / CNES", "ESA / CNES", "欧州宇宙機関（ESA）／CNES"),
    desc: r("欧洲的赤道航天港：阿丽亚娜系列的主场，纬度最接近赤道的大型发射场。", "Europe’s spaceport near the equator is the main launch site for the Ariane family.", "赤道に近い欧州の宇宙発射場で、アリアンシリーズの主な打ち上げ拠点です。"),
  },
  "tanegashima": {
    name: r("种子岛宇宙中心", "Tanegashima Space Center", "種子島宇宙センター"),
    country: r("日本鹿儿岛", "Kagoshima, Japan", "日本・鹿児島県"),
    operator: r("日本宇宙航空研究开发机构", "Japan Aerospace Exploration Agency (JAXA)", "宇宙航空研究開発機構（JAXA）"),
    desc: r("日本最大的火箭发射场，吉信发射区曾用于 H-IIA，也用于 H3。小行星探测器隼鸟 2 号从这里发射。", "Japan’s largest rocket launch site. The Yoshinobu complex serves H-IIA and H3, and the Hayabusa2 asteroid mission launched from this center.", "日本最大のロケット発射場です。吉信射点では H-IIA や H3 を打ち上げ、探査機「はやぶさ2」もこのセンターから出発しました。"),
  },
  "mahia": {
    name: r("玛希亚 LC-1", "Rocket Lab Launch Complex 1", "Rocket Lab Launch Complex 1"),
    country: r("新西兰", "New Zealand", "ニュージーランド"),
    operator: r("Rocket Lab", "Rocket Lab", "Rocket Lab"),
    desc: r("全球首个私营轨道发射场，电子号小火箭高频次专车发射的主基地。", "The first privately operated orbital launch site is the main base for Rocket Lab’s Electron launches.", "民間運営の軌道打ち上げ拠点として開設され、Rocket Lab の Electron の主要発射場です。"),
  },
} satisfies Record<string, LaunchSiteText>;
