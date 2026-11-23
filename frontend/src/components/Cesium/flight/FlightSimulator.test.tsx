// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Cartesian3 } from 'cesium';
const fixture = vi.hoisted(() => ({ viewer: null as any, session: { start: vi.fn(), exit: vi.fn(), pause: vi.fn(), resume: vi.fn(), reset: vi.fn(), mouse: vi.fn(), throttle: vi.fn() } }));
vi.mock('../CesiumContext', () => ({ useCesium: () => fixture.viewer }));
vi.mock('../../../utils/flight/runtime', () => ({ hudFrames: new Set(), createFlightSession: vi.fn(() => fixture.session) }));
vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }));
import apiClient from '../../../api/client';
import FlightSimulator from './FlightSimulator';
import { createFlightSession } from '../../../utils/flight/runtime';
import { useFlightStore } from '../../../store/flightStore';
import { useMapStore } from '../../../store/mapStore';
beforeEach(() => {
  useFlightStore.setState({ setup: false, phase: 'idle', config: { preset: 'prop', agl: 1000, heading: 0, assist: true, invert: false, trueScale: false, mouse: false, metric: false } });
  useMapStore.getState().setActiveLayers(['terrain-3d']);
  fixture.viewer = { isDestroyed: () => false, camera: { heading: 0, getPickRay: () => ({}) }, scene: { verticalExaggeration: 1.5, canvas: document.createElement('canvas'), globe: { pick: () => Cartesian3.fromDegrees(114, 22, 20) } } };
  vi.clearAllMocks();
});
afterEach(cleanup);
const navigation = { setSuspended: vi.fn(), dispose: vi.fn(), zoom: vi.fn(), orient: vi.fn() };
it('opens setup at the picked location and starts without modifying layer or basemap configuration', () => {
  const before = useMapStore.getState();
  render(<FlightSimulator navigation={navigation} />);
  fireEvent.click(screen.getByRole('button', { name: '打开模拟飞行' }));
  expect(screen.getByRole('dialog', { name: '模拟飞行设置' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '确认设置并准备飞行' }));
  expect(createFlightSession).toHaveBeenCalledWith(fixture.viewer, navigation, expect.objectContaining({ trueScale: false }), expect.objectContaining({ lon: expect.closeTo(114), lat: expect.closeTo(22) }));
  expect(fixture.session.start).toHaveBeenCalled();
  expect(useMapStore.getState().activeLayerIds).toBe(before.activeLayerIds);
  expect(useMapStore.getState().activeBasemapId).toBe(before.activeBasemapId);
});
it('does not silently choose 0,0 when the viewport center is sky', () => {
  fixture.viewer.scene.globe.pick = () => undefined;
  render(<FlightSimulator navigation={navigation} />);
  fireEvent.click(screen.getByRole('button', { name: '打开模拟飞行' }));
  fireEvent.click(screen.getByRole('button', { name: '确认设置并准备飞行' }));
  expect(createFlightSession).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('确认地表起点');
});
it('requires explicit terrain enable instead of changing user layers on launch', () => {
  useMapStore.getState().setActiveLayers([]);
  render(<FlightSimulator navigation={navigation} />);
  fireEvent.click(screen.getByRole('button', { name: '打开模拟飞行' }));
  expect((screen.getByRole('button', { name: '确认设置并准备飞行' }) as HTMLButtonElement).disabled).toBe(true);
  expect(useMapStore.getState().activeLayerIds.has('terrain-3d')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '启用现有三维地形图层' }));
  expect(useMapStore.getState().activeLayerIds.has('terrain-3d')).toBe(true);
});
it('reuses the runway API and starts aligned on a validated runway with temporary true-scale terrain', async () => {
  vi.mocked(apiClient.get).mockImplementation(async (url: any) => ({ data: String(url).endsWith('/runways') ? { schema_version: 2, runways: [{ le: '36', he: '18', closed: false, width_ft: 150, length_ft: 6500, le_latitude_deg: 0, le_longitude_deg: 0, he_latitude_deg: .018, he_longitude_deg: 0, le_heading_degT: 0, he_heading_degT: 180 }] } : { features: [{ properties: { ident: 'TEST', name: 'Test airport' }, geometry: { coordinates: [0, 0] } }] } }));
  render(<FlightSimulator navigation={navigation} />);
  fireEvent.click(screen.getByRole('button', { name: '打开模拟飞行' }));
  fireEvent.change(screen.getByLabelText('飞行出发方式'), { target: { value: 'runway' } });
  await screen.findByRole('option', { name: 'TEST · Test airport' });
  fireEvent.change(screen.getByLabelText('出发机场'), { target: { value: 'TEST' } });
  const option = await screen.findByRole('option', { name: /TEST 36 ·/ });
  fireEvent.change(screen.getByLabelText('模拟飞行跑道方向'), { target: { value: (option as HTMLOptionElement).value } });
  fireEvent.click(screen.getByRole('button', { name: '确认设置并准备飞行' }));
  expect(createFlightSession).toHaveBeenCalledWith(fixture.viewer, navigation, expect.objectContaining({ startMode: 'runway', trueScale: true, heading: 0, runway: expect.objectContaining({ label: 'TEST 36' }) }), expect.objectContaining({ lon: 0, lat: 0 }));
});
it('hides its own floating entry in the workspace and opens setup when the tool rail requests it', async () => {
  const { act } = await import('@testing-library/react');
  const { requestFlightSetup } = await import('../../../store/flightStore');
  const { default: CesiumNavigation } = await import('../CesiumNavigation');
  render(<><FlightSimulator navigation={navigation} showEntry={false} /><CesiumNavigation navigation={navigation} layersOpen onLayers={() => {}} onReceivers={() => {}} /></>);
  // 工具条上的入口与浮动入口同名；隐藏浮动入口后只剩工具条这一个
  expect(screen.getAllByRole('button', { name: '打开模拟飞行' })).toHaveLength(1);
  expect(screen.queryByRole('dialog', { name: '模拟飞行设置' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '打开模拟飞行' }));
  expect(screen.getByRole('dialog', { name: '模拟飞行设置' })).toBeTruthy();
  act(() => useFlightStore.setState({ setup: false }));
  act(() => requestFlightSetup());
  expect(screen.getByRole('dialog', { name: '模拟飞行设置' })).toBeTruthy();
});
