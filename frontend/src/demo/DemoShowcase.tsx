/**
 * 在线演示首页的「向下滚动」介绍区：
 * 工作区交互预览 + 非对称能力画廊 + 开放架构概览 + 轨道极光氛围下载横幅 + 图片署名与法律页脚。
 * 只在演示构建里渲染（调用方用 isDemo 常量守卫，普通构建会把本组件整个摇掉）。
 * 配图由 scripts/demo/build-demo.mjs 从 docs/images 与 scripts/demo/assets/showcase-photos 拷到站点根的 showcase/ 目录。
 */
import { useEffect, useRef, useState } from "react";
import { useCatalog, type Trio } from "../i18n/catalog";
import { RELEASES_URL } from "./DemoUi";

const REPO_URL = "https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform";
const STORE_URL = "https://apps.microsoft.com/detail/9N6HH77N1RQT";

const PHOTO_CREDITS = [
  {
    id: "iss",
    label: "ISS071-E-695419 (NASA JSC, PD)",
    url: "https://commons.wikimedia.org/wiki/File:Iss071e695419_(Sept_16,_2024)_---_The_city_lights_of_central_Asia_and_an_aurora_crowning_Earth%27s_horizon_are_pictured_in_this_photograph_from_the_International_Space_Station_as_it_orbited_264_miles_above_western_Kazak.jpg",
  },
  {
    id: "cyclone",
    label: "Hurricane Isabel from ISS (NASA JSC, PD)",
    url: "https://commons.wikimedia.org/wiki/File:Hurricane_Isabel_from_ISS.jpg",
  },
  {
    id: "landsat",
    label: "Delta Oasis, Kazakhstan (NASA Earth Observatory / USGS, PD)",
    url: "https://commons.wikimedia.org/wiki/File:A_Delta_Oasis_in_Southeastern_Kazakhstan.jpg",
  },
] as const;

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TEXT: Record<string, Trio> = {
  hint: r("向下滚动，了解更多", "Scroll down to learn more", "下へスクロールして詳細を見る"),
  eyebrow1: r("01 // 平台概览", "01 // PLATFORM OVERVIEW", "01 // プラットフォーム概要"),
  title: r("把全球公开情报放到同一张地图上", "Global open-source intelligence on one map", "世界のオープン情報を一枚の地図に"),
  lead: r(
    "GGIP 是一个开源的全球地理空间情报平台：飞机、船舶、卫星、气象、灾害、新闻、能源、金融与太阳系，几十个公开数据源在同一个二维 / 三维地球上联动。当前页面是只读的在线演示，数据来自定时快照。",
    "GGIP is an open-source global geospatial intelligence platform: aircraft, ships, satellites, weather, disasters, news, energy, finance and the solar system, with dozens of public data sources linked on one 2D / 3D globe. This page is a read-only online demo; data comes from periodic snapshots.",
    "GGIP はオープンソースの地理空間インテリジェンス・プラットフォームです。航空機、船舶、衛星、気象、災害、ニュース、エネルギー、金融、太陽系など数十の公開データソースを 2D / 3D 地球上で連携させます。このページは読み取り専用のオンラインデモで、データは定期スナップショットです。",
  ),
  wsTabsLabel: r("选择工作区预览", "Select workspace preview", "ワークスペースプレビューを選択"),
  "ws1.tag": r("二维 / 球面", "2D / GLOBE", "2D / 球面"),
  "ws1.t": r("多源实时态势画布", "Multi-source live canvas", "多ソース状況把握キャンバス"),
  "ws1.d": r(
    "基于 MapLibre GL 的二维与球面视图，同屏叠加 ADS-B 航班、AIS 船舶、降水雷达、晨昏线与地形晕渲。",
    "MapLibre GL 2D and globe views layering ADS-B flights, AIS vessels, precipitation radar, solar terminator and hillshade.",
    "MapLibre GL による 2D・球面ビュー。ADS-B 航空機、AIS 船舶、降水レーダー、昼夜境界線、陰影起伏を同一画面に重ねます。",
  ),
  "ws1.alt": r("GGIP 西欧上空实时态势地图，叠加航班、船舶与降水雷达", "GGIP live map over Western Europe with flights, vessels and precipitation radar", "西欧上空の GGIP リアルタイム地図（航空機・船舶・降水レーダー）"),
  "ws2.tag": r("三维地球", "3D GLOBE", "3D 地球"),
  "ws2.t": r("Cesium 地形与城市建筑", "Cesium terrain and 3D cities", "Cesium 地形と 3D 都市モデル"),
  "ws2.d": r(
    "平滑切换至 Cesium 三维地球，浏览全球三维地形、PLATEAU 等城市建筑白模与真实昼夜大气光影。",
    "Switch seamlessly to Cesium 3D Earth for global elevation relief, PLATEAU 3D urban models and realistic day/night atmosphere.",
    "Cesium 3D 地球へシームレスに切り替え、世界の 3D 地形、PLATEAU 都市モデル、リアルな昼夜大気表現を閲覧できます。",
  ),
  "ws2.alt": r("GGIP Cesium 三维地球中的东京城市建筑模型视图", "GGIP Cesium 3D globe showing Tokyo 3D building models", "GGIP Cesium 3D 地球での東京 3D 建築モデル表示"),
  "ws3.tag": r("深空轨道", "SOLAR SYSTEM", "太陽系"),
  "ws3.t": r("太阳系与行星表面工作区", "Solar system and planetary views", "太陽系・惑星ワークスペース"),
  "ws3.d": r(
    "从近地轨道一路拉远至行星、卫星与深空探测器轨道，支持时间快进与月球、火星表面专题视图。",
    "Zoom out from Earth orbit to planets, moons and deep-space spacecraft trajectories, with time controls and Moon / Mars surfaces.",
    "地球周回軌道から惑星・衛星・探査機軌道までシームレスに移動。時間制御や月・火星の表面ビューも備えます。",
  ),
  "ws3.alt": r("GGIP 太阳系工作区，展示行星与小天体轨道全景", "GGIP Solar System workspace showing planetary and comet orbits", "惑星・天体軌道を表示する GGIP 太陽系ワークスペース"),
  "ws4.tag": r("情景推演", "SIMULATION", "シミュレーション"),
  "ws4.t": r("灾害传播与影响评估", "Hazard propagation modeling", "災害伝播・影響シミュレーション"),
  "ws4.d": r(
    "针对海啸传播、台风路径、地震与野火等突发灾害进行参数化推演，直观查看到达时间环与波及范围。",
    "Run parameterized simulations for tsunami propagation, cyclones, earthquakes and wildfires with arrival rings and impact zones.",
    "津波伝播、台風、地震、山火事などをパラメータ指定で試算し、到達時間リングや影響範囲を地図上に可視化します。",
  ),
  "ws4.alt": r("GGIP 海啸传播推演界面与到达时间等值环", "GGIP tsunami propagation simulation with arrival-time rings", "GGIP の津波伝播シミュレーションと到達時間リング"),

  eyebrow2: r("02 // 核心能力矩阵", "02 // CORE CAPABILITIES", "02 // 主要機能"),
  capTitle: r("跨领域地理情报，统一语言呈现", "Cross-domain intelligence in one visual grammar", "分野を横断する地理空間情報を統一表現で"),
  capSub: r(
    "从海空天动目标到气象遥感、城市三维与本地 AI 协同，每一层都可在同一坐标系下交叉验证。",
    "From air, sea and orbital tracks to meteorology, remote sensing and local AI workflows, every layer aligns on one coordinate system.",
    "空・海・宇宙の動態から気象・リモートセンシング・ローカル AI 連携まで、すべてのレイヤーを同一座標系で突き合わせられます。",
  ),

  "f1.k": r("海空天态势", "AIR · SEA · SPACE", "空・海・宇宙"),
  "f1.t": r("海空天实时态势", "Air, sea and space picture", "空・海・宇宙の状況把握"),
  "f1.d": r("飞机、船舶、卫星与航天器，叠加港口、机场与主要航运走廊，支持按高度、船型与轨道分组筛选。", "Aircraft, ships, satellites and spacecraft layered with ports, airports and shipping corridors, filterable by altitude, vessel type and orbit.", "航空機、船舶、衛星、宇宙機に港湾・空港・主要航路を重ね、高度・船種・軌道ごとに絞り込めます。"),
  "f1.alt": r("GGIP 新加坡海峡 AIS 船舶与航运走廊态势图", "GGIP AIS maritime traffic and shipping corridors in the Singapore Strait", "シンガポール海峡の AIS 船舶と航路を表示する GGIP 画面"),

  "f2.k": r("气象与灾害", "WEATHER · HAZARDS", "気象・災害"),
  "f2.t": r("气象、遥感与灾害监测", "Weather, remote sensing and hazards", "気象・リモートセンシング・災害監視"),
  "f2.d": r("风场、海流、云图、降水雷达、台风、地震、洪水与野火，结合轨道视角洞察大尺度天气与环境变化。", "Wind, currents, cloud cover, precipitation radar, typhoons, earthquakes, floods and wildfires to track large-scale atmospheric and hazard events.", "風、海流、雲、降水レーダー、台風、地震、洪水、山火事を統合し、広域の気象・災害変化を捉えます。"),
  "f2.alt": r("国际空间站拍摄的飓风伊莎贝尔台风眼轨道照片（NASA 公有领域）", "Orbital view of Hurricane Isabel from the International Space Station (NASA Public Domain)", "国際宇宙ステーションから撮影されたハリケーン・イザベルの目（NASA パブリックドメイン）"),

  "f3.k": r("昼夜与三维", "DAY / NIGHT · 3D", "昼夜・3D 表現"),
  "f3.t": r("真实昼夜晨昏与夜光地球", "Solar terminator and night lights", "昼夜境界線と夜間光地球"),
  "f3.d": r("依据当前或模拟 UTC 时刻渲染太阳光照、晨昏线、大气边缘散射与城市夜光影像。", "Renders solar illumination, twilight terminator, atmospheric limb scattering and city night lights for live or simulated UTC times.", "現在または指定 UTC 時刻に基づき、太陽光、昼夜境界線、大気散乱、都市の夜間光を再現します。"),
  "f3.alt": r("GGIP Cesium 三维地球东亚夜光与大气边缘视图", "GGIP Cesium 3D globe showing East Asia night lights and atmospheric limb", "東アジアの夜間光と大気縁を表示する GGIP Cesium 3D 地球"),

  "f4.k": r("完整版桌面独有", "FULL DESKTOP VERSION", "フルバージョン限定"),
  "f4.t": r("内置 AI 助手与本地数据工作流", "Built-in AI assistant and local workflows", "内蔵 AI アシスタントとローカルデータ連携"),
  "f4.d": r("支持接入自定义模型与 MCP 工具调用，直接查询平台态势并联动地图视角；提供区域数据导出、影像拼接与本地数据集导入，全部在你自己的电脑上运行。", "Connect your own LLM providers and MCP tools to query live layers and drive the map camera; export regions, mosaic imagery and load local datasets entirely on your own machine.", "任意のモデル接続や MCP ツール呼び出しに対応し、状況照会と地図操作を連動。地域データ出力、画像モザイク、ローカルデータ読込まですべて手元の PC で完結します。"),
  "f4.alt": r("GGIP 内置 AI 助手查询天气事件并联动定位洛杉矶地图", "GGIP built-in AI assistant querying storm coverage and focusing the map on Los Angeles", "気象イベントを照会しロサンゼルスへ地図を連動させる GGIP AI アシスタント"),

  "f5.k": r("三维地形", "3D TERRAIN", "3D 地形"),
  "f5.t": r("全球三维地形与地貌观测", "Global 3D elevation and terrain", "世界の 3D 地形と地貌観察"),
  "f5.d": r("结合全球高程瓦片与无云卫星底图，自由俯仰环绕山脉、海峡与流域地貌。", "Combine global elevation tiles with cloudless satellite imagery to orbit mountain ranges, straits and river basins.", "全球の標高タイルと雲なし衛星画像を組み合わせ、山脈・海峡・流域を自在に俯瞰できます。"),
  "f5.alt": r("GGIP 三维地球中的珠穆朗玛峰与喜马拉雅山脉地形视图", "GGIP 3D globe showing Mount Everest and Himalayan terrain relief", "エベレストとヒマラヤ山脈の 3D 地形を表示する GGIP 画面"),

  "f6.k": r("情报与遥感", "OSINT · ECONOMY · ENERGY", "ニュース・経済・エネルギー"),
  "f6.t": r("新闻、宏观经济、能源与地表观测", "News, economy, energy and Earth observation", "ニュース・経済・エネルギー・地表観測"),
  "f6.d": r("聚合全球实时新闻、宏观经济与汇率指标、输电网络与电厂分布，辅以地表遥感与水文视角。", "Aggregates global news feeds, macro and FX indicators, power grids and generation facilities alongside satellite Earth observation.", "世界のニュース集約、マクロ経済・為替指標、送電網・発電所データに加え、衛星による地表観測も参照できます。"),
  "f6.alt": r("哈萨克斯坦东南部湖冰与三角洲 Landsat 卫星遥感影像（NASA / USGS 公有领域）", "Landsat satellite view of fractured ice and delta terrain in southeastern Kazakhstan (NASA / USGS Public Domain)", "カザフスタン南東部の湖氷とデルタを捉えた Landsat 衛星画像（NASA / USGS パブリックドメイン）"),

  eyebrow3: r("03 // 架构与开放原则", "03 // ARCHITECTURE & OPEN PRINCIPLES", "03 // 設計とオープン方針"),
  "p1.t": r("公开多源聚合", "Public multi-source aggregation", "公開多ソース統合"),
  "p1.d": r("整合航空、航海、航天、气象、灾害、新闻、能源与经济等公开数据源；在线演示版以定时快照只读呈现。", "Brings together public feeds across aviation, maritime, space, weather, hazards, news, energy and macroeconomics; the online demo serves periodic read-only snapshots.", "航空・海事・宇宙・気象・災害・ニュース・エネルギー・経済の公開データを統合。オンラインデモでは定期スナップショットを読み取り専用で配信します。"),
  "p2.t": r("多引擎无缝衔接", "Seamless multi-engine views", "マルチエンジン連携"),
  "p2.d": r("MapLibre GL 二维/球面、Cesium 三维地球与太阳系三维工作区共享状态，按分析任务自由切换视角。", "MapLibre GL 2D/globe, Cesium 3D Earth and the 3D Solar System workspace share context so you can switch views by task.", "MapLibre GL（2D/球面）、Cesium 3D 地球、3D 太陽系ワークスペースが状態を共有し、目的に応じて切り替えられます。"),
  "p3.t": r("本地优先与隐私可控", "Local-first and privacy aware", "ローカル優先・プライバシー配慮"),
  "p3.d": r("完整版桌面端与自托管部署均在本地运行，第三方数据源密钥与本地地理文件仅保留在你的设备中。", "The desktop app and self-hosted stack run locally; optional API keys and local geospatial datasets stay on your own device.", "デスクトップ版およびセルフホスト版は手元で動作し、API キーやローカル地理データは外部に送信されません。"),
  "p4.t": r("完全开源 · 三语界面", "Open source · Trilingual UI", "完全オープンソース・3言語対応"),
  "p4.d": r("基于 GPL-3.0 协议开放源码，原生提供简体中文、English 与日本語完整界面与本地化排版。", "Released under GPL-3.0 with native Simplified Chinese, English and Japanese interfaces and typography.", "GPL-3.0 ライセンスで公開。簡体字中国語・英語・日本語のネイティブ UI とタイポグラフィを備えます。"),

  eyebrow4: r("04 // 立即体验或部署完整版", "04 // EXPLORE OR INSTALL FULL VERSION", "04 // 体験・フルバージョン入手"),
  getTitle: r("获取完整版，解锁全部实时与本地能力", "Get the full version for live feeds and local AI", "フルバージョンで全リアルタイム機能とローカル AI を解放"),
  getDesc: r(
    "在线演示站仅展示定时快照，适合快速浏览界面与交互。安装 Windows 桌面版或克隆开源仓库自行部署，即可连接实时数据源、配置内置 AI 助手并导入本地地理数据。",
    "This online demo runs on periodic snapshots for quick exploration. Install the Windows desktop app or self-host from source to unlock live data feeds, the built-in AI assistant and local datasets.",
    "オンラインデモは定期スナップショットによる閲覧専用です。Windows デスクトップ版またはソースからのセルフホストにより、リアルタイム接続・AI アシスタント・ローカルデータ機能を利用できます。",
  ),
  storeCap: r("从以下渠道获取", "Get it from", "ダウンロード元"),
  repoCap: r("查看源码于", "View source on", "ソースコードはこちら"),
  releaseCap: r("下载安装包", "Download installer", "インストーラー"),
  open: r("进入演示地图", "Enter demo map", "デモ地図を開く"),
  creditsLabel: r("摄影与卫星影像来源", "Imagery credits", "画像クレジット"),
  privacy: r("隐私政策", "Privacy", "プライバシー"),
  terms: r("服务条款", "Terms", "利用規約"),
  license: r("开源协议 GPL-3.0", "Open source, GPL-3.0", "オープンソース (GPL-3.0)"),
};

const WORKSPACES = [
  { id: "ws1", img: "frame-live-map.webp", coord: "49.38° N  02.89° E" },
  { id: "ws2", img: "frame-tokyo-3d.webp", coord: "35.68° N  139.77° E" },
  { id: "ws3", img: "shot-solar-overview.jpg", coord: "DE440 · HELIOCENTRIC" },
  { id: "ws4", img: "frame-tsunami.webp", coord: "38.20° N  142.60° E" },
] as const;

const BENTO_FEATURES = [
  { id: "f1", img: "shot-maritime-singapore.jpg", span: "wide" },
  { id: "f2", img: "photo-cyclone-iss.webp", span: "narrow" },
  { id: "f3", img: "shot-cesium-night-lights.jpg", span: "narrow" },
  { id: "f4", img: "frame-ai-agent.webp", span: "wide" },
  { id: "f5", img: "shot-cesium-everest.jpg", span: "half" },
  { id: "f6", img: "photo-landsat-ice.webp", span: "half" },
] as const;

const PILLARS = ["p1", "p2", "p3", "p4"] as const;

/** 首屏底部的小提示：点击平滑滚到介绍区。 */
export function DemoScrollHint({ onClick }: { onClick: () => void }) {
  const t = useCatalog(TEXT, "demoShowcase");
  return (
    <button type="button" className="ggipd-hint" onClick={onClick}>
      <span>{t("hint")}</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
    </button>
  );
}

/** 微软商店 / GitHub / Releases 三个圆角徽章；首页下滑区与首次欢迎弹窗共用，样式一致。 */
export function DemoLinkBadges({ withReleases = true }: { withReleases?: boolean }) {
  const t = useCatalog(TEXT, "demoShowcase");
  return (
    <>
      <a className="ggipd-badge" href={STORE_URL} target="_blank" rel="noopener noreferrer">
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden><path fill="#f25022" d="M2 2h9.5v9.5H2z" /><path fill="#7fba00" d="M12.5 2H22v9.5h-9.5z" /><path fill="#00a4ef" d="M2 12.5h9.5V22H2z" /><path fill="#ffb900" d="M12.5 12.5H22V22h-9.5z" /></svg>
        <span><small>{t("storeCap")}</small><b>Microsoft Store</b></span>
      </a>
      <a className="ggipd-badge" href={REPO_URL} target="_blank" rel="noopener noreferrer">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>
        <span><small>{t("repoCap")}</small><b>GitHub</b></span>
      </a>
      {withReleases && (
        <a className="ggipd-badge" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--live)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5M4 20h16" /></svg>
          <span><small>{t("releaseCap")}</small><b>Releases</b></span>
        </a>
      )}
    </>
  );
}

export function DemoShowcase({ onEnter }: { onEnter: () => void }) {
  const t = useCatalog(TEXT, "demoShowcase");
  const [activeWs, setActiveWs] = useState(0);
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-ggipd-reveal]"));
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") {
      nodes.forEach((n) => n.setAttribute("data-ggipd-reveal", "in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-ggipd-reveal", "in");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" },
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);

  const currentWs = WORKSPACES[activeWs];

  return (
    <section id="ggip-demo-showcase" className="ggipd-sec" ref={rootRef}>
      <style>{CSS}</style>

      {/* ── Block 01: Platform Overview & Interactive Workspace Stage ── */}
      <div className="ggipd-wrap">
        <div className="ggipd-head" data-ggipd-reveal="">
          <div className="ggipd-eyebrow">{t("eyebrow1")}</div>
          <h2 className="ggipd-h">{t("title")}</h2>
          <p className="ggipd-lead">{t("lead")}</p>
        </div>

        <div className="ggipd-stage" data-ggipd-reveal="">
          <div className="ggipd-tabs" role="tablist" aria-label={t("wsTabsLabel")}>
            {WORKSPACES.map((ws, idx) => {
              const selected = idx === activeWs;
              return (
                <button
                  key={ws.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`ggipd-panel-${ws.id}`}
                  id={`ggipd-tab-${ws.id}`}
                  className={`ggipd-tab${selected ? " is-active" : ""}`}
                  onClick={() => setActiveWs(idx)}
                >
                  <span className="ggipd-tab-top">
                    <span className="ggipd-tab-num">{String(idx + 1).padStart(2, "0")}</span>
                    <span className="ggipd-tab-tag">{t(`${ws.id}.tag`)}</span>
                  </span>
                  <strong className="ggipd-tab-title">{t(`${ws.id}.t`)}</strong>
                  <span className="ggipd-tab-desc">{t(`${ws.id}.d`)}</span>
                </button>
              );
            })}
          </div>

          <div
            className="ggipd-viewport"
            role="tabpanel"
            id={`ggipd-panel-${currentWs.id}`}
            aria-labelledby={`ggipd-tab-${currentWs.id}`}
          >
            <div className="ggipd-frame">
              <div className="ggipd-frame-bar" aria-hidden="true">
                <span className="ggipd-dot" />
                <span className="ggipd-frame-code">GGIP // {t(`${currentWs.id}.tag`)}</span>
                <span className="ggipd-frame-coord">{currentWs.coord}</span>
              </div>
              <div className="ggipd-frame-media">
                <img
                  key={currentWs.img}
                  src={`/showcase/${currentWs.img}`}
                  alt={t(`${currentWs.id}.alt`)}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Block 02: Asymmetric Bento Capabilities Gallery ── */}
      <div className="ggipd-band">
        <div className="ggipd-wrap">
          <div className="ggipd-head ggipd-head-split" data-ggipd-reveal="">
            <div>
              <div className="ggipd-eyebrow">{t("eyebrow2")}</div>
              <h2 className="ggipd-h">{t("capTitle")}</h2>
            </div>
            <p className="ggipd-sub">{t("capSub")}</p>
          </div>

          <div className="ggipd-bento" data-ggipd-reveal="">
            {BENTO_FEATURES.map((f) => (
              <figure key={f.id} className={`ggipd-card ggipd-span-${f.span}`}>
                <div className="ggipd-card-media">
                  <img src={`/showcase/${f.img}`} alt={t(`${f.id}.alt`)} loading="lazy" decoding="async" />
                  <span className="ggipd-card-kicker">{t(`${f.id}.k`)}</span>
                </div>
                <figcaption>
                  <b>{t(`${f.id}.t`)}</b>
                  <span>{t(`${f.id}.d`)}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>

      {/* ── Block 03: Architecture & Open Principles ── */}
      <div className="ggipd-wrap ggipd-pillars-wrap" data-ggipd-reveal="">
        <div className="ggipd-eyebrow">{t("eyebrow3")}</div>
        <div className="ggipd-pillars">
          {PILLARS.map((pid, idx) => (
            <div key={pid} className="ggipd-pillar">
              <div className="ggipd-pillar-idx">{String(idx + 1).padStart(2, "0")}</div>
              <h3>{t(`${pid}.t`)}</h3>
              <p>{t(`${pid}.d`)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Block 04: Atmospheric Orbital CTA Banner & Footer ── */}
      <div className="ggipd-wrap" data-ggipd-reveal="">
        <div className="ggipd-cta">
          <img
            className="ggipd-cta-bg"
            src="/showcase/photo-iss-aurora.webp"
            alt=""
            loading="lazy"
            decoding="async"
          />
          <div className="ggipd-cta-veil" aria-hidden="true" />
          <div className="ggipd-cta-body">
            <div className="ggipd-eyebrow">{t("eyebrow4")}</div>
            <h3 className="ggipd-cta-h">{t("getTitle")}</h3>
            <p className="ggipd-cta-p">{t("getDesc")}</p>
            <div className="ggipd-links ggipd-cta-actions">
              <button type="button" className="ggipd-btn ggipd-btn-primary" onClick={onEnter}>
                <span>{t("open")}</span>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M3 8 H12 M8 4 L12 8 L8 12" /></svg>
              </button>
              <DemoLinkBadges />
            </div>
          </div>
        </div>

        <footer className="ggipd-foot">
          <div className="ggipd-foot-main">
            <span>{t("license")}</span>
            <span aria-hidden="true">·</span>
            <span>GGIP</span>
            <span aria-hidden="true">·</span>
            <a href="/privacy">{t("privacy")}</a>
            <span aria-hidden="true">·</span>
            <a href="/terms">{t("terms")}</a>
          </div>
          <div className="ggipd-credits">
            <span>{t("creditsLabel")}:</span>
            {PHOTO_CREDITS.map((c, i) => (
              <span key={c.id}>
                {i > 0 && <span className="ggipd-sep" aria-hidden="true"> / </span>}
                <a href={c.url} target="_blank" rel="noopener noreferrer">{c.label}</a>
              </span>
            ))}
          </div>
        </footer>
      </div>
    </section>
  );
}

export const BADGE_CSS = `
.ggipd-links { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.ggipd-badge {
  display: inline-flex; align-items: center; gap: 12px;
  padding: 9px 18px 9px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface) 72%, transparent);
  color: var(--text); text-decoration: none;
  transition: border-color .16s ease, background .16s ease, transform .16s ease;
}
.ggipd-badge:hover {
  border-color: var(--live);
  background: color-mix(in srgb, var(--surface-hover) 88%, transparent);
  transform: translateY(-1px);
}
.ggipd-badge span { display: grid; line-height: 1.15; text-align: left; }
.ggipd-badge small { font-size: 10px; color: var(--text-dim); }
.ggipd-badge b { font-size: 16px; font-weight: 600; color: var(--text); }
`;

const CSS = BADGE_CSS + `
.ggipd-sec {
  position: relative;
  background: var(--bg);
  border-top: 1px solid var(--border);
  padding: 88px 0 64px;
  color: var(--text);
  overflow-x: clip;
}
.ggipd-wrap {
  max-width: 1220px;
  margin: 0 auto;
  padding: 0 clamp(18px, calc(3.5 * var(--zvw)), 48px);
}
.ggipd-eyebrow {
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.22em;
  color: var(--live);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}
.ggipd-eyebrow::before {
  content: "";
  width: 20px;
  height: 1px;
  background: var(--live);
  opacity: 0.75;
}
.ggipd-head { margin-bottom: 36px; }
.ggipd-head-split {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 24px 40px;
  align-items: end;
}
.ggipd-h {
  margin: 0;
  font-size: clamp(24px, calc(2.5 * var(--zvw)), 38px);
  font-weight: 800;
  letter-spacing: -0.015em;
  line-height: 1.18;
  color: var(--text);
}
.ggipd-lead {
  max-width: 760px;
  font-size: 14.5px;
  line-height: 1.85;
  color: var(--text-dim);
  margin: 16px 0 0;
}
.ggipd-sub {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--text-dim);
}

/* ── Block 01: Interactive Workspace Switcher ── */
.ggipd-stage {
  display: grid;
  grid-template-columns: minmax(270px, 0.82fr) minmax(0, 1.48fr);
  gap: 24px;
  align-items: stretch;
  margin-bottom: 84px;
}
.ggipd-tabs {
  display: grid;
  gap: 10px;
  align-content: start;
}
.ggipd-tab {
  -webkit-appearance: none;
  appearance: none;
  text-align: left;
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--surface) 55%, transparent);
  color: var(--text);
  cursor: pointer;
  display: grid;
  gap: 5px;
  position: relative;
  transition: border-color .18s ease, background .18s ease, transform .18s ease;
}
.ggipd-tab::before {
  content: "";
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 2px;
  background: transparent;
  transition: background .18s ease;
}
.ggipd-tab:hover {
  border-color: var(--border-strong);
  background: var(--surface);
}
.ggipd-tab.is-active {
  border-color: color-mix(in srgb, var(--live) 55%, var(--border));
  background: color-mix(in srgb, var(--live) 7%, var(--surface));
}
.ggipd-tab.is-active::before { background: var(--live); }
.ggipd-tab-top {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--text-muted);
}
.ggipd-tab.is-active .ggipd-tab-num,
.ggipd-tab.is-active .ggipd-tab-tag { color: var(--live); }
.ggipd-tab-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  line-height: 1.35;
}
.ggipd-tab-desc {
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-dim);
}
.ggipd-viewport { display: flex; }
.ggipd-frame {
  width: 100%;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  background: var(--bg-secondary);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.ggipd-frame-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--panel-bg);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--text-dim);
}
.ggipd-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--live);
  box-shadow: 0 0 8px color-mix(in srgb, var(--live) 70%, transparent);
  flex: none;
}
.ggipd-frame-coord {
  margin-left: auto;
  color: var(--text-muted);
}
.ggipd-frame-media {
  position: relative;
  flex: 1;
  aspect-ratio: 16 / 9;
  background: var(--bg);
  overflow: hidden;
}
.ggipd-frame-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  animation: ggipdFadeIn .28s ease;
}
@keyframes ggipdFadeIn {
  from { opacity: 0.35; transform: scale(1.012); }
  to { opacity: 1; transform: scale(1); }
}

/* ── Block 02: Asymmetric Bento Capabilities Band ── */
.ggipd-band {
  background: color-mix(in srgb, var(--bg-secondary) 75%, var(--bg));
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
  padding: 76px 0;
}
.ggipd-bento {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 18px;
}
.ggipd-span-wide { grid-column: span 7; }
.ggipd-span-narrow { grid-column: span 5; }
.ggipd-span-half { grid-column: span 6; }

.ggipd-card {
  margin: 0;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: border-color .2s ease, transform .2s ease, box-shadow .2s ease;
}
.ggipd-card:hover {
  border-color: color-mix(in srgb, var(--live) 50%, var(--border-strong));
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}
.ggipd-card-media {
  position: relative;
  overflow: hidden;
  background: var(--bg);
  aspect-ratio: 16 / 9;
}
.ggipd-span-narrow .ggipd-card-media { aspect-ratio: 4 / 3; }
.ggipd-card-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform .45s cubic-bezier(.22, .8, .28, 1);
}
.ggipd-card:hover .ggipd-card-media img { transform: scale(1.03); }
.ggipd-card-kicker {
  position: absolute;
  left: 12px;
  top: 12px;
  padding: 4px 9px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  color: var(--text);
  background: color-mix(in srgb, var(--bg) 82%, transparent);
  border: 1px solid color-mix(in srgb, var(--border-strong) 80%, transparent);
  backdrop-filter: blur(6px);
}
.ggipd-card figcaption {
  padding: 16px 18px 18px;
  display: grid;
  gap: 7px;
  flex: 1;
  align-content: start;
}
.ggipd-card b {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  line-height: 1.35;
}
.ggipd-card span {
  font-size: 12.5px;
  line-height: 1.72;
  color: var(--text-dim);
}

/* ── Block 03: Open Architecture Pillars ── */
.ggipd-pillars-wrap { padding-top: 72px; padding-bottom: 68px; }
.ggipd-pillars {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--border);
  border-left: 1px solid var(--border);
}
.ggipd-pillar {
  padding: 22px 20px 24px;
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 45%, transparent);
  display: grid;
  gap: 8px;
  align-content: start;
}
.ggipd-pillar-idx {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.16em;
  color: var(--live);
}
.ggipd-pillar h3 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  color: var(--text);
  line-height: 1.35;
}
.ggipd-pillar p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--text-dim);
}

/* ── Block 04: Orbital Atmospheric CTA ── */
.ggipd-cta {
  position: relative;
  border: 1px solid var(--border);
  overflow: hidden;
  background: var(--bg-secondary);
}
.ggipd-cta-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 22%;
  opacity: 0.62;
  pointer-events: none;
}
:root[data-theme="light"] .ggipd-cta-bg { opacity: 0.18; }
.ggipd-cta-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    95deg,
    color-mix(in srgb, var(--bg) 92%, transparent) 0%,
    color-mix(in srgb, var(--bg) 74%, transparent) 52%,
    color-mix(in srgb, var(--bg) 34%, transparent) 100%
  );
}
.ggipd-cta-body {
  position: relative;
  z-index: 2;
  padding: clamp(28px, calc(4 * var(--zvw)), 52px);
  max-width: 820px;
}
.ggipd-cta-h {
  margin: 0;
  font-size: clamp(21px, calc(2.1 * var(--zvw)), 30px);
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}
.ggipd-cta-p {
  margin: 14px 0 26px;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--text-secondary);
  max-width: 660px;
}
.ggipd-cta-actions { gap: 12px; }
.ggipd-btn {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  border-radius: 10px;
  padding: 13px 22px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  text-decoration: none;
  transition: border-color .16s ease, color .16s ease, box-shadow .16s ease, transform .16s ease;
}
.ggipd-btn-primary {
  border-color: var(--live);
  background: var(--live);
  color: var(--on-accent);
}
.ggipd-btn-primary:hover {
  box-shadow: 0 0 0 1px var(--live), 0 0 24px color-mix(in srgb, var(--live) 32%, transparent);
  transform: translateY(-1px);
}

/* ── Footer & Imagery Credits ── */
.ggipd-foot {
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid var(--border-subtle);
  display: grid;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--text-faint);
}
.ggipd-foot-main {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.ggipd-foot a {
  color: var(--text-dim);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: color .15s, border-color .15s;
}
.ggipd-foot a:hover {
  color: var(--live);
  border-bottom-color: var(--live);
}
.ggipd-credits {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-faint);
}
.ggipd-sep { opacity: 0.55; }

/* ── Scroll Hint on First Fold ── */
.ggipd-hint {
  position: absolute;
  left: 50%;
  bottom: 46px;
  transform: translateX(-50%);
  z-index: 9;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  background: color-mix(in srgb, var(--bg) 70%, transparent);
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  cursor: pointer;
  backdrop-filter: blur(6px);
  animation: ggipd-bob 1.8s ease-in-out infinite;
  transition: color .16s ease, border-color .16s ease;
}
.ggipd-hint:hover { color: var(--live); border-color: var(--live); }
@keyframes ggipd-bob {
  0%, 100% { transform: translate(-50%, 0); }
  50% { transform: translate(-50%, 4px); }
}

/* ── Scroll Reveal ── */
[data-ggipd-reveal] {
  opacity: 0;
  transform: translateY(18px);
  transition: opacity .55s cubic-bezier(.22, .8, .28, 1), transform .55s cubic-bezier(.22, .8, .28, 1);
}
[data-ggipd-reveal="in"] {
  opacity: 1;
  transform: translateY(0);
}

/* ── Responsive ── */
@media (max-width: 1024px) {
  .ggipd-stage { grid-template-columns: 1fr; }
  .ggipd-viewport { order: -1; }
  .ggipd-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ggipd-head-split { grid-template-columns: 1fr; gap: 12px; }
  .ggipd-pillars { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 780px) {
  .ggipd-span-wide,
  .ggipd-span-narrow,
  .ggipd-span-half { grid-column: span 12; }
  .ggipd-span-narrow .ggipd-card-media { aspect-ratio: 16 / 10; }
}
@media (max-width: 560px) {
  .ggipd-sec { padding: 56px 0 44px; }
  .ggipd-band { padding: 52px 0; }
  .ggipd-stage { margin-bottom: 56px; gap: 16px; }
  .ggipd-tabs { grid-template-columns: 1fr; gap: 8px; }
  .ggipd-tab:not(.is-active) .ggipd-tab-desc { display: none; }
  .ggipd-tab { padding: 12px 14px; }
  .ggipd-pillars { grid-template-columns: 1fr; }
  .ggipd-pillars-wrap { padding-top: 52px; padding-bottom: 48px; }
  .ggipd-badge { width: 100%; justify-content: flex-start; }
  .ggipd-btn-primary { width: 100%; justify-content: center; }
}
@media (prefers-reduced-motion: reduce) {
  .ggipd-hint,
  .ggipd-frame-media img { animation: none; }
  [data-ggipd-reveal] { opacity: 1; transform: none; transition: none; }
  .ggipd-card,
  .ggipd-card-media img,
  .ggipd-badge,
  .ggipd-btn { transition: none; }
}
`;
