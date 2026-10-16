import { useEffect, useRef } from 'react';
import { useFlightStore } from '../../../store/flightStore';
import { degrees, PRESETS } from '../../../utils/flight/model';
import { hudFrames, type FlightSession } from '../../../utils/flight/runtime';
import './flight.css';
export default function FlightHud({ session }: { session: FlightSession | null }) {
  const state = useFlightStore(), ladder = useRef<SVGGElement>(null), marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update: Parameters<typeof hudFrames.add>[0] = pose => ladder.current?.setAttribute('transform', `translate(500 325) rotate(${-degrees(pose.roll)}) translate(0 ${degrees(pose.pitch) * 5})`);
    hudFrames.add(update); if (state.telemetry) update(state.telemetry);
    return () => { hudFrames.delete(update); };
  }, []);
  useEffect(() => { if (marker.current && (state.phase !== 'flying' || !state.config.mouse)) marker.current.hidden = true; }, [state.phase, state.config.mouse]);
  if (state.phase === 'idle') return null;
  const s = state.telemetry, config = state.config;
  const speed = s ? (s.speed * (config.metric ? 3.6 : 1.943844)).toFixed(0) : '—';
  const height = s ? (s.altitude * (config.metric ? 1 : 3.28084)).toFixed(0) : '—';
  const altitudeUnit = config.metric ? 'm MSL' : 'ft MSL';
  return <div className="flight-overlay" aria-label="Cesium 模拟飞行" onContextMenu={e => e.preventDefault()} onWheel={e => e.stopPropagation()} onMouseMove={e => {
    if ((e.target as HTMLElement).closest('header,footer')) { session?.mouse(0, 0); if (marker.current) marker.current.hidden = true; return; }
    if (marker.current) { marker.current.hidden = !config.mouse || state.phase !== 'flying'; marker.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; }
    const rect = e.currentTarget.getBoundingClientRect(), instruments = e.currentTarget.querySelector('svg')?.getBoundingClientRect();
    const measured = instruments && instruments.width > 0 && instruments.height > 0;
    const target = measured ? instruments : rect, scale = measured ? Math.min(target.width / 1000, target.height / 650) : 0;
    session?.mouse((e.clientX - target.left - target.width / 2) / (measured ? scale * 300 : rect.width / 3), (e.clientY - target.top - target.height / 2) / (measured ? scale * 300 : rect.height / 3));
  }} onMouseLeave={() => { session?.mouse(0, 0); if (marker.current) marker.current.hidden = true; }}>
    <div ref={marker} hidden className="flight-mouse-marker" />
    <header><strong>GGIP / 模拟飞行 · {PRESETS[config.preset].name}</strong><span>无风 · 简化固定翼 · {config.startMode === "runway" ? "跑道出发" : "空中出发"}</span><button aria-pressed={config.mouse} onClick={() => session?.setMouseEnabled(!config.mouse)}>鼠标{config.mouse ? "开" : "关"} M</button><button disabled={state.phase === 'preparing'} onClick={() => state.phase === 'flying' ? session?.pause() : void session?.resume()}>{state.phase === 'flying' ? '暂停 P' : '继续 P'}</button><button disabled={state.phase === 'preparing'} onClick={() => void session?.reset()}>安全重置 R</button><button onClick={() => session?.exit(false)}>退出并留在此处</button><button onClick={() => session?.exit()}>退出并恢复视图 Esc</button></header>
    <svg className="flight-instruments" viewBox="0 0 1000 650" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <defs><clipPath id="flight-ladder-clip"><rect x="300" y="130" width="400" height="390" /></clipPath></defs>
      <g className="flight-lines"><path d="M465 325h25l10 8 10-8h25 M500 310v-8" />
        {config.mouse && <rect x="485" y="310" width="30" height="30" opacity=".45" />}
        <path d="M350 135A220 220 0 0 1 650 135 M500 85v15 M350 135l12 10 M650 135l-12 10" />
        <g clipPath="url(#flight-ladder-clip)"><g ref={ladder} transform="translate(500 325)">{Array.from({ length: 25 }, (_, i) => (i - 12) * 5).map(angle => <g key={angle} transform={`translate(0 ${-angle * 5})`}><path d={angle === 0 ? 'M-190 0h160m60 0h160' : 'M-70 0h50m40 0h50'} strokeDasharray={angle < 0 ? '6 4' : undefined} /><text x="85" y="4">{angle}</text></g>)}</g></g>
        <path d="M205 225v200m-8-170h16m-8 50h16m-8 50h16m-8 50h16 M795 225v200m-8-170h16m-8 50h16m-8 50h16m-8 50h16" />
        <text x="500" y="28" textAnchor="middle">HDG {s?.heading.toFixed(0).padStart(3, '0') ?? '—'}° TRUE</text>
        <path d="M250 64h500 M500 70l-5 8h10Z" />
        {s && Array.from({ length: 9 }, (_, i) => i - 4).map(i => {
          const angle = ((Math.floor(s.heading / 10) * 10 + i * 10) % 360 + 360) % 360;
          const x = 500 + i * 55 - (s.heading % 10) * 5.5;
          return <g key={i}><path d={`M${x} 59v8`} /><text x={x} y="52" textAnchor="middle">{angle === 0 ? 'N' : angle === 90 ? 'E' : angle === 180 ? 'S' : angle === 270 ? 'W' : angle}</text></g>;
        })}
        <text x="190" y="210" textAnchor="middle">TAS {speed} {config.metric ? 'km/h' : 'kt'}</text>
        <text x="810" y="210" textAnchor="middle">{height} {altitudeUnit}</text>
        <text x="810" y="455" textAnchor="middle">AGL ≈ {state.agl == null ? '—' : `${(state.agl * (config.metric ? 1 : 3.28084)).toFixed(0)} ${config.metric ? 'm' : 'ft'}`}</text>
        <text x="500" y="560" textAnchor="middle">V/S {s ? (s.climb * (config.metric ? 1 : 196.8504)).toFixed(0) : '—'} {config.metric ? 'm/s' : 'ft/min'} · BANK {s ? degrees(s.roll).toFixed(0) : '—'}°</text>
      </g>
    </svg>
    <footer><div role="status" className={s?.stall || state.message.includes('地形接近警告') ? 'flight-warning' : ''}>{state.message}</div><button aria-label="油门减小" disabled={!s} onClick={() => session?.adjustThrottle(-.05)}>−</button> <label>油门 {((s?.throttle ?? 0) * 100).toFixed(0)}% <input aria-label="飞行油门" type="range" min="0" max="1" step="0.01" value={s?.throttle ?? 0} disabled={!s || state.phase === 'preparing'} onChange={e => session?.throttle(Number(e.target.value))} /></label> <button aria-label="油门增大" disabled={!s} onClick={() => session?.adjustThrottle(.05)}>+</button><div className="flight-airframe-controls"><button aria-label="切换起落架" disabled={!s} onClick={() => session?.toggleGear()}>G 起落架 {s?.gear === false ? "收起" : "放下"}</button><label>襟翼 <select aria-label="飞行襟翼" disabled={!s} value={Math.round((s?.flaps ?? 0) * 3) / 3} onChange={e => session?.setFlaps(Number(e.target.value))}>{[0, 1/3, 2/3, 1].map(v => <option value={v} key={v}>{Math.round(v * 100)}%</option>)}</select></label><button aria-label="切换地面刹车" disabled={!s} aria-pressed={s?.brake ?? false} onClick={() => session?.toggleBrake()}>B 地面刹车 {s?.brake ? "开" : "关"}</button><button aria-label="解除横滚限位" aria-pressed={config.unlockRoll ?? false} onClick={() => session?.setUnlockRoll(!(config.unlockRoll ?? false))}>L 横滚{config.unlockRoll ? '不限位' : '限位'}</button><label>FOV {config.fov ?? 60}° <input aria-label="飞行 FOV" type="range" min="30" max="110" step="1" value={config.fov ?? 60} onChange={e => session?.setFov(Number(e.target.value))} /></label><span>{s?.ground ? "地面" : "空中"}</span>{config.runway && <span>{config.runway.label} · 末端投影余量 {s?.runwayRemaining?.toFixed(0) ?? "—"} m · 横向偏移 {s?.crossTrack?.toFixed(1) ?? "—"} m</span>}</div><details><summary>操纵说明 / 数据口径</summary><p>↓ 抬头、↑ 低头（可在开始设置反转）；←/→ 滚转；A/D 方向舵／地面转向；G 起落架；F/Shift+F 襟翼；按住 B 刹车；+ / − 油门（兼容 = 和小键盘加减）；M 开关鼠标；L 解除/恢复横滚限位；P 暂停；R 安全重置；Esc 恢复原视图退出。</p><p>当前{config.mouse ? '键盘＋鼠标' : '键盘'}操纵；限位模式光标回中辅助扶平；解除横滚限位后鼠标左右偏移控制滚转速率，居中停止输入，可倒飞或完整滚转。FOV 按 Cesium 主轴视场角设置（横屏为水平视角），退出恢复原值。TAS 是模型空速；无风时地速与水平空速一致。AGL 由缓存地形估算，非测高仪。检测覆盖地形，不包含建筑碰撞。</p></details></footer>
  </div>;
}
