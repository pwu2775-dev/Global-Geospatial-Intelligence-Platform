// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('./MapView', async () => {
  const React = await import('react'); const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
const reconcile = vi.hoisted(() => ({ current: null as null | (() => void) }));
vi.mock('../../hooks/useReconcile', () => ({ useReconcile: (_map: unknown, fn: () => void) => { reconcile.current = fn; } }));
import { MapContext } from './MapView';
import SiteAnalysisLayer from './SiteAnalysisLayer';
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';
import { analyzeSite } from '../../utils/siteAnalysis';
afterEach(cleanup);
it('renders the analysis without replacing existing layers, restores after style reload, and cleans up', async () => {
  const sources = new Map<string, any>(), layers = new Map<string, any>();
  layers.set('original-layer', {});
  const map: any = {
    getSource: (id: string) => sources.get(id),
    addSource: (id: string, spec: any) => { const source = { data: spec.data, setData: (data: any) => { source.data = data; } }; sources.set(id, source); },
    removeSource: (id: string) => sources.delete(id),
    getLayer: (id: string) => layers.get(id), addLayer: (spec: any) => layers.set(spec.id, spec), removeLayer: (id: string) => layers.delete(id), on: vi.fn(), off: vi.fn(),
  };
  useSiteAnalysisStore.setState({ open: true, show: true, mode: 'aspect', result: analyzeSite([[0, 10], [0, 10]], [0, 0, .002, .002], 0) });
  render(<MapContext.Provider value={map}><SiteAnalysisLayer /></MapContext.Provider>);
  await waitFor(() => expect(sources.get('ggip-site-analysis')?.data.features).toHaveLength(1));
  expect(sources.get('ggip-site-analysis').data.features[0].properties.aspect).toBeCloseTo(270);
  expect(layers.has('original-layer')).toBe(true);
  sources.delete('ggip-site-analysis'); layers.delete('ggip-site-analysis-fill'); layers.delete('ggip-site-analysis-outline');
  act(() => reconcile.current?.());
  expect(sources.has('ggip-site-analysis')).toBe(true);
  act(() => useSiteAnalysisStore.setState({ open: false }));
  expect(sources.size).toBe(0);
  expect(layers.has('original-layer')).toBe(true);
});
