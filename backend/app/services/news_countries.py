"""新闻国家落点：按标题/摘要里的国家名（中英日三语 + 常见别名 + 首都名）匹配 ISO2。

只做到**国家一级**：命中多个国家时全部记录。候选词与匹配顺序都按「最长优先」，
配合英文词边界，避免 Niger/Nigeria、Guinea 系列、Papua New Guinea 这类互相吞并。

数据口径与免责：
- 代表点是国家（含个别地区实体，如香港/澳门/台湾、科索沃、巴勒斯坦）的**大致几何中心
  或惯用标注点**，精度 ±1° 左右，仅用于把新闻按国家画点，不代表任何边界主张。
- 英文匹配用词边界；日文用假名/汉字整体匹配；中文同理。误配在所难免（如「华盛顿」
  既是人名也是美国政府的代称），这是有意的取舍：国家级落点是检索辅助，不是事实断言。
"""

from __future__ import annotations

import re
from functools import lru_cache

# (iso2, iso3, lat, lon,
#  en 别名, zh 别名, ja 别名, 首都 en, 首都 zh, 首都 ja)
# en 别名必须含「最常用的短名」；zh/ja 别名至少含最常用写法。首都可空。
_COUNTRIES: tuple[tuple[str, str, float, float, tuple[str, ...], tuple[str, ...], tuple[str, ...], str, str, str], ...] = (
    ("CN", "CHN", 35.0, 103.0, ("China", "PRC", "People's Republic of China"), ("中国", "中华人民共和国"), ("中国", "中華人民共和国"), "Beijing", "北京", "北京"),
    ("US", "USA", 39.0, -98.0, ("US", "USA", "U.S.", "United States", "America", "American"), ("美国", "美利坚"), ("アメリカ", "米国", "合衆国"), "Washington", "华盛顿", "ワシントン"),
    ("JP", "JPN", 36.0, 138.0, ("Japan", "Japanese"), ("日本", "东瀛"), ("日本",), "Tokyo", "东京", "東京"),
    ("KR", "KOR", 36.5, 127.8, ("South Korea", "Korea", "ROK", "Korean"), ("韩国", "南韩"), ("韓国", "韩国"), "Seoul", "首尔", "ソウル"),
    ("KP", "PRK", 40.0, 127.0, ("North Korea", "DPRK"), ("朝鲜", "北韩"), ("北朝鮮",), "Pyongyang", "平壤", "ピョンヤン"),
    ("RU", "RUS", 60.0, 90.0, ("Russia", "Russian", "Moscow Kremlin"), ("俄罗斯", "俄国", "俄方"), ("ロシア", "露西亜"), "Moscow", "莫斯科", "モスクワ"),
    ("UA", "UKR", 49.0, 32.0, ("Ukraine", "Ukrainian"), ("乌克兰", "乌方"), ("ウクライナ",), "Kyiv", "基辅", "キーウ"),
    ("TW", "TWN", 23.7, 121.0, ("Taiwan",), ("台湾", "臺灣"), ("台湾", "臺灣"), "Taipei", "台北", "台北"),
    ("HK", "HKG", 22.3, 114.2, ("Hong Kong",), ("香港",), ("香港", "ホンコン"), "", "", ""),
    ("MO", "MAC", 22.15, 113.55, ("Macau", "Macao"), ("澳门", "澳門"), ("マカオ", "澳門"), "", "", ""),
    ("IN", "IND", 21.0, 78.0, ("India", "Indian"), ("印度",), ("インド", "印度"), "New Delhi", "新德里", "ニューデリー"),
    ("PK", "PAK", 30.0, 70.0, ("Pakistan",), ("巴基斯坦",), ("パキスタン",), "Islamabad", "伊斯兰堡", "イスラマバード"),
    ("AF", "AFG", 34.0, 66.0, ("Afghanistan",), ("阿富汗",), ("アフガニスタン",), "Kabul", "喀布尔", "カブール"),
    ("BD", "BGD", 24.0, 90.0, ("Bangladesh",), ("孟加拉", "孟加拉国"), ("バングラデシュ",), "Dhaka", "达卡", "ダッカ"),
    ("LK", "LKA", 7.5, 80.7, ("Sri Lanka",), ("斯里兰卡", "斯里蘭卡"), ("スリランカ",), "Colombo", "科伦坡", "コロンボ"),
    ("NP", "NPL", 28.2, 84.0, ("Nepal",), ("尼泊尔", "尼泊爾"), ("ネパール",), "Kathmandu", "加德满都", "カトマンズ"),
    ("MM", "MMR", 21.0, 96.0, ("Myanmar", "Burma"), ("缅甸", "緬甸"), ("ミャンマー", "ビルマ"), "Naypyidaw", "内比都", "ネピドー"),
    ("TH", "THA", 15.5, 101.0, ("Thailand",), ("泰国", "泰國"), ("タイ", "泰國"), "Bangkok", "曼谷", "バンコク"),
    ("VN", "VNM", 16.0, 106.0, ("Vietnam", "Viet Nam"), ("越南",), ("ベトナム", "ヴェトナム"), "Hanoi", "河内", "ハノイ"),
    ("KH", "KHM", 12.5, 105.0, ("Cambodia",), ("柬埔寨",), ("カンボジア",), "Phnom Penh", "金边", "プノンペン"),
    ("LA", "LAO", 18.5, 103.5, ("Laos",), ("老挝", "老撾"), ("ラオス",), "Vientiane", "万象", "ビエンチャン"),
    ("MY", "MYS", 4.0, 102.0, ("Malaysia",), ("马来西亚", "馬來西亞"), ("マレーシア",), "Kuala Lumpur", "吉隆坡", "クアラルンプール"),
    ("SG", "SGP", 1.35, 103.8, ("Singapore",), ("新加坡", "新加波"), ("シンガポール",), "Singapore", "新加坡", "シンガポール"),
    ("ID", "IDN", -2.5, 118.0, ("Indonesia",), ("印度尼西亚", "印尼", "印度尼西亞"), ("インドネシア",), "Jakarta", "雅加达", "ジャカルタ"),
    ("PH", "PHL", 13.0, 122.0, ("Philippines",), ("菲律宾", "菲國", "菲律賓"), ("フィリピン",), "Manila", "马尼拉", "マニラ"),
    ("MN", "MNG", 46.0, 105.0, ("Mongolia",), ("蒙古", "蒙古国", "蒙古國"), ("モンゴル",), "Ulaanbaatar", "乌兰巴托", "ウランバートル"),
    ("KZ", "KAZ", 48.0, 67.0, ("Kazakhstan",), ("哈萨克斯坦", "哈薩克斯坦"), ("カザフスタン",), "Astana", "阿斯塔纳", "アスタナ"),
    ("UZ", "UZB", 41.5, 64.0, ("Uzbekistan",), ("乌兹别克斯坦", "烏茲別克斯坦"), ("ウズベキスタン",), "Tashkent", "塔什干", "タシケント"),
    ("KG", "KGZ", 41.5, 74.5, ("Kyrgyzstan",), ("吉尔吉斯斯坦", "吉爾吉斯斯坦"), ("キルギス",), "Bishkek", "比什凯克", "ビシュケク"),
    ("TJ", "TJK", 39.0, 71.0, ("Tajikistan",), ("塔吉克斯坦", "塔吉克"), ("タジキスタン",), "Dushanbe", "杜尚别", "ドゥシャンベ"),
    ("TM", "TKM", 39.0, 59.5, ("Turkmenistan",), ("土库曼斯坦", "土庫曼斯坦"), ("トルクメニスタン",), "Ashgabat", "阿什哈巴德", "アシガバート"),
    ("AU", "AUS", -25.0, 134.0, ("Australia", "Australian"), ("澳大利亚", "澳洲", "澳大利亞"), ("オーストラリア", "豪州"), "Canberra", "堪培拉", "キャンベラ"),
    ("NZ", "NZL", -41.5, 173.0, ("New Zealand",), ("新西兰", "紐西蘭", "新西兰"), ("ニュージーランド",), "Wellington", "惠灵顿", "ウェリントン"),
    ("PG", "PNG", -6.5, 145.0, ("Papua New Guinea",), ("巴布亚新几内亚", "巴布亞新幾內亞"), ("パプアニューギニア",), "Port Moresby", "莫尔兹比港", "ポートモレスビー"),
    ("FJ", "FJI", -17.8, 178.0, ("Fiji",), ("斐济", "斐濟"), ("フィジー",), "Suva", "苏瓦", "スバ"),
    ("GB", "GBR", 54.0, -2.5, ("UK", "Britain", "British", "United Kingdom", "England", "Great Britain"), ("英国", "英國", "英伦", "英倫"), ("イギリス", "英国", "英国"), "London", "伦敦", "ロンドン"),
    ("FR", "FRA", 46.5, 2.5, ("France", "French"), ("法国", "法國", "法方"), ("フランス", "法国"), "Paris", "巴黎", "パリ"),
    ("DE", "DEU", 51.0, 10.5, ("Germany", "German"), ("德国", "德國", "德方"), ("ドイツ", "独逸"), "Berlin", "柏林", "ベルリン"),
    ("IT", "ITA", 42.8, 12.8, ("Italy", "Italian"), ("意大利", "義大利", "義大利"), ("イタリア", "伊太利亜"), "Rome", "罗马", "ローマ"),
    ("ES", "ESP", 40.0, -4.0, ("Spain", "Spanish"), ("西班牙",), ("スペイン", "西班牙"), "Madrid", "马德里", "マドリード"),
    ("PT", "PRT", 39.5, -8.0, ("Portugal",), ("葡萄牙",), ("ポルトガル",), "Lisbon", "里斯本", "リスボン"),
    ("NL", "NLD", 52.2, 5.5, ("Netherlands", "Holland", "Dutch"), ("荷兰", "荷蘭"), ("オランダ", "蘭国"), "Amsterdam", "阿姆斯特丹", "アムステルダム"),
    ("BE", "BEL", 50.6, 4.6, ("Belgium",), ("比利时", "比利時"), ("ベルギー", "比利时"), "Brussels", "布鲁塞尔", "ブリュッセル"),
    ("LU", "LUX", 49.8, 6.1, ("Luxembourg",), ("卢森堡", "盧森堡"), ("ルクセンブルク",), "Luxembourg", "卢森堡", "ルクセンブルク"),
    ("AT", "AUT", 47.6, 14.2, ("Austria",), ("奥地利", "奧地利"), ("オーストリア",), "Vienna", "维也纳", "ウィーン"),
    ("CH", "CHE", 46.8, 8.2, ("Switzerland", "Swiss"), ("瑞士",), ("スイス", "瑞士"), "Bern", "伯尔尼", "ベルン"),
    ("SE", "SWE", 62.0, 15.0, ("Sweden",), ("瑞典",), ("スウェーデン",), "Stockholm", "斯德哥尔摩", "ストックホルム"),
    ("NO", "NOR", 61.5, 9.0, ("Norway",), ("挪威",), ("ノルウェー",), "Oslo", "奥斯陆", "オスロ"),
    ("DK", "DNK", 56.0, 9.5, ("Denmark",), ("丹麦", "丹麥"), ("デンマーク",), "Copenhagen", "哥本哈根", "コペンハーゲン"),
    ("FI", "FIN", 64.5, 26.0, ("Finland",), ("芬兰", "芬蘭"), ("フィンランド",), "Helsinki", "赫尔辛基", "ヘルシンキ"),
    ("IS", "ISL", 65.0, -18.5, ("Iceland",), ("冰岛", "冰島"), ("アイスランド",), "Reykjavik", "雷克雅未克", "レイキャビク"),
    ("IE", "IRL", 53.3, -8.0, ("Ireland",), ("爱尔兰", "愛爾蘭"), ("アイルランド",), "Dublin", "都柏林", "ダブリン"),
    ("PL", "POL", 52.0, 19.5, ("Poland",), ("波兰", "波蘭"), ("ポーランド",), "Warsaw", "华沙", "ワルシャワ"),
    ("CZ", "CZE", 49.8, 15.5, ("Czechia", "Czech Republic"), ("捷克",), ("チェコ",), "Prague", "布拉格", "プラハ"),
    ("SK", "SVK", 48.7, 19.5, ("Slovakia",), ("斯洛伐克",), ("スロバキア",), "Bratislava", "布拉迪斯拉发", "ブラチスラヴァ"),
    ("HU", "HUN", 47.0, 19.5, ("Hungary",), ("匈牙利",), ("ハンガリー",), "Budapest", "布达佩斯", "ブダペスト"),
    ("RO", "ROU", 46.0, 25.0, ("Romania",), ("罗马尼亚", "羅馬尼亞"), ("ルーマニア",), "Bucharest", "布加勒斯特", "ブカレスト"),
    ("BG", "BGR", 42.7, 25.0, ("Bulgaria",), ("保加利亚", "保加利亞"), ("ブルガリア",), "Sofia", "索菲亚", "ソフィア"),
    ("GR", "GRC", 39.0, 22.0, ("Greece", "Greek"), ("希腊", "希臘"), ("ギリシャ", "希臘"), "Athens", "雅典", "アテネ"),
    ("TR", "TUR", 39.0, 35.0, ("Turkey", "Turkiye", "Türkiye", "Turkish"), ("土耳其",), ("トルコ", "土耳其"), "Ankara", "安卡拉", "アンカラ"),
    ("CY", "CYP", 35.0, 33.2, ("Cyprus",), ("塞浦路斯", "塞浦路斯"), ("キプロス",), "Nicosia", "尼科西亚", "ニコシア"),
    ("RS", "SRB", 44.0, 21.0, ("Serbia",), ("塞尔维亚", "塞爾維亞"), ("セルビア",), "Belgrade", "贝尔格莱德", "ベオグラード"),
    ("HR", "HRV", 45.2, 16.0, ("Croatia",), ("克罗地亚", "克羅地亞"), ("クロアチア",), "Zagreb", "萨格勒布", "ザグレブ"),
    ("SI", "SVN", 46.1, 14.8, ("Slovenia",), ("斯洛文尼亚", "斯洛維尼亞"), ("スロベニア",), "Ljubljana", "卢布尔雅那", "リュブリャナ"),
    ("BA", "BIH", 44.0, 18.0, ("Bosnia", "Bosnia and Herzegovina"), ("波黑", "波斯尼亚", "波斯尼亞"), ("ボスニア",), "Sarajevo", "萨拉热窝", "サラエボ"),
    ("MK", "MKD", 41.6, 21.7, ("North Macedonia", "Macedonia"), ("北马其顿", "馬其頓"), ("北マケドニア",), "Skopje", "斯科普里", "スコピェ"),
    ("ME", "MNE", 42.8, 19.3, ("Montenegro",), ("黑山",), ("モンテネグロ",), "Podgorica", "波德戈里察", "ポドゴリツァ"),
    ("AL", "ALB", 41.0, 20.0, ("Albania",), ("阿尔巴尼亚", "阿爾巴尼亞"), ("アルバニア",), "Tirana", "地拉那", "ティラナ"),
    ("XK", "XKX", 42.6, 20.9, ("Kosovo",), ("科索沃",), ("コソボ",), "Pristina", "普里什蒂纳", "プリシュティナ"),
    ("MD", "MDA", 47.0, 28.5, ("Moldova",), ("摩尔多瓦", "摩爾多瓦"), ("モルドバ",), "Chisinau", "基希讷乌", "キシナウ"),
    ("BY", "BLR", 53.5, 28.0, ("Belarus",), ("白俄罗斯", "白俄羅斯"), ("ベラルーシ",), "Minsk", "明斯克", "ミンスク"),
    ("LT", "LTU", 55.2, 24.0, ("Lithuania",), ("立陶宛",), ("リトアニア",), "Vilnius", "维尔纽斯", "ヴィリニュス"),
    ("LV", "LVA", 56.9, 25.0, ("Latvia",), ("拉脱维亚", "拉脫維亞"), ("ラトビア",), "Riga", "里加", "リガ"),
    ("EE", "EST", 58.7, 25.5, ("Estonia",), ("爱沙尼亚", "愛沙尼亞"), ("エストニア",), "Tallinn", "塔林", "タリン"),
    ("GE", "GEO", 42.0, 43.5, ("Georgia",), ("格鲁吉亚", "格魯吉亞"), ("グルジア", "ジョージア"), "Tbilisi", "第比利斯", "トビリシ"),
    ("AM", "ARM", 40.2, 45.0, ("Armenia",), ("亚美尼亚", "亞美尼亞"), ("アルメニア",), "Yerevan", "埃里温", "エレバン"),
    ("AZ", "AZE", 40.3, 47.6, ("Azerbaijan",), ("阿塞拜疆", "亞塞拜然"), ("アゼルバイジャン",), "Baku", "巴库", "バクー"),
    ("IL", "ISR", 31.4, 35.0, ("Israel", "Israeli"), ("以色列", "以方"), ("イスラエル",), "Jerusalem", "耶路撒冷", "エルサレム"),
    ("PS", "PSE", 32.0, 35.3, ("Palestine", "Palestinian", "Gaza", "West Bank", "Palestinian Territories"), ("巴勒斯坦", "加沙", "加薩", "约旦河西岸", "約旦河西岸"), ("パレスチナ", "ガザ"), "Ramallah", "拉姆安拉", "ラマッラー"),
    ("LB", "LBN", 33.9, 35.9, ("Lebanon",), ("黎巴嫩",), ("レバノン",), "Beirut", "贝鲁特", "ベイルート"),
    ("SY", "SYR", 35.0, 38.5, ("Syria", "Syrian"), ("叙利亚", "敘利亞"), ("シリア",), "Damascus", "大马士革", "ダマスカス"),
    ("IQ", "IRQ", 33.0, 43.8, ("Iraq",), ("伊拉克", "伊拉"), ("イラク",), "Baghdad", "巴格达", "バグダッド"),
    ("IR", "IRN", 32.5, 53.5, ("Iran", "Iranian", "Persia"), ("伊朗", "伊方"), ("イラン",), "Tehran", "德黑兰", "テヘラン"),
    ("SA", "SAU", 24.0, 45.0, ("Saudi Arabia", "Saudi", "KSA"), ("沙特", "沙特阿拉伯", "沙烏地阿拉伯"), ("サウジアラビア", "沙特"), "Riyadh", "利雅得", "リヤド"),
    ("YE", "YEM", 15.5, 47.5, ("Yemen",), ("也门", "葉門"), ("イエメン",), "Sanaa", "萨那", "サヌア"),
    ("OM", "OMN", 21.0, 57.0, ("Oman",), ("阿曼",), ("オマーン",), "Muscat", "马斯喀特", "マスカット"),
    ("AE", "ARE", 24.0, 54.0, ("UAE", "United Arab Emirates", "Emirates"), ("阿联酋", "阿聯酋", "アラブ首長国連邦"), ("UAE", "アラブ首長国連邦"), "Abu Dhabi", "阿布扎比", "アブダビ"),
    ("QA", "QAT", 25.3, 51.2, ("Qatar",), ("卡塔尔", "卡塔爾"), ("カタール",), "Doha", "多哈", "ドーハ"),
    ("BH", "BHR", 26.0, 50.5, ("Bahrain",), ("巴林",), ("バーレーン",), "Manama", "麦纳麦", "マナーマ"),
    ("KW", "KWT", 29.3, 47.6, ("Kuwait",), ("科威特",), ("クウェート",), "Kuwait City", "科威特城", "クウェートシティ"),
    ("JO", "JOR", 31.2, 36.8, ("Jordan",), ("约旦", "約旦"), ("ヨルダン",), "Amman", "安曼", "アンマン"),
    ("EG", "EGY", 26.8, 30.0, ("Egypt", "Egyptian"), ("埃及", "埃方"), ("エジプト",), "Cairo", "开罗", "カイロ"),
    ("LY", "LBY", 27.0, 17.5, ("Libya",), ("利比亚", "利比亞"), ("リビア",), "Tripoli", "的黎波里", "トリポリ"),
    ("TN", "TUN", 34.0, 9.5, ("Tunisia",), ("突尼斯", "突尼西亞"), ("チュニジア",), "Tunis", "突尼斯城", "チュニス"),
    ("DZ", "DZA", 28.0, 2.6, ("Algeria",), ("阿尔及利亚", "阿爾及利亞"), ("アルジェリア",), "Algiers", "阿尔及尔", "アルジェ"),
    ("MA", "MAR", 31.8, -7.0, ("Morocco",), ("摩洛哥",), ("モロッコ",), "Rabat", "拉巴特", "ラバト"),
    ("SD", "SDN", 15.5, 30.0, ("Sudan",), ("苏丹", "蘇丹"), ("スーダン",), "Khartoum", "喀土穆", "ハルツーム"),
    ("SS", "SSD", 7.5, 30.0, ("South Sudan",), ("南苏丹", "南蘇丹"), ("南スーダン",), "Juba", "朱巴", "ジュバ"),
    ("ET", "ETH", 9.0, 39.5, ("Ethiopia",), ("埃塞俄比亚", "衣索比亞"), ("エチオピア",), "Addis Ababa", "亚的斯亚贝巴", "アディスアベバ"),
    ("ER", "ERI", 15.2, 39.0, ("Eritrea",), ("厄立特里亚", "厄立特里亞"), ("エリトリア",), "Asmara", "阿斯马拉", "アスマラ"),
    ("SO", "SOM", 5.5, 46.0, ("Somalia", "Somaliland"), ("索马里", "索馬里"), ("ソマリア",), "Mogadishu", "摩加迪沙", "モガディシュ"),
    ("DJ", "DJI", 11.7, 42.6, ("Djibouti",), ("吉布提", "吉布地"), ("ジブチ",), "Djibouti", "吉布提", "ジブチ"),
    ("KE", "KEN", 0.5, 37.8, ("Kenya",), ("肯尼亚", "肯亞"), ("ケニア",), "Nairobi", "内罗毕", "ナイロビ"),
    ("TZ", "TZA", -6.4, 34.8, ("Tanzania",), ("坦桑尼亚", "坦尚尼亞"), ("タンザニア",), "Dodoma", "多多马", "ドドマ"),
    ("UG", "UGA", 1.3, 32.3, ("Uganda",), ("乌干达", "烏干達"), ("ウガンダ",), "Kampala", "坎帕拉", "カンパラ"),
    ("RW", "RWA", -2.0, 29.9, ("Rwanda",), ("卢旺达", "盧旺達"), ("ルワンダ",), "Kigali", "基加利", "キガリ"),
    ("BI", "BDI", -3.4, 29.9, ("Burundi",), ("布隆迪", "布隆迪"), ("ブルンジ",), "Gitega", "吉特加", "ギテガ"),
    ("CD", "COD", -3.0, 23.5, ("DR Congo", "Democratic Republic of the Congo", "DRC", "Congo-Kinshasa"), ("刚果（金）", "刚果民主共和国", "剛果（金）"), ("コンゴ民主共和国",), "Kinshasa", "金沙萨", "キンシャサ"),
    ("CG", "COG", -1.0, 15.5, ("Republic of the Congo", "Congo-Brazzaville"), ("刚果（布）", "剛果（布）"), ("コンゴ共和国",), "Brazzaville", "布拉柴维尔", "ブラザビル"),
    ("CF", "CAF", 6.6, 20.5, ("Central African Republic",), ("中非", "中非共和國", "中非共和国"), ("中央アフリカ",), "Bangui", "班吉", "バンギ"),
    ("CM", "CMR", 5.7, 12.7, ("Cameroon",), ("喀麦隆", "喀麥隆"), ("カメルーン",), "Yaounde", "雅温得", "ヤウンデ"),
    ("TD", "TCD", 15.4, 18.7, ("Chad",), ("乍得", "乍得"), ("チャド",), "N'Djamena", "恩贾梅纳", "ンジャメナ"),
    ("NE", "NER", 17.6, 8.0, ("Niger", "Nigerien"), ("尼日尔", "尼日爾"), ("ニジェール",), "Niamey", "尼亚美", "ニアメ"),
    ("NG", "NGA", 9.5, 8.0, ("Nigeria", "Nigerian"), ("尼日利亚", "奈及利亞"), ("ナイジェリア",), "Abuja", "阿布贾", "アブジャ"),
    ("GH", "GHA", 7.9, -1.0, ("Ghana",), ("加纳", "加納"), ("ガーナ",), "Accra", "阿克拉", "アクラ"),
    ("CI", "CIV", 7.5, -5.5, ("Ivory Coast", "Cote d'Ivoire", "Côte d'Ivoire"), ("科特迪瓦", "象牙海岸"), ("コートジボワール",), "Yamoussoukro", "亚穆苏克罗", "ヤムスクロ"),
    ("SN", "SEN", 14.5, -14.5, ("Senegal",), ("塞内加尔", "塞內加爾"), ("セネガル",), "Dakar", "达喀尔", "ダカール"),
    ("ML", "MLI", 17.5, -3.5, ("Mali",), ("马里", "馬里"), ("マリ",), "Bamako", "巴马科", "バマコ"),
    ("BF", "BFA", 12.3, -1.6, ("Burkina Faso",), ("布基纳法索", "布吉納法索"), ("ブルキナファソ",), "Ouagadougou", "瓦加杜古", "ワガドゥグ"),
    ("GN", "GIN", 10.4, -11.0, ("Guinea", "Guinean"), ("几内亚", "幾內亞"), ("ギニア",), "Conakry", "科纳克里", "コナクリ"),
    ("GW", "GNB", 12.0, -15.0, ("Guinea-Bissau",), ("几内亚比绍", "幾內亞比索"), ("ギニアビサウ",), "Bissau", "比绍", "ビサウ"),
    ("GQ", "GNQ", 1.6, 10.5, ("Equatorial Guinea",), ("赤道几内亚", "赤道幾內亞"), ("赤道ギニア",), "Malabo", "马拉博", "マラボ"),
    ("SL", "SLE", 8.5, -11.8, ("Sierra Leone",), ("塞拉利昂", "塞拉利昂"), ("シエラレオネ",), "Freetown", "弗里敦", "フリータウン"),
    ("LR", "LBR", 6.4, -9.4, ("Liberia",), ("利比里亚", "賴比瑞亞"), ("リベリア",), "Monrovia", "蒙罗维亚", "モンロビア"),
    ("TG", "TGO", 8.5, 1.0, ("Togo",), ("多哥",), ("トーゴ",), "Lome", "洛美", "ロメ"),
    ("BJ", "BEN", 9.6, 2.3, ("Benin",), ("贝宁", "貝南"), ("ベナン",), "Porto-Novo", "波多诺伏", "ポルトノボ"),
    ("MR", "MRT", 20.0, -10.5, ("Mauritania",), ("毛里塔尼亚", "茅利塔尼亞"), ("モーリタニア",), "Nouakchott", "努瓦克肖特", "ヌアクショット"),
    ("AO", "AGO", -12.0, 17.5, ("Angola",), ("安哥拉",), ("アンゴラ",), "Luanda", "罗安达", "ルアンダ"),
    ("ZM", "ZMB", -13.5, 27.8, ("Zambia",), ("赞比亚", "贊比亞"), ("ザンビア",), "Lusaka", "卢萨卡", "ルサカ"),
    ("ZW", "ZWE", -19.0, 29.8, ("Zimbabwe",), ("津巴布韦", "辛巴威"), ("ジンバブエ",), "Harare", "哈拉雷", "ハラレ"),
    ("MZ", "MOZ", -18.5, 35.0, ("Mozambique",), ("莫桑比克", "莫三比克"), ("モザンビーク",), "Maputo", "马普托", "マプト"),
    ("MW", "MWI", -13.2, 34.3, ("Malawi",), ("马拉维", "馬拉威"), ("マラウイ",), "Lilongwe", "利隆圭", "リロングウェ"),
    ("NA", "NAM", -22.0, 17.0, ("Namibia",), ("纳米比亚", "納米比亞"), ("ナミビア",), "Windhoek", "温得和克", "ウィントフック"),
    ("BW", "BWA", -22.3, 24.6, ("Botswana",), ("博茨瓦纳", "波札那"), ("ボツワナ",), "Gaborone", "哈博罗内", "ハボローネ"),
    ("ZA", "ZAF", -29.0, 25.0, ("South Africa",), ("南非",), ("南アフリカ", "南ア"), "Pretoria", "比勒陀利亚", "プレトリア"),
    ("LS", "LSO", -29.6, 28.2, ("Lesotho",), ("莱索托", "賴索托"), ("レソト",), "Maseru", "马塞卢", "マセル"),
    ("SZ", "SWZ", -26.5, 31.4, ("Eswatini", "Swaziland"), ("斯威士兰", "史瓦帝尼"), ("エスワティニ",), "Mbabane", "姆巴巴内", "ムババーネ"),
    ("MG", "MDG", -19.0, 47.0, ("Madagascar",), ("马达加斯加", "馬達加斯加"), ("マダガスカル",), "Antananarivo", "塔那那利佛", "アンタナナリボ"),
    ("MU", "MUS", -20.3, 57.6, ("Mauritius",), ("毛里求斯", "模里西斯"), ("モーリシャス",), "Port Louis", "路易港", "ポートルイ"),
    ("SC", "SYC", -4.7, 55.5, ("Seychelles",), ("塞舌尔", "塞席爾"), ("セーシェル",), "Victoria", "维多利亚", "ヴィクトリア"),
    ("CA", "CAN", 56.0, -106.0, ("Canada", "Canadian"), ("加拿大", "加方"), ("カナダ", "加"), "Ottawa", "渥太华", "オタワ"),
    ("MX", "MEX", 23.5, -102.0, ("Mexico", "Mexican"), ("墨西哥",), ("メキシコ", "墨西哥"), "Mexico City", "墨西哥城", "メキシコシティ"),
    ("GT", "GTM", 15.5, -90.3, ("Guatemala",), ("危地马拉", "瓜地馬拉"), ("グアテマラ",), "Guatemala City", "危地马拉城", "グアテマラシティ"),
    ("BZ", "BLZ", 17.2, -88.7, ("Belize",), ("伯利兹", "貝里斯"), ("ベリーズ",), "Belmopan", "贝尔莫潘", "ベルモパン"),
    ("SV", "SLV", 13.8, -88.9, ("El Salvador",), ("萨尔瓦多", "薩爾瓦多"), ("エルサルバドル",), "San Salvador", "圣萨尔瓦多", "サンサルバドル"),
    ("HN", "HND", 14.8, -86.6, ("Honduras",), ("洪都拉斯", "宏都拉斯"), ("ホンジュラス",), "Tegucigalpa", "特古西加尔巴", "テグシガルパ"),
    ("NI", "NIC", 12.9, -85.2, ("Nicaragua",), ("尼加拉瓜",), ("ニカラグア",), "Managua", "马那瓜", "マナグア"),
    ("CR", "CRI", 9.9, -84.2, ("Costa Rica",), ("哥斯达黎加", "哥斯大黎加"), ("コスタリカ",), "San Jose", "圣何塞", "サンホセ"),
    ("PA", "PAN", 8.5, -80.1, ("Panama",), ("巴拿马",), ("パナマ",), "Panama City", "巴拿马城", "パナマシティ"),
    ("CU", "CUB", 21.5, -79.5, ("Cuba", "Cuban"), ("古巴",), ("キューバ",), "Havana", "哈瓦那", "ハバナ"),
    ("HT", "HTI", 19.0, -72.5, ("Haiti",), ("海地",), ("ハイチ",), "Port-au-Prince", "太子港", "ポルトープランス"),
    ("DO", "DOM", 18.9, -70.5, ("Dominican Republic",), ("多米尼加", "多明尼加"), ("ドミニカ共和国",), "Santo Domingo", "圣多明各", "サントドミンゴ"),
    ("JM", "JAM", 18.1, -77.3, ("Jamaica",), ("牙买加", "牙買加"), ("ジャマイカ",), "Kingston", "金斯敦", "キングストン"),
    ("TT", "TTO", 10.5, -61.3, ("Trinidad and Tobago",), ("特立尼达和多巴哥", "千里達"), ("トリニダード・トバゴ",), "Port of Spain", "西班牙港", "ポートオブスペイン"),
    ("BS", "BHS", 24.5, -77.5, ("Bahamas",), ("巴哈马", "巴哈馬"), ("バハマ",), "Nassau", "拿骚", "ナッソー"),
    ("BR", "BRA", -12.0, -52.0, ("Brazil", "Brazilian"), ("巴西", "巴方"), ("ブラジル", "巴西"), "Brasilia", "巴西利亚", "ブラジリア"),
    ("AR", "ARG", -35.0, -65.0, ("Argentina",), ("阿根廷",), ("アルゼンチン", "阿根廷"), "Buenos Aires", "布宜诺斯艾利斯", "ブエノスアイレス"),
    ("CL", "CHL", -33.5, -71.0, ("Chile",), ("智利",), ("チリ", "智利"), "Santiago", "圣地亚哥", "サンティアゴ"),
    ("PE", "PER", -9.5, -75.0, ("Peru",), ("秘鲁", "秘魯"), ("ペルー",), "Lima", "利马", "リマ"),
    ("CO", "COL", 4.0, -73.0, ("Colombia",), ("哥伦比亚", "哥倫比亞"), ("コロンビア",), "Bogota", "波哥大", "ボゴタ"),
    ("VE", "VEN", 7.0, -66.0, ("Venezuela",), ("委内瑞拉", "委內瑞拉"), ("ベネズエラ",), "Caracas", "加拉加斯", "カラカス"),
    ("EC", "ECU", -1.5, -78.5, ("Ecuador",), ("厄瓜多尔", "厄瓜多"), ("エクアドル",), "Quito", "基多", "キト"),
    ("BO", "BOL", -17.0, -64.5, ("Bolivia",), ("玻利维亚", "玻利維亞"), ("ボリビア",), "La Paz", "拉巴斯", "ラパス"),
    ("PY", "PRY", -23.5, -58.0, ("Paraguay",), ("巴拉圭",), ("パラグアイ",), "Asuncion", "亚松森", "アスンシオン"),
    ("UY", "URY", -33.0, -56.0, ("Uruguay",), ("乌拉圭", "烏拉圭"), ("ウルグアイ",), "Montevideo", "蒙得维的亚", "モンテビデオ"),
    ("GY", "GUY", 5.0, -59.0, ("Guyana",), ("圭亚那", "蓋亞那"), ("ガイアナ",), "Georgetown", "乔治敦", "ジョージタウン"),
    ("SR", "SUR", 4.0, -56.0, ("Suriname",), ("苏里南", "蘇利南"), ("スリナム",), "Paramaribo", "帕拉马里博", "パラマリボ"),
)


def _entry(iso2: str, iso3: str, lat: float, lon: float,
           en: tuple[str, ...], zh: tuple[str, ...], ja: tuple[str, ...],
           cap_en: str, cap_zh: str, cap_ja: str):
    tokens: list[tuple[str, bool]] = []
    for t in (*en, cap_en):
        t = t.strip()
        if len(t) >= 3:
            tokens.append((t, True))
    for t in (*zh, cap_zh):
        t = t.strip()
        if t:
            tokens.append((t, False))
    for t in (*ja, cap_ja):
        t = t.strip()
        if t and t not in {x[0] for x in tokens}:
            tokens.append((t, False))
    return {
        "iso2": iso2, "iso3": iso3, "lat": lat, "lon": lon, "tokens": tokens,
    }


@lru_cache(maxsize=1)
def _compiled():
    """编译匹配条目：按候选词长度降序（长词优先，防止 Niger 吃掉 Nigeria）。"""
    entries = []
    seen_iso = set()
    for row in _COUNTRIES:
        iso2 = row[0]
        if iso2 in seen_iso or iso2.startswith("_"):
            continue
        seen_iso.add(iso2)
        entries.append(_entry(*row))
    entry_index = {e["iso2"]: i for i, e in enumerate(entries)}
    # 长词优先（含词边界）
    flat: list[tuple[str, bool, dict]] = []
    for e in entries:
        for token, is_ascii in e["tokens"]:
            flat.append((token, is_ascii, e))
    flat.sort(key=lambda x: len(x[0]), reverse=True)
    ascii_patterns = [(re.compile(rf"(?<![A-Za-z]){re.escape(t)}(?![A-Za-z])", re.IGNORECASE), e)
                      for t, is_ascii, e in flat if is_ascii]
    cjk_tokens = [(t, e) for t, is_ascii, e in flat if not is_ascii]
    return entries, entry_index, ascii_patterns, cjk_tokens


def by_iso2() -> dict[str, dict]:
    entries, _, _, _ = _compiled()
    return {e["iso2"]: e for e in entries}


def match_countries(text: str) -> list[str]:
    """从文本中匹配国家/地区 ISO2。

    命中多个国家时全部返回（按目录顺序）；重叠命中只保留最长的一个：
    "Papua New Guinea" 不再额外命中 Guinea，"Guinea-Bissau" 不再额外命中 Guinea。
    """
    if not text:
        return []
    text = text[:1500]  # 摘要可能很长，限制扫描长度避免拖慢聚类
    _, entry_index, ascii_patterns, cjk_tokens = _compiled()
    matches: list[tuple[int, int, str]] = []  # (start, end, iso2)
    for rx, e in ascii_patterns:
        for m in rx.finditer(text):
            matches.append((m.start(), m.end(), e["iso2"]))
    for token, e in cjk_tokens:
        start = 0
        while True:
            idx = text.find(token, start)
            if idx < 0:
                break
            matches.append((idx, idx + len(token), e["iso2"]))
            start = idx + 1
    # 重叠抑制：按 (起点, 越长越先) 排序；与已保留区间重叠的丢弃
    kept: list[tuple[int, int, str]] = []
    for start, end, iso2 in sorted(matches, key=lambda x: (x[0], -(x[1] - x[0]))):
        if any(start < k_end and k_start < end for k_start, k_end, _ in kept):
            continue
        kept.append((start, end, iso2))
    hits: list[str] = []
    seen: set[str] = set()
    for _, _, iso2 in sorted(kept, key=lambda x: entry_index.get(x[2], 1 << 30)):
        if iso2 not in seen:
            seen.add(iso2)
            hits.append(iso2)
    return hits


def representative_point(iso2: str) -> tuple[float, float] | None:
    e = by_iso2().get(iso2)
    return (e["lat"], e["lon"]) if e else None


def iso3_of(iso2: str) -> str | None:
    e = by_iso2().get(iso2)
    return e["iso3"] if e else None
