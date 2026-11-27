import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P8_MAP_LABELS: Record<string, Trio> = {
  title: r("地图标注语言", "Map label language", "地図のラベル言語"),
  ui: r("跟随界面", "Follow UI", "UI に追従"),
  uiHint: r("与界面语言一致", "Same as the interface language", "インターフェース言語と同じ"),
  local: r("当地名称", "Local names", "現地の名称"),
  localHint: r("保留各地原文", "Keep original local names", "各地の現地表記を保持"),
  zh: r("简体中文", "Simplified Chinese", "中国語"),
  zhHint: r("固定显示中文地名", "Always show Chinese place names", "中国語の地名を固定表示"),
  en: r("英语", "English", "英語"),
  enHint: r("固定显示英文地名", "Always show English place names", "英語の地名を固定表示"),
  ja: r("日语", "Japanese", "日本語"),
  jaHint: r("固定显示日文地名", "Always show Japanese place names", "日本語の地名を固定表示"),
  note: r("仅对矢量底图生效，栅格底图的地名印在图片里无法切换。", "Applies to vector basemaps only; place names on raster basemaps are baked into the images and cannot be switched.", "ベクター背景地図のみに適用されます。ラスター背景地図の地名は画像に焼き込まれているため切り替えられません。"),
};

export const MAP_LABEL_OPTION_KEYS = {
  ui: { name: "ui", sub: "uiHint" },
  local: { name: "local", sub: "localHint" },
  "zh-CN": { name: "zh", sub: "zhHint" },
  en: { name: "en", sub: "enHint" },
  ja: { name: "ja", sub: "jaHint" },
} as const;
