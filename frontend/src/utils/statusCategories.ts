/** /status/services 响应的共享类型 + 分类聚合逻辑（供列表视图与拓扑视图复用，避免定义漂移）。 */

import { textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export interface Svc {
  id?: string; label_id?: string; label_values?: Record<string, string>;
  name: string; category: string; status: "up" | "slow" | "down" | "unknown";
  http: number | null; latency_ms: number | null; error?: string; error_code?: string;
}

export interface StatusResp {
  services: Svc[];
  summary: { up: number; slow: number; down: number; unknown?: number; total: number };
  checked_at: number;
}

export const STATUS_COLOR: Record<string, string> = { up: "var(--live)", slow: "var(--elevated)", down: "var(--critical)", unknown: "var(--text-3)" };
export const STATUS_LABEL: Record<string, string> = { up: "正常", slow: "缓慢", down: "中断", unknown: "未检测" };

export const CAT_ZH: Record<string, string> = {
  weather: "气象", hazard: "灾害", geo: "地质", military: "军事", aircraft: "航空",
  infra: "基础设施", imagery: "影像", search: "搜索", basemap: "底图", internal: "内部",
  broadcast: "广播电视", humanitarian: "人道/冲突", transport: "交通", economy: "经济", space: "航天",
  receiver: "本地接收机", news: "新闻", nature: "自然",
};

export interface CategorySummary {
  category: string;
  label: string;
  services: Svc[];
  worst: Svc["status"];
}

const RANK: Record<Svc["status"], number> = { up: 0, unknown: 1, slow: 2, down: 3 };

const STATUS_KEY: Record<string, string> = { up: "statusUp", slow: "statusSlow", down: "statusDown", unknown: "statusUnknown" };
const CATEGORY_KEY: Record<string, string> = {
  weather: "catWeather", hazard: "catHazard", geo: "catGeo", military: "catMilitary", aircraft: "catAircraft",
  infra: "catInfra", imagery: "catImagery", search: "catSearch", basemap: "catBasemap", internal: "catInternal",
  broadcast: "catBroadcast", humanitarian: "catHumanitarian", transport: "catTransport", economy: "catEconomy", space: "catSpace",
  receiver: "catReceiver", news: "catNews", nature: "catNature",
};

export function statusLabel(status: string, lang: Language = currentLanguage()): string {
  const key = STATUS_KEY[status];
  return key ? textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, STATUS_LABEL[status] ?? status) : status;
}

export function categoryLabel(category: string, lang: Language = currentLanguage()): string {
  const key = CATEGORY_KEY[category];
  return key ? textOf(lang, P6D_ANALYSIS_TEXT[key], "p6dAnalysis", key, CAT_ZH[category] ?? category) : category;
}

/** 按 category 分组，算出组内最严重的状态，按"最差的组优先"排序（方便一眼看出哪里出问题）。 */
export function summarizeByCategory(services: Svc[], lang: Language = currentLanguage()): CategorySummary[] {
  const map = new Map<string, Svc[]>();
  for (const s of services) {
    const list = map.get(s.category);
    if (list) list.push(s); else map.set(s.category, [s]);
  }
  const out: CategorySummary[] = [];
  for (const [category, list] of map) {
    let worst: Svc["status"] = "up";
    for (const s of list) if (RANK[s.status] > RANK[worst]) worst = s.status;
    out.push({ category, label: categoryLabel(category, lang), services: list, worst });
  }
  out.sort((a, b) => RANK[b.worst] - RANK[a.worst] || b.services.length - a.services.length);
  return out;
}
