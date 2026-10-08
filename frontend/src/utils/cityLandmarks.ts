export interface CityLandmark { landmark: string; src: string; sourceUrl: string; author: string; license: string; licenseUrl: string; width: number; height: number; cropScale?: number }
// Wikimedia Commons photographs. Full provenance: public/media/cities/credits.json.
export const CITY_LANDMARKS: Record<string, CityLandmark> = {
  "beijing": {
    "landmark": "天坛祈年殿",
    "src": "/media/cities/beijing.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATemple_of_Heaven_-_Hall_of_Prayer_for_Good_Harvests.jpg",
    "author": "xiquinhosilva",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 893
  },
  "shanghai": {
    "landmark": "陆家嘴天际线",
    "src": "/media/cities/shanghai.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AShanghai-Skyline-52-Flusspanorama_mit_Oriental_Pearl_Tower-2012-gje.jpg",
    "author": "Gerd Eichmann",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 512
  },
  "guangzhou": {
    "landmark": "广州塔",
    "src": "/media/cities/guangzhou.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ACanton_Tower_-Guangzhou_-_panoramio.jpg",
    "author": "Charin ninsu",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "width": 960,
    "height": 639
  },
  "shenzhen": {
    "landmark": "平安金融中心",
    "src": "/media/cities/shenzhen.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File:Shenzhen_Skyline_Fuhua_Road_Ping_An_International_Finance_Center.jpg",
    "author": "Shihu7",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720,
    "cropScale": 1.375
  },
  "hongkong": {
    "landmark": "维多利亚港",
    "src": "/media/cities/hongkong.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AHong_Kong_Harbour_Night_2019-06-11.jpg",
    "author": "Benh LIEU SONG",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 454
  },
  "macau": {
    "landmark": "大三巴牌坊",
    "src": "/media/cities/macau.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AThe_Ruins_of_St._Paul%27s_in_Macau.jpg",
    "author": "BenjPhoto",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 692
  },
  "taipei": {
    "landmark": "台北101",
    "src": "/media/cities/taipei.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3A%E5%A4%95%E9%99%BD%E4%B8%8B%E7%9A%84%E5%8F%B0%E5%8C%97101.jpg",
    "author": "NHC",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1707
  },
  "chengdu": {
    "landmark": "安顺廊桥",
    "src": "/media/cities/chengdu.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AAnshun_Bridge_at_night.jpg",
    "author": "Travel Coffee Book",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 722
  },
  "chongqing": {
    "landmark": "洪崖洞",
    "src": "/media/cities/chongqing.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AHongyadong_night_lights_Chongqing.jpg",
    "author": "Lianguanlun",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 1440
  },
  "wuhan": {
    "landmark": "黄鹤楼",
    "src": "/media/cities/wuhan.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AYellow_Crane_Tower%2C_Wuhan%2C_China1.jpg",
    "author": "Meraj Chhaya",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 540
  },
  "hangzhou": {
    "landmark": "雷峰塔",
    "src": "/media/cities/hangzhou.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ALeifeng_Pagoda%2C_Hangzhou.JPG",
    "author": "螺钉",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 720
  },
  "nanjing": {
    "landmark": "紫峰大厦",
    "src": "/media/cities/nanjing.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AZifengTower_Nanjing.jpg",
    "author": "zh:User:Shakiestone",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
    "width": 960,
    "height": 1200
  },
  "xian": {
    "landmark": "大雁塔",
    "src": "/media/cities/xian.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AGiant_Wild_Goose_Pagoda_%2854075270800%29.jpg",
    "author": "xiquinhosilva",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 1440
  },
  "tianjin": {
    "landmark": "天津之眼",
    "src": "/media/cities/tianjin.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATianjin_Eye.jpg",
    "author": "David Hulme",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 720
  },
  "qingdao": {
    "landmark": "栈桥回澜阁",
    "src": "/media/cities/qingdao.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AQingdao_Zhanqiao.jpg",
    "author": "Vitsuha",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "urumqi": {
    "landmark": "国际大巴扎",
    "src": "/media/cities/urumqi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3A%E6%96%B0%E7%96%86%E5%9B%BD%E9%99%85%E5%A4%A7%E5%B7%B4%E6%89%8E%E6%98%AF%E4%B9%8C%E9%B2%81%E6%9C%A8%E9%BD%90%E6%96%B0%E5%8D%81%E6%99%AF.jpg",
    "author": "HaziiDozen",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1280
  },
  "tokyo": {
    "landmark": "东京晴空塔",
    "src": "/media/cities/tokyo.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATokyoSkyTree.jpg",
    "author": "Douglas P. Perkins",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "width": 960,
    "height": 720
  },
  "seoul": {
    "landmark": "景福宫",
    "src": "/media/cities/seoul.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File:Front_view_of_the_Imperial_Throne_Hall_Geunjeongjeon_at_Gyeongbokgung_Palace_with_blue_sky_in_Seoul.jpg",
    "author": "Basile Morin",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 540
  },
  "singapore": {
    "landmark": "滨海湾金沙",
    "src": "/media/cities/singapore.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMarina_Bay_Sands_Night_Panorama.jpg",
    "author": "Lanneixi",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 383
  },
  "bangkok": {
    "landmark": "郑王庙",
    "src": "/media/cities/bangkok.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AWat_Arun_Bangkok.jpg",
    "author": "Cun Cun",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1280
  },
  "kualalumpur": {
    "landmark": "双子塔",
    "src": "/media/cities/kualalumpur.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APetronas_Twin_Tower_in_Kuala_Lumpur.jpg",
    "author": "Amirulhzm",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 500,
    "height": 667
  },
  "hanoi": {
    "landmark": "镇国寺",
    "src": "/media/cities/hanoi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATran_Quoc_Pagoda%2C_Hanoi%2C_Vietnam%2C_20240204_1404_5798.jpg",
    "author": "Jakub Hałun",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 1438
  },
  "manila": {
    "landmark": "马尼拉大教堂",
    "src": "/media/cities/manila.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AManila_Cathedral_.jpg",
    "author": "14macgirl",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 453,
    "height": 604
  },
  "jakarta": {
    "landmark": "国家纪念碑",
    "src": "/media/cities/jakarta.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AJakarta_-_National_Monument.jpg",
    "author": "Indies1",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 1554
  },
  "delhi": {
    "landmark": "印度门",
    "src": "/media/cities/delhi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AINDIA_GATE_IN_DELHI.jpg",
    "author": "Rohan Thangaraj",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1062
  },
  "mumbai": {
    "landmark": "印度之门",
    "src": "/media/cities/mumbai.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMumbai_gateway_of_india.jpg",
    "author": "Prasad_Nigade",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 1024,
    "height": 768
  },
  "kathmandu": {
    "landmark": "博达哈大佛塔",
    "src": "/media/cities/kathmandu.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABoudhanath_Kathmandu.jpg",
    "author": "RajatP1",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 727
  },
  "dubai": {
    "landmark": "哈利法塔",
    "src": "/media/cities/dubai.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABurj_Khalifa_%28worlds_tallest_building%29_and_the_Dubai_skyline_%2825781049892%29.jpg",
    "author": "imran shahabuddin",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 641
  },
  "riyadh": {
    "landmark": "王国中心",
    "src": "/media/cities/riyadh.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AKingdomcentreinriyadhsaudiarabia.JPG",
    "author": "King Eliot",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 1305
  },
  "istanbul": {
    "landmark": "圣索菲亚大教堂",
    "src": "/media/cities/istanbul.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AIMG_Hagia_Sophia_exterior.jpg",
    "author": "Bombon mi",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 726
  },
  "moscow": {
    "landmark": "圣瓦西里大教堂",
    "src": "/media/cities/moscow.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASaint_basils_cathedral.jpg",
    "author": "okruz",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1151
  },
  "london": {
    "landmark": "威斯敏斯特宫",
    "src": "/media/cities/london.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APalace_of_Westminster_-_wide_panorama_shot_from_Albert_Embankment%2C_March_2024_%28cropped%29.jpg",
    "author": "Jdforrester",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 375
  },
  "paris": {
    "landmark": "埃菲尔铁塔",
    "src": "/media/cities/paris.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASkyline_of_Paris_with_the_Eiffel_Tower.jpg",
    "author": "DiscoA340",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 500,
    "height": 667
  },
  "berlin": {
    "landmark": "勃兰登堡门",
    "src": "/media/cities/berlin.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABrandenburg_Gate.jpg",
    "author": "Wolfgang Staudt from Saarbruecken, Germany",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 638
  },
  "rome": {
    "landmark": "罗马斗兽场",
    "src": "/media/cities/rome.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AExterior_of_Roman_Colosseum.jpg",
    "author": "Formermanas",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "madrid": {
    "landmark": "大都会大厦",
    "src": "/media/cities/madrid.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMetropolis_Building_in_madrid.jpg",
    "author": "Σπάρτακος",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 1139
  },
  "newyork": {
    "landmark": "帝国大厦",
    "src": "/media/cities/newyork.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ANew_York_City_skyline_with_Empire_State_Building_1.jpg",
    "author": "Storylanding",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 640
  },
  "losangeles": {
    "landmark": "洛杉矶天际线",
    "src": "/media/cities/losangeles.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ADowntown_Los_Angeles_Skyline.jpg",
    "author": "Basil D Soufi",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 640
  },
  "sanfrancisco": {
    "landmark": "金门大桥",
    "src": "/media/cities/sanfrancisco.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AGolden_Gate_Bridge_panorama.jpg",
    "author": "Narpas",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "chicago": {
    "landmark": "威利斯大厦",
    "src": "/media/cities/chicago.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASkyline_of_Chicago_with_Willis_tower.jpg",
    "author": "Doug Siefken from Chicago, USA",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 1280,
    "height": 950
  },
  "toronto": {
    "landmark": "加拿大国家电视塔",
    "src": "/media/cities/toronto.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AToronto-CN-tower-and-Canadian-flag-skyline.jpg",
    "author": "Jchmrt",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "vancouver": {
    "landmark": "加拿大广场",
    "src": "/media/cities/vancouver.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ACanada_Place_Vancouver.jpg",
    "author": "DI Florian Fuchs",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "width": 960,
    "height": 720
  },
  "mexicocity": {
    "landmark": "艺术宫",
    "src": "/media/cities/mexicocity.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APalacio_de_Bellas_Artes_%28Ciudad_de_M%C3%A9xico%29.jpg",
    "author": "Pequeño mar",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 1280,
    "height": 960
  },
  "saopaulo": {
    "landmark": "奥克塔维奥·弗里亚斯大桥",
    "src": "/media/cities/saopaulo.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APonte_Oct%C3%A1vio_Frias_de_Oliveira%2C_S%C3%A3o_Paulo%2C_Brasil.jpg",
    "author": "ikedaleo",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 639
  },
  "buenosaires": {
    "landmark": "布宜诺斯艾利斯方尖碑",
    "src": "/media/cities/buenosaires.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABuenos_Aires_Obelisco.jpg",
    "author": "AKL121",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "cairo": {
    "landmark": "开罗塔",
    "src": "/media/cities/cairo.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ACairo_Tower_Egypt.jpg",
    "author": "Nesrine Elkhatib",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 500,
    "height": 625
  },
  "nairobi": {
    "landmark": "肯雅塔国际会议中心",
    "src": "/media/cities/nairobi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AKenyatta_International_Convention_Centre.jpg",
    "author": "Francis Akuka for the Wikimedia Foundation",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 640
  },
  "johannesburg": {
    "landmark": "庞特城市公寓",
    "src": "/media/cities/johannesburg.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APonte_City_Apartments_Johannesburg.jpg",
    "author": "fiverlocker",
    "license": "CC BY-SA 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "width": 960,
    "height": 638
  },
  "capetown": {
    "landmark": "桌山",
    "src": "/media/cities/capetown.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AG%C3%B3ra_Sto%C5%82owa_%E2%80%93_Table_Mountain%2C_Capetown%2C_South_Africa%2C_panoramic_view.jpg",
    "author": "Krigore",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 185
  },
  "sydney": {
    "landmark": "悉尼歌剧院",
    "src": "/media/cities/sydney.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMC_Sydney_Opera_House.jpg",
    "author": "Christian Mehlführer, User:Chmehl",
    "license": "CC BY 2.5",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.5",
    "width": 960,
    "height": 327
  },
  "melbourne": {
    "landmark": "弗林德斯街车站",
    "src": "/media/cities/melbourne.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AFlinders_Street_Station.jpg",
    "author": "Woozifi",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 720
  },
  "auckland": {
    "landmark": "天空塔",
    "src": "/media/cities/auckland.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASky_Tower_%28Auckland%29_%282%29.jpg",
    "author": "Radosław Botev",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0/",
    "width": 960,
    "height": 1280
  }
};
