/**
 * 空间天气共享状态（太阳系工作区与地球地图共用，切换引擎不重复请求）：
 *   · DONKI 事件与逐小时太阳风/Kp，按 30 天对齐窗口缓存（CME 在途最长约 20 天，所以取当前窗口与上一个窗口）；
 *   · NOAA 当前 R/S/G 等级；
 *   · 「在地球视图查看影响」的一次性请求（太阳系 → MapLibre）。
 */

import { create } from "zustand";
import apiClient from "../api/client";
import { textOf } from "../i18n/catalog";
import { P6D_SIM_STORE_TEXT } from "../i18n/catalogs/p6dSim";
import { currentLanguage } from "../i18n/store";

export type HelioKind = "CME" | "FLR" | "SEP" | "IPS";

export interface CmeGeometry { lat: number; lon: number; half_angle: number; speed: number; time21_5: string }
export interface EnlilImpact { location: string; arrival: string; glancing: boolean; minor: boolean }
export interface HelioEvent {
  id: string; kind: HelioKind; time: string;
  geometry?: CmeGeometry | null;
  enlil?: { impacts: EnlilImpact[]; kp_max: number | null; link?: string | null } | null;
  peak?: string | null; end?: string | null; class?: string | null;
  source_location?: string | null; active_region?: number | null;
  location?: string | null; linked: string[]; url?: string | null; instruments?: string[];
  analysis_note?: string | null;
}
export interface ConditionRow {
  time: string; speed: number | null; density?: number | null; bz?: number | null; kp: number | null;
  speed_source: string | null; bz_source?: string | null; kp_source: string | null;
}
export interface Scales { current: { R: string | null; S: string | null; G: string | null }; past24h: { R: string | null; S: string | null; G: string | null }; stamp: string }

type Status = "loading" | "ready" | "error";
interface Win { status: Status; events: HelioEvent[]; chains: string[][]; conditions: ConditionRow[]; error: string | null; condError: string | null; at?: number }

export interface EarthImpactRequest {
  epochMs: number; kind: "flare" | "storm" | "sep"; eventId: string; label: string;
  /** 回到太阳系查看来源时拨到的时刻（耀斑峰值 / CME 过 21.5 R☉ 时刻）。 */
  sourceMs: number;
}

interface State {
  windows: Record<number, Win>;
  scales: Scales | null;
  scalesError: string | null;
  earthImpact: EarthImpactRequest | null;
  ensure: (ms: number) => void;
  loadScales: () => Promise<void>;
  requestEarthImpact: (r: EarthImpactRequest | null) => void;
}

export const WINDOW_MS = 30 * 86_400_000;
export const DONKI_START_MS = Date.UTC(2010, 0, 1);
export const windowOf = (ms: number) => Math.floor(ms / WINDOW_MS);

const emptyWin = (): Win => ({ status: "loading", events: [], chains: [], conditions: [], error: null, condError: null });

const st = (id: string): string =>
  textOf(currentLanguage(), P6D_SIM_STORE_TEXT[id], "p6dSim", id);

export const useSpaceWeatherStore = create<State>((set, get) => ({
  windows: {}, scales: null, scalesError: null, earthImpact: null,

  ensure: (ms) => {
    const now = Date.now();
    for (const k of [windowOf(ms) - 1, windowOf(ms)]) {
      const start = k * WINDOW_MS;
      if (start > now || start + WINDOW_MS < DONKI_START_MS) continue;
      const existing = get().windows[k];
      // 含「今天」的窗口 10 分钟后允许刷新；其余窗口取到即固定；失败的窗口可重试；正在取的不重复发
      if (existing?.status === "loading") continue;
      const live = start + WINDOW_MS > now;
      const stale = existing?.status === "error" || (live && (existing?.at ?? 0) < now - 600_000);
      if (existing && !stale) continue;
      set((s) => ({ windows: { ...s.windows, [k]: { ...(existing ?? emptyWin()), status: "loading" } } }));
      const params = { start: new Date(start).toISOString(), end: new Date(Math.min(start + WINDOW_MS, now)).toISOString() };
      const ev = apiClient.get("/space/solar-system/heliosphere/events", { params });
      const co = apiClient.get("/space/solar-system/heliosphere/conditions", { params });
      Promise.allSettled([ev, co]).then(([e, c]) => {
        set((s) => {
          const w: Win = { ...(s.windows[k] ?? emptyWin()), at: Date.now() };
          if (e.status === "fulfilled") { w.events = e.value.data.events ?? []; w.chains = e.value.data.chains ?? []; w.status = "ready"; w.error = null; }
            else { w.status = "error"; w.error = (e.reason as any)?.response?.data?.error ?? st("swDonkiUnavailable"); }
            if (c.status === "fulfilled") { w.conditions = c.value.data.rows ?? []; w.condError = null; }
            else w.condError = st("swSolarWindFallback");
          return { windows: { ...s.windows, [k]: w } };
        });
      });
    }
  },

  loadScales: async () => {
    try {
      const r = await apiClient.get("/space/solar-system/heliosphere/scales");
      set({ scales: r.data, scalesError: null });
    } catch {
      set({ scalesError: st("swScalesUnavailable") });
    }
  },

  requestEarthImpact: (earthImpact) => set({ earthImpact }),
}));

/** 某时刻附近（当前与上一窗口）的事件，按时间升序去重。 */
export function eventsNear(windows: Record<number, Win>, ms: number): { events: HelioEvent[]; chains: string[][]; status: Status | "none"; error: string | null; condError: string | null } {
  const ks = [windowOf(ms) - 1, windowOf(ms)];
  const seen = new Map<string, HelioEvent>();
  const chains: string[][] = [];
  let status: Status | "none" = "none";
  let error: string | null = null, condError: string | null = null;
  for (const k of ks) {
    const w = windows[k];
    if (!w) continue;
    for (const e of w.events) seen.set(e.id, e);
    chains.push(...w.chains);
    if (w.status === "loading") status = "loading";
    else if (w.status === "error") { if (status !== "loading") status = "error"; error = w.error; }
    else if (status === "none") status = "ready";
    condError = condError ?? w.condError;
  }
  return { events: [...seen.values()].sort((a, b) => a.time.localeCompare(b.time)), chains, status, error, condError };
}

/** 某时刻的实测太阳风速与 Kp（取 ±12 小时内最近的有效值），无则 null。 */
export function conditionsAt(windows: Record<number, Win>, ms: number): { speed: number | null; kp: number | null; source: string | null } {
  let best: ConditionRow | null = null, bestDt = Infinity, bestKp: number | null = null, kpDt = Infinity;
  for (const k of [windowOf(ms) - 1, windowOf(ms)]) {
    for (const r of windows[k]?.conditions ?? []) {
      const dt = Math.abs(Date.parse(r.time) - ms);
      if (r.speed != null && dt < bestDt) { best = r; bestDt = dt; }
      if (r.kp != null && dt < kpDt) { bestKp = r.kp; kpDt = dt; }
    }
  }
  const ok = bestDt <= 12 * 3_600_000;
  return { speed: ok ? best!.speed : null, kp: kpDt <= 12 * 3_600_000 ? bestKp : null, source: ok ? best!.speed_source : null };
}
