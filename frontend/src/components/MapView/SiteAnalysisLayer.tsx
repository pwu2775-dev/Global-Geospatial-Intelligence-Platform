import { useCallback, useEffect, useMemo } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from './MapView';
import { useReconcile } from '../../hooks/useReconcile';
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';
const SOURCE = 'ggip-site-analysis', FILL = `${SOURCE}-fill`, LINE = `${SOURCE}-outline`;
const slopeColors = ['#2eaa75', '#9bc74d', '#e9d64b', '#ee9a39', '#dc6038', '#b82c48'];
const aspectColors = ['#e94c54', '#ef9944', '#e8d744', '#9dc942', '#31aa77', '#48bfcb', '#467ed6', '#a168d2'];
const directions = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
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
      if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', data: fc, attribution: 'Open-Meteo elevation / SRTM · 场地分析' });
      if (!map.getLayer(FILL)) map.addLayer({ id: FILL, type: 'fill', source: SOURCE, paint: { 'fill-color': ['get', 'color'], 'fill-opacity': .65 } });
      if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: 'line', source: SOURCE, paint: { 'line-color': '#d4e0e3', 'line-width': .3, 'line-opacity': .3 } });
    } catch { /* central reconciler retries after style replacement */ }
  }, [map, active, fc]);
  useReconcile(map, reconcile);
  useEffect(() => { reconcile(); (map?.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(fc); }, [map, fc, reconcile]);
  useEffect(() => {
    if (!map || !active) return;
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
    const move = (event: maplibregl.MapMouseEvent) => {
      if (!map.getLayer(FILL)) return;
      const p = map.queryRenderedFeatures(event.point, { layers: [FILL] })[0]?.properties;
      if (!p) { popup.remove(); return; }
      const fmt = (v: number) => Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
      const value = state.mode === 'slope' ? `坡度 ${fmt(state.percent ? p.percent : p.slope)}${state.percent ? '%' : '°'}` : state.mode === 'aspect' ? p.aspect == null ? '平地（无坡向）' : `下坡朝向 ${fmt(p.aspect)}°` : `高差 ${fmt(p.delta)} m<br/>挖方 ${fmt(p.cut)} m³ · 填方 ${fmt(p.fill)} m³`;
      popup.setLngLat(event.lngLat).setHTML(`<div>DEM 高程 ${fmt(p.elevation)} m<br/>${value}</div>`).addTo(map);
    };
    const leave = () => popup.remove();
    map.on('mousemove', move); map.on('mouseout', leave);
    return () => { map.off('mousemove', move); map.off('mouseout', leave); popup.remove(); };
  }, [map, active, state.mode, state.percent]);
  useEffect(() => () => {
    try { [LINE, FILL].forEach(id => { if (map?.getLayer(id)) map.removeLayer(id); }); if (map?.getSource(SOURCE)) map.removeSource(SOURCE); } catch { /* disposed map */ }
  }, [map]);
  if (!active) return null;
  const labels = state.mode === 'slope' ? ['0–5°', '5–15°', '15–25°', '25–35°', '35–45°', '≥45°'] : state.mode === 'aspect' ? [...directions, '平地'] : ['挖方（正高差）', '填方（负高差）', '近设计面'];
  const colors = state.mode === 'slope' ? slopeColors : state.mode === 'aspect' ? [...aspectColors, '#87939e'] : ['#df644a', '#438fd1', '#87939e'];
  return <aside aria-label="场地分析图例" style={{ position: 'absolute', bottom: 60, right: 'calc(var(--right-panel-w, 0px) + 50px)', zIndex: 6, padding: 9, maxWidth: 260, background: 'var(--bg-1)', color: 'var(--text-1)', border: '1px solid var(--border-2)', fontSize: 11 }}>
    <strong>{state.mode === 'slope' ? '坡度' : state.mode === 'aspect' ? '坡向' : '挖填方'}</strong>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{labels.map((label, i) => <span key={label}><i style={{ display: 'inline-block', width: 9, height: 9, background: colors[i], marginRight: 4 }} />{label}</span>)}</div>
    {state.mode === 'slope' && state.percent && <p>地图读数为 %；分级按角度，100% = 45°</p>}
    {state.mode === 'earthwork' && <p>水平设计面 {state.baseline} m · 颜色按网格平均高差</p>}
    <p>未着色＝无数据或选区外 · DEM 约 90 m</p>
  </aside>;
}
