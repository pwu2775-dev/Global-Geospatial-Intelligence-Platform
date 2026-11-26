import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const LAND_USE_HOUR_MATRIX_TEXT: Record<string, Trio> = {
  landUseHour: r("土地利用 × 小时", "Land Use × Hour", "土地利用 × 時間"),
  surfaceTypeHourlyTemperatureAnomalyHeatMatrix: r("各地表类逐小时温度异常热力矩阵", "Hourly Temperature Anomaly Heat Matrix for Each Surface Type", "各表層種毎の逐時温度異常熱力マトリクス"),
  classDoesNotExistInDomain: r("该类在域内不存在", "This class does not exist in the domain", "このクラスはドメイン内に存在しません"),
  relativeRegionalAverage: r("相对区域均值", "Relative Regional Average", "相対区域平均"),
};
