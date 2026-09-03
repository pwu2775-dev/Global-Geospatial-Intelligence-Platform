"""Curated OSINT facility datasets (public/OSM-level data) for GGIP layers."""

# ── 风力发电场（name, {country,mw}, [lon,lat]）────────────────────────────────
WIND = [
    ("甘肃酒泉风电基地", {"country": "China", "mw": 20000}, [97.5, 40.2]),
    ("哈密风电", {"country": "China", "mw": 13000}, [93.5, 42.8]),
    ("瓜州风电", {"country": "China", "mw": 7000}, [95.8, 40.5]),
    ("Alta Wind Energy Center", {"country": "USA", "mw": 1548}, [-118.32, 35.05]),
    ("Roscoe Wind Farm", {"country": "USA", "mw": 782}, [-100.53, 32.45]),
    ("Horse Hollow", {"country": "USA", "mw": 736}, [-100.0, 32.3]),
    ("Hornsea (海上)", {"country": "UK", "mw": 1218}, [1.79, 53.88]),
    ("Dogger Bank (海上)", {"country": "UK", "mw": 3600}, [1.9, 54.8]),
    ("London Array (海上)", {"country": "UK", "mw": 630}, [1.5, 51.63]),
    ("内蒙古风电基地", {"country": "China", "mw": 6000}, [110.0, 41.0]),
    ("Muppandal", {"country": "India", "mw": 1500}, [77.55, 8.26]),
    ("玉门风电", {"country": "China", "mw": 2000}, [97.7, 40.3]),
    ("Markbygden", {"country": "Sweden", "mw": 4000}, [20.0, 65.3]),
    ("Fantanele-Cogealac", {"country": "Romania", "mw": 600}, [28.6, 44.6]),
    ("Borssele (海上)", {"country": "Netherlands", "mw": 1500}, [3.0, 51.7]),
    ("Walney Extension (海上)", {"country": "UK", "mw": 659}, [-3.5, 54.0]),
    ("Gemini (海上)", {"country": "Netherlands", "mw": 600}, [5.96, 54.04]),
    ("MacIntyre", {"country": "Australia", "mw": 1026}, [151.2, -28.4]),
]

# ── 太阳能电站 ────────────────────────────────────────────────────────────────
SOLAR = [
    ("腾格里沙漠光伏基地", {"country": "China", "mw": 16000}, [104.0, 37.5]),
    ("Bhadla Solar Park", {"country": "India", "mw": 2245}, [71.91, 27.54]),
    ("Pavagada Solar Park", {"country": "India", "mw": 2050}, [77.27, 14.1]),
    ("青海塔拉滩光伏", {"country": "China", "mw": 2200}, [100.5, 36.2]),
    ("格尔木光伏", {"country": "China", "mw": 2800}, [94.9, 36.4]),
    ("Benban Solar Park", {"country": "Egypt", "mw": 1650}, [32.74, 24.46]),
    ("Noor Abu Dhabi", {"country": "UAE", "mw": 1177}, [54.5, 24.3]),
    ("Mohammed bin Rashid", {"country": "UAE", "mw": 1013}, [55.34, 24.74]),
    ("Kurnool Ultra Mega", {"country": "India", "mw": 1000}, [78.28, 15.68]),
    ("Solar Star (USA)", {"country": "USA", "mw": 579}, [-118.4, 34.83]),
    ("Topaz Solar Farm", {"country": "USA", "mw": 550}, [-120.06, 35.38]),
    ("Villanueva", {"country": "Mexico", "mw": 828}, [-101.6, 25.5]),
    ("Nunez de Balboa", {"country": "Spain", "mw": 500}, [-6.0, 38.6]),
    ("Cestas", {"country": "France", "mw": 300}, [-0.78, 44.74]),
    ("Quaid-e-Azam", {"country": "Pakistan", "mw": 1000}, [71.18, 29.35]),
]

# ── 火力发电站 ────────────────────────────────────────────────────────────────
THERMAL = [
    ("托克托电厂", {"country": "China", "type": "燃煤", "mw": 6720}, [111.2, 40.3]),
    ("台中电厂", {"country": "Taiwan", "type": "燃煤", "mw": 5500}, [120.49, 24.21]),
    ("Belchatow", {"country": "Poland", "type": "褐煤", "mw": 5102}, [19.33, 51.27]),
    ("Surgut-2", {"country": "Russia", "type": "燃气", "mw": 5597}, [73.5, 61.3]),
    ("富津 LNG", {"country": "Japan", "type": "燃气", "mw": 5040}, [139.79, 35.31]),
    ("鹿岛电厂", {"country": "Japan", "type": "燃煤/油", "mw": 5644}, [140.7, 35.9]),
    ("Janschwalde", {"country": "Germany", "type": "褐煤", "mw": 3000}, [14.46, 51.83]),
    ("Niederaussem", {"country": "Germany", "type": "褐煤", "mw": 3864}, [6.67, 50.99]),
    ("Mundra", {"country": "India", "type": "燃煤", "mw": 4620}, [69.55, 22.82]),
    ("Vindhyachal", {"country": "India", "type": "燃煤", "mw": 4760}, [82.67, 24.1]),
    ("麦寮电厂", {"country": "Taiwan", "type": "燃煤", "mw": 4200}, [120.2, 23.8]),
    ("Scherer (USA)", {"country": "USA", "type": "燃煤", "mw": 3520}, [-83.8, 33.06]),
    ("Ras Laffan", {"country": "Qatar", "type": "燃气", "mw": 2730}, [51.5, 25.9]),
    ("Jebel Ali", {"country": "UAE", "type": "燃气", "mw": 9547}, [55.06, 25.0]),
]

# ── 极地科考站 ────────────────────────────────────────────────────────────────
POLAR = [
    ("McMurdo 站", {"country": "USA", "region": "南极"}, [166.67, -77.85]),
    ("Amundsen-Scott 南极点站", {"country": "USA", "region": "南极"}, [0.0, -89.99]),
    ("Vostok 站", {"country": "Russia", "region": "南极"}, [106.8, -78.46]),
    ("Concordia 站", {"country": "France/Italy", "region": "南极"}, [123.33, -75.1]),
    ("中山站", {"country": "China", "region": "南极"}, [76.37, -69.37]),
    ("昆仑站", {"country": "China", "region": "南极"}, [77.12, -80.42]),
    ("长城站", {"country": "China", "region": "南极"}, [-58.96, -62.22]),
    ("泰山站", {"country": "China", "region": "南极"}, [76.98, -73.86]),
    ("秦岭站", {"country": "China", "region": "南极"}, [163.78, -74.92]),
    ("昭和站", {"country": "Japan", "region": "南极"}, [39.59, -69.0]),
    ("Halley VI", {"country": "UK", "region": "南极"}, [-26.65, -75.58]),
    ("Rothera", {"country": "UK", "region": "南极"}, [-68.13, -67.57]),
    ("Troll 站", {"country": "Norway", "region": "南极"}, [2.53, -72.0]),
    ("Neumayer III", {"country": "Germany", "region": "南极"}, [-8.27, -70.67]),
    ("Mirny 站", {"country": "Russia", "region": "南极"}, [93.0, -66.55]),
    ("黄河站(北极)", {"country": "China", "region": "北极"}, [11.93, 78.92]),
    ("Ny-Alesund(北极)", {"country": "Norway", "region": "北极"}, [11.93, 78.92]),
    ("Alert 站(北极)", {"country": "Canada", "region": "北极"}, [-62.34, 82.5]),
]

# ── 射电望远镜 / 天线阵 / 深空网 ──────────────────────────────────────────────
RADIO = [
    ("FAST 500米口径", {"country": "China", "type": "单口径"}, [106.86, 25.65]),
    ("Green Bank GBT", {"country": "USA", "type": "单口径"}, [-79.84, 38.43]),
    ("Effelsberg 100m", {"country": "Germany", "type": "单口径"}, [6.88, 50.52]),
    ("Arecibo (已坍塌)", {"country": "USA", "type": "单口径"}, [-66.75, 18.34]),
    ("VLA 甚大阵", {"country": "USA", "type": "干涉阵"}, [-107.62, 34.08]),
    ("ALMA 阵", {"country": "Chile", "type": "毫米波阵"}, [-67.75, -23.02]),
    ("MeerKAT", {"country": "South Africa", "type": "SKA 前身"}, [21.44, -30.71]),
    ("SKA-Low (建设中)", {"country": "Australia", "type": "低频阵"}, [116.63, -26.7]),
    ("ASKAP", {"country": "Australia", "type": "干涉阵"}, [116.63, -26.69]),
    ("LOFAR 核心", {"country": "Netherlands", "type": "低频阵"}, [6.87, 52.91]),
    ("天马 65m", {"country": "China", "type": "单口径"}, [121.14, 30.9]),
    ("奇台 110m(建设中)", {"country": "China", "type": "单口径"}, [89.7, 43.5]),
    ("DSN Goldstone", {"country": "USA", "type": "深空网 DSN"}, [-116.89, 35.43]),
    ("DSN Madrid", {"country": "Spain", "type": "深空网 DSN"}, [-4.25, 40.43]),
    ("DSN Canberra", {"country": "Australia", "type": "深空网 DSN"}, [148.98, -35.4]),
    ("佳木斯 66m 深空站", {"country": "China", "type": "深空网"}, [130.77, 46.5]),
    ("喀什 35m 深空站", {"country": "China", "type": "深空网"}, [76.7, 38.4]),
    ("乌鲁木齐南山 26m", {"country": "China", "type": "单口径"}, [87.18, 43.47]),
]

# ── 光学天文台 ────────────────────────────────────────────────────────────────
OBSERVATORY = [
    ("Mauna Kea 天文台群", {"country": "USA", "alt": "4207m"}, [-155.47, 19.82]),
    ("Keck 望远镜", {"country": "USA", "alt": "4145m"}, [-155.48, 19.83]),
    ("Subaru 望远镜", {"country": "Japan", "alt": "4139m"}, [-155.48, 19.825]),
    ("VLT/Paranal", {"country": "Chile", "alt": "2635m"}, [-70.4, -24.63]),
    ("ELT (建设中)", {"country": "Chile", "alt": "3046m"}, [-70.19, -24.59]),
    ("Gran Telescopio Canarias", {"country": "Spain", "alt": "2267m"}, [-17.89, 28.76]),
    ("Cerro Tololo", {"country": "Chile", "alt": "2200m"}, [-70.81, -30.17]),
    ("Las Campanas", {"country": "Chile", "alt": "2380m"}, [-70.7, -29.0]),
    ("Kitt Peak", {"country": "USA", "alt": "2096m"}, [-111.6, 31.96]),
    ("Palomar", {"country": "USA", "alt": "1712m"}, [-116.86, 33.36]),
    ("丽江 2.4m", {"country": "China", "alt": "3200m"}, [100.03, 26.7]),
    ("兴隆 LAMOST", {"country": "China", "alt": "960m"}, [117.58, 40.39]),
    ("冷湖赛什腾", {"country": "China", "alt": "4200m"}, [93.9, 38.6]),
    ("SALT 大望远镜", {"country": "South Africa", "alt": "1798m"}, [20.81, -32.38]),
    ("Siding Spring", {"country": "Australia", "alt": "1164m"}, [149.07, -31.27]),
]

# ── 主要油田 ──────────────────────────────────────────────────────────────────
OILFIELD = [
    ("加瓦尔 Ghawar", {"country": "Saudi Arabia"}, [49.3, 25.4]),
    ("布尔甘 Burgan", {"country": "Kuwait"}, [47.97, 28.9]),
    ("萨法尼亚(海上)", {"country": "Saudi Arabia"}, [48.8, 28.0]),
    ("鲁迈拉 Rumaila", {"country": "Iraq"}, [47.3, 30.4]),
    ("大庆油田", {"country": "China"}, [125.1, 46.6]),
    ("胜利油田", {"country": "China"}, [118.5, 37.4]),
    ("长庆油田", {"country": "China"}, [108.0, 37.0]),
    ("Cantarell(海上)", {"country": "Mexico"}, [-92.2, 19.4]),
    ("Samotlor", {"country": "Russia"}, [76.8, 61.0]),
    ("Prudhoe Bay", {"country": "USA"}, [-148.4, 70.25]),
    ("Permian Basin", {"country": "USA"}, [-102.5, 31.8]),
    ("Kashagan(海上)", {"country": "Kazakhstan"}, [51.2, 46.5]),
    ("塔里木油田", {"country": "China"}, [84.0, 41.0]),
    ("West Qurna", {"country": "Iraq"}, [47.4, 30.9]),
]

# ── 海上油气平台 / 钻井 ───────────────────────────────────────────────────────
OFFSHORE = [
    ("Troll A 平台", {"country": "Norway", "type": "天然气"}, [3.72, 60.64]),
    ("Statfjord", {"country": "Norway", "type": "油气"}, [1.85, 61.25]),
    ("Ekofisk", {"country": "Norway", "type": "油气"}, [3.22, 56.55]),
    ("Bombay High", {"country": "India", "type": "油田"}, [71.5, 19.5]),
    ("Thunder Horse", {"country": "USA", "type": "深水"}, [-88.5, 28.2]),
    ("Perdido", {"country": "USA", "type": "超深水"}, [-94.9, 26.1]),
    ("Hibernia", {"country": "Canada", "type": "重力平台"}, [-48.78, 46.75]),
    ("Sakhalin-2", {"country": "Russia", "type": "油气"}, [143.3, 52.9]),
    ("流花 Liwan 3-1", {"country": "China", "type": "深水气田"}, [115.2, 19.8]),
    ("惠州平台", {"country": "China", "type": "油田"}, [115.5, 21.0]),
    ("渤海油田群", {"country": "China", "type": "油田"}, [120.0, 38.7]),
    ("South Pars/North Field", {"country": "Qatar/Iran", "type": "天然气"}, [52.0, 26.5]),
]

# ── 战略地下/特殊设施 ─────────────────────────────────────────────────────────
SPECIAL = [
    ("斯瓦尔巴全球种子库", {"country": "Norway", "type": "种子库"}, [15.49, 78.24]),
    ("Cheyenne Mountain 综合体", {"country": "USA", "type": "地下指挥中心"}, [-104.85, 38.74]),
    ("Raven Rock (Site R)", {"country": "USA", "type": "地下指挥中心"}, [-77.42, 39.73]),
    ("Mount Weather", {"country": "USA", "type": "应急中心"}, [-77.89, 39.06]),
    ("Yamantau 山", {"country": "Russia", "type": "地下设施"}, [58.1, 54.27]),
    ("北极世界档案馆", {"country": "Norway", "type": "数据档案库"}, [15.55, 78.2]),
    ("Burlington Bunker", {"country": "UK", "type": "冷战地堡"}, [-2.25, 51.43]),
    ("Sonnenberg 掩体", {"country": "Switzerland", "type": "民防掩体"}, [8.0, 47.05]),
    ("Greenbrier Bunker", {"country": "USA", "type": "国会应急地堡"}, [-80.3, 37.78]),
    ("北京地下城", {"country": "China", "type": "民防工程"}, [116.41, 39.88]),
    ("福岛第一核电站(核污水排放点)", {"country": "Japan", "type": "核污水排放"}, [141.0328, 37.4213]),
]

# 福岛第一核电站排放点（海洋核污水流向参考点）
FUKUSHIMA = [37.4213, 141.0328]

# ── 主要城市人口（人口密度热力，[name, pop, [lon,lat]]）────────────────────────
CITIES = [
    ("Tokyo", 37400000, [139.69, 35.69]), ("Delhi", 32900000, [77.21, 28.61]),
    ("Shanghai", 29200000, [121.47, 31.23]), ("Dhaka", 23200000, [90.41, 23.81]),
    ("Sao Paulo", 22600000, [-46.63, -23.55]), ("Mexico City", 22300000, [-99.13, 19.43]),
    ("Cairo", 22100000, [31.24, 30.04]), ("Beijing", 21800000, [116.41, 39.90]),
    ("Mumbai", 21300000, [72.88, 19.08]), ("Osaka", 19000000, [135.5, 34.69]),
    ("Karachi", 16800000, [67.01, 24.86]), ("Chongqing", 16900000, [106.55, 29.56]),
    ("Istanbul", 15800000, [28.98, 41.01]), ("Buenos Aires", 15400000, [-58.38, -34.6]),
    ("Kolkata", 15100000, [88.36, 22.57]), ("Lagos", 15300000, [3.38, 6.52]),
    ("Kinshasa", 15600000, [15.31, -4.32]), ("Manila", 14400000, [120.98, 14.6]),
    ("Guangzhou", 13900000, [113.26, 23.13]), ("Tianjin", 13600000, [117.2, 39.13]),
    ("Lahore", 13500000, [74.34, 31.55]), ("Bangalore", 13200000, [77.59, 12.97]),
    ("Rio de Janeiro", 13500000, [-43.2, -22.91]), ("Shenzhen", 12600000, [114.06, 22.54]),
    ("Moscow", 12600000, [37.62, 55.75]), ("Chennai", 11500000, [80.27, 13.08]),
    ("Bogota", 11300000, [-74.07, 4.71]), ("Jakarta", 11100000, [106.85, -6.21]),
    ("Lima", 11000000, [-77.04, -12.05]), ("Paris", 11000000, [2.35, 48.86]),
    ("Bangkok", 10700000, [100.5, 13.76]), ("Seoul", 9900000, [126.98, 37.57]),
    ("Nagoya", 9600000, [136.91, 35.18]), ("London", 9500000, [-0.13, 51.51]),
    ("New York", 8400000, [-74.01, 40.71]), ("Tehran", 9100000, [51.39, 35.69]),
    ("Ho Chi Minh City", 9000000, [106.66, 10.82]), ("Chengdu", 9100000, [104.07, 30.57]),
    ("Wuhan", 8900000, [114.3, 30.59]), ("Hangzhou", 7600000, [120.16, 30.29]),
    ("Hong Kong", 7500000, [114.17, 22.32]), ("Xian", 8000000, [108.95, 34.27]),
    ("Singapore", 5900000, [103.82, 1.35]), ("Riyadh", 7600000, [46.72, 24.71]),
    ("Santiago", 6800000, [-70.65, -33.46]), ("Madrid", 6600000, [-3.7, 40.42]),
    ("Toronto", 6300000, [-79.38, 43.65]), ("Sydney", 5300000, [151.21, -33.87]),
    ("Berlin", 3700000, [13.4, 52.52]), ("Los Angeles", 3900000, [-118.24, 34.05]),
]

# ── 公开监控摄像头视频流(直播) ──────────────────────────────────────────────
# 与 osint.py 的 /cctv 端点(交通局快照图片汇聚)互补/合并：这里是真正的持续
# 视频流，而非定时刷新的静态图。全部为经核实的、面向公众/游客/新闻机构自愿
# 公开运营的直播摄像头(EarthCam/FNN/独立长期直播频道等)，通过 YouTube 官方
# iframe 嵌入播放——不使用任何未经同意公开的私人/安防摄像头数据源(如 Insecam
# 一类聚合站，其画面来自被入侵或弱口令的私人设备，存在隐私与合法性问题，
# 明确排除)。video_id 逐个通过 YouTube oEmbed API 核实其当前仍可正常嵌入且
# 标题与描述内容相符(曾发现多个 SkylineWebcams 视频 ID 会被静默替换成"已录制
# 回放"或完全不同的内容、甚至转为 401，故未采用该来源)；source 字段为 oEmbed
# 返回的真实频道作者名，不是主观推测的运营方。
LIVE_CAMERAS = [
    ("纽约·时代广场", {"city": "New York", "country": "USA", "source": "EarthCam",
     "platform": "youtube", "video_id": "z-jYdOIKcTQ"}, [-73.9855, 40.7580]),
    ("檀香山·威基基海滩", {"city": "Honolulu", "country": "USA", "source": "EarthCam",
     "platform": "youtube", "video_id": "z_Dn0wGfGSU"}, [-157.8292, 21.2793]),
    ("黄石公园·老忠实间歇泉", {"city": "Yellowstone", "country": "USA", "source": "Steve's Outdoor Shenanigans",
     "platform": "youtube", "video_id": "VJSMy-H_GKE"}, [-110.8282, 44.4605]),
    ("尼亚加拉大瀑布", {"city": "Niagara Falls", "country": "Canada", "source": "EarthCam",
     "platform": "youtube", "video_id": "gIv9J38Dax8"}, [-79.0742, 43.0828]),
    ("伦敦·Abbey Road 斑马线", {"city": "London", "country": "UK", "source": "EarthCam",
     "platform": "youtube", "video_id": "M3EYAY2MftI"}, [-0.1770, 51.5320]),
    ("威尼斯·环游直播镜头", {"city": "Venice", "country": "Italy", "source": "I Love You Venice",
     "platform": "youtube", "video_id": "a1mcaV3Sf9U"}, [12.3388, 45.4341]),
    ("东京·涩谷十字路口", {"city": "Tokyo", "country": "Japan", "source": "FNN Prime Online",
     "platform": "youtube", "video_id": "dfVK7ld38Ys"}, [139.7005, 35.6595]),
    ("拉斯维加斯·贝拉吉奥温室植物园", {"city": "Las Vegas", "country": "USA", "source": "EarthCam",
     "platform": "youtube", "video_id": "KJuGU7v5oYw"}, [-115.1745, 36.1129]),
    ("香港·太平山/维多利亚港", {"city": "Hong Kong", "country": "China", "source": "HK360VR",
     "platform": "youtube", "video_id": "bNOWG3jcOlQ"}, [114.1489, 22.2711]),
    ("悉尼·海港大桥/歌剧院", {"city": "Sydney", "country": "Australia", "source": "Sydney Live Camera",
     "platform": "youtube", "video_id": "7pcL-0Wo77U"}, [151.2153, -33.8568]),
    ("里约热内卢·科帕卡巴纳海滩", {"city": "Rio de Janeiro", "country": "Brazil", "source": "EarthCam",
     "platform": "youtube", "video_id": "2PJfQY9LUoU"}, [-43.1822, -22.9711]),
]
