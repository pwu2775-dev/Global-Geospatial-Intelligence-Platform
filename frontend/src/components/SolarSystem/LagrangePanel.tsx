/**
 * 拉格朗日点专题面板：系统切换、读数表（μ、各点距离、希尔半径、Routh 稳定性、特洛伊天体）、零速度曲线、
 * 日地系统 L1/L2 航天器的实际偏离与 L1 太阳风预警提前量。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { contourSegments } from "./dynamicsMath";
import {
  ROUTH_MU, SYSTEMS, collinearPoints, jacobi, jacobiGrid, lagrangePoints, massRatio, placePoints, systemStats, type Vec3,
} from "./lagrangeMath";
import { ui, useFontsVersion } from "../../utils/fonts";
import { formatNumber } from "../../i18n/format";
import { fill, textOf, useCatalog } from "../../i18n/catalog";
import { P6C_SOLAR_UI } from "../../i18n/catalogs/p6cSolarUi";
import { SOLAR_TOOLS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { currentLanguage } from "../../i18n/store";

const AU_KM = 149_597_870.7;
/** 场景里驻留在日地 L1 / L2 的航天器（Horizons 编号）。
 *  name 是 Horizons 拉丁名（各语言通用）；有通行译名的条目另给 nameId，
 *  渲染期按语言取词（目录在 P6C_SOLAR_UI）。 */
export const L_POINT_CRAFT: { id: number; name: string; nameId?: string; point: 0 | 1 }[] = [
  { id: -21, name: "SOHO", point: 0 }, { id: -78, name: "DSCOVR", point: 0 }, { id: -8, name: "Wind", point: 0 },
  { id: -92, name: "ACE", point: 0 }, { id: -43, name: "IMAP", point: 0 }, { id: -170, name: "JWST", nameId: "craftWebb", point: 1 }, { id: -680, name: "Euclid", nameId: "craftEuclid", point: 1 },
];
const LEVEL_COLORS = ["#f87171", "#fb923c", "#facc15", "#4ade80"];

const km = (v: number) => (v >= 1e7 ? `${(v / AU_KM).toFixed(3)} AU` : v >= 1e6 ? fill(textOf(currentLanguage(), SOLAR_TOOLS_TEXT.millionKm, "solarSystemWorkspace", "millionKm"), { v: (v / 1e6).toFixed(3) }) : `${formatNumber(Math.round(v), currentLanguage())} km`);
const sci = (v: number) => { const e = Math.floor(Math.log10(v)); return `${(v / 10 ** e).toFixed(3)}×10${e < 0 ? "⁻" : ""}${String(Math.abs(e)).split("").map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+d]).join("")}`; };

function ZeroVelocityChart({ mu, near }: { mu: number; near: boolean }) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const ref = useRef<HTMLCanvasElement>(null);
  const fontsVersion = useFontsVersion();
  const W = 260;
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = W * dpr;
    const ctx = cv.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#05070d"; ctx.fillRect(0, 0, W, W);
    const h = Math.cbrt(mu / 3);
    const cx = near ? 1 - mu : 0, half = near ? 4 * h : 1.6, n = 181;
    const pts = lagrangePoints(mu);
    const levels = pts.slice(0, 4).map(([x, y]) => jacobi(mu, x, y));
    const grid = jacobiGrid(mu, cx, 0, half, n, levels[0] + 1);
    const px = (i: number) => (i / (n - 1)) * W, py = (j: number) => W - (j / (n - 1)) * W;
    // 禁行区（C(x,y) 小于 C(L1)）淡色铺底，表示 L1 能级下的粒子去不了的地方
    ctx.fillStyle = "rgba(148,163,184,0.10)";
    const cell = W / (n - 1);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (grid[i][j] < levels[0]) ctx.fillRect(px(i) - cell / 2, py(j) - cell / 2, cell, cell);
    levels.forEach((lv, k) => {
      ctx.strokeStyle = LEVEL_COLORS[k]; ctx.lineWidth = 1.2; ctx.beginPath();
      for (const [i0, j0, i1, j1] of contourSegments(grid, lv)) { ctx.moveTo(px(i0), py(j0)); ctx.lineTo(px(i1), py(j1)); }
      ctx.stroke();
    });
    const toPx = (x: number, y: number): [number, number] => [((x - cx + half) / (2 * half)) * W, W - ((y + half) / (2 * half)) * W];
    const dot = (x: number, y: number, r: number, c: string) => { const [a, b] = toPx(x, y); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill(); };
    dot(-mu, 0, 4, "#fbbf24"); dot(1 - mu, 0, 3, "#60a5fa");
    ctx.font = ui("10px");
    pts.forEach(([x, y], i) => {
      const [a, b] = toPx(x, y); if (a < -5 || a > W + 5 || b < -5 || b > W + 5) return;
      ctx.fillStyle = "#f8fafc"; ctx.fillRect(a - 2, b - 2, 4, 4); ctx.fillText(`L${i + 1}`, a + 4, b - 4);
    });
  }, [mu, near, fontsVersion]);
  return <canvas ref={ref} style={{ width: W, height: W, display: "block", margin: "4px auto", borderRadius: 4 }} aria-label={t("zeroVelocityAria")} />;
}

export function LagrangePanel({ system, onSystem, positionAu, windSpeed, onSelectCraft, onClose }: {
  system: string; onSystem: (key: string) => void;
  positionAu: (id: number) => Vec3 | undefined; windSpeed: number | null;
  onSelectCraft: (id: number) => void; onClose: () => void;
}) {
  const t = useCatalog(P6C_SOLAR_UI, "p6cSolarUi");
  const sys = SYSTEMS.find((s) => s.key === system) ?? SYSTEMS[2];
  const [near, setNear] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 2000); return () => clearInterval(t); }, []);
  const p = positionAu(sys.primaryId), q = positionAu(sys.secondaryId);
  const rKm = p && q ? Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * AU_KM : null;
  const mu = massRatio(sys.gm1, sys.gm2);
  const st = rKm ? systemStats(sys.gm1, sys.gm2, rKm) : null;

  const craft = useMemo(() => {
    if (sys.key !== "sun-earth" || !p || !q) return [];
    const L = placePoints(p, q, mu);
    return L_POINT_CRAFT.map((c) => {
      const pos = positionAu(c.id);
      if (!pos) return { ...c, dev: null, fromEarth: null };
      const d = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * AU_KM;
      return { ...c, dev: d(pos, L[c.point]), fromEarth: d(pos, q) };
    });
  }, [sys.key, tick]);   // eslint-disable-line react-hooks/exhaustive-deps

  const lead = st && windSpeed ? (st.l1 / windSpeed) / 60 : null;
  const [x1] = collinearPoints(mu);
  return (
    <aside className="solar-popover solar-dust-panel solar-lagrange-panel" aria-label={t("panelAria")}>
      <header><strong>{t("lagrangeTitle")}</strong><button onClick={onClose} aria-label={t("closeAria")}>✕</button></header>
      <div className="solar-dust-seg" role="radiogroup" aria-label={t("systemsAria")} style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
        {SYSTEMS.map((s) => (
          <button key={s.key} role="radio" aria-checked={s.key === sys.key} className={s.key === sys.key ? "is-on" : ""} onClick={() => onSystem(s.key)}>{s.label}</button>
        ))}
      </div>
      <dl className="solar-dust-readout">
        <div><dt>{t("massParam")}</dt><dd>{sci(mu)}<small>m₂/(m₁+m₂)</small></dd></div>
        <div><dt>{t("bodyDistance")}</dt><dd>{rKm ? km(rKm) : "—"}<small>{t("instant")}</small></dd></div>
        <div><dt>{t("hillRadius")}</dt><dd>{st ? km(st.hill) : "—"}<small>r·(μ/3)^⅓</small></dd></div>
        <div><dt>{t("l12ToSecondary")}</dt><dd>{st ? `${km(st.l1)} / ${km(st.l2)}` : "—"}</dd></div>
        <div><dt>{t("l3ToPrimary")}</dt><dd>{st ? km(st.l3) : "—"}<small>{t("otherSidePrimary")}</small></dd></div>
        <div><dt>{t("l45Stability")}</dt><dd>{mu < ROUTH_MU ? t("linearlyStable") : t("unstable")}<small>Routh：μ &lt; {ROUTH_MU.toFixed(5)}</small></dd></div>
        <div><dt>{t("knownTrojans")}</dt><dd style={{ fontSize: 11 }}>{sys.trojans}</dd></div>
      </dl>
      <h4 className="solar-dyn-h">{t("zeroVelocityHeading")}</h4>
      <div className="solar-dust-seg" role="radiogroup" aria-label={t("zeroVelocityRangeAria")} style={{ gridTemplateColumns: "1fr 1fr" }}>
        <button role="radio" aria-checked={near} className={near ? "is-on" : ""} onClick={() => setNear(true)}>{t("nearSecondary")}</button>
        <button role="radio" aria-checked={!near} className={!near ? "is-on" : ""} onClick={() => setNear(false)}>{t("globalView")}</button>
      </div>
      <ZeroVelocityChart mu={mu} near={near} />
      <p className="solar-dust-hint">
        {["C(L1)", "C(L2)", "C(L3)", "C(L4)"].map((t, i) => <span key={t} style={{ color: LEVEL_COLORS[i], marginRight: 8 }}>{t}</span>)}
        {t("forbiddenHint", { system: sys.label, x: x1.toFixed(5) })}
      </p>
      {sys.key === "sun-earth" && (
        <>
          <h4 className="solar-dyn-h">{t("craftHeading")}</h4>
          {craft.map((c) => (
            <div key={c.id} className="solar-dyn-mission">
              <button className="solar-dyn-link" onClick={() => onSelectCraft(c.id)} disabled={c.dev == null}>{c.nameId ? t(c.nameId) : c.name}</button>
              <span>{t("craftDistance", { point: c.point + 1, distance: c.fromEarth ? km(c.fromEarth) : "—" })}</span>
              <span style={{ fontFamily: "var(--solar-mono)" }}>{c.dev == null ? t("noEphemeris") : t("deviation", { distance: km(c.dev) })}</span>
            </div>
          ))}
          <p className="solar-dust-hint">
            {t("l1Lead", { lead: lead ? t("minutes", { n: lead.toFixed(0) }) : "—", detail: windSpeed ? t("leadMeasured", { n: Math.round(windSpeed) }) : t("leadMissing") })}
            {t("windUpstreamHint")}
            {t("haloHint")}
          </p>
        </>
      )}
      <p className="solar-dust-hint">
        {t("approxHint")}
      </p>
    </aside>
  );
}
