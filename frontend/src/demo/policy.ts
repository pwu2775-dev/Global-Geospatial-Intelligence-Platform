/**
 * 演示版策略：集中登记演示版不提供的图层、侧栏页签与功能。
 * 依据 docs/release/online-demo-deploy.md 第五节与 output/demo/common.md「演示版不收录」。
 * 具体 id 均以仓库代码为准（见各行注释），不要猜。
 */

/**
 * 演示版隐藏的图层 id。在图层列表、预设里过滤掉；已开启的在安装演示运行时时从 activeLayerIds 里移除。
 *
 *   冲突与军事（条款或敏感性）
 *   - conflict-events      ACLED（/humanitarian/acled）—— HumanitarianLayers.tsx / layerRegistry.ts
 *   - conflict-frontlines  DeepStateMap 乌克兰战线 —— ConflictLayer.tsx
 *   - conflict-zones       冲突区（静态/半静态） —— ConflictLayer.tsx
 *   - osint-taiwan-adiz    台海周边军事活动（MND / ADIZ） —— TaiwanAdizLayer.tsx
 *   - mil-aircraft         军用航空器（/osint/mil-aircraft） —— MilitaryAircraftLayer.tsx
 *   - mil-bases            军事基地（/osint/military-bases） —— FeatureLayers.tsx
 *   - mil-nuclear          军用核设施（/osint/nuclear-military） —— FeatureLayers.tsx
 *   OpenSky（运营性使用需书面许可）
 *   - aviation-opensky-*   本期由快照清单控制；前端未登记独立图层 id，见下方 OPENSKY_ENDPOINTS
 *   Blitzortung 闪电（仅限非商业，本期不收录）
 *   - weather-lightning    /weather/lightning/strikes —— LightningLayer.tsx
 *   - aviation-lightning   闪电对航空的影响 —— AviationLightningSection.tsx
 */
export const DEMO_HIDDEN_LAYERS: ReadonlySet<string> = new Set([
  "conflict-events",
  "conflict-frontlines",
  "conflict-zones",
  "osint-taiwan-adiz",
  "mil-aircraft",
  "mil-bases",
  "mil-nuclear",
  "weather-lightning",
  "aviation-lightning",
]);

/**
 * 演示版固定标「演示版无数据」的图层：数据来自实时流或用户本机硬件，快照无法承载。
 *   ships              船舶实时位置（AIS 流，/ships/live）
 *   aircraft-local     本地 SDR ADS-B 接收器
 *   ships-local        本地 AIS 接收机
 * 其余图层由运行时按 _meta.json 的 available_paths 自动判断。
 */
export const DEMO_NO_DATA_LAYERS: ReadonlySet<string> = new Set(["ships", "aircraft-local", "ships-local"]);

/**
 * 太阳系工作区在演示版里没有数据的图层开关键（SolarLayerState）：快照只含行星 / 轨道 / 航天器位置、
 * 目录、地球卫星与轨道器；小天体、日球层空间天气、磁层、小天体带需要实时后端取数。
 */
export const DEMO_SOLAR_NO_DATA_LAYERS: ReadonlySet<string> = new Set(["asteroids", "helio", "parker", "magneto", "asteroidBelt", "kuiperBelt", "oortCloud"]);

/** 太阳系工作区整个功能在演示版里没有数据：月球表面 / 火星表面（高程与地名）、天体动力学（转移 / 猪排图 / 飞掠）。 */
export const DEMO_SOLAR_NO_DATA_TOOLS: ReadonlySet<string> = new Set(["moon", "mars", "dynamics"]);

/** 顶栏预设里演示版整组隐藏的预设 id（PresetSwitcher.tsx 的 PRESETS）。 */
export const DEMO_HIDDEN_PRESETS: ReadonlySet<string> = new Set(["military"]);

/**
 * 演示版隐藏的侧栏页签 id（Sidebar.tsx 的 Tab 联合类型）。
 *   agent      AI 对话 + MCP 令牌/调用日志（/agent/*）
 *   localdata  本地数据下载
 * 其余「禁用但保留入口」的功能（密钥编辑、问 AI、导出等）在组件里用 DemoGate 处理。
 */
export const DEMO_HIDDEN_TABS: ReadonlySet<string> = new Set(["agent", "localdata"]);

/**
 * 演示版保留入口但功能受限（需要实时查询 / 推演，快照没有对应数据）的页签 id
 * （Sidebar.tsx 的 Tab 联合类型）。这些页签在演示模式下顶部显示 DemoNotice 提示条，
 * 页签本身照常渲染（其中读快照能命中的部分仍可用）。
 *   search     地名搜索（/geo/search、/places/*）
 *   osm        Overpass 查询（POST，演示一律 503）
 *   recon      网络情报工具箱（DNS/IP/WHOIS/SSL/CVE/钱包）
 *   sanctions  OFAC 制裁名单检索
 *   analysis   城市热岛等在线分析
 *   simulation 灾害推演（核/震/洪/海啸/野火/风暴/疏散/公用事业/小行星）
 * 其余页签（新闻、气象、交通等）主要是读快照的浏览型内容，不在此列。
 */
export const DEMO_LIMITED_TABS: ReadonlySet<string> = new Set([
  "search",
  "osm",
  "recon",
  "sanctions",
  "analysis",
  "simulation",
]);

/**
 * 演示版即使有快照也不该被读到的后端路径前缀（去掉 /api/v1 后的形式）：需要密钥或会暴露个人配置。
 * axios / fetch 适配器对这些路径一律返回 503，不去读快照。
 */
export const DEMO_BLOCKED_PATH_PREFIXES: readonly string[] = [
  "/agent",
  "/keys",
  "/mcp",
  "/desktop/settings",
];

/** 请求路径（去掉 /api/v1 后，如 /keys/status）是否属于演示版屏蔽范围。 */
export function isDemoBlockedPath(path: string): boolean {
  return DEMO_BLOCKED_PATH_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/** 过滤图层列表（保持原顺序）。 */
export function withoutHiddenLayers<T extends { id: string }>(layers: readonly T[]): T[] {
  return layers.filter((l) => !DEMO_HIDDEN_LAYERS.has(l.id));
}

/** 过滤图层 id 集合。 */
export function withoutHiddenLayerIds(ids: Iterable<string>): string[] {
  return Array.from(ids).filter((id) => !DEMO_HIDDEN_LAYERS.has(id));
}

/**
 * 「演示版不提供此功能」的统一卡片里各功能的说明键。
 * 每个键对应 i18n 目录 DEMO_TEXT 里的一条 `feat.<key>`。
 */
export type DemoFeature =
  | "aiChat"      // AI 对话 / 智能体面板
  | "aiBrief"     // AI 简报 / 问 AI
  | "keysEdit"    // 密钥面板的编辑
  | "regionExport"// 区域数据导出
  | "mosaic"      // 影像拼接
  | "localData"   // 本地数据下载
  | "mcp"         // MCP 令牌与调用日志
  | "settingsSync" // 设置同步
  | "tourAgent";   // 首次启动指引里的 AI 步骤
