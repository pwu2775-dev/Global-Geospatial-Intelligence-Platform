/**
 * 「生物」域共享状态（zustand）：跨面板/地图共享，不持久化。
 *
 *   · selectedTaxon：生物面板当前选中的分类（GBIF taxon key + 学名）。
 *     GBIF 观测密度瓦片图层（BioDensityLayer）据此参数化瓦片 URL——
 *     图层开启而面板未选中任何分类时为 null，图层按「全部物种」渲染，
 *     两者互不依赖（图层不开、面板照常用；面板选中、图层未开也不报错）。
 *   · nearbyRequest：地图右键「查询附近物种」的一次性请求（BioNearbyPopup
 *     消费后清空），跟 mapStore.pointQueryRequest 同一条「右键即查」路径。
 *   · pendingSelection：右键弹窗「查看详情」要打开的生物面板分类（一次性）。
 */

import { create } from "zustand";
import { textOf } from "../i18n/catalog";
import { P6D_BIO_TEXT } from "../i18n/catalogs/p6dBio";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";

export interface BioTaxonRef {
  /** GBIF 分类单元 key；0 是合法值。 */
  key: number;
  /** 学名（面包屑同源），供图层/弹窗展示。 */
  label: string;
}

export interface NearbyRequest {
  lat: number;
  lon: number;
  radius_km: number;
}

/**
 * 首屏「热门分类」快捷入口：GBIF 稳定 usage key（2026-10 经 /species/match 实测），
 * 一键打开详情卡；供生物「概览」页与 GBIF 面板复用，避免两份常量漂移。
 */
export interface BioTaxonPreset {
  key: number;
  scientific: string;
  label: string;
}

export const BIO_TAXON_PRESETS: BioTaxonPreset[] = [
  { key: 5219416, scientific: "Panthera tigris", label: "虎" },
  { key: 2433399, scientific: "Ailuropoda melanoleuca", label: "大熊猫" },
  { key: 2440735, scientific: "Balaenoptera musculus", label: "蓝鲸" },
  { key: 2420694, scientific: "Carcharodon carcharias", label: "大白鲨" },
  { key: 2373932, scientific: "Thunnus", label: "金枪鱼属" },
  { key: 2442225, scientific: "Chelonia mydas", label: "绿海龟" },
];

export function bioTaxonName(preset: BioTaxonPreset, language: Language = currentLanguage()): string {
  const id = String(preset.key);
  return textOf(language, P6D_BIO_TEXT[id], "p6dBio", id, preset.label);
}

export function localizedBioTaxonPresets(language: Language = currentLanguage()): BioTaxonPreset[] {
  return BIO_TAXON_PRESETS.map((preset) => ({ ...preset, label: bioTaxonName(preset, language) }));
}

interface BioState {
  selectedTaxon: BioTaxonRef | null;
  setSelectedTaxon: (t: BioTaxonRef | null) => void;

  nearbyRequest: NearbyRequest | null;
  requestNearby: (lat: number, lon: number, radiusKm: number) => void;
  clearNearbyRequest: () => void;

  pendingSelection: BioTaxonRef | null;
  setPendingSelection: (t: BioTaxonRef | null) => void;
}

export const useBioStore = create<BioState>((set) => ({
  selectedTaxon: null,
  setSelectedTaxon: (selectedTaxon) => set({ selectedTaxon }),

  nearbyRequest: null,
  requestNearby: (lat, lon, radius_km) =>
    set({ nearbyRequest: { lat, lon, radius_km } }),
  clearNearbyRequest: () => set({ nearbyRequest: null }),

  pendingSelection: null,
  setPendingSelection: (pendingSelection) => set({ pendingSelection }),
}));
