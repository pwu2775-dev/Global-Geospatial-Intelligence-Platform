/**
 * Eurostat（欧盟统计局）航空/海运 + UNCTADstat 班轮连通性指数的前端接口，均免密钥。
 *
 * 字段名与结构**严格对齐**后端实际返回（`eurostat.py` `/eurostat/maritime-goods`
 * `/eurostat/aviation`、`unctad.py` `/unctad/lsci` `/unctad/plsci`），不臆造字段。
 * 超时统一 45000（上游统计接口比实时源慢，首次可到十几秒）。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 缺失即缺失：`values` 里的 `null` 显示 `—`，**绝不写 0**（0 是合法统计值/指数值）。
 *   · 「暂不可用」与「数量为 0」是两回事，失败必须报错而不是渲染成 0。
 */

import apiClient from "./client";

const T45 = 45000;

// ── /eurostat/maritime-goods（mar_go_aa，海运货物吞吐，单位千吨）──────────────
export interface EurostatMaritimeResponse {
  dataset: string;
  /** 货流方向 IN / OUT / TOTAL。 */
  series: string;
  country: string | null;
  unit: string;
  unit_label: string;
  labels: Record<string, string>;
  time: string[];
  /** 缺失年份为 `null`，**绝不写 0**。 */
  values: (number | null)[];
  attribution: string;
  note: string;
  error?: string;
}

// ── /eurostat/aviation（avia_paoc / avia_gooc，航空客货，按年平均口径）────────
export interface EurostatAviationResponse {
  dataset: string;
  kind: string;
  country: string;
  unit: string | null;
  /** passengers → "Passenger"；freight → "Tonne"。 */
  unit_label: string | null;
  labels: Record<string, string>;
  time: string[];
  /** 缺失年份为 `null`，**绝不写 0**。 */
  values: (number | null)[];
  attribution: string;
  note: string;
  error?: string;
}

// ── /unctad/lsci · /unctad/plsci（US.LSCI / US.PLSCI，季度，2023 Q1 = 100）───
export interface UnctadSeries {
  code: string;
  label: string | null;
  time: string[];
  /** 缺失季度为 `null`，**绝不写 0**（0 不是合法指数值）。 */
  values: (number | null)[];
}

export interface UnctadResponse {
  dataset: string;
  /** LSCI 为 "Economy"，PLSCI 为 "Port"。 */
  entity: string;
  code: string | null;
  /** 「连通性指数（2023Q1 均值 = 100）」。基准须在界面明确标出。 */
  unit_label: string;
  series: UnctadSeries[];
  attribution: string;
  note: string;
  error?: string;
}

export type UnctadLsciResponse = UnctadResponse;
export type UnctadPlsciResponse = UnctadResponse;

export async function fetchEurostatMaritime(
  params: { country?: string; direct?: string }, signal?: AbortSignal,
): Promise<EurostatMaritimeResponse> {
  return (await apiClient.get<EurostatMaritimeResponse>("/eurostat/maritime-goods", {
    params, signal, timeout: T45,
  })).data;
}

export async function fetchEurostatAviation(
  params: { country: string; kind?: string }, signal?: AbortSignal,
): Promise<EurostatAviationResponse> {
  return (await apiClient.get<EurostatAviationResponse>("/eurostat/aviation", {
    params, signal, timeout: T45,
  })).data;
}

export async function fetchUnctadLsci(
  params: { country?: string }, signal?: AbortSignal,
): Promise<UnctadLsciResponse> {
  return (await apiClient.get<UnctadLsciResponse>("/unctad/lsci", {
    params, signal, timeout: T45,
  })).data;
}

export async function fetchUnctadPlsci(
  params: { port?: string }, signal?: AbortSignal,
): Promise<UnctadPlsciResponse> {
  return (await apiClient.get<UnctadPlsciResponse>("/unctad/plsci", {
    params, signal, timeout: T45,
  })).data;
}
