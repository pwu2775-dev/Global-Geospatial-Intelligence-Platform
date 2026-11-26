/**
 * 提示音：用 Web Audio 现场合成，不引入音频文件。
 * - 通知横幅（notice）：轻柔双音。
 * - 警报（alert）：按警报类型区分音型——冲突低沉双脉冲、人道危机下行柔音、灾害上行三连、
 *   气象滑音、突发新闻三连高音、卫生/网络/断网单音。
 * 浏览器要求先有用户手势才能出声：首次点击/按键时解锁 AudioContext；解锁前的提示音静默丢弃。
 * 开关与音量存在 ggip-sound（已登记进「全部设置导出」的外观分组）。
 */

export type SoundCue =
  | "notice" | "error"
  | "conflict" | "humanitarian" | "disaster" | "weather" | "breaking" | "health" | "cyber" | "network" | "news";

const KEY = "ggip-sound";

export interface SoundPrefs { enabled: boolean; volume: number }
const DEFAULTS: SoundPrefs = { enabled: true, volume: 0.6 };

export function readSoundPrefs(): SoundPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULTS.enabled,
        volume: typeof raw.volume === "number" ? Math.min(1, Math.max(0, raw.volume)) : DEFAULTS.volume,
      };
    }
  } catch { /* 隐私模式等 */ }
  return { ...DEFAULTS };
}

export function writeSoundPrefs(p: SoundPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* 忽略 */ }
  window.dispatchEvent(new CustomEvent("ggip-sound-prefs"));
}

let ctx: AudioContext | null = null;
let unlocked = false;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try { ctx = new AC(); } catch { return null; }
  }
  return ctx;
}

/** 在第一次用户手势时解锁音频（在应用启动时调用一次）。 */
export function installSoundUnlock(): void {
  if (typeof window === "undefined" || unlocked) return;
  const unlock = () => {
    const a = audio();
    if (a && a.state === "suspended") void a.resume();
    unlocked = true;
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

/** 单个音：频率（可滑到 toFreq）、起始偏移、时长、波形。 */
type Tone = { f: number; to?: number; at: number; dur: number; wave?: OscillatorType; gain?: number };

const PATTERNS: Record<SoundCue, Tone[]> = {
  notice: [{ f: 880, at: 0, dur: 0.12, wave: "sine" }, { f: 1320, at: 0.11, dur: 0.18, wave: "sine" }],
  error: [{ f: 520, at: 0, dur: 0.14, wave: "triangle" }, { f: 390, at: 0.15, dur: 0.22, wave: "triangle" }],
  conflict: [{ f: 220, at: 0, dur: 0.22, wave: "sawtooth", gain: 0.5 }, { f: 220, at: 0.3, dur: 0.22, wave: "sawtooth", gain: 0.5 }, { f: 165, at: 0.6, dur: 0.35, wave: "sawtooth", gain: 0.5 }],
  humanitarian: [{ f: 784, at: 0, dur: 0.25, wave: "sine" }, { f: 659, at: 0.22, dur: 0.25, wave: "sine" }, { f: 523, at: 0.44, dur: 0.4, wave: "sine" }],
  disaster: [{ f: 523, at: 0, dur: 0.14, wave: "square", gain: 0.35 }, { f: 659, at: 0.15, dur: 0.14, wave: "square", gain: 0.35 }, { f: 784, at: 0.3, dur: 0.3, wave: "square", gain: 0.35 }],
  weather: [{ f: 600, to: 1100, at: 0, dur: 0.45, wave: "sine" }, { f: 1100, to: 700, at: 0.45, dur: 0.35, wave: "sine" }],
  breaking: [{ f: 1568, at: 0, dur: 0.08, wave: "square", gain: 0.3 }, { f: 1568, at: 0.12, dur: 0.08, wave: "square", gain: 0.3 }, { f: 1568, at: 0.24, dur: 0.16, wave: "square", gain: 0.3 }],
  health: [{ f: 988, at: 0, dur: 0.3, wave: "triangle" }],
  cyber: [{ f: 1200, to: 800, at: 0, dur: 0.25, wave: "triangle" }],
  network: [{ f: 440, at: 0, dur: 0.25, wave: "triangle" }],
  news: [{ f: 1046, at: 0, dur: 0.2, wave: "sine" }],
};

let lastPlay = 0;

/** 播放提示音。关闭、未解锁或 0.4 秒内已经响过时静默（避免一批通知连环响）。返回是否实际播放。 */
export function playCue(cue: SoundCue): boolean {
  const prefs = readSoundPrefs();
  if (!prefs.enabled || prefs.volume <= 0) return false;
  const a = audio();
  if (!a || a.state !== "running") return false;
  const now = performance.now();
  if (now - lastPlay < 400) return false;
  lastPlay = now;
  const t0 = a.currentTime + 0.02;
  const master = a.createGain();
  master.gain.value = 0.18 * prefs.volume;
  master.connect(a.destination);
  for (const tone of PATTERNS[cue] ?? PATTERNS.notice) {
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = tone.wave ?? "sine";
    osc.frequency.setValueAtTime(tone.f, t0 + tone.at);
    if (tone.to) osc.frequency.linearRampToValueAtTime(tone.to, t0 + tone.at + tone.dur);
    const peak = tone.gain ?? 1;
    g.gain.setValueAtTime(0.0001, t0 + tone.at);
    g.gain.exponentialRampToValueAtTime(peak, t0 + tone.at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.at + tone.dur);
    osc.connect(g).connect(master);
    osc.start(t0 + tone.at);
    osc.stop(t0 + tone.at + tone.dur + 0.05);
  }
  return true;
}
