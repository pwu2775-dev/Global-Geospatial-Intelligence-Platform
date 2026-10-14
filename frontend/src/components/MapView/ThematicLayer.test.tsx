// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('./MapView', async () => {
  const React = await import('react');
  const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
vi.mock('../../hooks/useReconcile', () => ({ useReconcile: () => {} }));
vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }));
import apiClient from '../../api/client';
import { MapContext } from './MapView';
import ThematicLayer from './ThematicLayer';
import { useThematicStore } from '../../store/thematicStore';
import { useMapStore } from '../../store/mapStore';

beforeEach(() => {
  useThematicStore.setState({ active: 'economy', data: null, error: '', economy: { country: 'CHN', indicator: 'gdp', year: '2024', comparison: [] }, mode: 'fill' });
  useMapStore.setState({ measureMode: 'off', queryMode: 'off' });
  vi.mocked(apiClient.get).mockResolvedValue({ data: { domain: 'economy', indicator: 'gdp', label: 'GDP', unit: 'USD', year: '2024', source: 'WDI', rows: [
    { code: 'CHN', flag: 'cn', name: '中国', lon: 114, lat: 22, value: 10, period: '2024', status: 'ok' },
    { code: 'USA', flag: 'us', name: '美国', lon: -98, lat: 38, value: null, period: '2024', status: 'missing' },
  ] } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ type: 'FeatureCollection', features: ['CN', 'US'].map(ISO_A2 => ({ type: 'Feature', properties: { ISO_A2 }, geometry: { type: 'Polygon', coordinates: [] } })) }) }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); useThematicStore.setState({ active: null }); });

it('joins existing boundaries, handles clicks, and removes only its own sources on close', async () => {
  const sources = new Map<string, any>(), layers = new Map<string, any>(), handlers = new Map<string, any>();
  layers.set('existing-layer', {});
  const map: any = {
    getSource: (id: string) => sources.get(id),
    addSource: (id: string, spec: any) => { const source = { data: spec.data, setData: (data: any) => { source.data = data; } }; sources.set(id, source); },
    removeSource: (id: string) => sources.delete(id),
    getLayer: (id: string) => layers.get(id), addLayer: (spec: any) => layers.set(spec.id, spec), removeLayer: (id: string) => layers.delete(id),
    on: (name: string, fn: any) => handlers.set(name, fn), off: (name: string) => handlers.delete(name),
    queryRenderedFeatures: () => [{ properties: { code: 'USA' } }],
  };
  render(<MapContext.Provider value={map}><ThematicLayer /></MapContext.Provider>);
  await waitFor(() => expect(sources.get('ggip-economic-thematic')?.data.features).toHaveLength(2));
  const features = sources.get('ggip-economic-thematic').data.features;
  expect(features[0].properties.code).toBe('CHN');
  expect(features[1].properties.color).toBe('#87939e');
  act(() => handlers.get('click')({ point: [0, 0], originalEvent: { shiftKey: false } }));
  expect(useThematicStore.getState().economy.country).toBe('USA');
  act(() => handlers.get('click')({ point: [0, 0], originalEvent: { shiftKey: true } }));
  expect(useThematicStore.getState().economy.comparison).toEqual(['USA']);
  act(() => { useMapStore.setState({ measureMode: 'distance' as any }); useThematicStore.getState().select('economy', { country: 'CHN' }); });
  act(() => handlers.get('click')({ point: [0, 0], originalEvent: { shiftKey: false } }));
  expect(useThematicStore.getState().economy.country).toBe('CHN');
  act(() => useThematicStore.setState({ active: null }));
  expect(sources.size).toBe(0);
  expect(layers.has('existing-layer')).toBe(true);
  expect(screen.queryByLabelText('国家专题图例')).toBeNull();
});
