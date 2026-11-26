/**
 * 太阳系模拟时钟：UTC 毫秒，1950–2050，requestAnimationFrame 连续推进。
 * rAF 只写 ref；UI 以 100ms 节流刷新，避免每帧重渲染整棵工作区。
 * 倍率的单位是「模拟秒 / 现实秒」，负值为倒放。
 */
import { useEffect, useRef, useState } from "react";
import type { Language } from "../../i18n/types";
import { textOf } from "../../i18n/catalog";
import { SOLAR_CLOCK_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

export const SIM_MIN_MS = Date.UTC(1950, 0, 1);
export const SIM_MAX_MS = Date.UTC(2050, 11, 31, 23, 59, 59);

export interface RateOption { value: number; label: string }
export const RATE_OPTIONS: RateOption[] = [
  { value: 1, label: "实时 1×" },
  { value: 60, label: "1 分钟 / 秒" },
  { value: 3600, label: "1 小时 / 秒" },
  { value: 86400, label: "1 天 / 秒" },
  { value: 2592000, label: "30 天 / 秒" },
];

export function clampSim(ms: number): number {
  return Math.min(SIM_MAX_MS, Math.max(SIM_MIN_MS, ms));
}
export function simToInput(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}
export function simFromInput(value: string): number | null {
  const text = value.trim();
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) ? `${text}:00Z` : text;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? clampSim(ms) : null;
}
export function simDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
export function simClock(ms: number): string {
  return new Date(ms).toISOString().slice(11, 19);
}
export function rateLabel(rate: number, language: Language = "zh-CN"): string {
  const found = RATE_OPTIONS.find(o => Math.abs(o.value) === Math.abs(rate));
  if (!found) return `${rate}×`;
  const key = RATE_TEXT_KEYS[found.value];
  const label = key ? textOf(language, SOLAR_CLOCK_TEXT[key], "solarSystemWorkspace", key, found.label) : found.label;
  return rate < 0 ? `${textOf(language, SOLAR_CLOCK_TEXT.replay, "solarSystemWorkspace", "replay", "倒放")} · ${label}` : label;
}

const RATE_TEXT_KEYS: Record<number, string> = {
  1: "rateRealtime",
  60: "rateMinute",
  3600: "rateHour",
  86400: "rateDay",
  2592000: "rate30Days",
};

export interface SolarClock {
  epochRef: React.MutableRefObject<number>;
  epochMs: number;
  playing: boolean;
  setPlaying: (value: boolean) => void;
  togglePlay: () => void;
  rate: number;
  setRate: (value: number) => void;
  seek: (ms: number) => void;
  toNow: () => void;
}

export function useSolarClock(initial?: { epochMs?: number; rate?: number }): SolarClock {
  const epochRef = useRef(clampSim(initial?.epochMs ?? Date.now()));
  const [epochMs, setEpochMs] = useState(epochRef.current);
  const [playing, setPlaying] = useState(true);
  const [rate, setRate] = useState(initial?.rate ?? 1);
  const rateRef = useRef(rate); rateRef.current = rate;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const tick = (now: number) => {
      const dt = Math.min(1, Math.max(0, (now - last) / 1000));
      last = now;
      let next = clampSim(epochRef.current + dt * rateRef.current * 1000);
      // 贴着当前时刻的 1× 播放对齐墙钟。慢帧若只做积分，时钟会落后，LIVE 状态跟着掉。
      // 首屏加载或后台标签页会让帧间隔超过 1 秒（dt 被夹到 1 秒），时钟落后几秒后就再也吸附不回来，LIVE 灯随之熄灭；放宽到 60 秒。
      if (rateRef.current === 1 && Math.abs(Date.now() - epochRef.current) < 60_000) next = clampSim(Date.now());
      epochRef.current = next;
      if (next === SIM_MAX_MS || next === SIM_MIN_MS) {
        setEpochMs(next);
        setPlaying(false);
        return;
      }
      if (now - lastUi >= 100) { lastUi = now; setEpochMs(next); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = (ms: number) => {
    const value = clampSim(ms);
    epochRef.current = value;
    setEpochMs(value);
  };
  return {
    epochRef, epochMs, playing, setPlaying,
    togglePlay: () => setPlaying(p => !p),
    rate, setRate, seek,
    toNow: () => seek(Date.now()),
  };
}
