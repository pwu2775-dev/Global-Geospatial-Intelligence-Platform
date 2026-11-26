/**
 * 共享资源依赖登记表：一个密钥/信源坏了，会连带影响哪些功能、具体怎么降级。
 *
 * 手工登记，不是自动推断——静态分析代码去猜"谁用了谁"不可靠，容易漏掉真实
 * 依赖或编造不存在的依赖。这里只收录本项目开发过程中已核实过的强依赖关系
 * （参见各图层文件自己的注释：TerrainLayer.tsx/AirportsLayer.tsx/MapView.tsx
 * 对 MapTiler 的依赖、simulation.py/osint.py 对 Overpass 的依赖）。
 *
 * 名称、受影响功能与降级说明属于用户可见文案，统一放在
 * i18n/catalogs/statusChrome 的 STATUS_UI（键 `dep.<id>.label`、`dep.<id>.f<N>`、
 * `dep.<id>.e<N>`、`noteNoKey` 等，三语齐全）；本文件只登记结构，渲染期按语言取名，
 * 默认 zh-CN 与既有显示一致。
 *
 * 注意：statusServiceId 用于与 /status/services 的探针对齐，属于接口契约，
 * 不随界面语言变化。
 */

import { textOf } from "../i18n/catalog";
import { STATUS_UI } from "../i18n/catalogs/statusChrome";
import { serviceName } from "../i18n/catalogs/serviceNames";
import type { Language } from "../i18n/types";
import type { Svc } from "./statusCategories";

export interface DependencyEffect {
  feature: string;
  effect: string;
}

export interface DependencyEntry {
  id: string;
  label: string;
  kind: "frontend-key" | "backend-service";
  /** backend-service：对应 /status/services 里探针的信源 id（见 catalogs/serviceNames）。 */
  statusServiceId?: string;
  /** backend-service：探针的中文基准名（与 /status/services 的 name 字段对齐）。 */
  statusServiceName?: string;
  effects: DependencyEffect[];
}

/** 只登记结构的定义表：文案全部来自 STATUS_UI。 */
interface DependencyShape {
  id: string;
  kind: DependencyEntry["kind"];
  statusServiceId?: string;
  effectCount: number;
}

const DEPENDENCY_SHAPES: DependencyShape[] = [
  { id: "maptiler", kind: "frontend-key", effectCount: 5 },
  { id: "overpass", kind: "backend-service", statusServiceId: "overpass", effectCount: 4 },
  { id: "open-meteo", kind: "backend-service", statusServiceId: "open-meteo-weather", effectCount: 2 },
];

const uiText = STATUS_UI as Record<string, { "zh-CN": string; en: string; ja: string } | undefined>;

function depText(key: string, language: Language): string {
  return textOf(language, uiText[key], "statusDependency", key);
}

/** 按语言展开登记表（默认 zh-CN）。 */
export function localizedDependencies(language: Language = "zh-CN"): DependencyEntry[] {
  return DEPENDENCY_SHAPES.map((shape) => ({
    id: shape.id,
    kind: shape.kind,
    statusServiceId: shape.statusServiceId,
    statusServiceName: shape.statusServiceId ? serviceName(shape.statusServiceId, "zh-CN") : undefined,
    label: depText(`dep.${shape.id}.label`, language),
    effects: Array.from({ length: shape.effectCount }, (_, i) => ({
      feature: depText(`dep.${shape.id}.f${i}`, language),
      effect: depText(`dep.${shape.id}.e${i}`, language),
    })),
  }));
}

/** 依赖登记表（zh-CN 基准）。 */
export const DEPENDENCIES: DependencyEntry[] = localizedDependencies("zh-CN");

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
  language: Language = "zh-CN",
): DependencyStatus {
  if (dep.kind === "frontend-key") {
    if (!mapTilerConfigured) return { status: "down", note: depText("noteNoKey", language) };
    if (!mapTilerActive) return { status: "down", note: depText("noteKeysDead", language) };
    return { status: "up", note: depText("noteOk", language) };
  }
  const match = services.find((s) => (dep.statusServiceId && s.id === dep.statusServiceId) || s.name === dep.statusServiceName);
  if (!match) return { status: "unknown", note: depText("noteNotProbed", language) };
  return { status: match.status, note: match.latency_ms != null ? `${match.latency_ms}ms` : match.error ?? "" };
}
