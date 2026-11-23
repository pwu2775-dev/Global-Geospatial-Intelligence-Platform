import { useEffect, useMemo, useRef, useState } from 'react';
import { Cartesian2, Cartographic, Math as CMath } from 'cesium';
import { Plane } from 'lucide-react';
import { useCesium } from '../CesiumContext';
import type { CameraNavigation } from '../cesiumScene';
import { useFlightStore } from '../../../store/flightStore';
import { useMapStore } from '../../../store/mapStore';
import { createFlightSession, type FlightSession } from '../../../utils/flight/runtime';
import { PRESETS, type AircraftPreset } from '../../../utils/flight/model';
import { runwayOption, type RunwayRecord } from '../../../utils/flight/runway';
import FloatingPanel, { makePanelGeom } from '../../Layout/FloatingPanel';
import FlightHud from './FlightHud';
import apiClient from '../../../api/client';
import { closeContextMenu } from '../../../utils/contextMenuBus';
const geom = makePanelGeom(520, 650, 85);
interface Airport { id: string; name: string; lon: number; lat: number }
/** showEntry=false 时不渲染右上角的「模拟飞行」浮动按钮，由工作区工具条调用 requestFlightSetup() 打开。 */
export default function FlightSimulator({ navigation, showEntry = true }: { navigation: CameraNavigation | null; showEntry?: boolean }) {
  const viewer = useCesium(), state = useFlightStore(), terrainOn = useMapStore(s => s.activeLayerIds.has('terrain-3d'));
  const session = useRef<FlightSession | null>(null);
  const [origin, setOrigin] = useState({ lon: 0, lat: 0 }), [source, setSource] = useState('current'), [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [airports, setAirports] = useState<Airport[]>([]), [search, setSearch] = useState(''), [airport, setAirport] = useState('');
  const [runways, setRunways] = useState<RunwayRecord[]>([]), [runwayChoice, setRunwayChoice] = useState(''), [runwayBusy, setRunwayBusy] = useState(false), [runwayNote, setRunwayNote] = useState('');
  const runwayOptions = useMemo(() => runways.flatMap((row, index) => (['le', 'he'] as const).flatMap(end => { const runway = runwayOption(row, end, airport); return runway ? [{ key: `${index}-${end}`, runway }] : []; })), [runways, airport]);
  const chosenRunway = runwayOptions.find(r => r.key === runwayChoice)?.runway ?? null;
  const active = state.phase !== 'idle';
  useEffect(() => () => { session.current?.exit(); session.current = null; useFlightStore.setState({ setup: false }); }, [viewer]);
  useEffect(() => {
    if (!state.setup || source === 'current' || airports.length) return;
    const c = new AbortController(); setError('');
    apiClient.get('/places/airports', { signal: c.signal, timeout: 60000, params: { tier: 'major' } }).then(r => {
      if (!c.signal.aborted) setAirports((r.data.features ?? []).map((f: any) => ({ id: f.properties.ident, name: f.properties.name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })));
    }).catch(() => { if (!c.signal.aborted) setError('机场目录暂不可用，可使用当前视图或手动坐标'); });
    return () => c.abort();
  }, [state.setup, source, airports.length]);
  useEffect(() => {
    setRunways([]); setRunwayChoice(''); setRunwayNote(''); setRunwayBusy(false);
    if (!state.setup || source === 'current' || !airport) return;
    const c = new AbortController(); setRunwayBusy(true);
    apiClient.get(`/places/airports/${encodeURIComponent(airport)}/runways`, { signal: c.signal, timeout: 60000 }).then(r => {
      if (!c.signal.aborted) { setRunways(r.data.runways ?? []); if (r.data.schema_version === 1) setRunwayNote('旧缓存缺少跑道几何，需上游刷新成功后才能地面出发；仍可空中出发。'); }
    }).catch(() => { if (!c.signal.aborted) setRunwayNote('跑道数据暂不可用，仍可选择机场附近空中出发。'); }).finally(() => { if (!c.signal.aborted) setRunwayBusy(false); });
    return () => c.abort();
  }, [airport, source, state.setup]);
  // 外部入口请求（工具条按钮）：计数变化时打开设置；挂载时的初值不触发
  const entryRequest = useFlightStore(st => st.entryRequest);
  const seenRequest = useRef(entryRequest);
  useEffect(() => {
    if (entryRequest === seenRequest.current) return;
    seenRequest.current = entryRequest;
    if (!active) open();
  }, [entryRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  function open() {
    if (!viewer || viewer.isDestroyed()) return;
    // 首次打开时把设置浮窗放在右上竖排工具条左侧（工具条 right 16 + 宽 42 + 间距 10），之后沿用用户拖到的位置
    if (geom.x == null) geom.x = Math.max(0, window.innerWidth - geom.w - 68);
    const canvas = viewer.scene.canvas, point = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2), ray = viewer.camera.getPickRay(point);
    const hit = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
    if (hit) { const p = Cartographic.fromCartesian(hit); setOrigin({ lon: CMath.toDegrees(p.longitude), lat: CMath.toDegrees(p.latitude) }); setConfirmed(true); setError(''); }
    else { setConfirmed(false); setError('当前画面中心没有可确认地表，请先调整视角，或选择机场/输入坐标'); }
    useFlightStore.setState({ setup: true, config: { ...state.config, heading: (CMath.toDegrees(viewer.camera.heading) + 360) % 360 } });
  }
  function start() {
    if (!viewer || !navigation?.setSuspended || viewer.isDestroyed()) return;
    const selected = source === 'runway' ? chosenRunway?.start : source === 'airport' ? airports.find(a => a.id === airport) : origin;
    if (source === 'runway' && !chosenRunway) { setError('请先选择开放且有端点、宽度和真航向的跑道方向'); return; }
    if (source === 'current' && !confirmed) { setError('请先确认地表起点，或手动填写起点坐标'); return; }
    if (!selected || !Number.isFinite(selected.lon) || !Number.isFinite(selected.lat) || Math.abs(selected.lon) > 180 || Math.abs(selected.lat) > 75 || (source !== 'runway' && (!Number.isFinite(state.config.heading) || !(state.config.agl >= 300 && state.config.agl <= 5000)))) { setError('请选择有效起点（纬度 ±75°），离地高度 300–5000 m，以及有效航向'); return; }
    if (!terrainOn) { setError('请先明确启用三维地形，飞行功能不会自动修改图层开关'); return; }
    session.current?.exit(); closeContextMenu();
    useFlightStore.setState({ phase: 'paused', setup: false, telemetry: null, message: '准备飞行…' });
    const selectedRunway = source === 'current' ? null : chosenRunway;
    const config = { ...state.config, startMode: source === 'runway' ? 'runway' as const : 'air' as const, runway: selectedRunway, trueScale: selectedRunway ? true : state.config.trueScale, heading: source === 'runway' ? selectedRunway!.heading : state.config.heading };
    useFlightStore.setState({ config });
    try { session.current = createFlightSession(viewer, navigation, config, selected); void session.current.start(); }
    catch { session.current?.exit(); useFlightStore.setState({ phase: 'idle', setup: true }); setError('飞行初始化失败'); }
  }
  const update = (patch: Partial<typeof state.config>) => useFlightStore.setState({ config: { ...state.config, ...patch } });
  return <>
    {!active && showEntry && <button className="flight-entry" aria-label="打开模拟飞行" onClick={open} disabled={!viewer || !navigation?.setSuspended} style={{ position: 'absolute', top: 235, right: 'calc(var(--right-panel-w, 0px) + 16px)', transition: 'right 0.18s ease', zIndex: 25, padding: '8px 10px', border: '1px solid var(--border-2)', background: 'var(--bg-1)', color: 'var(--accent-hi)', cursor: 'pointer', display: 'flex', gap: 6, alignItems: 'center' }}><Plane size={16} />模拟飞行</button>}
    {state.setup && !active && <FloatingPanel title="Cesium 模拟飞行 · 空中 / 跑道出发" ariaLabel="模拟飞行设置" geom={geom} minW={330} onClose={() => useFlightStore.setState({ setup: false })}>{() => <div className="flight-setup">
      <label>模拟预设 <select value={state.config.preset} onChange={e => update({ preset: e.target.value as AircraftPreset })}>{Object.entries(PRESETS).map(([key, p]) => <option value={key} key={key}>{p.name}</option>)}</select></label>
      <p>两种简化固定翼预设，支持空中出发及所选跑道滑跑、起飞、接地；非真实机型性能复刻。</p>
      <label>出发位置 <select aria-label="飞行出发方式" value={source} onChange={e => { setSource(e.target.value); setError(''); }}><option value="current">当前地表位置 / 手动坐标</option><option value="airport">机场附近空中</option><option value="runway">机场跑道地面出发</option></select></label>
      {source !== 'current' ? <><input aria-label="搜索出发机场" placeholder="搜索机场名称或 ICAO" value={search} onChange={e => { setSearch(e.target.value); setAirport(""); }} /><select aria-label="出发机场" value={airport} onChange={e => setAirport(e.target.value)}><option value="">请选择机场（大中型目录）</option>{airports.filter(a => `${a.id} ${a.name}`.toLowerCase().includes(search.toLowerCase())).slice(0, 200).map(a => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}</select></> : <><label>经度 <input type="number" aria-label="飞行起点经度" value={origin.lon} onChange={e => { setConfirmed(true); setOrigin(p => ({ ...p, lon: e.target.valueAsNumber })); }} /></label><label>纬度 <input type="number" aria-label="飞行起点纬度" value={origin.lat} onChange={e => { setConfirmed(true); setOrigin(p => ({ ...p, lat: e.target.valueAsNumber })); }} /></label></>}
      {source !== 'current' && airport && <>
        <label>跑道方向 <select aria-label="模拟飞行跑道方向" value={runwayChoice} disabled={runwayBusy} onChange={e => setRunwayChoice(e.target.value)}><option value="">{runwayBusy ? '正在加载跑道…' : source === 'runway' ? '请选择跑道方向' : '不指定接地跑道（空中探索）'}</option>{runwayOptions.map(r => <option key={r.key} value={r.key}>{r.runway.label} · {r.runway.length.toFixed(0)} × {r.runway.width.toFixed(0)} m · {r.runway.heading.toFixed(1)}°真</option>)}</select></label>
        {runwayNote && <p role="status">{runwayNote}</p>}{!runwayBusy && !runwayOptions.length && <p>暂无可用几何。已关闭、水上、缺少端点/宽度/真航向或数据不一致的跑道不列为地面出发选项。</p>}
        {chosenRunway && <p>已选 {chosenRunway.label}。选择跑道验证即使用本次临时 1× 地形，退出恢复；运行高程按 DEM，源海拔差异过大则拒绝准备。仅这条跑道提供接地和滑跑验证。</p>}
        {chosenRunway?.thresholdApproximate && <p>来源缺少位移门槛，本次按跑道物理端点估算接地区，不能代表真实着陆门槛。</p>}
      </>}
      {source !== 'runway' && <label>起点/前方地形最小净空 m <input type="number" min="300" max="5000" value={state.config.agl} onChange={e => update({ agl: e.target.valueAsNumber })} /></label>}
      <label>真航向 ° <input type="number" min="0" max="360" disabled={source === 'runway'} value={source === 'runway' ? chosenRunway?.heading ?? 0 : state.config.heading} onChange={e => update({ heading: e.target.valueAsNumber })} /></label>
      <label><input type="checkbox" checked={state.config.assist} onChange={e => update({ assist: e.target.checked })} />松开横滚输入后辅助扶平</label>
      <label><input type="checkbox" checked={state.config.unlockRoll ?? false} onChange={e => update({ unlockRoll: e.target.checked })} />解除横滚限位（L），允许完整滚转</label>
      <label>FOV ° <input aria-label="起飞 FOV" type="number" min="30" max="110" value={state.config.fov ?? 60} onChange={e => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) update({ fov: Math.max(30, Math.min(110, v)) }); }} /></label>
      <label><input type="checkbox" checked={state.config.invert} onChange={e => update({ invert: e.target.checked })} />反转俯仰（默认 ↓ 抬头、↑ 低头）</label>
      <label><input type="checkbox" checked={state.config.mouse} onChange={e => update({ mouse: e.target.checked })} />启用鼠标操纵，光标居中回中</label>
      <label><input type="checkbox" checked={state.config.metric} onChange={e => update({ metric: e.target.checked })} />公制 HUD（km/h、m；默认 kt、ft）</label>
      <p>当前地形夸张 {viewer?.scene.verticalExaggeration ?? '—'}×；按显示地表保守检测，不检测建筑。</p>
      <label><input type="checkbox" checked={state.config.trueScale} onChange={e => update({ trueScale: e.target.checked })} />仅本次临时使用 1× 地形（退出恢复）</label>
      {!terrainOn && <button onClick={() => useMapStore.getState().toggleLayer('terrain-3d')}>启用现有三维地形图层</button>}
      <p>开始后先确认地形，再点击继续。+ / − 油门；G 起落架；F / Shift+F 增减襟翼；按住 B 刹车；P 暂停；R 重置（跑道出发时回到所选跑道）；Esc 退出恢复视图。失焦自动暂停。</p>
      {error && <p role="alert">{error}</p>}<button disabled={!terrainOn} onClick={start}>确认设置并准备飞行</button>
    </div>}</FloatingPanel>}
    {active && <FlightHud session={session.current} />}
  </>;
}
