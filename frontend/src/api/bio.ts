/**
 * GBIF 生物多样性「分类」能力的前端接口：分类联想 / 分类详情 / 分类子树。
 *
 * 字段名与结构**严格对齐**后端实际返回（`gbif.py` `/species/suggest`、`/taxon/{taxon_key}`、
 * `/taxon/{taxon_key}/children`），不臆造字段；所有缺失值均为 `null`。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 这是开放观测/分类的**聚合库**，分类来自 **GBIF backbone**，**不是官方权威名录**。
 *   · 它**不代表某物种的完整分布**，也**不能**当作「某地没有该物种」的证据。
 *   · 俗名（vernacular）来自多方来源，可能不权威。
 *   · 缺失即缺失：`null` 显示 `—`，**绝不写 0**（`0` 是合法 key/值，照常保留）。
 *   · 上游失败是"暂不可用"，与"没有匹配"是两回事，绝不用「0 条」冒充空结果。
 *
 * 出现记录检索（`/gbif/search`、`/gbif/species/{name}`）已由 `naturalObservations.ts`
 * 封装，这里**不重复封装**。
 *
 * 超时：GBIF 上游可能很慢，三个端点统一 45s。
 */

import apiClient from "./client";

const T_GBIF = 45000;

// ── /gbif/species/suggest · 分类联想 ─────────────────────────────────────────
export interface BioSuggestion {
  /** GBIF 分类单元 key；缺失时为 null（不可用于详情/子树）。 */
  key: number | null;
  scientificName: string | null;
  canonicalName: string | null;
  rank: string | null;
  status: string | null;
  kingdom: string | null;
  phylum: string | null;
  class: string | null;
  order: string | null;
  family: string | null;
  genus: string | null;
  species: string | null;
  parentKey: number | null;
  taxonomicStatus: string | null;
  vernacularName: string | null;
  /** GBIF backbone 的上级分类映射（键为分类 key 的字符串形式）。 */
  higherClassificationMap: Record<string, string> | null;
}

export interface BioSuggestResponse {
  query: string;
  suggestions: BioSuggestion[];
  count: number;
  /** 学名联想零命中时走了 GBIF 全文检索回退（可按俗名匹配，非权威匹配）。 */
  fallback?: boolean;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioSuggest(
  q: string, rank?: string, limit?: number, signal?: AbortSignal,
): Promise<BioSuggestResponse> {
  const params: Record<string, string | number> = { q };
  if (rank) params.rank = rank;
  if (limit !== undefined) params.limit = limit;
  return (await apiClient.get<BioSuggestResponse>("/gbif/species/suggest", {
    params, signal, timeout: T_GBIF,
  })).data;
}

// ── /gbif/taxon/{taxon_key} · 分类详情（含俗名）──────────────────────────────
/** 分类详情：联想摘要在字段上再加 detail 独有字段。 */
export interface BioTaxon extends BioSuggestion {
  authorship: string | null;
  publishedIn: string | null;
  /** 下级分类数；缺失为 null（0 是合法值）。 */
  numDescendants: number | null;
  nameType: string | null;
}

export interface BioVernacular {
  name: string | null;
  language: string | null;
  source: string | null;
  preferred: boolean;
}

export interface BioTaxonDetailResponse {
  taxon: BioTaxon;
  vernaculars: BioVernacular[];
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioTaxonDetail(
  taxonKey: number, signal?: AbortSignal,
): Promise<BioTaxonDetailResponse> {
  return (await apiClient.get<BioTaxonDetailResponse>(`/gbif/taxon/${taxonKey}`, {
    signal, timeout: T_GBIF,
  })).data;
}

// ── /gbif/taxon/{taxon_key}/children · 分类子树（直接下级）───────────────────
export interface BioChildrenResponse {
  taxon_key: number;
  children: BioSuggestion[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioChildren(
  taxonKey: number, limit?: number, signal?: AbortSignal,
): Promise<BioChildrenResponse> {
  const params: Record<string, number> = {};
  if (limit !== undefined) params.limit = limit;
  return (await apiClient.get<BioChildrenResponse>(`/gbif/taxon/${taxonKey}/children`, {
    params, signal, timeout: T_GBIF,
  })).data;
}

// ── /gbif/taxon/{taxon_key}/redlist · IUCN 红色名录等级（经 GBIF 中转）────────
export interface BioRedlistResponse {
  taxon_key: number;
  /** IUCN 分类枚举（LEAST_CONCERN 等）；上游确认无评级记录时为 null——缺失≠无危。 */
  category: string | null;
  /** 两字母码（LC/NT/VU/EN/CR/EW/EX/DD/NE）；无评级时为 null。 */
  code: string | null;
  /** 评级挂靠的学名（可能与所选分类不同——GBIF 以其 usage 维度返回）。 */
  scientificName: string | null;
  /** IUCN 侧分类 ID；无评级时缺失。 */
  iucnTaxonID?: string | null;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioRedlist(
  taxonKey: number, signal?: AbortSignal,
): Promise<BioRedlistResponse> {
  return (await apiClient.get<BioRedlistResponse>(`/gbif/taxon/${taxonKey}/redlist`, {
    signal, timeout: T_GBIF,
  })).data;
}

// ── /gbif/taxon/{taxon_key}/media · 物种图片（各发布方聚合）────────────────────
export interface BioMediaItem {
  title: string | null;
  description: string | null;
  /** 图片直链（后端只保留 http(s) 的 StillImage）。 */
  identifier: string | null;
  /** 来源页（DOI 等），点图可溯源。 */
  references: string | null;
  /** 发布方标注的许可；缺失为 null（前端如实显示「未标注许可」）。 */
  license: string | null;
  credit: string | null;
  creator: string | null;
  publisher: string | null;
  created: string | null;
  source: string | null;
}

export interface BioMediaResponse {
  taxon_key: number;
  media: BioMediaItem[];
  count: number;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioTaxonMedia(
  taxonKey: number, signal?: AbortSignal,
): Promise<BioMediaResponse> {
  return (await apiClient.get<BioMediaResponse>(`/gbif/taxon/${taxonKey}/media`, {
    signal, timeout: T_GBIF,
  })).data;
}

// ── /gbif/facets · 出现记录分面统计 ─────────────────────────────────────────
export type BioFacetKind = "country" | "year" | "month";

export interface BioFacetBucket {
  /** 分面桶名：ISO2 国家码 / 年份 / 月份(1-12)；缺失为 null。 */
  name: string | null;
  /** 该桶的出现记录数；0 是合法值。 */
  count: number | null;
}

export interface BioFacetResponse {
  taxon_key: number;
  facet: string;
  facet_limit: number;
  counts: BioFacetBucket[];
  /** 分面的分母样本（该查询下记录总数），可能为 -1（未精确计数）。 */
  sample_count: number | null;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioFacets(
  taxonKey: number, facet: BioFacetKind, limit?: number, signal?: AbortSignal,
): Promise<BioFacetResponse> {
  const params: Record<string, string | number> = { taxon_key: taxonKey, facet };
  if (limit !== undefined) params.limit = limit;
  return (await apiClient.get<BioFacetResponse>("/gbif/facets", {
    params, signal, timeout: T_GBIF,
  })).data;
}

// ── /bio/stats · 生物概览全局统计（KPI + 类群分布）────────────────────────────
export interface BioCountStat {
  value: number | null;   // 单个源失败 → null（不写 0）
  status: "ok" | "failed";
  label: string;
  unit: string;
}

export interface BioTaxonBucket {
  name: string | null;
  observations: number | null;
}

export interface BioStatsResponse {
  counts: {
    gbif_occurrences: BioCountStat;
    gbif_datasets: BioCountStat;
    obis_occurrences: BioCountStat;
    inat_observations: BioCountStat;
    inat_species: BioCountStat;
  };
  /** iNat 13 大 iconic 类群（观测数降序）；类群接口失败时为 null。 */
  taxa: BioTaxonBucket[] | null;
  attribution?: string;
  note?: string;
  error?: string;
}

export async function fetchBioStats(signal?: AbortSignal): Promise<BioStatsResponse> {
  return (await apiClient.get<BioStatsResponse>("/bio/stats", {
    signal, timeout: T_GBIF,
  })).data;
}
