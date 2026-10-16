// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Cartesian3, Matrix4 } from 'cesium';
const terrain = vi.hoisted(() => ({ dispose: vi.fn(), fail: false, max: 20, surface: 20 }));
vi.mock('./terrain', () => ({
  createFlightTerrain: () => ({ dispose: terrain.dispose, corridor: async (s: any) => {
    if (terrain.fail) throw Error('missing');
    return { rows: [{ lon: s.lon, lat: s.lat, visualMsl: 20 }], datum: () => 0, max: terrain.max, surfaceAt: () => terrain.surface, sampled: performance.now(), origin: s, speed: s.speed };
  }, positions: async (points: any[]) => ({ rows: points.map(p => ({ ...p, msl: 20, visualMsl: 20 })), datum: () => 0 }) }), corridorNeedsRefresh: () => false, corridorValid: (c: any) => !!c,
}));
import { createFlightSession } from './runtime';
import { useFlightStore } from '../../store/flightStore';
import { useMapStore } from '../../store/mapStore';
import { flightBasis } from './camera';
import { runwayOption } from './runway';
beforeEach(() => {
  terrain.fail = false; terrain.max = 20; terrain.surface = 20; terrain.dispose.mockClear();
  useFlightStore.setState({ phase: 'idle', config: { preset: 'prop', agl: 1000, heading: 0, assist: true, invert: false, trueScale: true, mouse: false, metric: false } });
  useMapStore.getState().setActiveLayers(['terrain-3d']);
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1)); vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());
function fixture() {
  const viewer: any = { isDestroyed: () => false, terrainProvider: {}, entities: { add: vi.fn((entity: any) => entity), remove: vi.fn() }, camera: {
    positionWC: new Cartesian3(1, 2, 3), directionWC: new Cartesian3(0, 1, 0), upWC: new Cartesian3(0, 0, 1), transform: Matrix4.IDENTITY,
    frustum: { fov: .8 }, cancelFlight: vi.fn(), lookAtTransform: vi.fn(), setView: vi.fn(),
  }, scene: { canvas: document.createElement('canvas'), verticalExaggeration: 1.5, verticalExaggerationRelativeHeight: 0,
    screenSpaceCameraController: { enableInputs: true, enableCollisionDetection: true }, requestRender: vi.fn() } };
  const navigation = { setSuspended: vi.fn(), dispose: vi.fn(), zoom: vi.fn(), orient: vi.fn() };
  return { viewer, navigation, session: createFlightSession(viewer, navigation, useFlightStore.getState().config, { lon: 114, lat: 22 }) };
}
it('owns input, prepares above terrain, pauses on blur, and restores the snapshot on exit', async () => {
  const { viewer, navigation, session } = fixture();
  expect(navigation.setSuspended).toHaveBeenCalledWith(true);
  expect(viewer.scene.verticalExaggeration).toBe(1);
  await session.start();
  expect(useFlightStore.getState().phase).toBe('paused');
  expect(useFlightStore.getState().telemetry?.altitude).toBe(1020);
  await session.resume(); expect(useFlightStore.getState().phase).toBe('flying');
  window.dispatchEvent(new Event('blur')); expect(useFlightStore.getState().phase).toBe('paused');
  session.exit();
  expect(navigation.setSuspended).toHaveBeenLastCalledWith(false);
  expect(viewer.scene.verticalExaggeration).toBe(1.5);
  expect(viewer.scene.screenSpaceCameraController.enableCollisionDetection).toBe(true);
  expect(viewer.camera.setView).toHaveBeenLastCalledWith(expect.objectContaining({ destination: new Cartesian3(1, 2, 3) }));
  expect(terrain.dispose).toHaveBeenCalledTimes(1);
  session.exit(); expect(terrain.dispose).toHaveBeenCalledTimes(1);
});
it('does not treat failed terrain as zero elevation or begin flying', async () => {
  const { session } = fixture(); terrain.fail = true;
  await session.start(); expect(useFlightStore.getState().phase).toBe('paused');
  expect(useFlightStore.getState().telemetry?.altitude).not.toBe(1000);
  await session.resume(); expect(useFlightStore.getState().phase).toBe('paused'); session.exit();
});
it('ENU basis is orthonormal and positive bank lowers the right wing', () => {
  const b = flightBasis(0, 0, Math.PI / 4);
  expect(b.direction.reduce((sum, v, i) => sum + v * b.up[i], 0)).toBeCloseTo(0);
  expect(b.up[0]).toBeGreaterThan(0); expect(b.up[2]).toBeGreaterThan(0);
});
it('mouse steers when enabled and plus/minus control throttle instead of page keys', async () => {
  const { session } = fixture(); await session.start(); await session.resume();
  const before = useFlightStore.getState().telemetry!.throttle;
  session.setMouseEnabled(true); session.mouse(.8, .4);
  const key = new KeyboardEvent('keydown', { code: 'Equal', key: '+', cancelable: true });
  window.dispatchEvent(key); expect(key.defaultPrevented).toBe(true);
  const callback = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0];
  callback(performance.now() + 35);
  session.pause();
  expect(useFlightStore.getState().telemetry!.throttle).toBeGreaterThan(before);
  expect(useFlightStore.getState().telemetry!.roll).toBeGreaterThan(0);
  const after = useFlightStore.getState().telemetry!.throttle;
  session.adjustThrottle(-.05);
  expect(useFlightStore.getState().telemetry!.throttle).toBeCloseTo(after - .05);
  session.setMouseEnabled(false); expect(useFlightStore.getState().config.mouse).toBe(false);
  session.exit();
});
it('prepares on the runway, allows ground resume, and prevents ground gear retraction', async () => {
  const runway = runwayOption({ le: '36', he: '18', closed: false, surface: 'ASP', width_ft: 150, length_ft: 6500, le_latitude_deg: 0, le_longitude_deg: 0, he_latitude_deg: .018, he_longitude_deg: 0, le_heading_degT: 0, he_heading_degT: 180 }, 'le', 'TEST')!;
  useFlightStore.setState(s => ({ config: { ...s.config, runway, startMode: 'runway' } }));
  const { session, viewer } = fixture(); await session.start();
  expect(useFlightStore.getState().telemetry?.ground).toBe(true);
  expect(useFlightStore.getState().telemetry?.speed).toBe(0);
  expect(useFlightStore.getState().telemetry?.altitude).toBe(22);
  session.toggleGear(); expect(useFlightStore.getState().telemetry?.gear).toBe(true);
  session.setFlaps(2 / 3); expect(useFlightStore.getState().telemetry?.flaps).toBeCloseTo(2 / 3);
  session.toggleBrake(); expect(useFlightStore.getState().telemetry?.brake).toBe(true);
  await session.resume(); expect(useFlightStore.getState().phase).toBe('flying');
  session.exit();
  expect(viewer.entities.add).toHaveBeenCalledTimes(1);
  expect(viewer.entities.remove).toHaveBeenCalledTimes(1);
});

it('assisted mouse holds a bounded bank through a sustained turn instead of rolling endlessly', async () => {
  const { session } = fixture(); await session.start(); await session.resume(); session.setMouseEnabled(true); session.mouse(.7, 0);
  let now = performance.now();
  for (let i = 0; i < 900; i++) { now += 1000 / 60; vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](now); }
  const s = useFlightStore.getState();
  expect(s.phase).toBe('flying'); expect(s.telemetry!.roll * 180 / Math.PI).toBeGreaterThan(30);
  expect(s.telemetry!.roll * 180 / Math.PI).toBeLessThan(45);
  expect(s.telemetry!.heading).toBeGreaterThan(8);
  session.exit();
});

it('does not reject an animation timestamp slightly before resume or a long visible frame', async () => {
  const { session } = fixture(); await session.start();
  const beforeResume = performance.now(); await session.resume();
  vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](beforeResume - 2);
  expect(useFlightStore.getState().phase).toBe('flying');
  vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](performance.now() + 1500);
  expect(useFlightStore.getState().phase).toBe('flying');
  expect(Number.isFinite(useFlightStore.getState().telemetry!.altitude)).toBe(true);
  session.exit();
});

it('toggles roll limits with L, ignores key repeats, adjusts FOV live and restores it on either exit', async () => {
  const { session, viewer } = fixture(); await session.start();
  expect(viewer.camera.frustum.fov).toBeCloseTo(Math.PI / 3);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL' }));
  expect(useFlightStore.getState().config.unlockRoll).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', repeat: true }));
  expect(useFlightStore.getState().config.unlockRoll).toBe(true);
  session.setFov(90); expect(viewer.camera.frustum.fov).toBeCloseTo(Math.PI / 2);
  session.setFov(NaN); expect(viewer.camera.frustum.fov).toBeCloseTo(Math.PI / 2);
  session.setFov(200); expect(useFlightStore.getState().config.fov).toBe(110);
  session.exit(false); expect(viewer.camera.frustum.fov).toBe(.8);
});

it('allows terrain warnings and resume near unrelated high terrain, stops only on contact', async () => {
  const { session } = fixture(); await session.start();
  terrain.max = 10000; terrain.surface = 990;
  await session.resume(); expect(useFlightStore.getState().phase).toBe('flying');
  let now = performance.now() + 100;
  vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](now);
  expect(useFlightStore.getState().phase).toBe('flying');
  expect(useFlightStore.getState().message).toContain('地形接近警告');
  terrain.surface = 1030; now += 100;
  vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](now);
  expect(useFlightStore.getState().phase).toBe('paused');
  expect(useFlightStore.getState().message).toContain('已触地');
  session.exit();
});
