import { useCallback, useEffect, useMemo } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from './MapView';
import { useReconcile } from '../../hooks/useReconcile';
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';
import { onLayerHover, type LayerHoverEvent } from "../../utils/layerHover";
import { currentLanguage } from '../../i18n/store';
import { formatDecimal } from '../../i18n/format';
import { fill, textOf } from '../../i18n/catalog';
import { P6A_MAP_POPUPS } from '../../i18n/catalogs/p6aMapPopups';
const SOURCE = 'ggip-site-analysis', FILL = `${SOURCE}-fill`, LINE = `${SOURCE}-outline`;
const slopeColors = ['#2eaa75', '#9bc74d', '#e9d64b', '#ee9a39', '#dc6038', '#b82c48'];
const aspectColors = ['#e94c54', '#ef9944', '#e8d744', '#9dc942', '#31aa77', '#48bfcb', '#467ed6', '#a168d2'];
const directions = ['siteDirN', 'siteDirNE', 'siteDirE', 'siteDirSE', 'siteDirS', 'siteDirSW', 'siteDirW', 'siteDirNW'];
const tr = (id: string, values?: Record<string, string | number>): string =>
  fill(textOf(currentLanguage(), P6A_MAP_POPUPS[id], 'p6aMapPopups', id, id), values ?? {});
export default function SiteAnalysisLayer() {
  const map = useMap(), state = useSiteAnalysisStore();
  const active = state.open && state.show && !!state.result;
  const fc = useMemo<GeoJSON.FeatureCollection>(() => ({ type: 'FeatureCollection', features: active ? state.result!.cells.map(c => {
    const [w, s, e, n] = c.bbox;
    const slopeBin = c.slope < 5 ? 0 : c.slope < 15 ? 1 : c.slope < 25 ? 2 : c.slope < 35 ? 3 : c.slope < 45 ? 4 : 5;
    const color = state.mode === 'slope' ? slopeColors[slopeBin] : state.mode === 'aspect' ? c.aspect == null ? '#87939e' : aspectColors[Math.floor((c.aspect + 22.5) / 45) % 8] : Math.abs(c.delta) < .01 ? '#87939e' : c.delta > 0 ? '#df644a' : '#438fd1';
    return { type: 'Feature', properties: { color, elevation: c.elevation, slope: c.slope, percent: c.percent, aspect: c.aspect, delta: c.delta, cut: c.cut, fill: c.fill }, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
  }) : [] }), [active, state.result, state.mode]);
  const reconcile = useCallback(() => {
    if (!map) return;
    try {
      if (!active) {
        [LINE, FILL].forEach(id => { if (map.getLayer(id)) map.removeLayer(id); });
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
        return;
      }
      if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', data: fc, attribution: tr('siteAttribution') });
      if (!map.getLayer(FILL)) map.addLayer({ id: FILL, type: 'fill', source: SOURCE, paint: { 'fill-color': ['get', 'color'], 'fill-opacity': .65 } });
      if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: 'line', source: SOURCE, paint: { 'line-color': '#d4e0e3', 'line-width': .3, 'line-opacity': .3 } });
    } catch { /* central reconciler retries after style replacement */ }
  }, [map, active, fc]);
  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); (map?.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(fc); }, [map, fc, reconcile]);
  useEffect(() => {
    if (!map || !active) return;
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
    // OPT-002：悬停走 onLayerHover（拖拽中不查询、每帧至多一次）
    const move = (event: LayerHoverEvent) => {
      const p = event.features[0]?.properties;
      if (!p) { popup.remove(); return; }
      // 数字分组随当前语言（原写死 zh-CN，en/ja 界面数字分组口径不一致）
      const fmt = (v: number) => formatDecimal(v, currentLanguage(), 2, true);
      const value = state.mode === 'slope' ? tr('sitePopupSlope', { v: fmt(state.percent ? p.percent : p.slope), unit: state.percent ? '%' : '°' }) : state.mode === 'aspect' ? p.aspect == null ? tr('sitePopupFlat') : tr('sitePopupAspect', { v: fmt(p.aspect) }) : tr('sitePopupEarthwork', { delta: fmt(p.delta), cut: fmt(p.cut), fill: fmt(p.fill) });
      popup.setLngLat(event.lngLat).setHTML(`<div>${tr('sitePopupDem', { e: fmt(p.elevation), value })}</div>`).addTo(map);
    };
    const leave = () => popup.remove();
    const offHover = onLayerHover(map, [FILL], { move, leave });
    return () => { offHover(); popup.remove(); };
  }, [map, active, state.mode, state.percent]);
  useEffect(() => () => {
    try { [LINE, FILL].forEach(id => { if (map?.getLayer(id)) map.removeLayer(id); }); if (map?.getSource(SOURCE)) map.removeSource(SOURCE); } catch { /* disposed map */ }
  }, [map]);
  if (!active) return null;
  const labels = state.mode === 'slope' ? ['siteRange05', 'siteRange515', 'siteRange1525', 'siteRange2535', 'siteRange3545', 'siteRange45up'] : state.mode === 'aspect' ? [...directions, 'siteLegendFlat'] : ['siteLegendCut', 'siteLegendFill', 'siteLegendNear'];
  const colors = state.mode === 'slope' ? slopeColors : state.mode === 'aspect' ? [...aspectColors, '#87939e'] : ['#df644a', '#438fd1', '#87939e'];
  return <aside aria-label={tr('siteLegendTitle')} style={{ position: 'absolute', bottom: 60, right: 'calc(var(--right-panel-w, 0px) + 50px)', zIndex: 6, padding: 9, maxWidth: 260, background: 'var(--bg-1)', color: 'var(--text-1)', border: '1px solid var(--border-2)', fontSize: 11 }}>
    <strong>{state.mode === 'slope' ? tr('siteLegendSlope') : state.mode === 'aspect' ? tr('siteLegendAspect') : tr('siteLegendEarthwork')}</strong>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{labels.map((label, i) => <span key={label}><i style={{ display: 'inline-block', width: 9, height: 9, background: colors[i], marginRight: 4 }} />{tr(label)}</span>)}</div>
    {state.mode === 'slope' && state.percent && <p>{tr('sitePercentNote')}</p>}
    {state.mode === 'earthwork' && <p>{tr('siteBaselineNote', { v: state.baseline })}</p>}
    <p>{tr('siteNoDataNote')}</p>
  </aside>;
}
