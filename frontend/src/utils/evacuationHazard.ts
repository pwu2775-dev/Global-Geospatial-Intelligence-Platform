import { fill, textOf } from "../i18n/catalog";
import { P6D_SIM_EVAC_TEXT, P6D_SIM_SEVERITY_TEXT } from "../i18n/catalogs/p6dSim";
import { P6D_SIM_FORMAT_TEXT } from "../i18n/catalogs/p6dSimFormat";
import { isDemo } from "../demo";
import { demoText } from "../i18n/catalogs/demo";
import type { Language } from "../i18n/types";
import { formatDuration } from "./evacuationFormat";

const tr = (lang: Language, id: string, values?: Record<string, string | number>): string => {
  const s = textOf(lang, P6D_SIM_EVAC_TEXT[id], "p6dSim", id);
  return values ? fill(s, values) : s;
};

export type HazardKind = "nuclear" | "earthquake" | "flood" | "tsunami" | "wildfire" | "storm" | "asteroid";
export type CandidateSafety = "safe" | "marginal" | "unsafe";

const HAZARD_EFFECTS: Record<HazardKind, readonly string[]> = {
  nuclear: ["fireball", "crater", "overpressure", "thermal", "radiation", "fallout"],
  earthquake: ["intensity"],
  flood: ["flood"],
  tsunami: ["tsunami-arrival"],
  wildfire: ["wildfire"],
  storm: ["wind-radius"],
  asteroid: ["fireball", "crater", "overpressure", "thermal", "ejecta", "tsunami"],
};

export interface HazardCandidate {
  name: string;
  duration_s: number;
  safety?: CandidateSafety;
}

export interface SafetyGroup<T extends HazardCandidate> {
  safety: CandidateSafety;
  candidates: T[];
}

export function filterHazardFeatures(kind: HazardKind, features: GeoJSON.Feature[]): GeoJSON.Feature[] {
  const effects = new Set(HAZARD_EFFECTS[kind]);
  return features.filter((feature) => {
    const effect = feature.properties?.effect;
    return typeof effect === "string" && effects.has(effect);
  });
}

export function groupCandidatesBySafety<T extends HazardCandidate>(candidates: T[]): SafetyGroup<T>[] {
  const order: CandidateSafety[] = ["safe", "marginal", "unsafe"];
  return order.map((safety) => ({
    safety,
    candidates: candidates
      .filter((candidate) => (candidate.safety ?? "safe") === safety)
      .sort((a, b) => a.duration_s - b.duration_s),
  })).filter((group) => group.candidates.length > 0);
}

export function formatRouteCrossing(
  routeCrosses: { label: string }[] | null,
  /** 后端按严重等级压缩后的展示条数之外，还会给出真实总条数——同心环灾害下
   *  一条路线可能穿越十几个环，压缩是为了可读，但不能让用户以为只有几个。 */
  totalCount?: number | null,
  lang: Language = "zh-CN",
): string {
  if (routeCrosses === null) return tr(lang, "routeUnknown");
  if (routeCrosses.length === 0) return tr(lang, "routeNone");
  const separator = textOf(lang, P6D_SIM_FORMAT_TEXT.listSeparator, "p6dSimFormat", "listSeparator");
  const labels = routeCrosses.map((zone) => zone.label).join(separator);
  const more = totalCount != null && totalCount > routeCrosses.length
    ? tr(lang, "routeMore", { total: totalCount })
    : "";
  return `${tr(lang, "routeCrossingPrefix")}${labels}${more}`;
}

export function formatTimeWindow(
  durationS: number,
  deadlineS: number | null,
  inTime: boolean | null | undefined,
  marginS: number | null | undefined,
  /** 危险是否已经作用在起点上（冲击波/烈度这类瞬时效应）。 */
  alreadyPresent?: boolean,
  lang: Language = "zh-CN",
): { text: string; late: boolean } {
  // 「危险已发生」与「这个灾种没有时间维度」是两回事：前者意味着快慢都无济于事，
  // 后者只是没有可比的截止时刻。都笼统显示成「无时间窗」会让用户读不出区别。
  if (alreadyPresent) return { text: tr(lang, "timeAlready"), late: false };
  if (deadlineS === null || inTime === null || inTime === undefined) return { text: tr(lang, "timeNone"), late: false };
  const margin = marginS ?? durationS - deadlineS;
  const signedMargin = `${margin < 0 ? "-" : ""}${formatDuration(Math.abs(margin), lang)}`;
  return {
    text: tr(lang, "timeWindow", {
      duration: formatDuration(durationS, lang),
      window: formatDuration(deadlineS, lang),
      margin: signedMargin,
      late: inTime ? "" : tr(lang, "timeLate"),
    }),
    late: inTime === false,
  };
}

/**
 * 把请求失败翻译成对用户有意义的原因。
 *
 * 客户端超时与「服务不可达」必须分开说：疏散推演本来就可能跑一两分钟，把超时
 * 报成「服务暂不可达」会让用户以为后端挂了，从而放弃重试或去查一个根本不存在
 * 的故障。浏览器实测中正是这样被误导过一次。
 */
export function evacuationErrorMessage(err: unknown, lang: Language = "zh-CN"): string {
  // 演示模式读不到快照（推演必须实时后端）：统一「在线演示不提供此查询」，不叫用户重试
  if (isDemo) return demoText("unavailableQuery") ?? "";
  const error = err as { response?: { status?: number }; code?: string; message?: string };
  if (error?.response?.status === 400) return tr(lang, "errorBadParams");
  const timedOut = error?.code === "ECONNABORTED"
    || (typeof error?.message === "string" && /timeout/i.test(error.message));
  if (timedOut) return tr(lang, "errorTimeout");
  return tr(lang, "errorUnreachable");
}

/** 危险等级的中文标签——枚举值不应直接出现在界面上。 */
export const SEVERITY_LABEL: Record<string, string> = {
  lethal: "致命", severe: "严重", moderate: "中等", light: "轻微",
};

export function formatSeverity(severity: string | null | undefined, lang: Language = "zh-CN"): string {
  if (!severity) return textOf(lang, P6D_SIM_SEVERITY_TEXT.severityNone, "p6dSim", "severityNone");
  return textOf(lang, P6D_SIM_SEVERITY_TEXT[severity], "p6dSim", severity, SEVERITY_LABEL[severity] ?? severity);
}
