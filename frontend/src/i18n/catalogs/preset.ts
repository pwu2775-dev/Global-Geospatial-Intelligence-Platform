/**
 * 顶栏图层预设：短按钮名、说明、组内条目，以及弹层操作文案。
 * 条目 id 与 PresetSwitcher 的图层 id 对应，渲染期再取文案。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const PRESET_UI: Record<string, Trio> = {
  "aviation.label": r("航空", "Aviation", "航空"),
  "aviation.desc": r("实时航班、全球航线网、机场", "Live flights, global airways, airports", "ライブ便、世界の航空路網、空港"),
  "aviation.i.aircraft": r("实时航班 (ADS-B)", "Live flights (ADS-B)", "ライブ便（ADS-B）"),
  "aviation.i.routes-air": r("全球航空航线网", "Global airway network", "世界の航空路網"),
  "aviation.i.infrastructure-airports": r("主要机场", "Major airports", "主要空港"),

  "maritime.label": r("航海", "Maritime", "航海"),
  "maritime.desc": r(
    "实时船舶、海运走廊、港口、航海标记、海浪与海流",
    "Live vessels, sea corridors, ports, seamarks, waves and currents",
    "ライブ船舶、海上回廊、港湾、航路標識、波浪と海流",
  ),
  "maritime.i.ships": r("实时船舶 (AIS)", "Live vessels (AIS)", "ライブ船舶（AIS）"),
  "maritime.i.routes-sea": r("主要海运走廊", "Major sea corridors", "主要海上回廊"),
  "maritime.i.infrastructure-ports": r("港口", "Ports", "港湾"),
  "maritime.i.infrastructure-seamarks": r("航海标记", "Seamarks", "航路標識"),
  "maritime.i.weather-waves": r("海浪", "Waves", "波浪"),
  "maritime.i.weather-ocean-current": r("海流", "Ocean currents", "海流"),

  "weather.label": r("气象", "Weather", "気象"),
  "weather.desc": r(
    "风场、温度、云量、降水雷达、台风、官方预警、空气质量",
    "Wind, temperature, clouds, radar, cyclones, official alerts, air quality",
    "風、気温、雲量、降水レーダー、台風、公式警報、大気質",
  ),
  "weather.i.weather-wind": r("风场粒子", "Wind particles", "風の粒子"),
  "weather.i.weather-temperature": r("温度", "Temperature", "気温"),
  "weather.i.weather-clouds": r("云量", "Cloud cover", "雲量"),
  "weather.i.osint-radar": r("降水雷达", "Precipitation radar", "降水レーダー"),
  "weather.i.weather-cyclones": r("台风/飓风路径", "Typhoon/hurricane tracks", "台風/ハリケーン経路"),
  "weather.i.weather-alerts": r("官方气象预警(美国)", "Official weather alerts (US)", "公式気象警報（米国）"),
  "weather.i.osint-airquality": r("城市空气质量", "City air quality", "都市の大気質"),

  "climate.label": r("气候", "Climate", "気候"),
  "climate.desc": r(
    "全球温度场、海冰、海流、空气质量、台风；详细指标与趋势见左侧「气候」标签",
    "Global temperature, sea ice, currents, air quality, cyclones. Metrics and trends are on the Climate tab.",
    "世界の気温、海氷、海流、大気質、台風。詳細と傾向は左の「気候」タブ。",
  ),
  "climate.i.weather-temperature": r("温度分布", "Temperature field", "気温分布"),
  "climate.i.weather-sea-ice": r("两极海冰", "Polar sea ice", "両極の海氷"),
  "climate.i.weather-ocean-current": r("海流", "Ocean currents", "海流"),
  "climate.i.osint-airquality": r("城市空气质量", "City air quality", "都市の大気質"),
  "climate.i.weather-cyclones": r("台风/飓风路径", "Typhoon/hurricane tracks", "台風/ハリケーン経路"),

  "space.label": r("航天", "Space", "宇宙"),
  "space.desc": r("在轨航天器、航天发射场、近期发射计划", "Orbital spacecraft, launch sites, upcoming launches", "軌道上の宇宙機、射場、直近の打上げ"),
  "space.i.space-satellites": r("在轨航天器 (SGP4)", "Orbital spacecraft (SGP4)", "軌道上の宇宙機（SGP4）"),
  "space.i.space-launch": r("航天发射场", "Launch sites", "射場"),
  "space.i.space-launch-events": r("近期发射计划", "Upcoming launches", "直近の打上げ計画"),

  "infra.label": r("基础设施", "Infrastructure", "インフラ"),
  "infra.desc": r("机场/港口/铁路/海缆/数据中心/核电", "Airports, ports, rail, cables, data centers, nuclear", "空港、港湾、鉄道、海底ケーブル、データセンター、原子力"),
  "infra.i.infrastructure-airports": r("机场", "Airports", "空港"),
  "infra.i.infrastructure-ports": r("港口", "Ports", "港湾"),
  "infra.i.infrastructure-railways": r("铁路网", "Rail network", "鉄道網"),
  "infra.i.strategic-cables": r("海底光缆", "Submarine cables", "海底ケーブル"),
  "infra.i.strategic-datacenters": r("数据中心", "Data centers", "データセンター"),
  "infra.i.strategic-nuclear": r("核电站", "Nuclear plants", "原子力発電所"),

  "military.label": r("军事", "Military", "軍事"),
  "military.desc": r("军用航空器、军事基地、核设施", "Military aircraft, bases, nuclear sites", "軍用機、軍事基地、核施設"),
  "military.i.mil-aircraft": r("军用航空器 (公开 ADS-B)", "Military aircraft (public ADS-B)", "軍用機（公開 ADS-B）"),
  "military.i.mil-bases": r("军事基地", "Military bases", "軍事基地"),
  "military.i.mil-nuclear": r("军事核设施", "Military nuclear sites", "軍事核施設"),

  "hazard.label": r("灾害", "Hazard", "災害"),
  "hazard.desc": r(
    "地震、火山、台风、活动火点、NASA 自然事件、气象预警",
    "Quakes, volcanoes, cyclones, active fires, NASA events, weather alerts",
    "地震、火山、台風、活動火災、NASA の自然事象、気象警報",
  ),
  "hazard.i.osint-quakes": r("地震 (USGS)", "Earthquakes (USGS)", "地震（USGS）"),
  "hazard.i.osint-volcanoes": r("火山", "Volcanoes", "火山"),
  "hazard.i.weather-cyclones": r("台风/飓风", "Typhoon/hurricane", "台風/ハリケーン"),
  "hazard.i.osint-fires": r("活动火点", "Active fires", "活動火災"),
  "hazard.i.osint-eonet": r("自然事件 (NASA EONET)", "Natural events (NASA EONET)", "自然事象（NASA EONET）"),
  "hazard.i.weather-alerts": r("官方气象预警(美国)", "Official weather alerts (US)", "公式気象警報（米国）"),

  "energy.label": r("能源", "Energy", "エネルギー"),
  "energy.desc": r(
    "风电、光伏、火电、核电、油田、电网与实时负荷",
    "Wind, solar, thermal, nuclear, oil, grid and live load",
    "風力、太陽光、火力、原子力、油田、送電網とリアルタイム負荷",
  ),
  "energy.i.energy-wind": r("风力发电", "Wind power", "風力発電"),
  "energy.i.energy-solar": r("太阳能", "Solar power", "太陽光発電"),
  "energy.i.energy-thermal": r("火力发电", "Thermal power", "火力発電"),
  "energy.i.strategic-nuclear": r("核电站", "Nuclear plants", "原子力発電所"),
  "energy.i.strategic-oil": r("油田", "Oil fields", "油田"),
  "energy.i.strategic-offshore": r("海上平台", "Offshore platforms", "海上プラットフォーム"),
  "energy.i.energy-grid-lines": r("输电网", "Transmission grid", "送電網"),
  "energy.i.energy-live-power": r("实时负荷(美/英)", "Live load (US/UK)", "リアルタイム負荷（米/英）"),

  "surveillance.label": r("监控", "Surveillance", "監視"),
  "surveillance.desc": r(
    "全球交通摄像头与直播画面(1 万余路)、芬兰道路传感器",
    "Global traffic cameras and live views (10,000+), Finland road sensors",
    "世界の交通カメラとライブ映像（1万超）、フィンランド道路センサー",
  ),
  "surveillance.i.osint-cctv": r(
    "监控画面 (交通局快照 + 直播)",
    "Camera feeds (agency snapshots + live)",
    "監視映像（当局スナップショットとライブ）",
  ),
  "surveillance.i.road-tms": r("芬兰道路交通传感器", "Finland road sensors", "フィンランド道路センサー"),

  "research.label": r("科研", "Research", "研究"),
  "research.desc": r("极地科考站、射电/光学望远镜、发射场", "Polar stations, radio and optical telescopes, launch sites", "極地基地、電波・光学望遠鏡、射場"),
  "research.i.research-polar": r("极地科考站", "Polar stations", "極地観測基地"),
  "research.i.research-radio": r("射电望远镜/DSN", "Radio telescopes/DSN", "電波望遠鏡/DSN"),
  "research.i.research-observatory": r("光学天文台", "Optical observatories", "光学天文台"),
  "research.i.space-launch": r("航天发射场", "Launch sites", "射場"),
  "research.i.strategic-special": r("战略设施", "Strategic sites", "戦略施設"),

  undo: r("撤销", "Undo", "元に戻す"),
  undoTitle: r("撤销最近一次预设操作", "Undo the latest preset action", "直前のプリセット操作を元に戻す"),
  named: r("{{label}}预设", "{{label}} preset", "{{label}}プリセット"),
  onCount: r("{{on}} / {{total}} 已开", "{{on}} / {{total}} on", "{{on}} / {{total}} オン"),
  clickActions: r("点击查看操作", "Click for actions", "クリックして操作"),
  clickSwitch: r("点击切换到该组合", "Click to switch to this set", "クリックしてこの組み合わせに切替"),
  combo: r("{{label}}图层组合", "{{label}} layer set", "{{label}}レイヤーセット"),
  stateOn: r("已开", "On", "オン"),
  stateOff: r("未开", "Off", "オフ"),
  allOn: r("这组已全部开启", "All layers in this set are on", "このセットはすべてオン"),
  openSet: r("打开这组（{{n}} 个）", "Open this set ({{n}})", "このセットを開く（{{n}}）"),
  fillSet: r("补齐这组（再开 {{n}} 个）", "Fill this set ({{n}} more)", "このセットを補完（あと {{n}}）"),
  only: r("只保留这组", "Keep only this set", "このセットだけ残す"),
  closeSet: r("关闭这组", "Close this set", "このセットを閉じる"),
  note: r(
    "「只保留这组」会关闭其他所有图层；与其他组共用的图层（如台风路径）关闭这组时也会关掉。操作后可点顶栏的「撤销」恢复。",
    "“Keep only this set” turns every other layer off. Layers shared with another set (such as cyclone tracks) also turn off when you close this set. Use Undo in the header to restore.",
    "「このセットだけ残す」は他のレイヤーをすべて閉じます。他のセットと共有するレイヤー（台風経路など）は、このセットを閉じると一緒にオフになります。ヘッダーの「元に戻す」で戻せます。",
  ),
  chooseMode: r("选择预设应用方式", "Choose how to apply the preset", "プリセットの適用方法を選択"),
  applyNamed: r("应用「{{label}}」预设", "Apply the “{{label}}” preset", "「{{label}}」プリセットを適用"),
  merge: r("叠加现有图层", "Add to current layers", "既存レイヤーに重ねる"),
  replace: r("替换现有图层", "Replace current layers", "既存レイヤーを置き換え"),
  cancel: r("取消", "Cancel", "キャンセル"),
};
