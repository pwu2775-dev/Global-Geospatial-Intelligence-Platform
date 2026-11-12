/** 行星周围人造天体（空间站 / 卫星 / 轨道器）的详情卡：实时高度与速度来自当前模拟时刻的状态向量。 */
import { useEffect, useRef, useState } from "react";
import { SAT_KIND_LABEL, type OrbitalSat, type SatInfo } from "./solarOrbitalSats";
import type { DistanceUnit } from "./solarFormat";

export interface SolarSatCardProps {
  sat: OrbitalSat;
  info: () => SatInfo | undefined;
  units?: DistanceUnit;
  onClose: () => void;
  /** 月球 / 火星轨道器：切到该天体的表面模式查看星下点轨迹。 */
  onSurface?: () => void;
  onFocusParent?: () => void;
}

const minutes = (m: number) => (m >= 120 ? `${(m / 60).toFixed(m >= 600 ? 1 : 2)} 小时` : `${m.toFixed(1)} 分钟`);

export default function SolarSatCard({ sat, info, onClose, onSurface, onFocusParent }: SolarSatCardProps) {
  const [live, setLive] = useState(() => info());
  const getter = useRef(info); getter.current = info;
  useEffect(() => {
    const tick = () => setLive(getter.current());
    tick();
    const timer = window.setInterval(tick, 400);
    return () => window.clearInterval(timer);
  }, [sat.id]);
  return (
    <aside className="solar-detail-card" aria-label="卫星详情">
      <button className="solar-detail-close" onClick={onClose} aria-label="关闭详情">✕</button>
      <h3>{sat.name}</h3>
      {sat.en && <small>{sat.en}</small>}
      {live ? (
        <dl className="solar-detail-live">
          <div><dt>轨道高度</dt><dd>{Math.round(live.altKm).toLocaleString("zh-CN")} km</dd></div>
          <div><dt>轨道速度</dt><dd>{live.speedKmS.toFixed(2)} km/s</dd></div>
          {live.inclinationDeg !== null && <div><dt>轨道倾角</dt><dd>{live.inclinationDeg.toFixed(2)}°</dd></div>}
        </dl>
      ) : <p className="solar-detail-note">当前模拟时刻没有可用的轨道数据（星历窗口外或 TLE 已过期）。</p>}
      <ul>
        <li>{SAT_KIND_LABEL[sat.kind] ?? sat.kind}</li>
        <li>绕 {sat.parentName} 运行，周期 {minutes(sat.periodMin)}</li>
        <li>{sat.meanInclinationDeg !== undefined ? `轨道倾角取自两行根数（平均值），相对${sat.parentName}赤道面` : `轨道倾角为瞬时（吻切）值，相对${sat.parentName}赤道面，随摄动缓慢变化`}</li>
        <li>机构：{sat.agency}{sat.country ? `（${sat.country}）` : ""}</li>
      </ul>
      <footer>{sat.source}{sat.hasModel ? " · 模型 Courtesy NASA/JPL-Caltech" : ""}</footer>
      {!sat.hasModel && <p className="solar-detail-note">暂无官方开放授权的三维模型，以默认标记显示。</p>}
      <p className="solar-detail-note">位置为星历 / 两行根数传播值，不是实时遥测。</p>
      {onFocusParent && <button className="solar-detail-action" onClick={onFocusParent}>飞往 {sat.parentName}</button>}
      {onSurface && <button className="solar-surface-link" onClick={onSurface}>在 {sat.parentName} 表面模式查看星下点 →</button>}
    </aside>
  );
}
