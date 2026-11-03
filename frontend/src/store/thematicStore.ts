import { create } from 'zustand';
export type ThematicDomain = 'economy' | 'production' | 'health' | 'tech' | 'education' | 'transport';
export interface ThematicRow { code: string; name: string; flag: string | null; iso2?: string; lon: number | null; lat: number | null; value: number | null; period: string; status: string }
export interface ThematicData { domain: ThematicDomain; indicator: string; label: string; unit: string; year: string; source: string; source_updated?: string; rows: ThematicRow[]; note: string }
interface Selection { country: string; indicator: string; year: string; comparison: string[] }
interface State {
  active: ThematicDomain | null; mode: 'fill' | 'circles';
  economy: Selection; production: Selection; health: Selection; tech: Selection; education: Selection; transport: Selection;
  data: ThematicData | null; loading: boolean; error: string;
  select: (domain: ThematicDomain, patch: Partial<Selection>) => void;
  pick: (code: string, compare: boolean) => void;
}
export const useThematicStore = create<State>((set, get) => ({
  active: null, mode: 'fill', data: null, loading: false, error: '',
  economy: { country: 'CHN', indicator: 'gdp', year: '2024', comparison: ['CHN', 'USA', 'DEU'] },
  production: { country: 'CHN', indicator: 'agriculture_value', year: '2024', comparison: ['CHN', 'USA', 'DEU'] },
  health: { country: 'CHN', indicator: 'physicians', year: '2022', comparison: ['CHN', 'USA', 'DEU'] },
  tech: { country: 'CHN', indicator: 'internet_users', year: '2023', comparison: ['CHN', 'USA', 'DEU'] },
  education: { country: 'CHN', indicator: 'enroll_secondary', year: '2023', comparison: ['CHN', 'USA', 'DEU'] },
  transport: { country: 'CHN', indicator: 'road_length', year: '2022', comparison: ['CHN', 'USA', 'DEU'] },
  select: (domain, patch) => set(s => ({ [domain]: { ...s[domain], ...patch } })),
  pick: (code, compare) => {
    const s = get(), domain = s.active;
    if (!domain) return;
    if (!compare) { s.select(domain, { country: code }); return; }
    const list = s[domain].comparison;
    s.select(domain, { comparison: list.includes(code) ? list.filter(c => c !== code) : [...list, code].slice(0, 5) });
  },
}));

export function thematicColor(value: number | null, min: number, max: number): string {
  if (value == null) return '#87939e';
  const ratio = max === min ? .5 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  const t = max === min ? .5 : Math.min(4, Math.floor(ratio * 5)) / 4;
  return `rgb(${Math.round(40 + t * 200)},${Math.round(140 - t * 65)},${Math.round(210 - t * 155)})`;
}
