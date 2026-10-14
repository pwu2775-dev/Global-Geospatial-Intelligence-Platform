import { create } from 'zustand';
import type { SiteBBox, SiteResult } from '../utils/siteAnalysis';
export type SiteMode = 'slope' | 'aspect' | 'earthwork';
export interface SiteSample { rows: (number | null)[][]; bbox: SiteBBox; polygon: [number, number][] | null; sampledAt: string }
interface State { open: boolean; mode: SiteMode; baseline: number; percent: boolean; sample: SiteSample | null; result: SiteResult | null; show: boolean }
export const useSiteAnalysisStore = create<State>(() => ({ open: false, mode: 'slope', baseline: 0, percent: false, sample: null, result: null, show: true }));
