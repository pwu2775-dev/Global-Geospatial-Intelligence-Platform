/** OpenHistoricalMap 年份控件与地图时间轴。渲染期用 useCatalog 取文案。 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const HISTORICAL: Record<string, Trio> = {
  yearGroup: r("历史年份", "Historical year", "歴史年"),
  ce: r("公元", "CE", "西暦"),
  yearSuffix: r("年", "yr", "年"),
  yearInput: r("历史年份（公元）", "Historical year (CE)", "歴史年（西暦）"),
  yearSlider: r("拖动选择年份", "Drag to choose a year", "ドラッグして年を選ぶ"),
  ceYear: r("公元 {{y}}", "CE {{y}}", "西暦 {{y}}"),
  finerRight: r("越靠右刻度越细", "Finer scale to the right", "右ほど目盛りが細かい"),
  stepInc: r("增加 {{n}} 年", "Increase {{n}} years", "{{n}} 年進める"),
  stepDec: r("减少 {{n}} 年", "Decrease {{n}} years", "{{n}} 年戻す"),
  timeline: r("历史时间轴", "Historical timeline", "歴史タイムライン"),
  tlSlider: r("时间轴", "Timeline", "タイムライン"),
  tlYear: r("时间轴年份", "Timeline year", "タイムラインの年"),
  tlDec: r("时间轴减少 {{n}} 年", "Timeline back {{n}} years", "タイムラインを {{n}} 年戻す"),
  tlInc: r("时间轴增加 {{n}} 年", "Timeline forward {{n}} years", "タイムラインを {{n}} 年進める"),
  caption: r(
    "OpenHistoricalMap · 范围 {{min}}–{{max}} 年 · 越靠右刻度越细 · 覆盖随地区和年代而异",
    "OpenHistoricalMap · range {{min}}–{{max}} · finer scale to the right · coverage varies by region and era",
    "OpenHistoricalMap · 範囲 {{min}}–{{max}} 年 · 右ほど目盛りが細かい · カバーは地域と年代で異なる",
  ),
};
