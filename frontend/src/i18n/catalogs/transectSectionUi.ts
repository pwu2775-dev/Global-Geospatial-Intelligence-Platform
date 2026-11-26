import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TRANSECT_SECTION_TEXT: Record<string, Trio> = {
  profile: r("剖面", "Profile", "プロファイル"),
  profileAlong: r("剖面 · {{v1}}", "Profile · {{v1}}", "プロファイル · {{v1}}"),
  profileTemperatureWind: r("剖面沿程温度、风矢与上升下沉气流", "Profile along path temperature, wind vectors and updraft downdraft", "プロファイル：経路温度、風向と上昇気流・下降気流"),
  wind: r("风", "Wind", "風"),
  riseFall: r("升降", "Rise and fall", "上昇と下降"),
  distanceFromStart: r("距起点 km · 垂直结构为诊断推断，非探空实测", "km from start · Vertical structure is diagnostic inference, not actual measurement", "起点からの距離 km · 垂直構造は診断推論であり、実際の測定ではありません"),
  distanceFromStart2: r("距起点", "km from start", "起点からの距離"),
  temperature: r("温度", "Temperature", "気温"),
  windAlongPath: r("沿线风", "Along path wind", "経路風"),
  updraft: r("上升", "Updraft", "上昇気流"),
  downdraft: r("下沉", "Downdraft", "下降気流"),
};
