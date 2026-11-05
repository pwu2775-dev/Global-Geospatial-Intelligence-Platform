import { formatDuration } from "./evacuationFormat";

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
): string {
  if (routeCrosses === null) return "未知（该候选没有真实路由几何）";
  if (routeCrosses.length === 0) return "未穿越危险区";
  const labels = routeCrosses.map((zone) => zone.label).join("、");
  const more = totalCount != null && totalCount > routeCrosses.length
    ? `（共穿越 ${totalCount} 个危险区，按严重等级择要显示）`
    : "";
  return `穿越：${labels}${more}`;
}

export function formatTimeWindow(
  durationS: number,
  deadlineS: number | null,
  inTime: boolean | null | undefined,
  marginS: number | null | undefined,
  /** 危险是否已经作用在起点上（冲击波/烈度这类瞬时效应）。 */
  alreadyPresent?: boolean,
): { text: string; late: boolean } {
  // 「危险已发生」与「这个灾种没有时间维度」是两回事：前者意味着快慢都无济于事，
  // 后者只是没有可比的截止时刻。都笼统显示成「无时间窗」会让用户读不出区别。
  if (alreadyPresent) return { text: "危险已作用于起点，不存在撤离时间窗", late: false };
  if (deadlineS === null || inTime === null || inTime === undefined) return { text: "无时间窗", late: false };
  const margin = marginS ?? durationS - deadlineS;
  const signedMargin = `${margin < 0 ? "-" : ""}${formatDuration(Math.abs(margin))}`;
  return {
    text: `耗时 ${formatDuration(durationS)} / 窗口 ${formatDuration(deadlineS)} / 富余 ${signedMargin}${inTime ? "" : "（来不及）"}`,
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
export function evacuationErrorMessage(err: unknown): string {
  const error = err as { response?: { status?: number }; code?: string; message?: string };
  if (error?.response?.status === 400) return "参数不合法：请检查坐标、半径与灾害几何。";
  const timedOut = error?.code === "ECONNABORTED"
    || (typeof error?.message === "string" && /timeout/i.test(error.message));
  if (timedOut) {
    return "推演超时：该区域路网候选较多，逐条路由耗时较长。可缩小搜索半径后重试（服务端可能仍在计算，并非不可用）。";
  }
  return "推演服务暂不可达，请稍后重试。";
}

/** 危险等级的中文标签——枚举值不应直接出现在界面上。 */
export const SEVERITY_LABEL: Record<string, string> = {
  lethal: "致命", severe: "严重", moderate: "中等", light: "轻微",
};

export function formatSeverity(severity: string | null | undefined): string {
  if (!severity) return "不在危险区";
  return SEVERITY_LABEL[severity] ?? severity;
}
