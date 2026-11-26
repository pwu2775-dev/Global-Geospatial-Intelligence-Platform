/**
 * 图层时效性分类：区分"实时观测"与"人工汇编的静态资料"。
 *
 * 背景：军事基地、核设施、数据中心、油田、海上平台、极地科考站、射电望远镜、
 * 光学天文台等图层，后端是硬编码在 osint_data.py 里的固定清单（见各端点函数体
 * 直接 return 常量列表，没有任何刷新机制），但界面呈现方式与实时图层完全一样——
 * 同样的圆点符号、同样的弹窗样式。用户无法从界面上判断自己看到的是这一秒的真实
 * 位置，还是几个月甚至几年前汇编时的快照。这对情报类应用是要命的缺陷：
 * 静态数据被当成实时观测来判读，结论可能是错的。
 *
 * 这里只做二元区分（实时 / 静态），不臆造"每周更新"之类无法验证的中间档位——
 * 已知确切来源与更新节奏的（如 ACLED/ReliefWeb/WHO 直连上游 API、TLE 每日重算）
 * 归为"实时"；纯硬编码清单归为"静态"。以下每一条都在后端代码里核实过实现方式，
 * 不是猜测。
 *
 * 刻意排除的类别（同样有缓存 TTL，但不属于"可能被误判为实时情报"的范畴）：
 * 行政边界(Natural Earth)、FIR 空域(VATSpy)、航线网络(OpenFlights)——这些是
 * 参考/底图性质的数据，没有人会预期"国界实时更新"，不存在误判风险。
 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

/** 硬编码在后端、无任何刷新机制的静态设施清单类图层。 */
export const STATIC_LAYERS: ReadonlySet<string> = new Set([
  "energy-wind", "energy-solar", "energy-thermal",
  "research-polar", "research-radio", "research-observatory",
  "strategic-oil", "strategic-offshore", "strategic-special",
  "strategic-nuclear", "strategic-datacenters",
  "mil-bases", "mil-nuclear",
  "space-launch",
  // 这两个后端本身已在各自弹窗里标注"静态/半静态"，此处一并纳入统一注册表，
  // 使图层面板与弹窗的口径保持一致，不必在两处分别维护判断逻辑。
  "routes-chokepoints",
  "osint-air-accidents", "osint-marine-casualties",
  "conflict-zones",
]);

export type Freshness = "realtime" | "static";

export function freshnessOf(layerId: string): Freshness {
  return STATIC_LAYERS.has(layerId) ? "static" : "realtime";
}

/** 附加在弹窗末尾的说明；静态图层专用，实时图层无需这行字。 */
export const STATIC_POPUP_NOTE =
  '<div style="font-size:9px;color:var(--elevated);border:1px solid var(--elevated);' +
  'padding:2px 5px;margin-top:4px;display:inline-block">静态资料 · 非实时位置</div>';

export function staticPopupNote(lang: Language = currentLanguage()): string {
  return textOf(lang, P6D_ANALYSIS_TEXT.staticPopupNote, "p6dAnalysis", "staticPopupNote");
}
