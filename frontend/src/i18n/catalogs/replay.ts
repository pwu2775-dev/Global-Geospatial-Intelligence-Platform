/** 历史轨迹回放条。渲染期用 useCatalog 取文案。 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const REPLAY: Record<string, Trio> = {
  openTitle: r(
    "开启历史轨迹回放（航班/船舶）",
    "Start history replay (flights / vessels)",
    "履歴再生を開始（航空便 / 船舶）",
  ),
  unavailable: r(
    "暂无可回放数据（需先有航班或船舶持续在线一段时间）",
    "Nothing to replay yet (flights or vessels need to stay online for a while first)",
    "再生できるデータがありません（航空便か船舶がしばらくオンラインである必要があります）",
  ),
  open: r("◷ 历史回放", "◷ History replay", "◷ 履歴再生"),
  stale: r(
    "回放数据已失效（录制窗口已清空）",
    "Replay data is no longer valid (the recording window was cleared)",
    "再生データは無効です（記録ウィンドウが空になりました）",
  ),
  exit: r("退出回放", "Exit replay", "再生を終了"),
  exitTitle: r("退出回放，恢复实时数据", "Exit replay and return to live data", "再生を終了してリアルタイムに戻す"),
};
