/** 航空页「通行量」标签内的 EUROCONTROL 欧洲机场每日运行量接口（公开 CSV，免密钥）。 */

import apiClient from "./client";

export interface EurocontrolYears {
  years: number[]; local_years: number[]; min_year: number; max_year: number; attribution: string;
}

export interface EurocontrolDaily { date: string; dep: number; arr: number; total: number }

export interface EurocontrolAirport {
  icao: string; airport: string; state: string;
  dep: number; arr: number; total: number;
  /** null = 该机场上游没有 IFR 口径；绝不能当成 0。 */
  ifr_total: number | null;
  days: number;
}

export interface EurocontrolTraffic {
  rows: number;
  range: { start: string; end: string } | null;
  days: number;
  airports_total: number;
  airports_with_ifr: number;
  /** 「IFR 口径仅 95 / 377 座机场提供，其余机场上游只有总量」——必须原样展示。 */
  ifr_note: string;
  /** 「…不构成子集关系…不要把 IFR 当作总量的占比/分子/差额…」——必须原样展示。 */
  ifr_basis_note: string;
  totals: { dep: number; arr: number; total: number };
  daily: EurocontrolDaily[];
  airports: EurocontrolAirport[];
  requested: { year: number; start: string | null; end: string | null; top: number };
  meta: Record<string, unknown>;
  attribution: string;
  error?: string;
}

export async function fetchEurocontrolYears(signal?: AbortSignal): Promise<EurocontrolYears> {
  return (await apiClient.get<EurocontrolYears>("/eurocontrol/years", {
    signal, timeout: 60000,
  })).data;
}

export async function fetchEurocontrolTraffic(
  p: { year: number; start?: string; end?: string; top?: number }, signal?: AbortSignal,
): Promise<EurocontrolTraffic> {
  return (await apiClient.get<EurocontrolTraffic>("/eurocontrol/traffic", {
    params: p, signal, timeout: 60000,
  })).data;
}
