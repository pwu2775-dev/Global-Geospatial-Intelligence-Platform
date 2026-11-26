/**
 * 静止卫星云图（NASA GIBS）的卫星名、覆盖区域与通道名/说明，三语表。
 *
 * 键约定：卫星 id（goes-east / goes-west / himawari）；
 * 通道键为 `<satId>.<productId>`（geocolor / visible / cleanir / airmass）。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const SAT_TEXT = {
  "goes-east": r("GOES-East", "GOES-East", "GOES-East"),
  "goes-west": r("GOES-West", "GOES-West", "GOES-West"),
  "himawari": r("Himawari-9（葵花）", "Himawari-9", "ひまわり9号"),
} satisfies Record<string, Trio>;

export const SAT_REGION_TEXT = {
  "goes-east": r("美洲东部与大西洋（约 75°W）", "Eastern Americas and the Atlantic (about 75°W)", "アメリカ東部と大西洋（約 75°W）"),
  "goes-west": r("东太平洋与美洲西部（约 137°W）", "Eastern Pacific and western Americas (about 137°W)", "東太平洋とアメリカ西部（約 137°W）"),
  "himawari": r("西太平洋、东亚与澳洲（约 140.7°E）", "Western Pacific, East Asia and Australia (about 140.7°E)", "西太平洋・東アジア・オーストラリア（約 140.7°E）"),
} satisfies Record<string, Trio>;

export const SAT_PRODUCT_TEXT = {
  "goes-east.geocolor": {
    label: r("真彩色", "GeoColor", "トゥルーカラー"),
    hint: r("日间真彩、夜间红外合成", "True colour by day, infrared composite at night", "昼はトゥルーカラー、夜は赤外合成"),
  },
  "goes-east.visible": {
    label: r("可见光", "Visible", "可視"),
    hint: r("红光波段 1 km，仅日间有图", "Red band at 1 km; daylight only", "赤バンド 1 km、昼間のみ"),
  },
  "goes-east.cleanir": {
    label: r("干净红外", "Clean IR", "クリーン赤外"),
    hint: r("Band 13，云顶温度，昼夜皆可", "Band 13 cloud-top temperature, day and night", "バンド13 の雲頂温度、昼夜とも利用可"),
  },
  "goes-east.airmass": {
    label: r("空气质量合成", "Air Mass", "エアマス"),
    hint: r("Air Mass RGB，气团/急流/气旋", "Air Mass RGB: air masses, jet streams and cyclones", "エアマス RGB：気団・ジェット気流・低気圧"),
  },
  "goes-west.geocolor": {
    label: r("真彩色", "GeoColor", "トゥルーカラー"),
    hint: r("日间真彩、夜间红外合成", "True colour by day, infrared composite at night", "昼はトゥルーカラー、夜は赤外合成"),
  },
  "goes-west.visible": {
    label: r("可见光", "Visible", "可視"),
    hint: r("红光波段 1 km，仅日间有图", "Red band at 1 km; daylight only", "赤バンド 1 km、昼間のみ"),
  },
  "goes-west.cleanir": {
    label: r("干净红外", "Clean IR", "クリーン赤外"),
    hint: r("Band 13，云顶温度，昼夜皆可", "Band 13 cloud-top temperature, day and night", "バンド13 の雲頂温度、昼夜とも利用可"),
  },
  "goes-west.airmass": {
    label: r("空气质量合成", "Air Mass", "エアマス"),
    hint: r("Air Mass RGB，气团/急流/气旋", "Air Mass RGB: air masses, jet streams and cyclones", "エアマス RGB：気団・ジェット気流・低気圧"),
  },
  "himawari.visible": {
    label: r("可见光", "Visible", "可視"),
    hint: r("红光波段 1 km，仅日间有图", "Red band at 1 km; daylight only", "赤バンド 1 km、昼間のみ"),
  },
  "himawari.cleanir": {
    label: r("干净红外", "Clean IR", "クリーン赤外"),
    hint: r("Band 13，云顶温度，昼夜皆可", "Band 13 cloud-top temperature, day and night", "バンド13 の雲頂温度、昼夜とも利用可"),
  },
  "himawari.airmass": {
    label: r("空气质量合成", "Air Mass", "エアマス"),
    hint: r("Air Mass RGB，气团/急流/气旋", "Air Mass RGB: air masses, jet streams and cyclones", "エアマス RGB：気団・ジェット気流・低気圧"),
  },
} satisfies Record<string, { label: Trio; hint: Trio }>;
