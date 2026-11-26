import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_SIM_FORMAT_TEXT: Record<string, Trio> = {
  durationLtMinute: r("<1 分钟", "<1 min", "1 分未満"),
  durationMinutes: r("{{n}} 分钟", "{{n}} min", "{{n}} 分"),
  durationHours: r("{{h}} 小时 {{m}} 分钟", "{{h}} h {{m}} min", "{{h}} 時間 {{m}} 分"),
  people100M: r("{{n}} 亿", "{{n}}M", "{{n}}億"),
  people10K: r("{{n}} 万", "{{n}}K", "{{n}}万"),
  compassN: r("北", "N", "北"),
  compassNE: r("东北", "NE", "北東"),
  compassE: r("东", "E", "東"),
  compassSE: r("东南", "SE", "南東"),
  compassS: r("南", "S", "南"),
  compassSW: r("西南", "SW", "南西"),
  compassW: r("西", "W", "西"),
  compassNW: r("西北", "NW", "北西"),
  listSeparator: r("、", ", ", "、"),
  portBucket1000: r("≥1000 艘", "≥1000 vessels", "≥1000 隻"),
  portBucket200: r("200–999", "200–999", "200–999"),
  portBucket50: r("50–199", "50–199", "50–199"),
  portBucketLow: r("<50 艘", "<50 vessels", "<50 隻"),
  trainStopped: r("静止", "Stationary", "停止"),
  areaTooLarge: r("范围过大：最长边 {{km}} km，上限 50 km", "Area too large: longest side {{km}} km, limit 50 km", "範囲が大きすぎます：最長辺 {{km}} km、上限 50 km"),
  areaTooSmall: r("范围过小：最短边 {{km}} km，下限 1 km", "Area too small: shortest side {{km}} km, minimum 1 km", "範囲が小さすぎます：最短辺 {{km}} km、下限 1 km"),
};
