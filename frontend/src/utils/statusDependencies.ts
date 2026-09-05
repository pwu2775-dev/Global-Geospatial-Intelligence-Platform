/**
 * 共享资源依赖登记表：一个密钥/信源坏了，会连带影响哪些功能、具体怎么降级。
 *
 * 手工登记，不是自动推断——静态分析代码去猜"谁用了谁"不可靠，容易漏掉真实
 * 依赖或编造不存在的依赖。这里只收录本项目开发过程中已核实过的强依赖关系
 * （参见各图层文件自己的注释：TerrainLayer.tsx/AirportsLayer.tsx/MapView.tsx
 * 对 MapTiler 的依赖、simulation.py/osint.py 对 Overpass 的依赖）。
 */

import type { Svc } from "./statusCategories";

export interface DependencyEffect {
  feature: string;
  effect: string;
}

export interface DependencyEntry {
  id: string;
  label: string;
  kind: "frontend-key" | "backend-service";
  /** backend-service：对应 /status/services 里探针的 name 字段，用于取实时状态。 */
  statusServiceName?: string;
  effects: DependencyEffect[];
}

export const DEPENDENCIES: DependencyEntry[] = [
  {
    id: "maptiler",
    label: "MapTiler 密钥",
    kind: "frontend-key",
    effects: [
      { feature: "暗色/亮色/巡游矢量底图", effect: "降级为免费 CARTO 瓦片(路网/地名更新滞后)" },
      { feature: "卫星影像 HD / 地形晕渲 HD 底图", effect: "自动切换为 Esri 免费栅格底图" },
      { feature: "三维地形", effect: "降级为 AWS Terrarium(免费，精度略低)" },
      { feature: "等高线", effect: "不可用，无免费替代数据源" },
      { feature: "机场跑道/滑行道细节", effect: "不可用（装饰性图层，不影响机场点位主图层）" },
    ],
  },
  {
    id: "overpass",
    label: "Overpass API (OSM)",
    kind: "backend-service",
    statusServiceName: "Overpass API (OSM)",
    effects: [
      { feature: "空间查询工具（矩形/圆形/多边形统计）", effect: "查询范围内要素统计返回空结果" },
      { feature: "立体路网", effect: "无法取得桥梁/隧道高度数据，图层不显示" },
      { feature: "建筑物（三维）", effect: "图层不显示" },
      { feature: "灾害推演（核打击/地震/洪水/海啸/野火/风暴）", effect: "人口/设施暴露分析降级，效应环本身计算不受影响" },
    ],
  },
  {
    id: "open-meteo",
    label: "Open-Meteo 气象",
    kind: "backend-service",
    statusServiceName: "Open-Meteo 气象",
    effects: [
      { feature: "风场/温度/降水/云量/气压图层", effect: "图层不显示或返回空数据" },
      { feature: "灾害推演气象增强", effect: "降级为纯地形/物理计算，不含实时气象修正" },
    ],
  },
];

export interface DependencyStatus {
  status: Svc["status"] | "unknown";
  note: string;
}

/**
 * 算出某个依赖项当前的真实状态：
 * - frontend-key：没配置 / 配置了但全部失效 / 当前可用，三种情况分别给出不同说明。
 * - backend-service：直接找 /status/services 里同名探针的实时状态；探测还没跑到
 *   （或探测失败没返回这一条）时给 "unknown"，不要冒充是 down——那是两回事。
 */
export function resolveDependencyStatus(
  dep: DependencyEntry,
  services: Svc[],
  mapTilerConfigured: boolean,
  mapTilerActive: boolean,
): DependencyStatus {
  if (dep.kind === "frontend-key") {
    if (!mapTilerConfigured) return { status: "down", note: "未配置密钥" };
    if (!mapTilerActive) return { status: "down", note: "已配置，但当前密钥已全部失效" };
    return { status: "up", note: "当前可用" };
  }
  const match = services.find((s) => s.name === dep.statusServiceName);
  if (!match) return { status: "unknown", note: "尚未探测" };
  return { status: match.status, note: match.latency_ms != null ? `${match.latency_ms}ms` : match.error ?? "" };
}
