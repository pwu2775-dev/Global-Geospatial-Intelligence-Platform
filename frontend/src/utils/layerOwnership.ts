/**
 * 样式图层 → 界面图层 的归属表。
 *
 * 界面上的一个图层（如「船舶」）会往 MapLibre 里加若干样式图层（ggip-ships-circle…），
 * 两边没有统一命名。归属表由 frontend/scripts/buildLayerOwnership.mjs 在真实页面里逐个打开图层、
 * 对比样式图层集合生成（layerOwnership.generated.json），新增图层后重新生成即可；
 * 没有登记的样式图层（底图、地形、新图层）在弹窗里归入「底图与其他」。
 *
 * 个别样式图层 id 带动态后缀（序号 / 哈希），登记和查询时都去掉末尾的数字或长十六进制串。
 */
import raw from "./layerOwnership.generated.json";

export const normalizeStyleLayerId = (id: string) => id.replace(/[-_:.]?(?:\d+|[0-9a-f]{8,})$/i, "");

/** owners: 界面图层 id → 它新增的样式图层 id 列表。同一个样式图层出现在多个图层下时，先登记的优先。 */
export function buildOwnerLookup(owners: Record<string, string[]>): (styleLayerId: string) => string | null {
  const exact = new Map<string, string>();
  const norm = new Map<string, string>();
  for (const [app, ids] of Object.entries(owners)) {
    for (const id of ids) {
      if (!exact.has(id)) exact.set(id, app);
      const n = normalizeStyleLayerId(id);
      if (n && !norm.has(n)) norm.set(n, app);
    }
  }
  const cache = new Map<string, string | null>();
  return (id) => {
    const hit = cache.get(id);
    if (hit !== undefined) return hit;
    const v = exact.get(id) ?? norm.get(normalizeStyleLayerId(id)) ?? null;
    cache.set(id, v);
    return v;
  };
}

export const ownerOf = buildOwnerLookup(raw as Record<string, string[]>);
