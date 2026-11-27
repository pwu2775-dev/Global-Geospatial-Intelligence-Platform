import { currentLanguage, useLanguageStore } from "../i18n/store";
import { useAppearanceStore, type MapLabelLanguage, type UiLanguage } from "../store/appearanceStore";

export type LabelLanguage = "local" | "zh-CN" | "en" | "ja";

const NAME_KEY = /^name([:_][a-z0-9-]+)*$/i;
const OWN_LABEL_LAYERS = new Set(["ggip-admin0-label", "ggip-admin1-label", "ggip-disputed-label"]);

export function resolveLabelLanguage(setting: MapLabelLanguage, uiLanguage: UiLanguage): LabelLanguage {
  if (setting === "ui") return uiLanguage;
  return setting;
}

export function useResolvedLabelLanguage(): LabelLanguage {
  const setting = useAppearanceStore((s) => s.mapLabelLanguage);
  const uiLanguage = useLanguageStore((s) => s.language);
  return resolveLabelLanguage(setting, uiLanguage);
}

export function currentLabelLanguage(): LabelLanguage {
  return resolveLabelLanguage(useAppearanceStore.getState().mapLabelLanguage, currentLanguage());
}

export function labelExpression(lang: LabelLanguage): unknown[] {
  if (lang === "local") return ["get", "name"];
  if (lang === "zh-CN") {
    return ["coalesce", ["get", "name:zh-Hans"], ["get", "name:zh"], ["get", "name:en"], ["get", "name"]];
  }
  if (lang === "en") {
    return ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];
  }
  return ["coalesce", ["get", "name:ja"], ["get", "name:en"], ["get", "name"]];
}

export function overlayLabelExpression(lang: LabelLanguage): unknown[] {
  const zh = [["get", "name_zh"], ["get", "NAME_ZH"]];
  const en = [["get", "name_en"], ["get", "NAME_EN"]];
  const ja = [["get", "name_ja"], ["get", "NAME_JA"]];
  const native = [["get", "name"], ["get", "NAME"]];
  if (lang === "zh-CN") return ["coalesce", ...zh, ...en, ...native];
  if (lang === "en") return ["coalesce", ...en, ...native, ...zh];
  if (lang === "ja") return ["coalesce", ...ja, ...en, ...native, ...zh];
  return ["coalesce", ...native, ...en, ...zh];
}

function referencesName(value: unknown): boolean {
  if (typeof value === "string") {
    for (const m of value.matchAll(/\{([^{}]+)\}/g)) if (NAME_KEY.test(m[1])) return true;
    return false;
  }
  if (Array.isArray(value)) {
    // 表达式本身就是 ["get", "name…"]（如「当地名称」写入的值）也算地名
    if ((value[0] === "get" || value[0] === "has") && typeof value[1] === "string" && NAME_KEY.test(value[1])) return true;
    for (const item of value) {
      if (Array.isArray(item)) {
        const op = item[0];
        if ((op === "get" || op === "has") && typeof item[1] === "string" && NAME_KEY.test(item[1])) return true;
        if (referencesName(item)) return true;
      }
    }
    return false;
  }
  if (value && typeof value === "object") return Object.values(value).some(referencesName);
  return false;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export interface LabelMapLike {
  getStyle(): { layers?: { id: string; type?: string; layout?: Record<string, unknown> }[] } | null | undefined;
  setLayoutProperty(layerId: string, name: string, value: unknown): void;
}

/**
 * 不缓存、也不「恢复样式原值」：MapTiler 样式原本显示的是英文/拉丁名，并不是当地文字，
 * 所以「当地名称」直接用矢量瓦片里的 name 字段（OpenMapTiles / Protomaps 中即当地名）。
 * 每次按目标表达式覆盖，天然幂等，切换多少次都不会越改越乱。
 */
export function resetMapLabelLanguageCache(_map: object): void {
  /* 保留导出以兼容调用方；已无缓存 */
}

/**
 * only：只改这些图层（底图样式自带的图层）。项目自己的叠加图层也可能用 name 字段拼标注，
 * 不能被改写；MapView 在 style.load 时（叠加图层加入之前）记下底图图层 id 传进来。
 */
export function applyMapLabelLanguage(map: LabelMapLike | null | undefined, lang: LabelLanguage, only?: ReadonlySet<string>): void {
  if (!map) return;
  let style: ReturnType<LabelMapLike["getStyle"]>;
  try { style = map.getStyle(); } catch { return; }
  const next = labelExpression(lang);
  for (const layer of style?.layers ?? []) {
    if (layer.type !== "symbol" || OWN_LABEL_LAYERS.has(layer.id)) continue;
    if (only && !only.has(layer.id)) continue;
    const field = layer.layout?.["text-field"];
    if (!referencesName(field) || sameValue(field, next)) continue;
    try { map.setLayoutProperty(layer.id, "text-field", next); } catch { /* 图层刚被移除 */ }
  }
}
