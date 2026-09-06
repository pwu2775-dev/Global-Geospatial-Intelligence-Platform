/**
 * 海啸到达时间环/野火多时间步蔓延——两者的后端本来就按多个 hours 时间点
 * 一次性返回全部要素（features[].properties.hours），进度条只需要在前端
 * 按 hours 筛选已经算好的要素，不需要任何新的网络请求或物理重算。
 *
 * 没有 hours 属性的要素（起点标记等参考要素）不受筛选影响，始终保留。
 */

export function filterFeaturesByHours(
  fc: GeoJSON.FeatureCollection, stepValue: number | null,
): GeoJSON.FeatureCollection {
  if (stepValue == null) return fc;
  return {
    type: "FeatureCollection",
    features: fc.features.filter((f) => {
      const hours = (f.properties as any)?.hours;
      return hours == null || hours <= stepValue;
    }),
  };
}

/** 去重+升序排列——调用方（尤其是"由外向内"排布的 features 数组，如海啸
 *  到达时间环本来就按大到小生成方便渲染不遮挡内圈）不一定给的是升序数组，
 *  进度条按索引取值前必须先规整，否则拖动对应到错误的时间点。 */
export function sortedUniqueSteps(steps: number[]): number[] {
  return [...new Set(steps)].sort((a, b) => a - b);
}

export function distinctHourSteps(fc: GeoJSON.FeatureCollection): number[] {
  const set = new Set<number>();
  for (const f of fc.features) {
    const hours = (f.properties as any)?.hours;
    if (typeof hours === "number") set.add(hours);
  }
  return [...set].sort((a, b) => a - b);
}
