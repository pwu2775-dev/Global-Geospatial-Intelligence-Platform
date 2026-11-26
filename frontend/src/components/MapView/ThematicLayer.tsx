import { useCallback, useEffect, useMemo, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { useMap } from './MapView';
import { useReconcile } from '../../hooks/useReconcile';
import { useThematicStore, thematicColor, type ThematicData } from '../../store/thematicStore';
import { countryCodeOfFeature } from '../../utils/ooni';
import apiClient from '../../api/client';
import { useMapStore } from '../../store/mapStore';
import { useCatalog, textOf, fill } from '../../i18n/catalog';
import { currentLanguage } from '../../i18n/store';
import { P6A_MAP_LAYERS } from '../../i18n/catalogs/p6aMapLayers';

const txAt = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_LAYERS[id], 'p6aMapLayers', id);
  return v ? fill(s, v) : s;
};

const SOURCE = 'ggip-economic-thematic';
export const THEMATIC_FILL = `${SOURCE}-fill`;
const LINE = `${SOURCE}-line`, CIRCLE = `${SOURCE}-circle`;
export const THEMATIC_PICK = [CIRCLE, THEMATIC_FILL];
const API = ((import.meta as any).env?.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

export default function ThematicLayer() {
  const tx = useCatalog(P6A_MAP_LAYERS, 'p6aMapLayers');
  const map = useMap(), state = useThematicStore();
  const selection = state[state.active ?? 'economy'];
  const [boundaries, setBoundaries] = useState<GeoJSON.FeatureCollection | null>(null);
  const active = state.active;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    useThematicStore.setState({ data: null, loading: true, error: '' });
    apiClient.get<ThematicData>('/economy/thematic', { signal: controller.signal, params: { domain: active, indicator: selection.indicator, year: selection.year } })
      .then(r => { if (!controller.signal.aborted) useThematicStore.setState({ data: r.data }); })
      .catch(() => { if (!controller.signal.aborted) useThematicStore.setState({ error: txAt('thematicDataFailed') }); })
      .finally(() => { if (!controller.signal.aborted) useThematicStore.setState({ loading: false }); });
    return () => controller.abort();
  }, [active, selection.indicator, selection.year]);
  useEffect(() => {
    if (!active || boundaries) return;
    const c = new AbortController();
    fetch(`${API}/osint/boundaries?level=0`, { signal: c.signal }).then(r => { if (!r.ok) throw Error(); return r.json(); })
      .then(data => {
        if (data?.type !== 'FeatureCollection' || !data.features?.length) throw Error();
        if (!c.signal.aborted) setBoundaries(data);
      }).catch(() => { if (!c.signal.aborted) useThematicStore.setState({ error: txAt('thematicBoundariesFailed') }); });
    return () => c.abort();
  }, [active, boundaries]);
  const current = active && state.data?.domain === active && state.data.indicator === selection.indicator && state.data.year === selection.year ? state.data : null;
  const numeric = current?.rows.flatMap(r => r.value == null ? [] : [r.value]) ?? [];
  const min = numeric.length ? Math.min(...numeric) : 0, max = numeric.length ? Math.max(...numeric) : 0;
  const fc = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!current) return { type: 'FeatureCollection', features: [] };
    const byIso2 = new Map(current.rows.map(r => [(r.iso2 ?? r.flag ?? '').toUpperCase(), r]));
    const props = (row?: ThematicData['rows'][number]) => ({ code: row?.code ?? '', value: row?.value ?? null,
      color: thematicColor(row?.value ?? null, min, max), selected: !!row && (selection.country === row.code || selection.comparison.includes(row.code)),
      radius: row?.value != null ? 4 + 20 * Math.sqrt(Math.abs(row.value) / Math.max(1, Math.abs(min), Math.abs(max))) : 3 });
    if (state.mode === 'circles') return { type: 'FeatureCollection', features: current.rows.filter(r => r.lon != null && r.lat != null).map(r => ({ type: 'Feature', properties: props(r), geometry: { type: 'Point', coordinates: [r.lon!, r.lat!] } })) };
    return { type: 'FeatureCollection', features: (boundaries?.features ?? []).map(f => {
      const p = f.properties ?? {};
      const row = current.rows.find(r => [p.WB_A3, p.ISO_A3, p.ADM0_A3].includes(r.code)) ?? byIso2.get(countryCodeOfFeature(f) ?? '');
      return { ...f, properties: props(row) };
    }) };
  }, [current, boundaries, state.mode, selection.country, selection.comparison, min, max]);
  const reconcile = useCallback(() => {
    if (!map) return;
    try {
      if (!active) {
        [CIRCLE, LINE, THEMATIC_FILL].forEach(id => { if (map.getLayer(id)) map.removeLayer(id); });
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
        return;
      }
      if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', data: fc, attribution: 'World Bank WDI · Natural Earth' });
      if (!map.getLayer(THEMATIC_FILL)) map.addLayer({ id: THEMATIC_FILL, type: 'fill', source: SOURCE, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': .55 } });
      if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: 'line', source: SOURCE, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': ['case', ['get', 'selected'], '#00ff88', '#7c8790'], 'line-width': ['case', ['get', 'selected'], 2.5, .5] } });
      if (!map.getLayer(CIRCLE)) map.addLayer({ id: CIRCLE, type: 'circle', source: SOURCE, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['get', 'radius'], 'circle-color': ['get', 'color'], 'circle-opacity': .8, 'circle-stroke-color': ['case', ['get', 'selected'], '#00ff88', '#e4e9ed'], 'circle-stroke-width': 2 } });
    } catch { /* style replacement is reconciled by the shared scheduler */ }
  }, [map, active, fc]);
  useReconcile(map, reconcile);
  useEffect(() => {
    reconcile();
    const source = map?.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
    source?.setData(fc);
  }, [map, reconcile, fc]);
  useEffect(() => {
    if (!map || !active) return;
    const click = (e: maplibregl.MapMouseEvent) => {
      const tools = useMapStore.getState();
      if (tools.measureMode !== 'off' || tools.queryMode !== 'off') return;
      const layers = THEMATIC_PICK.filter(id => map.getLayer(id));
      const feature = layers.length ? map.queryRenderedFeatures(e.point, { layers })[0] : undefined;
      if (feature?.properties?.code) useThematicStore.getState().pick(feature.properties.code, e.originalEvent.shiftKey);
    };
    map.on('click', click);
    return () => { map.off('click', click); };
  }, [map, active]);
  useEffect(() => () => {
    try {
      [CIRCLE, LINE, THEMATIC_FILL].forEach(id => { if (map?.getLayer(id)) map.removeLayer(id); });
      if (map?.getSource(SOURCE)) map.removeSource(SOURCE);
    } catch { /* map disposed */ }
  }, [map]);
  if (!active) return null;
  return <aside aria-label={tx('thematicLegendAria')} style={{ position: 'absolute', bottom: 58, left: '50%', zIndex: 5, maxWidth: 330, padding: 9, color: 'var(--text-1)', background: 'var(--bg-1)', border: '1px solid var(--border-2)' }}>
    <strong>{current?.label ?? tx('thematicFallbackTitle')} · {selection.year} · {current?.unit}</strong>
    <button style={{ marginLeft: 8 }} onClick={() => useThematicStore.setState({ active: null })}>{tx('thematicClose')}</button>
    {current && <><div style={{ height: 7, margin: '6px 0', background: 'linear-gradient(90deg,rgb(40,140,210) 0% 20%,rgb(90,124,171) 20% 40%,rgb(140,108,133) 40% 60%,rgb(190,91,94) 60% 80%,rgb(240,75,55) 80% 100%)' }} /><span>{min.toLocaleString()} — {max.toLocaleString()}</span><p style={{ margin: '4px 0' }}>{tx('thematicEqualInterval', { n: numeric.length, total: current.rows.length })}<br />{current.rows.find(r => r.code === selection.country)?.name ?? selection.country}：{current.rows.find(r => r.code === selection.country)?.value?.toLocaleString() ?? tx('thematicMissing')} {current.unit}<br />{tx('thematicSelectHint', { n: selection.comparison.length })}{state.mode === 'circles' && <><br />{tx('thematicRadiusNote')}</>}</p></>}
    {state.loading && <p>{tx('thematicLoading')}</p>}{state.error && <p role="alert">{state.error}</p>}
  </aside>;
}
