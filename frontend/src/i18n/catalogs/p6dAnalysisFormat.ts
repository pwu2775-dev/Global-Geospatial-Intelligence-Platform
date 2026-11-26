import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_ANALYSIS_FORMAT_TEXT: Record<string, Trio> = {
  ageJustNow: r("刚刚", "Just now", "たった今"),
  ageSeconds: r("{{n}} 秒前", "{{n}} sec ago", "{{n}} 秒前"),
  ageMinutes: r("{{n}} 分钟前", "{{n}} min ago", "{{n}} 分前"),
  ageHours: r("{{n}} 小时前", "{{n}} hr ago", "{{n}} 時間前"),
  ageDaysOne: r("{{n}} 天前", "{{n}} day ago", "{{n}} 日前"),
  ageDaysOther: r("{{n}} 天前", "{{n}} days ago", "{{n}} 日前"),

  lightningAgeDash: r("—", "—", "—"),
  lightningSecondsAgo: r("{{n}} 秒前", "{{n}} s ago", "{{n}} 秒前"),
  lightningMinutesAgo: r("{{n}} 分钟前", "{{n}} min ago", "{{n}} 分前"),
  lightningHoursAgo: r("{{n}} 小时前", "{{n}} h ago", "{{n}} 時間前"),
  qualityBase: r("中位 {{n}} 站参与定位", "Median of {{n}} stations locating", "中央値 {{n}} 局が測位に参加"),
  qualityWithMds: r(
    "中位 {{n}} 站参与定位，时间偏差折合约 {{km}} km",
    "Median of {{n}} stations locating; timing offset about {{km}} km",
    "中央値 {{n}} 局が測位に参加、時間偏差は約 {{km}} km",
  ),

  cycloneDash: r("—", "—", "—"),
  cycloneHours: r("{{n}} 小时", "{{n}} h", "{{n}} 時間"),
  cycloneDays: r("{{n}} 天", "{{n}} d", "{{n}} 日"),
  cycloneNow: r("现在", "Now", "現在"),

  climateDayLabel: r("{{m}} 月 {{d}} 日", "{{m}}/{{d}}", "{{m}}月{{d}}日"),
};
