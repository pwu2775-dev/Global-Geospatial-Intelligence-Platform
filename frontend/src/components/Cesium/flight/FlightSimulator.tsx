import { useEffect, useMemo, useRef, useState } from 'react';
import { Cartesian2, Cartographic, Math as CMath } from 'cesium';
import { Plane } from 'lucide-react';
import { useCesium } from '../CesiumContext';
import type { CameraNavigation } from '../cesiumScene';
import { useFlightStore } from '../../../store/flightStore';
import { useMapStore } from '../../../store/mapStore';
import { createFlightSession, type FlightSession } from '../../../utils/flight/runtime';
import { PRESETS, type AircraftPreset } from '../../../utils/flight/model';
import { runwayOption, type RunwayRecord } from '../../../utils/flight/runway';
import FloatingPanel, { makePanelGeom } from '../../Layout/FloatingPanel';
import FlightHud from './FlightHud';
import apiClient from '../../../api/client';
import { closeContextMenu } from '../../../utils/contextMenuBus';
import { useCatalog } from '../../../i18n/catalog';
import { P6A_CESIUM_CONTROLS } from '../../../i18n/catalogs/p6aCesiumControls';
const geom = makePanelGeom(520, 650, 85);
interface Airport { id: string; name: string; lon: number; lat: number }
/** showEntry=false 时不渲染右上角的「模拟飞行」浮动按钮，由工作区工具条调用 requestFlightSetup() 打开。 */
export default function FlightSimulator({ navigation, showEntry = true }: { navigation: CameraNavigation | null; showEntry?: boolean }) {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const viewer = useCesium(), state = useFlightStore(), terrainOn = useMapStore(s => s.activeLayerIds.has('terrain-3d'));
  const session = useRef<FlightSession | null>(null);
  const [origin, setOrigin] = useState({ lon: 0, lat: 0 }), [source, setSource] = useState('current'), [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [airports, setAirports] = useState<Airport[]>([]), [search, setSearch] = useState(''), [airport, setAirport] = useState('');
  const [runways, setRunways] = useState<RunwayRecord[]>([]), [runwayChoice, setRunwayChoice] = useState(''), [runwayBusy, setRunwayBusy] = useState(false), [runwayNote, setRunwayNote] = useState('');
  const runwayOptions = useMemo(() => runways.flatMap((row, index) => (['le', 'he'] as const).flatMap(end => { const runway = runwayOption(row, end, airport); return runway ? [{ key: `${index}-${end}`, runway }] : []; })), [runways, airport]);
  const chosenRunway = runwayOptions.find(r => r.key === runwayChoice)?.runway ?? null;
  const active = state.phase !== 'idle';
  useEffect(() => () => { session.current?.exit(); session.current = null; useFlightStore.setState({ setup: false }); }, [viewer]);
  useEffect(() => {
    if (!state.setup || source === 'current' || airports.length) return;
    const c = new AbortController(); setError('');
    apiClient.get('/places/airports', { signal: c.signal, timeout: 60000, params: { tier: 'major' } }).then(r => {
      if (!c.signal.aborted) setAirports((r.data.features ?? []).map((f: any) => ({ id: f.properties.ident, name: f.properties.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })));
    }).catch(() => { if (!c.signal.aborted) setError(tx('flightAirportUnavailable')); });
    return () => c.abort();
  }, [state.setup, source, airports.length]);
  useEffect(() => {
    setRunways([]); setRunwayChoice(''); setRunwayNote(''); setRunwayBusy(false);
    if (!state.setup || source === 'current' || !airport) return;
    const c = new AbortController(); setRunwayBusy(true);
    apiClient.get(`/places/airports/${encodeURIComponent(airport)}/runways`, { signal: c.signal, timeout: 60000 }).then(r => {
      if (!c.signal.aborted) { setRunways(r.data.runways ?? []); if (r.data.schema_version === 1) setRunwayNote(tx('flightRunwayCacheOld')); }
    }).catch(() => { if (!c.signal.aborted) setRunwayNote(tx('flightRunwayUnavailable')); }).finally(() => { if (!c.signal.aborted) setRunwayBusy(false); });
    return () => c.abort();
  }, [airport, source, state.setup]);
  // 外部入口请求（工具条按钮）：计数变化时打开设置；挂载时的初值不触发
  const entryRequest = useFlightStore(st => st.entryRequest);
  const seenRequest = useRef(entryRequest);
  useEffect(() => {
    if (entryRequest === seenRequest.current) return;
    seenRequest.current = entryRequest;
    if (!active) open();
  }, [entryRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  function open() {
    if (!viewer || viewer.isDestroyed()) return;
    // 首次打开时把设置浮窗放在右上竖排工具条左侧（工具条 right 16 + 宽 42 + 间距 10），之后沿用用户拖到的位置
    if (geom.x == null) geom.x = Math.max(0, window.innerWidth - geom.w - 68);
    const canvas = viewer.scene.canvas, point = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2), ray = viewer.camera.getPickRay(point);
    const hit = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
    if (hit) { const p = Cartographic.fromCartesian(hit); setOrigin({ lon: CMath.toDegrees(p.longitude), lat: CMath.toDegrees(p.latitude) }); setConfirmed(true); setError(''); }
    else { setConfirmed(false); setError(tx('flightNoSurface')); }
    useFlightStore.setState({ setup: true, config: { ...state.config, heading: (CMath.toDegrees(viewer.camera.heading) + 360) % 360 } });
  }
  function start() {
    if (!viewer || !navigation?.setSuspended || viewer.isDestroyed()) return;
    const selected = source === 'runway' ? chosenRunway?.start : source === 'airport' ? airports.find(a => a.id === airport) : origin;
    if (source === 'runway' && !chosenRunway) { setError(tx('flightSelectRunway')); return; }
    if (source === 'current' && !confirmed) { setError(tx('flightConfirmSurface')); return; }
    if (!selected || !Number.isFinite(selected.lon) || !Number.isFinite(selected.lat) || Math.abs(selected.lon) > 180 || Math.abs(selected.lat) > 75 || (source !== 'runway' && (!Number.isFinite(state.config.heading) || !(state.config.agl >= 300 && state.config.agl <= 5000)))) { setError(tx('flightInvalidStart')); return; }
    if (!terrainOn) { setError(tx('flightNeedTerrain')); return; }
    session.current?.exit(); closeContextMenu();
    useFlightStore.setState({ phase: 'paused', setup: false, telemetry: null, message: tx('flightPreparing') });
    const selectedRunway = source === 'current' ? null : chosenRunway;
    const config = { ...state.config, startMode: source === 'runway' ? 'runway' as const : 'air' as const, runway: selectedRunway, trueScale: selectedRunway ? true : state.config.trueScale, heading: source === 'runway' ? selectedRunway!.heading : state.config.heading };
    useFlightStore.setState({ config });
    try { session.current = createFlightSession(viewer, navigation, config, selected); void session.current.start(); }
    catch { session.current?.exit(); useFlightStore.setState({ phase: 'idle', setup: true }); setError(tx('flightInitFailed')); }
  }
  const update = (patch: Partial<typeof state.config>) => useFlightStore.setState({ config: { ...state.config, ...patch } });
  return <>
    {!active && showEntry && <button className="flight-entry" aria-label={tx('flightOpenAria')} onClick={open} disabled={!viewer || !navigation?.setSuspended} style={{ position: 'absolute', top: 235, right: 'calc(var(--right-panel-w, 0px) + 16px)', transition: 'right 0.18s ease', zIndex: 25, padding: '8px 10px', border: '1px solid var(--border-2)', background: 'var(--bg-1)', color: 'var(--accent-hi)', cursor: 'pointer', display: 'flex', gap: 6, alignItems: 'center' }}><Plane size={16} />{tx('navFlight')}</button>}
    {state.setup && !active && <FloatingPanel title={tx('flightSetupTitle')} ariaLabel={tx('flightSetupAria')} geom={geom} minW={330} onClose={() => useFlightStore.setState({ setup: false })}>{() => <div className="flight-setup">
      <label>{tx('flightPresetLabel')} <select value={state.config.preset} onChange={e => update({ preset: e.target.value as AircraftPreset })}>{Object.entries(PRESETS).map(([key, p]) => <option value={key} key={key}>{p.name}</option>)}</select></label>
      <p>{tx('flightPresetDesc')}</p>
      <label>{tx('flightStartModeLabel')} <select aria-label={tx('flightStartModeAria')} value={source} onChange={e => { setSource(e.target.value); setError(''); }}><option value="current">{tx('flightStartCurrent')}</option><option value="airport">{tx('flightStartAirport')}</option><option value="runway">{tx('flightStartRunway')}</option></select></label>
      {source !== 'current' ? <><input aria-label={tx('flightAirportSearchAria')} placeholder={tx('flightAirportSearchPlaceholder')} value={search} onChange={e => { setSearch(e.target.value); setAirport(""); }} /><select aria-label={tx('flightAirportAria')} value={airport} onChange={e => setAirport(e.target.value)}><option value="">{tx('flightAirportPrompt')}</option>{airports.filter(a => `${a.id} ${a.name}`.toLowerCase().includes(search.toLowerCase())).slice(0, 200).map(a => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}</select></> : <><label>{tx('flightLonLabel')} <input type="number" aria-label={tx('flightLonAria')} value={origin.lon} onChange={e => { setConfirmed(true); setOrigin(p => ({ ...p, lon: e.target.valueAsNumber })); }} /></label><label>{tx('flightLatLabel')} <input type="number" aria-label={tx('flightLatAria')} value={origin.lat} onChange={e => { setConfirmed(true); setOrigin(p => ({ ...p, lat: e.target.valueAsNumber })); }} /></label></>}
      {source !== 'current' && airport && <>
        <label>{tx('flightRunwayLabel')} <select aria-label={tx('flightRunwayAria')} value={runwayChoice} disabled={runwayBusy} onChange={e => setRunwayChoice(e.target.value)}><option value="">{runwayBusy ? tx('flightRunwayLoading') : source === 'runway' ? tx('flightRunwayPrompt') : tx('flightRunwayNone')}</option>{runwayOptions.map(r => <option key={r.key} value={r.key}>{r.runway.label} · {r.runway.length.toFixed(0)} × {r.runway.width.toFixed(0)} m · {r.runway.heading.toFixed(1)}°</option>)}</select></label>
        {runwayNote && <p role="status">{runwayNote}</p>}{!runwayBusy && !runwayOptions.length && <p>{tx('flightNoRunwayGeom')}</p>}
        {chosenRunway && <p>{tx('flightRunwaySelected', { label: chosenRunway.label })}</p>}
        {chosenRunway?.thresholdApproximate && <p>{tx('flightThresholdApprox')}</p>}
      </>}
      {source !== 'runway' && <label>{tx('flightMinClearance')} <input type="number" min="300" max="5000" value={state.config.agl} onChange={e => update({ agl: e.target.valueAsNumber })} /></label>}
      <label>{tx('flightHeading')} <input type="number" min="0" max="360" disabled={source === 'runway'} value={source === 'runway' ? chosenRunway?.heading ?? 0 : state.config.heading} onChange={e => update({ heading: e.target.valueAsNumber })} /></label>
      <label><input type="checkbox" checked={state.config.assist} onChange={e => update({ assist: e.target.checked })} />{tx('flightAssist')}</label>
      <label><input type="checkbox" checked={state.config.unlockRoll ?? false} onChange={e => update({ unlockRoll: e.target.checked })} />{tx('flightUnlockRoll')}</label>
      <label>{tx('flightFov')} <input aria-label={tx('flightTakeoffFovAria')} type="number" min="30" max="110" value={state.config.fov ?? 60} onChange={e => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) update({ fov: Math.max(30, Math.min(110, v)) }); }} /></label>
      <label><input type="checkbox" checked={state.config.invert} onChange={e => update({ invert: e.target.checked })} />{tx('flightInvert')}</label>
      <label><input type="checkbox" checked={state.config.mouse} onChange={e => update({ mouse: e.target.checked })} />{tx('flightMouse')}</label>
      <label><input type="checkbox" checked={state.config.metric} onChange={e => update({ metric: e.target.checked })} />{tx('flightMetric')}</label>
      <p>{tx('flightTerrainExag', { value: viewer?.scene.verticalExaggeration ?? '—' })}</p>
      <label><input type="checkbox" checked={state.config.trueScale} onChange={e => update({ trueScale: e.target.checked })} />{tx('flightTrueScale')}</label>
      {!terrainOn && <button onClick={() => useMapStore.getState().toggleLayer('terrain-3d')}>{tx('flightEnableTerrain')}</button>}
      <p>{tx('flightHelp')}</p>
      {error && <p role="alert">{error}</p>}<button disabled={!terrainOn} onClick={start}>{tx('flightPrepare')}</button>
    </div>}</FloatingPanel>}
    {active && <FlightHud session={session.current} />}
  </>;
}
