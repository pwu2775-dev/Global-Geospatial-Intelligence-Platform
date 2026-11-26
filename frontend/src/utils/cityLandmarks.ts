import { landmarkZh } from "../i18n/catalogs/cities";

export interface CityLandmark { landmark: string; src: string; sourceUrl: string; author: string; license: string; licenseUrl: string; width: number; height: number; cropScale?: number }
// Wikimedia Commons photographs. Full provenance: public/media/cities/credits.json.
export const CITY_LANDMARKS: Record<string, CityLandmark> = {
  "beijing": {
    "landmark": landmarkZh("beijing"),
    "src": "/media/cities/beijing.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATemple_of_Heaven_-_Hall_of_Prayer_for_Good_Harvests.jpg",
    "author": "xiquinhosilva",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 893
  },
  "shanghai": {
    "landmark": landmarkZh("shanghai"),
    "src": "/media/cities/shanghai.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AShanghai-Skyline-52-Flusspanorama_mit_Oriental_Pearl_Tower-2012-gje.jpg",
    "author": "Gerd Eichmann",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 512
  },
  "guangzhou": {
    "landmark": landmarkZh("guangzhou"),
    "src": "/media/cities/guangzhou.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ACanton_Tower_-Guangzhou_-_panoramio.jpg",
    "author": "Charin ninsu",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "width": 960,
    "height": 639
  },
  "shenzhen": {
    "landmark": landmarkZh("shenzhen"),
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
    "landmark": landmarkZh("hongkong"),
    "src": "/media/cities/hongkong.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AHong_Kong_Harbour_Night_2019-06-11.jpg",
    "author": "Benh LIEU SONG",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 454
  },
  "macau": {
    "landmark": landmarkZh("macau"),
    "src": "/media/cities/macau.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AThe_Ruins_of_St._Paul%27s_in_Macau.jpg",
    "author": "BenjPhoto",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 692
  },
  "taipei": {
    "landmark": landmarkZh("taipei"),
    "src": "/media/cities/taipei.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3A%E5%A4%95%E9%99%BD%E4%B8%8B%E7%9A%84%E5%8F%B0%E5%8C%97101.jpg",
    "author": "NHC",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1707
  },
  "chengdu": {
    "landmark": landmarkZh("chengdu"),
    "src": "/media/cities/chengdu.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AAnshun_Bridge_at_night.jpg",
    "author": "Travel Coffee Book",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 722
  },
  "chongqing": {
    "landmark": landmarkZh("chongqing"),
    "src": "/media/cities/chongqing.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AHongyadong_night_lights_Chongqing.jpg",
    "author": "Lianguanlun",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 1440
  },
  "wuhan": {
    "landmark": landmarkZh("wuhan"),
    "src": "/media/cities/wuhan.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AYellow_Crane_Tower%2C_Wuhan%2C_China1.jpg",
    "author": "Meraj Chhaya",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 540
  },
  "hangzhou": {
    "landmark": landmarkZh("hangzhou"),
    "src": "/media/cities/hangzhou.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ALeifeng_Pagoda%2C_Hangzhou.JPG",
    "author": "螺钉",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 720
  },
  "nanjing": {
    "landmark": landmarkZh("nanjing"),
    "src": "/media/cities/nanjing.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AZifengTower_Nanjing.jpg",
    "author": "zh:User:Shakiestone",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
    "width": 960,
    "height": 1200
  },
  "xian": {
    "landmark": landmarkZh("xian"),
    "src": "/media/cities/xian.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AGiant_Wild_Goose_Pagoda_%2854075270800%29.jpg",
    "author": "xiquinhosilva",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 1440
  },
  "tianjin": {
    "landmark": landmarkZh("tianjin"),
    "src": "/media/cities/tianjin.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATianjin_Eye.jpg",
    "author": "David Hulme",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 720
  },
  "qingdao": {
    "landmark": landmarkZh("qingdao"),
    "src": "/media/cities/qingdao.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AQingdao_Zhanqiao.jpg",
    "author": "Vitsuha",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "urumqi": {
    "landmark": landmarkZh("urumqi"),
    "src": "/media/cities/urumqi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3A%E6%96%B0%E7%96%86%E5%9B%BD%E9%99%85%E5%A4%A7%E5%B7%B4%E6%89%8E%E6%98%AF%E4%B9%8C%E9%B2%81%E6%9C%A8%E9%BD%90%E6%96%B0%E5%8D%81%E6%99%AF.jpg",
    "author": "HaziiDozen",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1280
  },
  "tokyo": {
    "landmark": landmarkZh("tokyo"),
    "src": "/media/cities/tokyo.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATokyoSkyTree.jpg",
    "author": "Douglas P. Perkins",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "width": 960,
    "height": 720
  },
  "seoul": {
    "landmark": landmarkZh("seoul"),
    "src": "/media/cities/seoul.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File:Front_view_of_the_Imperial_Throne_Hall_Geunjeongjeon_at_Gyeongbokgung_Palace_with_blue_sky_in_Seoul.jpg",
    "author": "Basile Morin",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 540
  },
  "singapore": {
    "landmark": landmarkZh("singapore"),
    "src": "/media/cities/singapore.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMarina_Bay_Sands_Night_Panorama.jpg",
    "author": "Lanneixi",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 383
  },
  "bangkok": {
    "landmark": landmarkZh("bangkok"),
    "src": "/media/cities/bangkok.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AWat_Arun_Bangkok.jpg",
    "author": "Cun Cun",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1280
  },
  "kualalumpur": {
    "landmark": landmarkZh("kualalumpur"),
    "src": "/media/cities/kualalumpur.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APetronas_Twin_Tower_in_Kuala_Lumpur.jpg",
    "author": "Amirulhzm",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 500,
    "height": 667
  },
  "hanoi": {
    "landmark": landmarkZh("hanoi"),
    "src": "/media/cities/hanoi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ATran_Quoc_Pagoda%2C_Hanoi%2C_Vietnam%2C_20240204_1404_5798.jpg",
    "author": "Jakub Hałun",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 1438
  },
  "manila": {
    "landmark": landmarkZh("manila"),
    "src": "/media/cities/manila.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AManila_Cathedral_.jpg",
    "author": "14macgirl",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 453,
    "height": 604
  },
  "jakarta": {
    "landmark": landmarkZh("jakarta"),
    "src": "/media/cities/jakarta.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AJakarta_-_National_Monument.jpg",
    "author": "Indies1",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 1554
  },
  "delhi": {
    "landmark": landmarkZh("delhi"),
    "src": "/media/cities/delhi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AINDIA_GATE_IN_DELHI.jpg",
    "author": "Rohan Thangaraj",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1062
  },
  "mumbai": {
    "landmark": landmarkZh("mumbai"),
    "src": "/media/cities/mumbai.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMumbai_gateway_of_india.jpg",
    "author": "Prasad_Nigade",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 1024,
    "height": 768
  },
  "kathmandu": {
    "landmark": landmarkZh("kathmandu"),
    "src": "/media/cities/kathmandu.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABoudhanath_Kathmandu.jpg",
    "author": "RajatP1",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 727
  },
  "dubai": {
    "landmark": landmarkZh("dubai"),
    "src": "/media/cities/dubai.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABurj_Khalifa_%28worlds_tallest_building%29_and_the_Dubai_skyline_%2825781049892%29.jpg",
    "author": "imran shahabuddin",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 641
  },
  "riyadh": {
    "landmark": landmarkZh("riyadh"),
    "src": "/media/cities/riyadh.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AKingdomcentreinriyadhsaudiarabia.JPG",
    "author": "King Eliot",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 1305
  },
  "istanbul": {
    "landmark": landmarkZh("istanbul"),
    "src": "/media/cities/istanbul.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AIMG_Hagia_Sophia_exterior.jpg",
    "author": "Bombon mi",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 726
  },
  "moscow": {
    "landmark": landmarkZh("moscow"),
    "src": "/media/cities/moscow.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASaint_basils_cathedral.jpg",
    "author": "okruz",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 1151
  },
  "london": {
    "landmark": landmarkZh("london"),
    "src": "/media/cities/london.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APalace_of_Westminster_-_wide_panorama_shot_from_Albert_Embankment%2C_March_2024_%28cropped%29.jpg",
    "author": "Jdforrester",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "width": 960,
    "height": 375
  },
  "paris": {
    "landmark": landmarkZh("paris"),
    "src": "/media/cities/paris.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASkyline_of_Paris_with_the_Eiffel_Tower.jpg",
    "author": "DiscoA340",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 500,
    "height": 667
  },
  "berlin": {
    "landmark": landmarkZh("berlin"),
    "src": "/media/cities/berlin.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABrandenburg_Gate.jpg",
    "author": "Wolfgang Staudt from Saarbruecken, Germany",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 960,
    "height": 638
  },
  "rome": {
    "landmark": landmarkZh("rome"),
    "src": "/media/cities/rome.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AExterior_of_Roman_Colosseum.jpg",
    "author": "Formermanas",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "madrid": {
    "landmark": landmarkZh("madrid"),
    "src": "/media/cities/madrid.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMetropolis_Building_in_madrid.jpg",
    "author": "Σπάρτακος",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 1139
  },
  "newyork": {
    "landmark": landmarkZh("newyork"),
    "src": "/media/cities/newyork.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ANew_York_City_skyline_with_Empire_State_Building_1.jpg",
    "author": "Storylanding",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 640
  },
  "losangeles": {
    "landmark": landmarkZh("losangeles"),
    "src": "/media/cities/losangeles.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ADowntown_Los_Angeles_Skyline.jpg",
    "author": "Basil D Soufi",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 640
  },
  "sanfrancisco": {
    "landmark": landmarkZh("sanfrancisco"),
    "src": "/media/cities/sanfrancisco.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AGolden_Gate_Bridge_panorama.jpg",
    "author": "Narpas",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "chicago": {
    "landmark": landmarkZh("chicago"),
    "src": "/media/cities/chicago.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASkyline_of_Chicago_with_Willis_tower.jpg",
    "author": "Doug Siefken from Chicago, USA",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "width": 1280,
    "height": 950
  },
  "toronto": {
    "landmark": landmarkZh("toronto"),
    "src": "/media/cities/toronto.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AToronto-CN-tower-and-Canadian-flag-skyline.jpg",
    "author": "Jchmrt",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "vancouver": {
    "landmark": landmarkZh("vancouver"),
    "src": "/media/cities/vancouver.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ACanada_Place_Vancouver.jpg",
    "author": "DI Florian Fuchs",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "width": 960,
    "height": 720
  },
  "mexicocity": {
    "landmark": landmarkZh("mexicocity"),
    "src": "/media/cities/mexicocity.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APalacio_de_Bellas_Artes_%28Ciudad_de_M%C3%A9xico%29.jpg",
    "author": "Pequeño mar",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 1280,
    "height": 960
  },
  "saopaulo": {
    "landmark": landmarkZh("saopaulo"),
    "src": "/media/cities/saopaulo.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APonte_Oct%C3%A1vio_Frias_de_Oliveira%2C_S%C3%A3o_Paulo%2C_Brasil.jpg",
    "author": "ikedaleo",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 639
  },
  "buenosaires": {
    "landmark": landmarkZh("buenosaires"),
    "src": "/media/cities/buenosaires.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ABuenos_Aires_Obelisco.jpg",
    "author": "AKL121",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 720
  },
  "cairo": {
    "landmark": landmarkZh("cairo"),
    "src": "/media/cities/cairo.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ACairo_Tower_Egypt.jpg",
    "author": "Nesrine Elkhatib",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 500,
    "height": 625
  },
  "nairobi": {
    "landmark": landmarkZh("nairobi"),
    "src": "/media/cities/nairobi.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AKenyatta_International_Convention_Centre.jpg",
    "author": "Francis Akuka for the Wikimedia Foundation",
    "license": "CC0 1.0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "width": 960,
    "height": 640
  },
  "johannesburg": {
    "landmark": landmarkZh("johannesburg"),
    "src": "/media/cities/johannesburg.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3APonte_City_Apartments_Johannesburg.jpg",
    "author": "fiverlocker",
    "license": "CC BY-SA 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "width": 960,
    "height": 638
  },
  "capetown": {
    "landmark": landmarkZh("capetown"),
    "src": "/media/cities/capetown.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AG%C3%B3ra_Sto%C5%82owa_%E2%80%93_Table_Mountain%2C_Capetown%2C_South_Africa%2C_panoramic_view.jpg",
    "author": "Krigore",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "width": 960,
    "height": 185
  },
  "sydney": {
    "landmark": landmarkZh("sydney"),
    "src": "/media/cities/sydney.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AMC_Sydney_Opera_House.jpg",
    "author": "Christian Mehlführer, User:Chmehl",
    "license": "CC BY 2.5",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.5",
    "width": 960,
    "height": 327
  },
  "melbourne": {
    "landmark": landmarkZh("melbourne"),
    "src": "/media/cities/melbourne.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3AFlinders_Street_Station.jpg",
    "author": "Woozifi",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "width": 960,
    "height": 720
  },
  "auckland": {
    "landmark": landmarkZh("auckland"),
    "src": "/media/cities/auckland.jpg",
    "sourceUrl": "https://commons.wikimedia.org/wiki/File%3ASky_Tower_%28Auckland%29_%282%29.jpg",
    "author": "Radosław Botev",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0/",
    "width": 960,
    "height": 1280
  }
};
