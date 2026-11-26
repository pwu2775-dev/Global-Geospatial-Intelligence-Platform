import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ACTIVITY_TEXT: Record<string, Trio> = {
  "title": r("变化增量", "Changes since last refresh", "前回取得からの変更"),
  "description": r("仅呈现 ACLED / ReliefWeb / WHO 三个信源相比上一轮抓取的新增/升级/降级/消失， 需先在「图层」面板开启对应图层才会开始比对；首次开启只建立基线，不产生记录。", "Track additions, escalations, de-escalations and removals in ACLED, ReliefWeb and WHO data. Enable the relevant layer to start comparing. The first refresh establishes a baseline.", "ACLED、ReliefWeb、WHO のデータの追加、深刻度の上昇・低下、削除を表示します。対象のレイヤーを有効にすると比較を開始し、初回の取得結果は比較の基準に使います。"),
  "source.conflict-events": r("ACLED 武装冲突", "ACLED armed conflicts", "ACLED 武力紛争"),
  "source.osint-humanitarian": r("ReliefWeb 灾害通报", "ReliefWeb disaster reports", "ReliefWeb 災害報告"),
  "source.osint-outbreaks": r("WHO 疾病暴发", "WHO disease outbreaks", "WHO 疾患発生情報"),
  "kind.added": r("新增", "Added", "追加"),
  "kind.upgraded": r("升级", "Escalated", "深刻度上昇"),
  "kind.downgraded": r("降级", "De-escalated", "深刻度低下"),
  "kind.removed": r("消失", "Removed", "削除"),
  "filter.all": r("全部", "All", "すべて"),
  "filter.conflict-events": r("冲突", "Conflict", "紛争"),
  "filter.osint-humanitarian": r("灾害", "Disasters", "災害"),
  "filter.osint-outbreaks": r("疫情", "Outbreaks", "疾患発生"),
  "clear": r("清空", "Clear", "消去"),
  "empty": r("暂无记录——变化会在下一轮轮询后开始出现。", "No changes yet. Changes appear after subsequent refreshes.", "変更はまだありません。次回以降の取得で変更があれば表示されます。"),
  "locate": r("定位", "Show on map", "地図で表示"),
  "original": r("原文", "Source", "原文"),
};
