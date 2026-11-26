import { Cartesian3, Color, Matrix4, Transforms, type Entity, type Viewer } from 'cesium';
import { fill, textOf } from '../../i18n/catalog';
import { P6D_FLIGHT_TEXT } from '../../i18n/catalogs/p6dFlight';
import { currentLanguage } from '../../i18n/store';
import type { CameraNavigation } from '../../components/Cesium/cesiumScene';
import { useFlightStore, type FlightConfig } from '../../store/flightStore';
import { useMapStore } from '../../store/mapStore';
import { initialFlight, advanceFlight, ahead, clamp, type FlightState } from './model';
import { initialGround, nearRunway, pilotHeight, runwayPosition, runwayStep } from './runway';
import { createFlightTerrain, corridorValid, corridorNeedsRefresh, type Corridor } from './terrain';
import { flightBasis } from './camera';
import { assessTerrain } from './proximity';
type FlightTextId = keyof typeof P6D_FLIGHT_TEXT;
type RunwayError = Error & { runway?: boolean };
const flightText = (id: FlightTextId, values?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6D_FLIGHT_TEXT[id], "p6dFlight", id);
  return values ? fill(s, values) : s;
};
const runwayError = (message: string): RunwayError => Object.assign(Error(message), { runway: true });
export const hudFrames = new Set<(state: FlightState) => void>();
export function createFlightSession(viewer: Viewer, navigation: CameraNavigation, config: FlightConfig, start: { lon: number; lat: number }) {
  const scene = viewer.scene, camera = viewer.camera, terrain = createFlightTerrain();
  const saved = { destination: Cartesian3.clone(camera.positionWC), direction: Cartesian3.clone(camera.directionWC), up: Cartesian3.clone(camera.upWC),
    transform: Matrix4.clone(camera.transform), exaggeration: scene.verticalExaggeration, collision: scene.screenSpaceCameraController.enableCollisionDetection, inputs: scene.screenSpaceCameraController.enableInputs };
  const provider = viewer.terrainProvider;
  const runway = config.runway ?? null, groundStart = config.startMode === 'runway' && !!runway;
  let profile: number[] | null = null, brakeLatched = false;
  const runwayEntities: Entity[] = [];
  const surface = (along: number) => {
    if (!runway || !profile) throw runwayError(flightText('runwayElevationUnconfirmed'));
    const x = clamp(along / runway.length, 0, 1) * (profile.length - 1), i = Math.min(profile.length - 2, Math.floor(x));
    return profile[i] * (1 - (x - i)) + profile[i + 1] * (x - i);
  };
  let alive = true, ready = false, generation = 0, raf = 0, last = 0, remainder = 0, lastHud = 0;
  let state = initialFlight(start.lon, start.lat, 1000, config.heading, config.preset), corridor: Corridor | null = null;
  let unlockRoll = config.unlockRoll ?? false;
  const frustum = camera.frustum && 'fov' in camera.frustum ? camera.frustum : null;
  const originalFov = frustum?.fov;
  function setFov(value: number) {
    if (!Number.isFinite(value) || !alive) return;
    const fov = clamp(value, 30, 110); if (frustum) frustum.fov = fov * Math.PI / 180;
    useFlightStore.setState(s => ({ config: { ...s.config, fov } })); scene.requestRender();
  }
  setFov(config.fov ?? 60);
  let pending: Promise<void> | null = null, mouse = { pitch: 0, roll: 0 }, mouseEnabled = config.mouse;
  const keys = new Set<string>(), matrix = new Matrix4(), direction = new Cartesian3(), up = new Cartesian3();
  navigation.setSuspended?.(true); camera.cancelFlight(); camera.lookAtTransform(Matrix4.IDENTITY);
  scene.screenSpaceCameraController.enableInputs = false; scene.screenSpaceCameraController.enableCollisionDetection = false;
  if (config.trueScale) scene.verticalExaggeration = 1;
  const exaggeration = scene.verticalExaggeration, relative = scene.verticalExaggerationRelativeHeight;
  function publish(message?: string) {
    if (!corridor || !ready) {
      useFlightStore.setState({ telemetry: null, agl: null, ...(message !== undefined ? { message } : {}) }); return;
    }
    const localGround = corridor.surfaceAt(state);
    const r = runway ? runwayPosition(state, runway) : null;
    useFlightStore.setState({ telemetry: { ...state, ...(r ? { runwayRemaining: Math.max(0, runway!.length - r.along), crossTrack: r.cross } : {}) }, agl: state.ground && r && profile ? pilotHeight(config.preset) : localGround != null ? state.altitude - Math.max(0, localGround) : null, ...(message !== undefined ? { message } : {}) });
  }
  function pose() {
    if (!alive || viewer.isDestroyed() || !corridor) return;
    const n = corridor.datum(state.lon, state.lat), position = Cartesian3.fromDegrees(state.lon, state.lat, state.altitude + n);
    Transforms.eastNorthUpToFixedFrame(position, undefined, matrix);
    const basis = flightBasis(state.heading, state.pitch, state.roll);
    Matrix4.multiplyByPointAsVector(matrix, Cartesian3.fromArray(basis.direction), direction);
    Matrix4.multiplyByPointAsVector(matrix, Cartesian3.fromArray(basis.up), up);
    camera.setView({ destination: position, orientation: { direction, up } }); scene.requestRender();
    hudFrames.forEach(fn => fn(state));
  }
  function pause(message = flightText('pausedDefault')) {
    if (!alive) return;
    cancelAnimationFrame(raf); raf = 0; keys.clear(); mouse = { pitch: 0, roll: 0 }; remainder = 0;
    useFlightStore.setState({ phase: 'paused', message }); publish();
  }
  function refresh() {
    if (pending) return pending;
    const token = generation;
    pending = terrain.corridor(state, exaggeration, relative).then(c => { if (alive && token === generation) corridor = c; }).finally(() => { pending = null; });
    return pending;
  }
  function input() {
    // In assisted mouse mode the cursor requests an attitude, not endless angular acceleration.
    const mouseRoll = mouseEnabled && config.assist && !unlockRoll && !state.ground ? clamp((mouse.roll * Math.PI * .30 - state.roll) * 2, -1, 1) : mouse.roll;
    const trim = initialFlight(state.lon, state.lat, state.altitude, state.heading, config.preset).pitch;
    const mousePitch = mouseEnabled && config.assist && !state.ground ? clamp((trim + mouse.pitch * (config.invert ? -1 : 1) * .30 - state.pitch) * 3, -1, 1) : mouse.pitch;
    return { pitch: clamp(((keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0)) * (config.invert ? -1 : 1) + mousePitch, -1, 1),
      roll: clamp((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0) + mouseRoll, -1, 1),
      rudder: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), throttle: (keys.has('Equal') || keys.has('NumpadAdd') ? 1 : 0) - (keys.has('Minus') || keys.has('NumpadSubtract') ? 1 : 0), assist: config.assist, unlockRoll, brake: brakeLatched || keys.has('KeyB') };
  }
  function tick(now: number) {
    raf = 0;
    if (!alive || viewer.isDestroyed() || useFlightStore.getState().phase !== 'flying') return;
    if (document.hidden) { pause(flightText('windowHiddenPaused')); return; }
    // Long visible frames are handled by the bounded fixed-step accumulator, not a forced pause.
    if (!useMapStore.getState().activeLayerIds.has('terrain-3d') || viewer.terrainProvider !== provider || scene.verticalExaggeration !== exaggeration) { pause(flightText('terrainSettingsChanged')); return; }
    if (!corridorValid(corridor, state, now)) {
      const loading = flightText('loadingTerrain');
      pause(loading);
      const token = generation;
      void refresh().then(() => { if (alive && token === generation && useFlightStore.getState().phase === 'paused' && useFlightStore.getState().message === loading) return resume(); })
        .catch(() => { if (alive) pause(flightText('terrainFetchFailed')); });
      return;
    }
    if (corridorNeedsRefresh(corridor!, state) && !pending) void refresh().catch(() => { /* last good corridor expires conservatively */ });
    let next: ReturnType<typeof advanceFlight>;
    try { next = advanceFlight(state, input(), config.preset, Math.max(0, (now - last) / 1000), remainder, runway && profile ? (s, i, p, dt = 1 / 60) => runwayStep(s, i, p, runway, surface, dt) : undefined); }
    catch (error) { if (import.meta.env.DEV) console.warn('GGIP flight step:', error, { state, input: input(), elapsed: (now - last) / 1000, remainder }); pause(flightText('invalidFlightState', { message: error instanceof Error ? error.message : flightText('unknownError') })); return; }
    last = Math.max(last, now); remainder = next.remainder;
    if (Math.abs(next.state.lat) > 80 || next.state.altitude > 18000 || next.state.altitude < -1000) { pause(flightText('rangeLimit')); return; }
    if (next.state.incident) { state = next.state; pause(next.state.incident); return; }
    const operating = runway && profile && nearRunway(next.state, runway);
    const risk = !next.state.ground && !operating ? assessTerrain(state, next.state, corridor!.surfaceAt, pilotHeight(config.preset)) : null;
    if (risk?.status === 'unknown') { pause(flightText('terrainUnconfirmedContinue')); return; }
    if (risk?.status === 'collision') { state = { ...state, incident: flightText('touchdownCollision') }; pause(state.incident); return; }
    state = next.state; pose();
    if (now - lastHud > 80) { publish(state.ground ? flightText('hudGround') : risk?.status === 'warning' ? flightText('hudTerrainWarning') : state.stall ? flightText('hudStall') : flightText('hudAir')); lastHud = now; }
    raf = requestAnimationFrame(tick);
  }
  async function resume() {
    if (!alive || useFlightStore.getState().phase === 'preparing') return;
    if (!ready) { await reset(); return; }
    if (state.incident) { pause(flightText('incidentUnreset')); return; }
    try {
      await refresh();
      if (!alive) return;
      if (!corridorValid(corridor, state, performance.now()) || corridor!.surfaceAt(state) == null) { pause(flightText('terrainUnconfirmedRetry')); return; }
      if (document.hidden || viewer.terrainProvider !== provider || scene.verticalExaggeration !== exaggeration || !useMapStore.getState().activeLayerIds.has('terrain-3d')) { pause(flightText('terrainOrWindowChanged')); return; }
      keys.clear(); mouse = { pitch: 0, roll: 0 }; remainder = 0; last = performance.now(); useFlightStore.setState({ phase: 'flying' });
      cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); viewer.scene.canvas.focus(); publish(flightText('hudAir'));
    } catch { if (alive) pause(flightText('terrainUnverified')); }
  }
  async function reset() {
    if (!alive || useFlightStore.getState().phase === 'preparing') return;
    pause(); ready = false; generation++; corridor = null; useFlightStore.setState({ phase: 'preparing', message: flightText('preparing') });
    try {
      if (pending) await pending.catch(() => {});
      if (runway && !profile) {
        if (exaggeration !== 1) throw runwayError(flightText('runwayNeedsTrueScale'));
        const intervals = Math.min(64, Math.max(8, Math.ceil(runway.length / 80)));
        const points = Array.from({ length: intervals + 1 }, (_, i) => ahead({ ...runway.start, heading: runway.bearing }, runway.length * i / intervals));
        const samples = await terrain.positions(points, 1, relative);
        if (!alive) return;
        const elevations = samples.rows.map(p => p.visualMsl);
        if (elevations.some((h, i) => i > 0 && Math.abs(h - elevations[i - 1]) / (runway.length / intervals) > .15) ||
            (runway.start.elevation != null && Math.abs(runway.start.elevation - elevations[0]) > 60) ||
            (runway.end.elevation != null && Math.abs(runway.end.elevation - elevations[elevations.length - 1]) > 60)) throw runwayError(flightText('runwayElevationMismatch'));
        profile = elevations;
        if (viewer.entities && !runwayEntities.length) {
          const corners = [ahead({ ...runway.start, heading: runway.bearing - 90 }, runway.width / 2), ahead({ ...runway.end, heading: runway.bearing - 90 }, runway.width / 2), ahead({ ...runway.end, heading: runway.bearing + 90 }, runway.width / 2), ahead({ ...runway.start, heading: runway.bearing + 90 }, runway.width / 2)];
          runwayEntities.push(viewer.entities.add({ name: flightText('runwayOutline'), polyline: { positions: Cartesian3.fromDegreesArray([...corners, corners[0]].flatMap(p => [p.lon, p.lat])), clampToGround: true, width: 3, material: Color.fromCssColorString('#81ffc1') } }));
        }
      }
      if (groundStart && runway) { state = initialGround(runway, config.preset, surface); brakeLatched = false; }
      await refresh();
      if (!alive || !corridor) return;
      // corridor 由 refresh() 的异步回调赋值，但上方的同步 `corridor = null` 会让 TS
      // 把后续读取过度收窄成 null/never；这里按声明类型取回，运行时由上一行守卫保证非空。
      const corridorReady = corridor as Corridor | null;
      if (!corridorReady) return;
      if (corridorReady.max + config.agl > 18000) { pause(flightText('startTooHigh')); return; }
      if (!groundStart) state = initialFlight(state.lon, state.lat, corridorReady.max + config.agl, state.heading, config.preset);
      ready = true;
      pose(); publish(); useFlightStore.setState({ phase: 'paused', message: groundStart ? flightText('runwayReady') : flightText('startReady') });
    } catch (error) { if (import.meta.env.DEV) console.warn('GGIP flight terrain preparation:', error); if (alive) pause(error instanceof Error && (error as RunwayError).runway ? flightText('runwayPrepError', { message: error.message }) : flightText('startTerrainUnavailable')); }
  }
  function exit(restore = true) {
    if (!alive) return;
    alive = false; generation++; cancelAnimationFrame(raf); terrain.dispose(); keys.clear();
    window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', keyup, true); window.removeEventListener('blur', lost); document.removeEventListener('visibilitychange', visibility);
    if (!viewer.isDestroyed()) {
      runwayEntities.forEach(entity => viewer.entities.remove(entity));
      if (frustum && originalFov !== undefined) frustum.fov = originalFov;
      scene.verticalExaggeration = saved.exaggeration;
      scene.screenSpaceCameraController.enableCollisionDetection = saved.collision;
      navigation.setSuspended?.(false); scene.screenSpaceCameraController.enableInputs = saved.inputs;
      if (restore) { camera.lookAtTransform(Matrix4.IDENTITY); camera.setView({ destination: saved.destination, orientation: { direction: saved.direction, up: saved.up } }); camera.lookAtTransform(saved.transform); }
      scene.requestRender();
    }
    useFlightStore.setState({ phase: 'idle', setup: false, telemetry: null, agl: null, message: '' });
  }
  const editable = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('input:not([type=range]):not([type=checkbox]),select,textarea,[contenteditable=true]');
  const codeOf = (e: KeyboardEvent) => e.code.startsWith('Numpad') ? e.code : ['+', '='].includes(e.key) ? 'Equal' : ['-', '−'].includes(e.key) ? 'Minus' : e.code || e.key;
  function setMouseEnabled(enabled: boolean) {
    mouseEnabled = enabled; mouse = { pitch: 0, roll: 0 };
    useFlightStore.setState(s => ({ config: { ...s.config, mouse: enabled } }));
  }
  function setUnlockRoll(enabled: boolean) {
    unlockRoll = enabled; mouse = { pitch: 0, roll: 0 }; keys.clear();
    useFlightStore.setState(s => ({ config: { ...s.config, unlockRoll: enabled } }));
    publish(enabled ? flightText('rollUnlocked') : flightText('rollLimited'));
  }
  function toggleGear() {
    if (state.ground) { publish(flightText('gearGroundBlocked')); return; }
    state = { ...state, gear: state.gear === false }; publish();
  }
  function setFlaps(value: number) { if (Number.isFinite(value)) { state = { ...state, flaps: clamp(value, 0, 1) }; publish(); } }
  function toggleBrake() { brakeLatched = !brakeLatched; state = { ...state, brake: brakeLatched }; publish(); }
  function down(e: KeyboardEvent) {
    const code = codeOf(e);
    if ((editable(e.target) && code !== 'Escape') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'KeyP', 'KeyR', 'KeyM', 'KeyL', 'KeyG', 'KeyF', 'KeyB', 'Escape'].includes(code)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat && ['KeyP', 'KeyR', 'KeyM', 'KeyL', 'KeyG', 'KeyF', 'Escape'].includes(code)) return;
    if (code === 'Escape') exit(); else if (code === 'KeyP') { if (useFlightStore.getState().phase === 'flying') pause(); else void resume(); }
    else if (code === 'KeyR') void reset(); else if (code === 'KeyM') setMouseEnabled(!mouseEnabled); else if (code === 'KeyL') setUnlockRoll(!unlockRoll);
    else if (code === 'KeyG' && ready) toggleGear(); else if (code === 'KeyF' && ready) setFlaps((state.flaps ?? 0) + (e.shiftKey ? -1 : 1) / 3);
    else if (useFlightStore.getState().phase === 'flying') keys.add(code);
  }
  function keyup(e: KeyboardEvent) { if (keys.delete(codeOf(e))) { e.preventDefault(); e.stopImmediatePropagation(); } }
  const lost = () => pause(flightText('windowBlurredPaused'));
  const visibility = () => { if (document.hidden) lost(); };
  window.addEventListener('keydown', down, true); window.addEventListener('keyup', keyup, true); window.addEventListener('blur', lost); document.addEventListener('visibilitychange', visibility);
  return { start: reset, pause, resume, reset, exit, setMouseEnabled, setUnlockRoll, setFov, toggleGear, setFlaps, toggleBrake, mouse: (x: number, y: number) => { if (!Number.isFinite(x) || !Number.isFinite(y)) { mouse = { pitch: 0, roll: 0 }; return; } if (mouseEnabled && useFlightStore.getState().phase === 'flying') mouse = { roll: Math.abs(x) < .05 ? 0 : clamp(x, -1, 1), pitch: Math.abs(y) < .05 ? 0 : clamp(y, -1, 1) }; },
    adjustThrottle: (delta: number) => { if (Number.isFinite(delta)) { state = { ...state, throttle: clamp(state.throttle + delta, 0, 1) }; publish(); } },
    throttle: (value: number) => { if (Number.isFinite(value)) { state = { ...state, throttle: clamp(value, 0, 1) }; publish(); } } };
}
export type FlightSession = ReturnType<typeof createFlightSession>;
