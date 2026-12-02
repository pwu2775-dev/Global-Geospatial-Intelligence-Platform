/**
 * 太阳系 HUD：左侧故事卡、右侧工具列、底部连续时间条。
 * 视觉语言对齐 NASA Eyes（极简深色、细分割线、绿色 LIVE），功能仍全部走工作区已有状态。
 * 文案在三语目录 SOLAR_HUD_TEXT 里，天体名与故事标题分别走 SOLAR_BODY_TEXT / SOLAR_STORY_TEXT。
 */
import { useRef, useState, type ReactNode } from "react";
import { SOLAR_STORIES, storyNote, storyTitle, type SolarStory } from "./solarStories";
import { rateLabel, simClock, simDate } from "./solarClock";
import type { DistanceUnit } from "./solarFormat";
import { useCatalog } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import { SOLAR_HUD_TEXT, SOLAR_WS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { isDemo } from "../../demo";
import { DEMO_TEXT } from "../../i18n/catalogs/demo";
import { NO_DEMO_TEXT } from "../../i18n/catalogs/demo";

export interface SolarStoriesProps {
  collapsed: boolean;
  onToggle: () => void;
  onStory: (story: SolarStory) => void;
}

export function SolarStories({ collapsed, onToggle, onStory }: SolarStoriesProps) {
  const t = useCatalog(SOLAR_HUD_TEXT, "solarSystemWorkspace");
  const language = useLanguage();
  return (
    <aside className="solar-stories" aria-label={t("storiesAria")}>
      <div className="solar-stories-head">
        <span>{t("storiesHeading")}</span>
        <button onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? t("storiesExpand") : t("storiesCollapse")}>{collapsed ? "+" : "−"}</button>
      </div>
      {!collapsed && <div className="solar-story-list">
        {SOLAR_STORIES.map(s => (
          <button key={s.title} onClick={() => onStory(s)} title={`${t("storyJump", { note: storyNote(s, language) })}${s.rate ? ` · ${rateLabel(s.rate, language)}` : ""}`}>
            <i aria-hidden="true" />
            <span><strong>{storyTitle(s, language)}</strong><small>{storyNote(s, language)}</small></span>
          </button>
        ))}
      </div>}
    </aside>
  );
}

export interface SolarToolRailProps {
  surface?: boolean;
  /** 天体动力学面板（发射窗口 / 引力弹弓），只在太阳系全景里出现。 */
  dynamicsOpen?: boolean;
  onDynamics?: () => void;
  onCatalog: () => void;
  infoOpen: boolean;
  onInfo: () => void;
  layersOpen: boolean;
  onLayers: () => void;
  measuring: boolean;
  onMeasure: () => void;
  autoOrbit: boolean;
  onToggleAutoOrbit: () => void;
  flood: boolean;
  onToggleFlood: () => void;
  constellations: boolean;
  onToggleConstellations: () => void;
  showOrbits: boolean;
  onToggleOrbits: () => void;
  bloom: boolean;
  onToggleBloom: () => void;
  units: DistanceUnit;
  onToggleUnits: () => void;
  follow: boolean;
  onToggleFollow: () => void;
  onHide: () => void;
  onReset: () => void;
  onZoom: (inward: boolean) => void;
}

function RailIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function RailButton({ label, title, active, onClick, children, dim }: {
  label: string; title?: string; active?: boolean; onClick: () => void; children?: React.ReactNode; dim?: boolean;
}) {
  return <button className="solar-rail-btn" aria-label={label} aria-pressed={active} title={title ?? label} onClick={onClick} style={dim ? { opacity: 0.45 } : undefined}>{children ?? label}</button>;
}

export function SolarToolRail(p: SolarToolRailProps) {
  const t = useCatalog(SOLAR_HUD_TEXT, "solarSystemWorkspace");
  const ws = useCatalog(SOLAR_WS_TEXT, "solarSystemWorkspace");
  const tDemo = useCatalog(isDemo ? DEMO_TEXT : NO_DEMO_TEXT, "demo");
  return (
    <nav className="solar-tool-rail" aria-label={t("railAria")}>
      <RailButton label={t("btnCatalog")} title={t("btnCatalog")} onClick={p.onCatalog}>
        <RailIcon><rect x="2.2" y="2.2" width="4.6" height="4.6" /><rect x="9.2" y="2.2" width="4.6" height="4.6" /><rect x="2.2" y="9.2" width="4.6" height="4.6" /><rect x="9.2" y="9.2" width="4.6" height="4.6" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnInfo")} title={t("titleInfo")} active={p.infoOpen} onClick={p.onInfo}>
        <RailIcon><circle cx="8" cy="8" r="5.4" /><path d="M8 7.3 V11.2" /><path d="M8 5 V5.2" /></RailIcon>
      </RailButton>
      <span className="solar-rail-sep" />
      <RailButton label={t("btnLayers")} title={p.surface ? t("layersTitleSurface") : t("layersTitleSpace")} active={p.layersOpen} onClick={p.onLayers}>
        <RailIcon><path d="M8 2 L14 5.2 L8 8.4 L2 5.2 Z" /><path d="M2.6 8.2 L8 11.1 L13.4 8.2" /><path d="M2.6 10.9 L8 13.8 L13.4 10.9" /></RailIcon>
      </RailButton>
      {!p.surface && <>
      <RailButton label={t("btnConstellations")} title={p.constellations ? t("hideConstellations") : t("showConstellations")} active={p.constellations} onClick={p.onToggleConstellations}>
        <RailIcon><path d="M2.6 11.6 L6 6.4 L9.8 8.6 L13.4 3.4" /><circle cx="2.6" cy="11.6" r="1" fill="currentColor" /><circle cx="6" cy="6.4" r="1" fill="currentColor" /><circle cx="9.8" cy="8.6" r="1" fill="currentColor" /><circle cx="13.4" cy="3.4" r="1" fill="currentColor" /></RailIcon>
      </RailButton>
      <RailButton label={ws("showOrbits")} title={t("titleOrbits")} active={p.showOrbits} onClick={p.onToggleOrbits}>
        <RailIcon><ellipse cx="8" cy="8" rx="6" ry="2.5" transform="rotate(-28 8 8)" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnBloom")} title={p.bloom ? t("bloomOff") : t("bloomOn")} active={p.bloom} onClick={p.onToggleBloom}>
        <RailIcon><circle cx="8" cy="8" r="2.1" /><path d="M8 1.8 V3.3 M8 12.7 V14.2 M1.8 8 H3.3 M12.7 8 H14.2 M3.5 3.5 L4.6 4.6 M11.4 11.4 L12.5 12.5 M12.5 3.5 L11.4 4.6 M4.6 11.4 L3.5 12.5" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnUnits")} title={p.units === "au" ? t("unitsAuTitle") : t("unitsKmTitle")} onClick={p.onToggleUnits}>{p.units === "au" ? "AU" : "km"}</RailButton>
      <RailButton label={t("btnFlood")} title={p.flood ? t("floodOffTitle") : t("floodOnTitle")} active={!p.flood} onClick={p.onToggleFlood}>
        <RailIcon><circle cx="8" cy="8" r="5.2" /><path d="M8 2.8 A5.2 5.2 0 0 1 8 13.2 Z" fill="currentColor" stroke="none" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnFollow")} title={t("btnFollow")} active={p.follow} onClick={p.onToggleFollow}>
        <RailIcon><circle cx="8" cy="8" r="2.6" /><path d="M8 1.6 V3.8 M8 12.2 V14.4 M1.6 8 H3.8 M12.2 8 H14.4" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnAutoOrbit")} title={p.autoOrbit ? t("autoOrbitStop") : t("autoOrbitStart")} active={p.autoOrbit} onClick={p.onToggleAutoOrbit}>
        <RailIcon><path d="M13.2 8 A5.2 5.2 0 1 1 10.6 3.5" /><path d="M10.2 1.4 L10.9 3.7 L8.6 4.4" /><circle cx="8" cy="8" r="1.2" fill="currentColor" /></RailIcon>
      </RailButton>
      </>}
      {!p.surface && p.onDynamics && (
        <RailButton label={t("btnDynamics")} title={isDemo ? `${t("dynamicsTitle")} · ${tDemo("solarToolNoData")}` : t("dynamicsTitle")} dim={isDemo} active={p.dynamicsOpen} onClick={p.onDynamics}>
          <RailIcon><circle cx="3.4" cy="11.8" r="1.4" /><circle cx="12.6" cy="4.2" r="1.8" /><path d="M4.6 10.8 C 6 5.6, 9 4.4, 10.8 4.4" strokeDasharray="1.6 1.4" /></RailIcon>
        </RailButton>
      )}
      <RailButton label={t("btnMeasure")} title={p.surface ? t("measureTitleSurface") : t("measureTitleSpace")} active={p.measuring} onClick={p.onMeasure}>
        <RailIcon><path d="M2.4 11.2 L11.2 2.4 L13.6 4.8 L4.8 13.6 Z" /><path d="M5 9.4 L6.2 10.6 M7 7.4 L8.2 8.6 M9 5.4 L10.2 6.6" /></RailIcon>
      </RailButton>
      <span className="solar-rail-sep" />
      <RailButton label={t("btnZoomIn")} onClick={() => p.onZoom(true)}>
        <RailIcon><path d="M8 3.2 V12.8 M3.2 8 H12.8" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnZoomOut")} onClick={() => p.onZoom(false)}>
        <RailIcon><path d="M3.2 8 H12.8" /></RailIcon>
      </RailButton>
      <RailButton label={t("btnReset")} title={t("resetTitle")} onClick={p.onReset}>
        <RailIcon><path d="M3.2 8.2 A4.8 4.8 0 1 0 4.6 4.4" /><path d="M3.2 3.2 V6.4 H6.4" /></RailIcon>
      </RailButton>
      <span className="solar-rail-sep" />
      <RailButton label={t("btnHide")} title={t("hideTitle")} onClick={p.onHide}>
        <RailIcon><path d="M1.8 8 Q8 3.4 14.2 8 Q8 12.6 1.8 8" /><path d="M3.2 3.2 L12.8 12.8" /></RailIcon>
      </RailButton>
    </nav>
  );
}

export interface SolarTimeBarProps {
  epochMs: number;
  playing: boolean;
  rate: number;
  minMs: number;
  maxMs: number;
  shareHint: string;
  onTogglePlay: () => void;
  onRate: (value: number) => void;
  onSeek: (ms: number) => void;
  onNow: () => void;
}

/** 倍率档位。短标签放在按钮上，完整含义用 rateLabel 写在下方，避免「+1天」被读成步进。 */
const RATE_STOPS: { value: number; labelKey: string }[] = [
  { value: -2592000, labelKey: "rateShortPrev30d" },
  { value: -86400, labelKey: "rateShortPrev1d" },
  { value: -3600, labelKey: "rateShortPrev1h" },
  { value: -60, labelKey: "rateShortPrev1m" },
  { value: 1, labelKey: "rateShortRealtime" },
  { value: 60, labelKey: "rateShortNext1m" },
  { value: 3600, labelKey: "rateShortNext1h" },
  { value: 86400, labelKey: "rateShortNext1d" },
  { value: 2592000, labelKey: "rateShortNext30d" },
];

function nearestRate(rate: number): number {
  let best = RATE_STOPS[0].value;
  let dist = Infinity;
  for (const stop of RATE_STOPS) {
    const d = Math.abs(stop.value - rate);
    if (d < dist) { dist = d; best = stop.value; }
  }
  return best;
}

function PlayGlyph({ playing }: { playing: boolean }) {
  return playing
    ? <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1" width="3" height="10" fill="currentColor" /><rect x="7.5" y="1" width="3" height="10" fill="currentColor" /></svg>
    : <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 1.1 L10.6 6 L2.4 10.9 Z" fill="currentColor" /></svg>;
}

export function SolarTimeBar(p: SolarTimeBarProps) {
  const t = useCatalog(SOLAR_HUD_TEXT, "solarSystemWorkspace");
  const language = useLanguage();
  const [draft, setDraft] = useState<number | null>(null);
  const scrubbing = useRef(false);
  const pausedForScrub = useRef(false);
  const draftRef = useRef(p.epochMs);
  const scrubMoved = useRef(false);
  const shown = draft ?? p.epochMs;
  const isLive = p.playing && p.rate === 1 && draft === null && Math.abs(p.epochMs - Date.now()) < 5000;
  const active = nearestRate(p.rate);
  const clamp = (ms: number) => Math.min(p.maxMs, Math.max(p.minMs, ms));

  const beginScrub = (event: React.PointerEvent<HTMLInputElement>) => {
    scrubbing.current = true;
    scrubMoved.current = false;
    pausedForScrub.current = false;
    draftRef.current = p.epochMs;
    setDraft(p.epochMs);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveScrub = (ms: number) => {
    const value = clamp(ms);
    scrubMoved.current = true;
    draftRef.current = value;
    setDraft(value);
    // 只在真正拖动后暂停一次。暂停态的 playing 要等下一帧才变，不能每格都翻转。
    if (scrubbing.current && p.playing && !pausedForScrub.current) {
      pausedForScrub.current = true;
      p.onTogglePlay();
    }
  };
  const endScrub = () => {
    if (!scrubbing.current) return;
    scrubbing.current = false;
    const ms = draftRef.current;
    const moved = scrubMoved.current;
    setDraft(null);
    if (moved) p.onSeek(ms);
    if (pausedForScrub.current) {
      pausedForScrub.current = false;
      p.onTogglePlay();
    }
  };
  const chooseRate = (value: number) => {
    if (value !== p.rate) p.onRate(value);
    if (!p.playing) p.onTogglePlay();
  };

  return (
    <div className="solar-timebar" role="group" aria-label={t("timeAria")}>
      <div className="solar-time-main">
        <button className="solar-play" aria-label={p.playing ? t("pause") : t("play")} aria-pressed={p.playing} onClick={p.onTogglePlay}>
          <PlayGlyph playing={p.playing} />
        </button>
        <div className="solar-time-center">
          <div className="solar-time-when">
            <button className="solar-step" aria-label={t("prevDay")} onClick={() => p.onSeek(clamp(shown - 86_400_000))}>‹</button>
            <strong className="solar-time-date">{simDate(shown)}</strong>
            <button className="solar-step" aria-label={t("nextDay")} onClick={() => p.onSeek(clamp(shown + 86_400_000))}>›</button>
            <span className="solar-time-clock">{simClock(shown)} UTC</span>
          </div>
          <div className="solar-scrub-row">
            <span>{new Date(p.minMs).getUTCFullYear()}</span>
            <input
              className={`solar-scrub${isLive ? " is-live" : ""}`}
              type="range"
              min={p.minMs}
              max={p.maxMs}
              step={60_000}
              value={shown}
              aria-label={t("scrubAria")}
              aria-valuetext={`${simDate(shown)} ${simClock(shown)} UTC`}
              onPointerDown={beginScrub}
              onChange={e => {
                const ms = Number(e.target.value);
                if (scrubbing.current) moveScrub(ms);
                else p.onSeek(clamp(ms));
              }}
              onPointerUp={endScrub}
              onPointerCancel={endScrub}
            />
            <span>{new Date(p.maxMs).getUTCFullYear()}</span>
          </div>
        </div>
        <div className="solar-time-side">
          <span className={`solar-live${isLive ? " is-live" : ""}`}><i />{isLive ? "LIVE" : p.playing ? t("play") : t("pause")}</span>
          <button className="solar-time-btn" onClick={p.onNow}>{t("now")}</button>
        </div>
      </div>
      <div className="solar-rate-row" role="radiogroup" aria-label={t("rateAria")}>
        {RATE_STOPS.map(stop => (
          <button key={stop.value} role="radio" aria-checked={active === stop.value} onClick={() => chooseRate(stop.value)}>{t(stop.labelKey)}</button>
        ))}
      </div>
      <p className="solar-rate-caption">{rateLabel(p.rate, language)}</p>
      {p.shareHint && <small className="solar-share-hint" role="status">{p.shareHint}</small>}
    </div>
  );
}
