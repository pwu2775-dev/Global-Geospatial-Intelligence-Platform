/**
 * "变化增量"引擎的纯比对函数——把一整轮抓取结果跟上一轮的快照比较，
 * 只产出「新增/升级/降级/消失」四类变化,而不是像各图层那样每轮整包覆盖。
 *
 * 不含任何 I/O/store 状态：调用方（feedStore）负责保存 nextById 并决定
 * "这是不是第一轮"（第一轮理应只建立基线，不应把全部条目当作"新增"炸出来）。
 */

export type SweepChangeKind = "added" | "removed" | "upgraded" | "downgraded";

export interface SweepItem {
  id: string;
  label: string;
  /** 用于分级比较的严重度（如伤亡数/预警等级映射的整数）；无此概念的信源留空，
   *  该条目将只参与 added/removed 判断，不产生 upgraded/downgraded */
  severity?: number;
  lat?: number | null;
  lon?: number | null;
  url?: string | null;
}

export interface SweepChange {
  kind: SweepChangeKind;
  item: SweepItem;
  /** 仅 upgraded/downgraded 携带：变化前的严重度 */
  prevSeverity?: number;
}

export interface SweepDiffResult {
  changes: SweepChange[];
  nextById: Record<string, SweepItem>;
}

export function diffSweep(
  prevById: Record<string, SweepItem>,
  current: SweepItem[],
): SweepDiffResult {
  const nextById: Record<string, SweepItem> = {};
  const changes: SweepChange[] = [];
  const seen = new Set<string>();

  for (const item of current) {
    nextById[item.id] = item;
    seen.add(item.id);
    const prev = prevById[item.id];
    if (!prev) {
      changes.push({ kind: "added", item });
      continue;
    }
    if (item.severity != null && prev.severity != null && item.severity !== prev.severity) {
      changes.push({
        kind: item.severity > prev.severity ? "upgraded" : "downgraded",
        item,
        prevSeverity: prev.severity,
      });
    }
  }

  for (const id of Object.keys(prevById)) {
    if (!seen.has(id)) changes.push({ kind: "removed", item: prevById[id] });
  }

  return { changes, nextById };
}
