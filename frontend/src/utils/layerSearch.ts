/**
 * 图层面板搜索的匹配判断——纯函数，独立于 LayerPanel 内部的 LAYER_ZH/GROUP_ZH。
 *
 * 刻意不直接依赖那两个 76 项的映射表：把中文名/说明/分组名作为参数传入，
 * 测试用小的合成数据即可覆盖各种边界情况，不会因为日后往 LAYER_ZH 里
 * 增删词条而意外改变这里的断言结果（映射表内容和匹配算法是两回事）。
 */

export interface SearchableLayer {
  id: string;
  name: string;
  description?: string;
}

/**
 * 判断某图层是否匹配搜索词。命中范围：图层 id、中文名、中文说明、
 * 所属分组中文名、原始（通常是英文）名称与描述。
 * 空查询词一律视为匹配（用于"未搜索时显示全部"）。
 */
export function layerMatchesQuery(
  layer: SearchableLayer,
  zhName: string | undefined,
  zhDesc: string | undefined,
  groupZhName: string | undefined,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [layer.id, zhName, zhDesc, layer.name, layer.description, groupZhName]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}
