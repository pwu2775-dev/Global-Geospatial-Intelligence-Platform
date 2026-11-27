import { useEffect, useRef } from 'react';
import { useFlightStore } from '../../../store/flightStore';
import { degrees, presetName } from '../../../utils/flight/model';
import { hudFrames, type FlightSession } from '../../../utils/flight/runtime';
import { useCatalog } from '../../../i18n/catalog';
import { P6A_CESIUM_CONTROLS } from '../../../i18n/catalogs/p6aCesiumControls';
import { currentLanguage } from '../../../i18n/store';
import { toCssPx } from "../../../utils/pageZoom";
import './flight.css';
export default function FlightHud({ session }: { session: FlightSession | null }) {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const state = useFlightStore(), ladder = useRef<SVGGElement>(null), marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update: Parameters<typeof hudFrames.add>[0] = pose => ladder.current?.setAttribute('transform', `translate(500 325) rotate(${-degrees(pose.roll)}) translate(0 ${degrees(pose.pitch) * 5})`);
    hudFrames.add(update); if (state.telemetry) update(state.telemetry);
    return () => { hudFrames.delete(update); };
  }, []);
  useEffect(() => { if (marker.current && (state.phase !== 'flying' || !state.config.mouse)) marker.current.hidden = true; }, [state.phase, state.config.mouse]);
  if (state.phase === 'idle') return null;
  const s = state.telemetry, config = state.config;
  const speed = s ? (s.speed * (config.metric ? 3.6 : 1.943844)).toFixed(0) : '—';
  const height = s ? (s.altitude * (config.metric ? 1 : 3.28084)).toFixed(0) : '—';
  const altitudeUnit = config.metric ? 'm MSL' : 'ft MSL';
  const terrainWarn = state.message.includes(tx('hudTerrainWarn'));
  return <div className="flight-overlay" aria-label={tx('hudAria')} onContextMenu={e => e.preventDefault()} onWheel={e => e.stopPropagation()} onMouseMove={e => {
    if ((e.target as HTMLElement).closest('header,footer')) { session?.mouse(0, 0); if (marker.current) marker.current.hidden = true; return; }
    if (marker.current) { marker.current.hidden = !config.mouse || state.phase !== 'flying'; marker.current.style.transform = `translate(${toCssPx(e.clientX)}px, ${toCssPx(e.clientY)}px)`; }
    const rect = e.currentTarget.getBoundingClientRect(), instruments = e.currentTarget.querySelector('svg')?.getBoundingClientRect();
    const measured = instruments && instruments.width > 0 && instruments.height > 0;
    const target = measured ? instruments : rect, scale = measured ? Math.min(target.width / 1000, target.height / 650) : 0;
    session?.mouse((e.clientX - target.left - target.width / 2) / (measured ? scale * 300 : rect.width / 3), (e.clientY - target.top - target.height / 2) / (measured ? scale * 300 : rect.height / 3));
  }} onMouseLeave={() => { session?.mouse(0, 0); if (marker.current) marker.current.hidden = true; }}>
    <div ref={marker} hidden className="flight-mouse-marker" />
    <header><strong>{tx('hudTitle', { preset: presetName(config.preset, currentLanguage()) })}</strong><span>{tx('hudSubtitle', { mode: config.startMode === "runway" ? tx('hudModeRunway') : tx('hudModeAir') })}</span><button aria-pressed={config.mouse} onClick={() => session?.setMouseEnabled(!config.mouse)}>{config.mouse ? tx('hudMouseOn') : tx('hudMouseOff')}</button><button disabled={state.phase === 'preparing'} onClick={() => state.phase === 'flying' ? session?.pause() : void session?.resume()}>{state.phase === 'flying' ? tx('hudPause') : tx('hudResume')}</button><button disabled={state.phase === 'preparing'} onClick={() => void session?.reset()}>{tx('hudReset')}</button><button onClick={() => session?.exit(false)}>{tx('hudExitHere')}</button><button onClick={() => session?.exit()}>{tx('hudExitRestore')}</button></header>
    <svg className="flight-instruments" viewBox="0 0 1000 650" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <defs><clipPath id="flight-ladder-clip"><rect x="300" y="130" width="400" height="390" /></clipPath></defs>
      <g className="flight-lines"><path d="M465 325h25l10 8 10-8h25 M500 310v-8" />
        {config.mouse && <rect x="485" y="310" width="30" height="30" opacity=".45" />}
        <path d="M350 135A220 220 0 0 1 650 135 M500 85v15 M350 135l12 10 M650 135l-12 10" />
        <g clipPath="url(#flight-ladder-clip)"><g ref={ladder} transform="translate(500 325)">{Array.from({ length: 25 }, (_, i) => (i - 12) * 5).map(angle => <g key={angle} transform={`translate(0 ${-angle * 5})`}><path d={angle === 0 ? 'M-190 0h160m60 0h160' : 'M-70 0h50m40 0h50'} strokeDasharray={angle < 0 ? '6 4' : undefined} /><text x="85" y="4">{angle}</text></g>)}</g></g>
        <path d="M205 225v200m-8-170h16m-8 50h16m-8 50h16m-8 50h16 M795 225v200m-8-170h16m-8 50h16m-8 50h16m-8 50h16" />
        <text x="500" y="28" textAnchor="middle">HDG {s?.heading.toFixed(0).padStart(3, '0') ?? '—'}° TRUE</text>
        <path d="M250 64h500 M500 70l-5 8h10Z" />
        {s && Array.from({ length: 9 }, (_, i) => i - 4).map(i => {
          const angle = ((Math.floor(s.heading / 10) * 10 + i * 10) % 360 + 360) % 360;
          const x = 500 + i * 55 - (s.heading % 10) * 5.5;
          return <g key={i}><path d={`M${x} 59v8`} /><text x={x} y="52" textAnchor="middle">{angle === 0 ? 'N' : angle === 90 ? 'E' : angle === 180 ? 'S' : angle === 270 ? 'W' : angle}</text></g>;
        })}
        <text x="190" y="210" textAnchor="middle">TAS {speed} {config.metric ? 'km/h' : 'kt'}</text>
        <text x="810" y="210" textAnchor="middle">{height} {altitudeUnit}</text>
        <text x="810" y="455" textAnchor="middle">AGL ≈ {state.agl == null ? '—' : `${(state.agl * (config.metric ? 1 : 3.28084)).toFixed(0)} ${config.metric ? 'm' : 'ft'}`}</text>
        <text x="500" y="560" textAnchor="middle">V/S {s ? (s.climb * (config.metric ? 1 : 196.8504)).toFixed(0) : '—'} {config.metric ? 'm/s' : 'ft/min'} · BANK {s ? degrees(s.roll).toFixed(0) : '—'}°</text>
      </g>
    </svg>
    <footer><div role="status" className={s?.stall || terrainWarn ? 'flight-warning' : ''}>{state.message}</div><button aria-label={tx('hudThrottleDec')} disabled={!s} onClick={() => session?.adjustThrottle(-.05)}>−</button> <label>{tx('hudThrottle', { value: ((s?.throttle ?? 0) * 100).toFixed(0) })} <input aria-label={tx('hudThrottleAria')} type="range" min="0" max="1" step="0.01" value={s?.throttle ?? 0} disabled={!s || state.phase === 'preparing'} onChange={e => session?.throttle(Number(e.target.value))} /></label> <button aria-label={tx('hudThrottleInc')} disabled={!s} onClick={() => session?.adjustThrottle(.05)}>+</button><div className="flight-airframe-controls"><button aria-label={tx('hudGearToggle')} disabled={!s} onClick={() => session?.toggleGear()}>{s?.gear === false ? tx('hudGearUp') : tx('hudGearDown')}</button><label>{tx('hudFlaps')} <select aria-label={tx('hudFlapsAria')} disabled={!s} value={Math.round((s?.flaps ?? 0) * 3) / 3} onChange={e => session?.setFlaps(Number(e.target.value))}>{[0, 1/3, 2/3, 1].map(v => <option value={v} key={v}>{Math.round(v * 100)}%</option>)}</select></label><button aria-label={tx('hudBrakeToggle')} disabled={!s} aria-pressed={s?.brake ?? false} onClick={() => session?.toggleBrake()}>{s?.brake ? tx('hudBrakeOn') : tx('hudBrakeOff')}</button><button aria-label={tx('hudRollUnlock')} aria-pressed={config.unlockRoll ?? false} onClick={() => session?.setUnlockRoll(!(config.unlockRoll ?? false))}>{config.unlockRoll ? tx('hudRollUnlimited') : tx('hudRollLimited')}</button><label>FOV {config.fov ?? 60}° <input aria-label={tx('hudFovAria')} type="range" min="30" max="110" step="1" value={config.fov ?? 60} onChange={e => session?.setFov(Number(e.target.value))} /></label><span>{s?.ground ? tx('hudGround') : tx('hudAir')}</span>{config.runway && <span>{tx('hudRunwayInfo', { label: config.runway.label, remaining: s?.runwayRemaining?.toFixed(0) ?? "—", cross: s?.crossTrack?.toFixed(1) ?? "—" })}</span>}</div><details><summary>{tx('hudControlsSummary')}</summary><p>{tx('hudControlsP1')}</p><p>{tx('hudControlsP2', { mode: config.mouse ? tx('hudMouseKeyboard') : tx('hudKeyboardOnly') })}</p></details></footer>
  </div>;
}
