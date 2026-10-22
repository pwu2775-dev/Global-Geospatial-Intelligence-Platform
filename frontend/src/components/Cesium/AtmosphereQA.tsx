/** Explicit development-only controls for repeatable screenshots; no time override or layer preset. */
import { useEffect, useRef, useState } from 'react';
import { Cartesian3, Math as CMath } from 'cesium';
import { useCesium } from './CesiumContext';
import { useMapStore } from '../../store/mapStore';
import { useFlightStore } from '../../store/flightStore';
import { subsolarInfo } from '../../utils/subsolar';
export default function AtmosphereQA() {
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
    useMapStore.getState().setCesiumRealisticLighting(saved.current.realistic); viewer.scene.requestRender(); setInfo('原视图和昼夜设置已恢复');
  }
  function apply() {
    if (!viewer || viewer.isDestroyed()) return;
    const sun = subsolarInfo(Date.now());
    const delta = CMath.toDegrees(Math.acos(Math.sin(CMath.toRadians(elevation)) / Math.cos(CMath.toRadians(sun.lat))));
    const lon = ((sun.lon + (east ? -delta : delta) + 540) % 360) - 180;
    viewer.camera.setView({ destination: Cartesian3.fromDegrees(lon, 0, height), orientation: { heading: CMath.toRadians((east ? 90 : 270) + (opposite ? 180 : 0)), pitch: CMath.toRadians(height >= 100000 ? -25 : -2), roll: 0 } });
    useMapStore.getState().setCesiumRealisticLighting(true); viewer.scene.requestRender();
    setInfo(`实时太阳高度≈${elevation}°；观察点 0°, ${lon.toFixed(4)}°；天空逐像素=${viewer.scene.skyAtmosphere!.perFragmentAtmosphere}；模型雾光照=${viewer.scene.atmosphere.dynamicLighting}`);
  }
  if (!viewer || flight) return null;
  return <aside style={{ position: 'absolute', bottom: 34, left: 305, zIndex: 50, padding: 9, maxWidth: 690, background: 'var(--bg-1)', color: 'var(--text-1)', border: '1px solid var(--border-2)', fontSize: 12 }} aria-label="大气开发验收">
    <strong>DEV 大气验收（保持现实时间）</strong><br />
    <label>太阳高度 <select aria-label="QA太阳高度" value={elevation} onChange={e => setElevation(Number(e.target.value))}>{[-18, -12, -6, -2, 0, 2, 6, 20, 60].map(v => <option key={v}>{v}</option>)}</select></label>{' '}
    <label>视高 m <select aria-label="QA视高" value={height} onChange={e => setHeight(Number(e.target.value))}>{[1000, 3000, 10000, 50000, 100000, 710000, 799000, 801000, 1052000, 4000000, 12000000].map(v => <option key={v}>{v}</option>)}</select></label>{' '}
    <label><input type="checkbox" checked={east} onChange={e => setEast(e.target.checked)} />日出侧</label>{' '}
    <label><input type="checkbox" checked={opposite} onChange={e => setOpposite(e.target.checked)} />背向太阳</label>{' '}
    <button onClick={apply}>应用观测点</button><button onClick={restore}>恢复原视图和设置</button><br />
    <label><input aria-label="QA逐像素天空" type="checkbox" checked={fragment} onChange={e => { viewer.scene.skyAtmosphere!.perFragmentAtmosphere = e.target.checked; setFragment(e.target.checked); viewer.scene.requestRender(); }} />逐像素天空 A/B</label><p style={{ margin: '4px 0' }}>{info}</p>
    <button onClick={() => {
      const intervals: number[] = []; let last = performance.now(); setInfo('正在采样 60 帧…');
      const tick = (now: number) => {
        if (viewer.isDestroyed()) return;
        intervals.push(now - last); last = now; viewer.scene.requestRender();
        if (intervals.length < 60) requestAnimationFrame(tick);
        else { const values = intervals.slice(1).sort((a, b) => a - b); setInfo(`60帧调度间隔：中位 ${values[Math.floor(values.length / 2)].toFixed(1)} ms，P95 ${values[Math.floor(values.length * .95)].toFixed(1)} ms（非 GPU 时间）`); }
      }; requestAnimationFrame(tick);
    }}>采样 60 帧</button>
  </aside>;
}
