/**
 * 月球/火星表面的读数条，位置与地球工作区一致：
 * 顶栏放视口中心和光标，底栏放缩放、视高、方位、俯仰。
 */
import { GRATICULE_STEPS } from "./solarGraticule";

export interface SurfaceView {
  lon: number;
  lat: number;
  zoom: number;
  bearing: number;
  pitch: number;
  altitude: number;
}

export interface SkyFix {
  name: string;
  center: string;
  ra_deg: number;
  dec_deg: number;
  alt_deg: number;
  az_deg: number;
  dist_au: number;
  illum_pct: number | null;
  phase_angle_deg: number | null;
  subpoint: { lat: number; lon: number } | null;
}

function hem(value: number, pos: string, neg: string, digits: number): string {
  return `${value >= 0 ? pos : neg} ${Math.abs(value).toFixed(digits)}°`;
}

function fmtAlt(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(m >= 100000 ? 0 : 1)} km` : `${Math.round(m)} m`;
}

function raHm(raDeg: number): string {
  const h = ((raDeg % 360) + 360) % 360 / 15;
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60) % 60;
  return `${hh}h${String(mm).padStart(2, "0")}m`;
}

export function SurfaceHeaderReadout({ view, cursor }: { view: SurfaceView | null; cursor: [number, number] | null }) {
  return (
    <div className="solar-surface-readout">
      <span>
        <i>中心 </i>
        {view ? <>{hem(view.lat, "N", "S", 3)}&nbsp;{hem(view.lon, "E", "W", 3)}</> : "— —"}
      </span>
      <span>
        <i>光标 </i>
        {cursor ? <>{hem(cursor[1], "N", "S", 4)}&nbsp;{hem(cursor[0], "E", "W", 4)}</> : "— —"}
      </span>
    </div>
  );
}

export function SurfaceStatusBar({
  view, terrain, graticule, step, onGraticule, onStep, onNorth, onTop,
}: {
  view: SurfaceView | null;
  terrain: string;
  graticule: boolean;
  step: number;
  onGraticule: (on: boolean) => void;
  onStep: (step: number) => void;
  onNorth: () => void;
  onTop: () => void;
}) {
  return (
    <div className="solar-surface-status" role="status">
      <div>
        <span>{view ? <>{hem(view.lat, "N", "S", 4)}&nbsp;&nbsp;{hem(view.lon, "E", "W", 4)}</> : "— —"}</span>
        <span className="solar-surface-sep">|</span>
        <span>缩放 {view ? view.zoom.toFixed(1) : "—"}</span>
        <span>视高 {view ? fmtAlt(view.altitude) : "—"}</span>
        <span>方位 {view ? `${Math.round(view.bearing)}°` : "—"}</span>
        <span>俯仰 {view ? `${Math.round(view.pitch)}°` : "—"}</span>
        {terrain && <span>{terrain}</span>}
      </div>
      <div>
        <label>
          <input type="checkbox" checked={graticule} onChange={e => onGraticule(e.target.checked)} />
          经纬网
        </label>
        <select aria-label="经纬网间距" value={step} disabled={!graticule} onChange={e => onStep(Number(e.target.value))}>
          {GRATICULE_STEPS.map(n => <option key={n} value={n}>{n}°</option>)}
        </select>
        <button type="button" onClick={onNorth}>朝北</button>
        <button type="button" onClick={onTop}>俯视</button>
      </div>
    </div>
  );
}

export function SurfaceEphemeris({
  bodyName, helio, helioError, sky, skyError, observer,
}: {
  bodyName: string;
  helio: { position_au: number[]; center: string } | null;
  helioError: string;
  sky: SkyFix | null;
  skyError: string;
  observer: { lat: number; lon: number } | null;
}) {
  const dist = helio ? Math.hypot(...helio.position_au) : null;
  return (
    <aside className="solar-surface-info" aria-label={`${bodyName}实时位置`}>
      <strong>{bodyName} · 当前 UTC</strong>
      <p>日心 {dist != null ? `${dist.toFixed(3)} AU` : "—"}{helio ? ` · ${helio.center === "barycenter" ? "系统质心" : "天体中心"}` : ""}</p>
      {helio && <p>X {helio.position_au[0].toFixed(4)} · Y {helio.position_au[1].toFixed(4)} · Z {helio.position_au[2].toFixed(4)} AU</p>}
      {helioError && <p role="alert">{helioError}</p>}
      {sky ? <>
        <p>赤经 {raHm(sky.ra_deg)} · 赤纬 {sky.dec_deg.toFixed(2)}°</p>
        <p>高度 {sky.alt_deg.toFixed(1)}° · 方位 {sky.az_deg.toFixed(1)}° · 距地 {sky.dist_au.toFixed(3)} AU</p>
        <p>照亮 {sky.illum_pct == null ? "—" : `${sky.illum_pct}%`} · 相位 {sky.phase_angle_deg == null ? "—" : `${sky.phase_angle_deg.toFixed(1)}°`}</p>
        <p>星下点 {sky.subpoint ? `${hem(sky.subpoint.lat, "N", "S", 2)} ${hem(sky.subpoint.lon, "E", "W", 2)}` : "—"}</p>
      </> : <p>{skyError || "正在读取视位置…"}</p>}
      {observer && <p className="solar-surface-note">高度与方位相对地球观测者 {hem(observer.lat, "N", "S", 2)} {hem(observer.lon, "E", "W", 2)}</p>}
    </aside>
  );
}
