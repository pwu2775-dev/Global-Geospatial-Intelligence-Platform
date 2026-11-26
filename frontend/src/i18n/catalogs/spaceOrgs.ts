import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

type SpaceOrgText = { name: Trio; country: Trio; hqName: Trio; operator: Trio; desc: Trio };

export const SPACE_ORG_TEXT = {
  "nasa": {
    name: r("美国国家航空航天局", "NASA", "米国航空宇宙局（NASA）"),
    country: r("美国", "United States", "米国"),
    hqName: r("华盛顿总部", "Washington headquarters", "ワシントン本部"),
    operator: r("美国联邦政府", "US federal government", "米国連邦政府"),
    desc: r("1958 年成立的美国民用航天机构：阿波罗登月、航天飞机、哈勃与韦布望远镜、阿尔忒弥斯重返月球计划的主持者，商业乘员项目则是它牵手 SpaceX 等私营力量的开端。", "The US civilian space agency was founded in 1958. Its programs include Apollo, the Space Shuttle, the Hubble and Webb telescopes, Artemis and Commercial Crew.", "1958 年設立の米国の民間宇宙機関です。アポロ、スペースシャトル、ハッブル・ウェッブ宇宙望遠鏡、アルテミス、商業乗員輸送を手がけてきました。"),
  },
  "jpl": {
    name: r("喷气推进实验室", "Jet Propulsion Laboratory (JPL)", "ジェット推進研究所（JPL）"),
    country: r("美国", "United States", "米国"),
    hqName: r("帕萨迪纳实验室", "Pasadena laboratory", "パサデナ研究所"),
    operator: r("加州理工 / NASA", "Caltech / NASA", "カリフォルニア工科大学／NASA"),
    desc: r("NASA 旗下深空探测主力实验室：旅行者号、火星车（毅力号/好奇号）、卡西尼土星探测与韦布望远镜管理均出自这里，被誉为“机器人探空圣地”。", "NASA’s deep-space laboratory is associated with Voyager, the Perseverance and Curiosity rovers, Cassini and the Webb telescope.", "NASA の深宇宙探査を担う研究所です。ボイジャー、火星探査車パーサヴィアランスとキュリオシティ、カッシーニ、ウェッブ宇宙望遠鏡に関わっています。"),
  },
  "spacex": {
    name: r("太空探索技术公司", "SpaceX", "SpaceX"),
    country: r("美国", "United States", "米国"),
    hqName: r("霍桑总部", "Hawthorne headquarters", "ホーソーン本部"),
    operator: r("SpaceX", "SpaceX", "SpaceX"),
    desc: r("2002 年马斯克创立的私营航天公司：猎鹰 9 号复用火箭把入轨成本压低一个量级，载人龙飞船承担 NASA 商业乘员任务，星舰则在得州博卡奇卡迭代试飞。", "Founded in 2002, SpaceX operates the reusable Falcon 9 and the Crew Dragon spacecraft for NASA’s Commercial Crew Program. It develops Starship at Boca Chica, Texas.", "2002 年設立。再使用型のファルコン9を運用し、NASA の商業乗員輸送ではクルードラゴンを使用します。テキサス州ボカチカでスターシップを開発しています。"),
  },
  "blueorigin": {
    name: r("蓝色起源", "Blue Origin", "Blue Origin"),
    country: r("美国", "United States", "米国"),
    hqName: r("肯特总部", "Kent headquarters", "ケント本部"),
    operator: r("Blue Origin", "Blue Origin", "Blue Origin"),
    desc: r("2000 年贝索斯创立：新谢泼德亚轨道飞行器执行太空旅游，新格伦重型火箭从佛罗里达 LC-36 首飞， BE-4 发动机同时供应自身与 ULA 的火神火箭。", "Founded in 2000, it operates the suborbital New Shepard and develops the New Glenn orbital launch vehicle. Its BE-4 engine powers New Glenn and ULA’s Vulcan.", "2000 年設立。弾道飛行用ニューシェパードを運用し、軌道打ち上げ用ニューグレンを開発しています。BE-4 エンジンはニューグレンと ULA のヴァルカンに使われます。"),
  },
  "ula": {
    name: r("联合发射联盟", "United Launch Alliance (ULA)", "United Launch Alliance（ULA）"),
    country: r("美国", "United States", "米国"),
    hqName: r("森特尼尔总部", "Centennial headquarters", "センテニアル本部"),
    operator: r("ULA", "ULA", "ULA"),
    desc: r("2006 年由波音与洛克希德马丁的火箭业务合并而成：宇宙神 5 与德尔塔 4 曾是美国国家安全载荷的独家承运商，新一代火神半人马火箭已接棒首飞。", "Boeing and Lockheed Martin combined their launch businesses in 2006. ULA operated Atlas V and Delta IV and introduced Vulcan Centaur as their successor.", "2006 年にボーイングとロッキード・マーティンの打ち上げ事業を統合して設立されました。アトラスVとデルタIVを運用し、後継のヴァルカン・セントールを導入しました。"),
  },
  "rocketlab": {
    name: r("火箭实验室", "Rocket Lab", "Rocket Lab"),
    country: r("美国/新西兰", "United States / New Zealand", "米国／ニュージーランド"),
    hqName: r("长滩总部", "Long Beach headquarters", "ロングビーチ本部"),
    operator: r("Rocket Lab", "Rocket Lab", "Rocket Lab"),
    desc: r("电子号小火箭开创了小卫星高频次专车发射市场，从新西兰玛希亚 LC-1 起飞；正在研发的中子号中型复用火箭瞄准星座部署。", "Rocket Lab’s Electron offers dedicated small-satellite launches from New Zealand’s Launch Complex 1. Its Neutron vehicle is being developed for missions including constellation deployment.", "エレクトロンはニュージーランドの Launch Complex 1 から小型衛星の専用打ち上げを行います。衛星コンステレーションの展開などに向け、ニュートロンを開発しています。"),
  },
  "cnsa": {
    name: r("中国国家航天局", "China National Space Administration (CNSA)", "中国国家航天局（CNSA）"),
    country: r("中国", "China", "中国"),
    hqName: r("北京总部", "Beijing headquarters", "北京本部"),
    operator: r("中国国家航天局", "China National Space Administration", "中国国家航天局"),
    desc: r("中国民用航天的政府主管部门：嫦娥探月（月背采样返回）、天问一号火星探测、中国空间站建造与载人登月规划均在其工程体系内推进。", "China’s government agency for civilian space activities. Its programs include the Chang’e lunar missions and Tianwen-1 Mars exploration.", "中国の民間宇宙活動を担当する政府機関です。嫦娥月探査や天問1号による火星探査などを手がけています。"),
  },
  "casc": {
    name: r("中国航天科技集团", "China Aerospace Science and Technology Corporation (CASC)", "中国航天科技集団（CASC）"),
    country: r("中国", "China", "中国"),
    hqName: r("北京总部", "Beijing headquarters", "北京本部"),
    operator: r("中国航天科技集团", "China Aerospace Science and Technology Corporation", "中国航天科技集団"),
    desc: r("长征系列运载火箭与中国空间器的研制主体：神舟载人飞船、北斗导航、风云气象卫星等绝大多数中国航天工程都由其各研究院承制并实施发射。", "A major developer of China’s Long March launch vehicles and spacecraft, including Shenzhou crewed spacecraft, BeiDou navigation satellites and Fengyun weather satellites.", "中国の長征ロケットや宇宙機の主要開発組織です。有人宇宙船「神舟」、北斗測位衛星、風雲気象衛星などを手がけます。"),
  },
  "landspace": {
    name: r("蓝箭航天", "LandSpace", "LandSpace"),
    country: r("中国", "China", "中国"),
    hqName: r("北京亦庄总部", "Beijing Yizhuang headquarters", "北京・亦荘本部"),
    operator: r("蓝箭航天空间科技股份有限公司", "LandSpace", "LandSpace"),
    desc: r("中国民营火箭头部企业：朱雀二号是全球首款成功入轨的液氧甲烷运载火箭（2023 年 7 月首飞成功），朱雀三号瞄准可复用甲烷火箭。", "LandSpace’s Zhuque-2 reached orbit in July 2023, a first for a methane and liquid-oxygen launch vehicle. Zhuque-3 is aimed at reusability.", "朱雀2号は 2023 年 7 月、メタンと液体酸素を使うロケットとして初めて軌道に到達しました。朱雀3号は再使用を目指しています。"),
  },
  "ispace-cn": {
    name: r("星际荣耀", "iSpace (China)", "iSpace（中国）"),
    country: r("中国", "China", "中国"),
    hqName: r("北京总部", "Beijing headquarters", "北京本部"),
    operator: r("北京星际荣耀空间科技股份有限公司", "iSpace", "iSpace"),
    desc: r("双曲线一号在 2019 年 7 月成为中国首款成功入轨的民营运载火箭；其可复用小型火箭与双曲线三号亦在研制中。", "Hyperbola-1 became the first privately developed Chinese launch vehicle to reach orbit in July 2019. The company also develops follow-on vehicles, including Hyperbola-3.", "双曲線1号は 2019 年 7 月、中国の民間企業が開発したロケットとして初めて軌道に到達しました。同社は双曲線3号などの後継機も開発しています。"),
  },
  "roscosmos": {
    name: r("俄罗斯国家航天集团", "Roscosmos", "ロスコスモス"),
    country: r("俄罗斯", "Russia", "ロシア"),
    hqName: r("莫斯科总部", "Moscow headquarters", "モスクワ本部"),
    operator: r("俄罗斯国家航天集团", "Roscosmos", "ロスコスモス"),
    desc: r("继承苏联航天遗产的国家集团：联盟号载人飞船维持国际空间站运输，科学号实验舱与月球探测器计划并行，东方发射场是其摆脱拜科努尔依赖的本土基地。", "Russia’s state space corporation inherited Soviet space programs. It operates Soyuz crew transport and runs space station and lunar programs. Vostochny provides a launch base inside Russia.", "ソ連の宇宙計画を継承したロシアの国営宇宙企業です。有人ソユーズによる輸送や宇宙ステーション、月探査の計画を進めています。国内にはボストチヌイ宇宙基地があります。"),
  },
  "esa": {
    name: r("欧洲空间局", "European Space Agency (ESA)", "欧州宇宙機関（ESA）"),
    country: r("欧盟多国", "Europe", "欧州"),
    hqName: r("巴黎总部", "Paris headquarters", "パリ本部"),
    operator: r("欧洲空间局", "European Space Agency", "欧州宇宙機関"),
    desc: r("22 个成员国组成的跨国航天机构：阿丽亚娜系列运载火箭由其与 CNES 在库鲁运营，罗塞塔彗星着陆、盖亚巡天与木星冰月探测（JUICE）为其标志性任务。", "Europe’s intergovernmental space agency works with CNES at Europe’s Spaceport in Kourou. Major missions include Rosetta, Gaia and JUICE.", "欧州の政府間宇宙機関です。クールーの欧州宇宙発射場で CNES と協力しています。主なミッションにロゼッタ、ガイア、JUICE があります。"),
  },
  "jaxa": {
    name: r("日本宇宙航空研究开发机构", "Japan Aerospace Exploration Agency (JAXA)", "宇宙航空研究開発機構（JAXA）"),
    country: r("日本", "Japan", "日本"),
    hqName: r("东京调布总部", "Chofu headquarters, Tokyo", "東京・調布本部"),
    operator: r("日本宇宙航空研究开发机构", "Japan Aerospace Exploration Agency", "宇宙航空研究開発機構"),
    desc: r("2003 年由三机构合并而成：隼鸟号小行星采样返回创世界纪录，H3 与 H-IIA 火箭在种子岛执行发射，与 NASA 深度参与国际空间站与阿尔忒弥斯载人登月。", "Formed in 2003, JAXA led the Hayabusa asteroid sample return, launches H3 from Tanegashima and partners with NASA on the ISS and Artemis.", "2003 年設立。「はやぶさ」による小惑星サンプルリターンや、種子島からの H3 打ち上げを手がけ、国際宇宙ステーションとアルテミス計画で NASA と協力しています。"),
  },
  "isro": {
    name: r("印度空间研究组织", "Indian Space Research Organisation (ISRO)", "インド宇宙研究機関（ISRO）"),
    country: r("印度", "India", "インド"),
    hqName: r("班加罗尔总部", "Bengaluru headquarters", "ベンガルール本部"),
    operator: r("印度空间研究组织", "Indian Space Research Organisation", "インド宇宙研究機関"),
    desc: r("以低成本著称的航天机构：月船三号在月球南极附近软着陆、太阳神-L1 日地探测与批量一箭多星发射为其亮点，LVM3 是其载人航天（加甘扬计划）的运载主力。", "India’s space agency led the Chandrayaan-3 lunar landing and the Aditya-L1 solar mission. Its LVM3 is the launcher for the Gaganyaan human spaceflight program.", "インドの宇宙機関です。チャンドラヤーン3号の月面着陸やアディティヤL1の太陽観測を実施しました。LVM3 は有人飛行計画ガガンヤーンに使われます。"),
  },
} satisfies Record<string, SpaceOrgText>;

export const SPACE_ORG_KINDS = {
    agency: r("政府机构", "Government agency", "政府機関"),
    research: r("科研院所", "Research institute", "研究機関"),
    private: r("私营企业", "Private company", "民間企業"),
    stateOwned: r("国企集团", "State-owned corporation", "国営企業"),
} satisfies Record<string, Trio>;
