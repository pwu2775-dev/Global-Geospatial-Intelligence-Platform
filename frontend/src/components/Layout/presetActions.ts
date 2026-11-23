/**
 * 顶栏图层组合（预设）的三种操作。组合可以同时开多个，不是单选场景：
 *  · fill  补齐这组：只打开组内还没开的图层，其他图层不动（= 经典风格的「叠加现有图层」）；
 *  · only  只保留这组：关闭其他图层，只留这组（= 经典风格的「替换现有图层」）；
 *  · close 关闭这组：关掉组内图层，其他不动。和别的组共用的图层（如台风路径同属气象 / 气候 / 灾害）也会一起关掉。
 * 始终保留的底层（地形阴影）在 fill / only 时补上，close 不动它。
 */

export type PresetAction = "fill" | "only" | "close";

export function applyPresetAction(action: PresetAction, active: Iterable<string>, presetLayers: string[], base: string[]): string[] {
  const cur = Array.from(active);
  if (action === "only") return Array.from(new Set([...base, ...presetLayers]));
  if (action === "fill") return Array.from(new Set([...cur, ...base, ...presetLayers]));
  const drop = new Set(presetLayers.filter((l) => !base.includes(l)));
  return cur.filter((l) => !drop.has(l));
}

/** 组内已开启的图层数。 */
export function presetOnCount(active: { has: (id: string) => boolean }, presetLayers: string[]): number {
  return presetLayers.filter((l) => active.has(l)).length;
}
