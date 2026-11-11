/**
 * 太阳系工作区分享链接：把「引擎 / 时刻 / 倍率 / 模式 / 目标」编码进 URL。
 * 引擎与顶层 view 都不持久化，所以要在应用启动时显式恢复（见 main.tsx）。
 */
import { useEngineStore } from "../store/engineStore";
import { useUIStore } from "../store/uiStore";
import { RATE_OPTIONS, SIM_MAX_MS, SIM_MIN_MS } from "../components/SolarSystem/solarClock";

export interface SolarShareState {
  epochMs?: number;
  rate?: number;
  mode?: "space" | "moon" | "mars";
  target?: number;
}

const VALID_MODES = new Set(["space", "moon", "mars"]);

export function parseSolarShare(search: string): SolarShareState | null {
  const params = new URLSearchParams(search);
  if (params.get("engine") !== "solar-system") return null;
  const state: SolarShareState = {};
  const at = params.get("at");
  if (at) {
    const ms = Date.parse(at);
    if (Number.isFinite(ms)) state.epochMs = Math.min(SIM_MAX_MS, Math.max(SIM_MIN_MS, ms));
  }
  const rate = Number(params.get("rate"));
  if (Number.isFinite(rate) && rate !== 0 && RATE_OPTIONS.some(o => Math.abs(o.value) === Math.abs(rate))) {
    state.rate = rate;
  }
  const mode = params.get("mode");
  if (mode && VALID_MODES.has(mode)) state.mode = mode as SolarShareState["mode"];
  const target = Number(params.get("target"));
  if (Number.isInteger(target) && params.get("target")) state.target = target;
  return state;
}

export function buildSolarShareUrl(origin: string, state: {
  epochMs: number; rate: number; mode: string; target: number;
}): string {
  const url = new URL(origin);
  url.search = "";
  url.searchParams.set("engine", "solar-system");
  url.searchParams.set("at", new Date(state.epochMs).toISOString());
  url.searchParams.set("rate", String(state.rate));
  url.searchParams.set("mode", state.mode);
  url.searchParams.set("target", String(state.target));
  return url.toString();
}

/** 仅更新地址栏（不产生历史记录），这样即使剪贴板不可用也能手动复制链接。 */
export function writeShareToAddressBar(url: string): void {
  window.history.replaceState(null, "", url);
}

/** 启动时恢复分享链接指向的视图；普通访问不做任何事。 */
export function applySolarShareLink(search = window.location.search): SolarShareState | null {
  const state = parseSolarShare(search);
  if (!state) return null;
  useUIStore.getState().setView("map");
  useEngineStore.getState().setEngine("solar-system");
  return state;
}
