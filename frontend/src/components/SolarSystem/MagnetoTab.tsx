/**
 * 空间天气面板「磁层」子页：当前太阳风驱动的磁层顶、弓激波、等离子体层顶读数；±5 天的磁层顶 / 等离子体层顶曲线；
 * 磁层顶压入地球静止轨道（GEO）的时段（GEO 卫星直接暴露在太阳风中）。
 */

import { useMemo } from "react";
import { GEO_RE, geoExposures, type MagnetoState } from "../../utils/magnetosphere";

const fmt = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(d));
const utc = (ms: number) => new Date(ms).toISOString().slice(5, 16).replace("T", " ");

export default function MagnetoTab({ series, now, epochMs, seek }: {
  series: MagnetoState[]; now: MagnetoState | null; epochMs: number; seek: (ms: number) => void;
}) {
  const span = useMemo(() => series.filter((s) => Math.abs(s.time - epochMs) <= 5 * 86_400_000), [series, Math.floor(epochMs / 3_600_000)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const exposures = useMemo(() => geoExposures(series), [series]);
  const W = 340, H = 150, L = 28, R = 8, T = 8, B = 18, pw = W - L - R, ph = H - T - B;
  const t0 = span[0]?.time ?? epochMs - 5 * 86_400_000, t1 = span[span.length - 1]?.time ?? epochMs + 5 * 86_400_000;
  const rMax = 14;
  const X = (ms: number) => L + ((ms - t0) / Math.max(1, t1 - t0)) * pw;
  const Y = (r: number) => T + ph - (Math.min(r, rMax) / rMax) * ph;
  const path = (key: "r0" | "lpp") => {
    let d = "", pen = false;
    for (const s of span) {
      const v = s[key];
      if (v == null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${X(s.time).toFixed(1)},${Y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  return (
    <div>
      <dl className="solar-dust-readout">
        <div><dt>磁层顶日下点</dt><dd>{fmt(now?.r0)} Re<small>{now?.geoExposed ? "已压入 GEO 以内" : now?.r0 != null ? `GEO 在 ${GEO_RE} Re` : "缺测"}</small></dd></div>
        <div><dt>弓激波</dt><dd>{fmt(now?.bowShock)} Re</dd></div>
        <div><dt>等离子体层顶 Lpp</dt><dd>{fmt(now?.lpp)}<small>前 24 小时最大 Kp {fmt(now?.kpMax24)}</small></dd></div>
        <div><dt>太阳风</dt><dd>{fmt(now?.v, 0)} km/s<small>n {fmt(now?.n)} cm⁻³ · Bz {fmt(now?.bz)} nT · 动压 {fmt(now?.dp, 2)} nPa</small></dd></div>
      </dl>
      {span.length > 1 && (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="磁层顶与等离子体层顶随时间" style={{ marginTop: 8 }}>
          <rect x={L} y={T} width={pw} height={ph} fill="none" stroke="var(--solar-hair, #333)" />
          <line x1={L} x2={L + pw} y1={Y(GEO_RE)} y2={Y(GEO_RE)} stroke="#cbd5e1" strokeDasharray="3 3" strokeWidth={0.8} />
          <text x={L + pw - 2} y={Y(GEO_RE) - 2} fontSize={7.5} fill="#cbd5e1" textAnchor="end">GEO 6.6 Re</text>
          <path d={path("r0")} fill="none" stroke="#67e8f9" strokeWidth={1.4} />
          <path d={path("lpp")} fill="none" stroke="#f8fafc" strokeWidth={1} strokeDasharray="2 1.5" />
          {epochMs >= t0 && epochMs <= t1 && <line x1={X(epochMs)} x2={X(epochMs)} y1={T} y2={T + ph} stroke="#fbbf24" strokeWidth={0.8} />}
          {[0, 5, 10].map((r) => <text key={r} x={L - 3} y={Y(r) + 3} fontSize={7.5} fill="var(--text-3)" textAnchor="end">{r}</text>)}
          <text x={L} y={H - 4} fontSize={7.5} fill="var(--text-3)">{utc(t0)}</text>
          <text x={L + pw} y={H - 4} fontSize={7.5} fill="var(--text-3)" textAnchor="end">{utc(t1)}</text>
        </svg>
      )}
      <div className="solar-dyn-key"><i style={{ background: "#67e8f9" }} />磁层顶 r0（Re） <i style={{ background: "#f8fafc" }} />等离子体层顶 Lpp <i style={{ background: "#fbbf24" }} />当前时刻</div>
      <h4 className="solar-dyn-h">磁层顶压入 GEO 的时段（本窗口）</h4>
      {exposures.length === 0 && <p className="solar-dust-hint">本窗口没有出现（或太阳风缺测）。</p>}
      {exposures.map((e) => (
        <div key={e.start} className="solar-dyn-mission">
          <button className="solar-dyn-link" onClick={() => seek(e.start)}>{utc(e.start)}</button>
          <span>至 {utc(e.end + 3_600_000)} · 最小 {e.minR0.toFixed(1)} Re</span>
          <span />
        </div>
      ))}
      <p className="solar-dust-hint">
        磁层顶按 Shue et al. 1998（太阳风动压与 Bz 驱动），弓激波按 Farris &amp; Russell 1994 日下点比例（马赫数取典型 8）、圆锥曲线外形；
        等离子体层顶按 Carpenter &amp; Anderson 1992（Lpp = 5.6 − 0.46·前 24 小时最大 Kp），外辐射带内缘大致在这里；辐射带为偶极场线示意，
        内带 L≈1.2–2.5、外带 L≈3–7，不是粒子通量模型。磁层顶压入 GEO 时，地球静止轨道卫星会直接暴露在太阳风中。
        太阳风取 OMNI2（已校时到地球弓激波前）与 SWPC 实时值，缺测的小时不插值。拉近地球即可看到三维磁层。
      </p>
    </div>
  );
}
