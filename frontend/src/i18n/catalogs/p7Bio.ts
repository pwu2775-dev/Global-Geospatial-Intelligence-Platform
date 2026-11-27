import { textOf, type Trio } from "../catalog";
import { currentLanguage } from "../store";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const BIO_COUNT: Record<string, Trio> = {
  gbif_occurrences: r("GBIF 观测记录", "GBIF occurrence records", "GBIF 観察記録"),
  gbif_datasets: r("GBIF 数据集", "GBIF datasets", "GBIF データセット"),
  obis_occurrences: r("OBIS 海洋记录", "OBIS marine records", "OBIS 海洋記録"),
  inat_observations: r("iNaturalist 观察", "iNaturalist observations", "iNaturalist 観察"),
  inat_species: r("iNaturalist 物种数", "iNaturalist species", "iNaturalist 種数"),
};

export const BIO_UNIT: Record<string, Trio> = {
  gbif_occurrences: r("条", "records", "件"),
  gbif_datasets: r("个", "datasets", "件"),
  obis_occurrences: r("条", "records", "件"),
  inat_observations: r("条", "observations", "件"),
  inat_species: r("种", "species", "種"),
};

export function bioCountLabel(
  lang: Language = currentLanguage(),
  id?: string,
  fallback = "",
): string {
  if (!id) return fallback;
  return textOf(lang, BIO_COUNT[id], "p7Bio", id, fallback);
}

export function bioCountUnit(
  lang: Language = currentLanguage(),
  id?: string,
  fallback = "",
): string {
  if (!id) return fallback;
  return textOf(lang, BIO_UNIT[id], "p7Bio", id, fallback);
}

export interface BioCountTarget {
  label?: string;
  unit?: string;
}

export function localizeBioStats<T extends { counts: Record<string, BioCountTarget> }>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...data,
    counts: Object.fromEntries(
      Object.entries(data.counts).map(([id, count]) => [
        id,
        {
          ...count,
          label: bioCountLabel(lang, id, count.label ?? ""),
          unit: bioCountUnit(lang, id, count.unit ?? ""),
        },
      ]),
    ),
  } as T;
}
