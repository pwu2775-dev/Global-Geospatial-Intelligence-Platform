/** Explicit development-only controls for repeatable screenshots; no time override or layer preset. */
import { useEffect, useRef, useState } from 'react';
import { Cartesian3, Math as CMath } from 'cesium';
import { useCesium } from './CesiumContext';
import { useMapStore } from '../../store/mapStore';
import { useFlightStore } from '../../store/flightStore';
import { subsolarInfo } from '../../utils/subsolar';
import { useCatalog } from '../../i18n/catalog';
import { P6A_CESIUM_CONTROLS } from '../../i18n/catalogs/p6aCesiumControls';
export default function AtmosphereQA() {
  const tx = useCatalog(P6A_CESIUM_CONTROLS, "p6aCesiumControls");
  const viewer = useCesium(), flight = useFlightStore(s => s.phase !== 'idle');
  const saved = useRef<null | { position: Cartesian3; direction: Cartesian3; up: Cartesian3; realistic: boolean }>(null);
  const [elevation, setElevation] = useState(0), [height, setHeight] = useState(3000), [east, setEast] = useState(false), [opposite, setOpposite] = useState(false), [info, setInfo] = useState('');
  const [fragment, setFragment] = useState(false);
  useEffect(() => {
    if (!viewer) return;
    if (!saved.current) saved.current = { position: Cartesian3.clone(viewer.camera.positionWC), direction: Cartesian3.clone(viewer.camera.directionWC), up: Cartesian3.clone(viewer.camera.upWC), realistic: useMapStore.getState().cesiumRealisticLighting };
    setFragment(viewer.scene.skyAtmosphere!.perFragmentAtmosphere);
  }, [viewer]);
  function restore() {
    if (!viewer || viewer.isDestroyed() || !saved.current) return;
    viewer.camera.setView({ destination: saved.current.position, orientation: { direction: saved.current.direction, up: saved.current.up } });
    useMapStore.getState().setCesiumRealisticLighting(saved.current.realistic); viewer.scene.requestRender(); setInfo(tx('qaRestored'));
  }
  function apply() {
    if (!viewer || viewer.isDestroyed()) return;
    const sun = subsolarInfo(Date.now());
    const delta = CMath.toDegrees(Math.acos(Math.sin(CMath.toRadians(elevation)) / Math.cos(CMath.toRadians(sun.lat))));
    const lon = ((sun.lon + (east ? -delta : delta) + 540) % 360) - 180;
    viewer.camera.setView({ destination: Cartesian3.fromDegrees(lon, 0, height), orientation: { heading: CMath.toRadians((east ? 90 : 270) + (opposite ? 180 : 0)), pitch: CMath.toRadians(height >= 100000 ? -25 : -2), roll: 0 } });
    useMapStore.getState().setCesiumRealisticLighting(true); viewer.scene.requestRender();
    setInfo(tx('qaApplied', { elev: elevation, lon: lon.toFixed(4), frag: String(viewer.scene.skyAtmosphere!.perFragmentAtmosphere), fog: String(viewer.scene.atmosphere.dynamicLighting) }));
  }
  if (!viewer || flight) return null;
  return <aside style={{ position: 'absolute', bottom: 34, left: 305, zIndex: 50, padding: 9, maxWidth: 690, background: 'var(--bg-1)', color: 'var(--text-1)', border: '1px solid var(--border-2)', fontSize: 12 }} aria-label={tx('qaAria')}>
    <strong>{tx('qaTitle')}</strong><br />
    <label>{tx('qaSolarElevLabel')} <select aria-label={tx('qaSolarElevAria')} value={elevation} onChange={e => setElevation(Number(e.target.value))}>{[-18, -12, -6, -2, 0, 2, 6, 20, 60].map(v => <option key={v}>{v}</option>)}</select></label>{' '}
    <label>{tx('qaHeightLabel')} m <select aria-label={tx('qaHeightAria')} value={height} onChange={e => setHeight(Number(e.target.value))}>{[1000, 3000, 10000, 50000, 100000, 710000, 799000, 801000, 1052000, 4000000, 12000000].map(v => <option key={v}>{v}</option>)}</select></label>{' '}
    <label><input type="checkbox" checked={east} onChange={e => setEast(e.target.checked)} />{tx('qaSunriseSide')}</label>{' '}
    <label><input type="checkbox" checked={opposite} onChange={e => setOpposite(e.target.checked)} />{tx('qaOppositeSun')}</label>{' '}
    <button onClick={apply}>{tx('qaApply')}</button><button onClick={restore}>{tx('qaRestore')}</button><br />
    <label><input aria-label={tx('qaPerFragmentAria')} type="checkbox" checked={fragment} onChange={e => { viewer.scene.skyAtmosphere!.perFragmentAtmosphere = e.target.checked; setFragment(e.target.checked); viewer.scene.requestRender(); }} />{tx('qaPerFragment')}</label><p style={{ margin: '4px 0' }}>{info}</p>
    <button onClick={() => {
      const intervals: number[] = []; let last = performance.now(); setInfo(tx('qaSampling'));
      const tick = (now: number) => {
        if (viewer.isDestroyed()) return;
        intervals.push(now - last); last = now; viewer.scene.requestRender();
        if (intervals.length < 60) requestAnimationFrame(tick);
        else { const values = intervals.slice(1).sort((a, b) => a - b); setInfo(tx('qaSampleResult', { median: values[Math.floor(values.length / 2)].toFixed(1), p95: values[Math.floor(values.length * .95)].toFixed(1) })); }
      }; requestAnimationFrame(tick);
    }}>{tx('qaSample')}</button>
  </aside>;
}
