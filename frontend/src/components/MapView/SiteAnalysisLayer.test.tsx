// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('./MapView', async () => {
  const React = await import('react'); const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
const reconcile = vi.hoisted(() => ({ current: null as null | (() => void) }));
vi.mock('../../hooks/useReconcile', () => ({ useReconcile: (_map: unknown, fn: () => void) => { reconcile.current = fn; } }));
// 捕获 onLayerHover 注册的回调：弹窗路径需要手动触发
const hover = vi.hoisted(() => ({ move: null as null | ((
  event: { features: { properties: any }[]; lngLat: { lng: number; lat: number } },
) => void) }));
vi.mock('../../utils/layerHover', () => ({
  onLayerHover: (_map: unknown, _layers: unknown, h: { move: never }) => {
    hover.move = h.move as never;
    return () => { hover.move = null; };
  },
}));
vi.mock('maplibre-gl', () => {
  const popups: { html?: string }[] = [];
  class Popup {
    static __popups = popups;
    setLngLat() { return this; }
    setHTML(html: string) { popups.push({ html }); return this; }
    addTo() { return this; }
    remove() {}
  }
  return { default: { Popup } };
});
import maplibregl from 'maplibre-gl';
import { MapContext } from './MapView';
import SiteAnalysisLayer from './SiteAnalysisLayer';
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';
import { useLanguageStore } from '../../i18n/store';
import { analyzeSite } from '../../utils/siteAnalysis';
import { formatDecimal } from '../../i18n/format';
afterEach(() => { cleanup(); useLanguageStore.setState({ language: 'zh-CN', manual: false }); });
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

it('弹窗数字分组随当前语言（不再写死 zh-CN）', async () => {
  const map: any = {
    getSource: () => undefined, addSource: () => {}, removeSource: () => {},
    getLayer: () => undefined, addLayer: () => {}, removeLayer: () => {}, on: vi.fn(), off: vi.fn(),
  };
  useSiteAnalysisStore.setState({
    open: true, show: true, mode: 'earthwork',
    result: analyzeSite([[0, 10], [0, 10]], [0, 0, .002, .002], 0),
  });
  render(<MapContext.Provider value={map}><SiteAnalysisLayer /></MapContext.Provider>);
  expect(hover.move).toBeTruthy();

  for (const lang of ['en', 'ja', 'zh-CN'] as const) {
    useLanguageStore.setState({ language: lang, manual: true });
    (maplibregl.Popup as any).__popups.length = 0;
    act(() => {
      hover.move!({ features: [{ properties: { elevation: 12345.678, delta: 12.345, cut: 5678.9, fill: 12.345 } }], lngLat: { lng: 0, lat: 0 } });
    });
    const html = (maplibregl.Popup as any).__popups[0].html as string;
    // 与 formatDecimal(v, lang, 2, true) 一致：en/ja 千分位逗号；zh-CN 相同分组
    expect(html).toContain(formatDecimal(12345.678, lang, 2, true));
    expect(html).toContain(formatDecimal(12.345, lang, 2, true));
    expect(html).not.toContain('12345.68'); // 未分组形式不应再出现
  }
});
