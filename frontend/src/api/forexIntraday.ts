import apiClient from './client';
export interface IntradayStatus { configured: boolean; status: string; note?: string }
export interface IntradayQuote { rate: number | null; as_of: string | null }
export interface IntradaySeries { bars: { time: string; close: number }[] }
export const getIntradayStatus = (signal?: AbortSignal) => apiClient.get<IntradayStatus>('/economy/fx/intraday/status', { signal }).then(r => r.data);
export const getIntradayQuote = (base: string, quote: string, signal?: AbortSignal) => apiClient.get<IntradayQuote>('/economy/fx/intraday/quote', { params: { base, quote }, signal }).then(r => r.data);
export const getIntradaySeries = (base: string, quote: string, signal?: AbortSignal) => apiClient.get<IntradaySeries>('/economy/fx/intraday/series', { params: { base, quote, interval: '5min' }, signal }).then(r => r.data);
