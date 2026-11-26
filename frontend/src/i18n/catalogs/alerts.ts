/** 顶栏警铃、通知横幅与提示音设置的文案。 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ALERTS: Record<string, Trio> = {
  bell: r("实时警报", "Live alerts", "リアルタイム警報"),
  bellCount: r("实时警报：{{n}} 条未读高优先级", "Live alerts: {{n}} unread high-priority", "リアルタイム警報：未読の高優先度 {{n}} 件"),
  panelTitle: r("高优先级警报", "High-priority alerts", "高優先度の警報"),
  panelHint: r(
    "突发新闻、灾害、人道危机、冲突与气象预警，按信源可信度与严重程度加权排序。权重是排序依据，不代表实际影响。",
    "Breaking news, disasters, humanitarian crises, conflict and weather warnings, ranked by source reliability and severity. The weighting orders items; it does not measure real-world impact.",
    "速報・災害・人道危機・紛争・気象警報を、情報源の信頼度と深刻度で重み付けして並べています。重みは並べ替えの目安で、実際の影響度ではありません。",
  ),
  loading: r("正在获取警报…", "Loading alerts…", "警報を取得中…"),
  empty: r("当前没有高优先级警报", "No high-priority alerts right now", "現在、高優先度の警報はありません"),
  failed: r("警报获取失败，稍后自动重试", "Couldn't load alerts; retrying shortly", "警報を取得できませんでした。まもなく再試行します"),
  locate: r("定位", "Locate", "地図で表示"),
  open: r("原文", "Source", "原文"),
  why: r("权重依据", "Why ranked", "重み付けの根拠"),
  markRead: r("全部标为已读", "Mark all read", "すべて既読にする"),
  sound: r("提示音", "Sound", "通知音"),
  soundOn: r("开", "On", "オン"),
  soundOff: r("关", "Off", "オフ"),
  volume: r("音量", "Volume", "音量"),
  sourcesOff: r("未配置：{{list}}（在「密钥」面板配置后可接入冲突与人道危机信源）", "Not configured: {{list}} (add keys in the Keys panel to include conflict and humanitarian feeds)", "未設定：{{list}}（キーパネルで設定すると紛争・人道危機の情報源を追加できます）"),
  newAlert: r("新的高优先级警报", "New high-priority alert", "新しい高優先度の警報"),
  critical: r("紧急", "Critical", "緊急"),
  high: r("高", "High", "高"),
  medium: r("中", "Medium", "中"),
  low: r("低", "Low", "低"),
  "kind.conflict": r("冲突", "Conflict", "紛争"),
  "kind.humanitarian": r("人道危机", "Humanitarian", "人道危機"),
  "kind.disaster": r("灾害", "Disaster", "災害"),
  "kind.weather": r("气象预警", "Weather", "気象警報"),
  "kind.breaking": r("突发", "Breaking", "速報"),
  "kind.health": r("卫生", "Health", "保健"),
  "kind.cyber": r("网络安全", "Cyber", "サイバー"),
  "kind.network": r("断网", "Outage", "通信障害"),
  "kind.news": r("新闻", "News", "ニュース"),
  dismiss: r("关闭提示", "Dismiss notice", "通知を閉じる"),
  close: r("关闭", "Close", "閉じる"),
  minutesAgo: r("{{n}} 分钟前", "{{n}} min ago", "{{n}} 分前"),
  hoursAgo: r("{{n}} 小时前", "{{n}} h ago", "{{n}} 時間前"),
  justNow: r("刚刚", "just now", "たった今"),
};
