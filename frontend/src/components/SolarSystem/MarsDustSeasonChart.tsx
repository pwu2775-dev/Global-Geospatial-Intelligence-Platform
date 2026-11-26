/**
 * 火星某点的沙尘季节曲线：横轴太阳经度 Ls（0–360°，一个火星年），纵轴近可见光柱光学厚度 τ。
 * 灰带 = 冷–暖两套情景的范围，虚线 = 气候平均；彩线 = 所选火星年的逐日重建值（可靠度低处改画虚线）；竖线 = 模拟时钟当前的 Ls。
 * 沿用项目图表规范：ChartFrame 外框（图表 / 数据表切换、脚注署名）、--ut-* 令牌、Tip 悬停读数、图例可点击隐藏、
 * 可放进 FloatingPanel 由外部容器撑满高度（fill）。配色令牌改接太阳系工作区的主题变量，明暗主题自动跟随。
 */
import { useEffect, useMemo, useState } from "react";
import ChartFrame, { Tip, axisText } from "../Analysis/urbanThermal/charts/ChartFrame";
import { linearScale, niceTicks } from "../../utils/urbanThermal/chartScales";
import { SourceNote, StatusLine, YEAR_COLORS, fmtNum } from "../Climate/charts/common";
import { dustLevel, fetchDustSeries, type DustMeta, type DustSeries, type Scenario } from "./solarMarsDust";
import { SEASONS, isDustSeason, marsSeason } from "./solarMarsTime";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { SOLAR_MARS_DUST_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

export const MARS_CHART_THEME_CSS = `
.solar-dust-chart {
  --ut-surface: color-mix(in srgb, var(--bg-1) 88%, transparent); --ut-tipbg: var(--bg-1);
  --ut-ink: var(--text-1); --ut-ink2: var(--text-2); --ut-muted: var(--text-3);
  --ut-grid: var(--solar-hair, var(--border-2)); --ut-axis: var(--border-2);
  --ut-s1: #4f9bf0; --ut-s2: #e9803a; --ut-s3: #3fbf8f; --ut-s4: #d6b24a;
  --ut-band: rgba(233,161,59,0.18); --ut-dustseason: rgba(233,128,58,0.07);
  font-family: var(--font-body); color-scheme: inherit;
}
.solar-dust-chart svg text { font-family: var(--solar-mono, ui-monospace, var(--font-cn), monospace); }
`;

export interface DustTarget { lat: number; lon: number; label: string }

const M = { l: 40, r: 10, t: 10, b: 28 };
const H_DEFAULT = 230, H_MIN = 150;
/** SVG 之外只剩图例行（实测，可能折行）与横轴说明一行（约 16 px）。fill 模式下 SVG 高度 = 容器实测高度 − 这两项，不再靠估算。 */
const CAPTION_H = 16;
const MAX_YEARS = 4;
const REL_LOW = 0.4;

/** 情景 → 译名键（悬停读数与数据表共用）。 */
const SCENARIO_KEYS: Record<Scenario, string> = { warm: "scenarioWarm", clim: "scenarioClim", cold: "scenarioCold" };

const fmtLonLat = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;

/** 把一条曲线按可靠度拆成「可靠」与「低可靠」两条路径（低可靠处画虚线）。 */
function splitPaths(vals: number[], rel: number[] | null, x: (i: number) => number, y: (v: number) => number): { solid: string; weak: string } {
  let solid = "", weak = "", penS = false, penW = false;
  for (let i = 0; i < vals.length; i++) {
    const low = rel ? rel[i] < REL_LOW : false;
    const p = `${x(i).toFixed(1)},${y(vals[i]).toFixed(1)}`;
    if (low) { weak += `${penW ? "L" : "M"}${p}`; penW = true; penS = false; if (i > 0 && !penW) weak += ""; }
    else { solid += `${penS ? "L" : "M"}${p}`; penS = true; penW = false; }
    // 交界处补一小段，避免出现断口
    if (i > 0 && (rel ? (rel[i] < REL_LOW) !== (rel[i - 1] < REL_LOW) : false)) {
      const q = `${x(i - 1).toFixed(1)},${y(vals[i - 1]).toFixed(1)}`;
      if (low) weak = weak.replace(/M[^ML]*$/, `M${q}L${p}`); else solid = solid.replace(/M[^ML]*$/, `M${q}L${p}`);
    }
  }
  return { solid, weak };
}

export default function MarsDustSeasonChart({ target, meta, currentMy, currentLs, fill = false }: {
  target: DustTarget; meta: DustMeta | null; currentMy: number | null; currentLs: number | null; fill?: boolean;
}) {
  const tx = useCatalog(SOLAR_MARS_DUST_TEXT, "solarSystemWorkspace");
  const { language } = useI18n();
  const [years, setYears] = useState<number[]>(() => (currentMy ? [currentMy] : []));
  const [data, setData] = useState<DustSeries | null>(null);
  const [byYear, setByYear] = useState<Record<string, { tau: number[]; rel: number[] }>>({});
  const [hidden, setHidden] = useState<number[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState<string | null>(null);
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  const [legendEl, setLegendEl] = useState<HTMLDivElement | null>(null);
  const [legendH, setLegendH] = useState(26);
  useEffect(() => {
    if (!legendEl) return;
    const measure = () => setLegendH(Math.ceil(legendEl.getBoundingClientRect().height) + 4);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(legendEl);
    return () => ro.disconnect();
  }, [legendEl]);
  const tKey = `${target.lat.toFixed(3)},${target.lon.toFixed(3)}`;

  // 换地点 → 清空已取的年份曲线
  useEffect(() => { setByYear({}); setData(null); setHidden([]); }, [tKey]);

  // 缺哪个火星年就向后端要哪个；首次取某一年后端要下载约 57 MB，所以按需、一次最多 4 个
  useEffect(() => {
    const missing = years.filter(y => !byYear[String(y)]);
    if (data && missing.length === 0) { setStatus("ready"); return; }
    const c = new AbortController();
    setStatus("loading"); setErr(null);
    fetchDustSeries(target.lat, target.lon, missing, c.signal)
      .then(s => { setData(s); setByYear(prev => ({ ...prev, ...s.years })); setStatus("ready"); })
      .catch(e => { if (c.signal.aborted) return; const r = e as { response?: { data?: { detail?: string } }; message?: string }; setErr(r?.response?.data?.detail ?? r?.message ?? tx("errFallback")); setStatus("error"); });
    return () => c.abort();
    // byYear 变化来自本效应自己，只在 years / 地点变化时触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [years.join(","), tKey]);

  const ls = data?.ls ?? meta?.ls ?? [];
  const addable = useMemo(() => {
    if (!meta) return [] as number[];
    const out: number[] = [];
    for (let y = meta.my_range[1]; y >= meta.my_range[0]; y--) if (!years.includes(y)) out.push(y);
    return out;
  }, [meta, years]);
  const shown = years.filter(y => byYear[String(y)] && !hidden.includes(y));

  const table = useMemo(() => {
    if (!data) return { head: ["Ls (°)"], rows: [] as Array<Array<string | number>> };
    return {
      head: ["Ls (°)", tx("scenarioCold"), tx("scenarioClim"), tx("scenarioWarm"), ...shown.map(y => `MY${y}`)],
      rows: Array.from({ length: Math.ceil(data.sols / 5) }, (_, k) => {
        const i = k * 5;
        return [fmtNum(data.ls[i], 1), fmtNum(data.scenarios.cold[i], 2), fmtNum(data.scenarios.clim[i], 2), fmtNum(data.scenarios.warm[i], 2), ...shown.map(y => fmtNum(byYear[String(y)].tau[i], 2))];
      }),
    };
  }, [data, shown, byYear, tx]);

  return (
    <div className="solar-dust-chart" style={fill ? { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 } : undefined}>
      <style>{MARS_CHART_THEME_CSS}</style>
      <ChartFrame title={tx("chartTitle", { label: target.label })} fill={fill} table={table}
        subtitle={tx("chartSubtitle", { ll: fmtLonLat(target.lat, target.lon) })}
        footnote={<SourceNote name={meta?.source.name ?? tx("sourceFallbackName")} url={meta?.source.url} fetchedAt={meta?.updated ?? null}
          extra={<>{meta?.source.license ?? tx("licenseFallback")}{tx("licenseSuffix")}{tx("footnoteNote")}</>} />}>
        {(width, availH) => {
          const W = Math.max(260, width);
          const H = fill && availH ? Math.max(H_MIN, availH - legendH - CAPTION_H) : H_DEFAULT;
          if (!data || !ls.length) {
            return status === "error"
              ? <StatusLine kind="error">{err}</StatusLine>
              : <StatusLine kind="loading">{years.some(y => !byYear[String(y)]) && data == null ? tx("loadingFirstYear") : tx("loadingPlain")}</StatusLine>;
          }
          const x = linearScale([0, 360], [M.l, W - M.r]);
          let hi = 0;
          const eat = (a: number[]) => a.forEach(v => { if (v > hi) hi = v; });
          eat(data.scenarios.warm); eat(data.scenarios.cold); eat(data.scenarios.clim);
          shown.forEach(y => eat(byYear[String(y)].tau));
          const { ticks, niceMax } = niceTicks(0, Math.max(1, hi * 1.05), 5);
          const y = linearScale([0, niceMax], [H - M.b, M.t]);
          const px = (i: number) => x(ls[i]);
          const path = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
          const band = data.scenarios.warm.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${y(v).toFixed(1)}`).join("")
            + data.scenarios.cold.map((_, k) => { const i = data.sols - 1 - k; return `L${px(i).toFixed(1)},${y(data.scenarios.cold[i]).toFixed(1)}`; }).join("") + "Z";
          const onMove = (e: React.MouseEvent<SVGRectElement>) => {
            const r = e.currentTarget.getBoundingClientRect();
            const lsAt = x.invert(M.l + ((e.clientX - r.left) / (r.width || 1)) * (W - M.l - M.r));
            let lo = 0, hiI = ls.length - 1;
            while (hiI - lo > 1) { const mid = (lo + hiI) >> 1; if (ls[mid] <= lsAt) lo = mid; else hiI = mid; }
            setHover({ i: Math.abs(ls[lo] - lsAt) <= Math.abs(ls[hiI] - lsAt) ? lo : hiI, y: e.clientY - r.top + M.t });
          };
          const colorOf = (yr: number) => YEAR_COLORS[years.indexOf(yr) % YEAR_COLORS.length];
          return (
            <div style={{ position: "relative" }}>
              <div ref={setLegendEl} style={{ display: "flex", flexWrap: "wrap", gap: "3px 10px", margin: "0 0 4px", alignItems: "center" }}>
                {years.map(yr => {
                  const off = hidden.includes(yr);
                  return (
                    <span key={yr} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <button type="button" aria-pressed={!off} aria-label={tx("legendToggle", { action: off ? tx("showAction") : tx("hideAction"), year: yr })}
                        onClick={() => setHidden(off ? hidden.filter(v => v !== yr) : [...hidden, yr])}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, cursor: "pointer", padding: "1px 4px", background: "transparent", border: "1px solid var(--ut-grid)", borderRadius: 2,
                          color: off ? "var(--ut-muted)" : "var(--ut-ink)", textDecoration: off ? "line-through" : "none" }}>
                        <svg aria-hidden width="16" height="6"><line x1="0" y1="3" x2="16" y2="3" stroke={colorOf(yr)} strokeWidth="2.2" opacity={off ? 0.3 : 1} /></svg>
                        MY{yr}{yr === currentMy ? tx("currentMark") : ""}
                      </button>
                      <button type="button" aria-label={tx("legendRemove", { year: yr })} onClick={() => setYears(years.filter(v => v !== yr))}
                        style={{ border: 0, background: "transparent", color: "var(--ut-muted)", cursor: "pointer", fontSize: 12, padding: 0 }}>×</button>
                    </span>
                  );
                })}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, color: "var(--ut-ink2)" }}>
                  <svg aria-hidden width="16" height="8"><rect width="16" height="8" fill="var(--ut-band)" /><line x1="0" y1="4" x2="16" y2="4" stroke="var(--ut-muted)" strokeWidth="1.4" strokeDasharray="4 2" /></svg>
                  {tx("legendBand")}
                </span>
                {years.length < MAX_YEARS && addable.length > 0 && (
                  <select aria-label={tx("yearAddAria")} value="" onChange={e => e.target.value && setYears([...years, Number(e.target.value)])}
                    style={{ fontSize: 10.5, background: "var(--ut-surface)", color: "var(--ut-ink2)", border: "1px solid var(--ut-grid)", maxWidth: 110 }}>
                    <option value="">{tx("yearAddPh")}</option>
                    {addable.map(yr => <option key={yr} value={yr}>MY{yr}</option>)}
                  </select>
                )}
                {status === "loading" && <span style={{ fontSize: 10.5, color: "var(--ut-muted)" }}>{tx("yearLoading")}</span>}
                {status === "error" && <span role="alert" style={{ fontSize: 10.5, color: "var(--danger, #e66767)" }}>{err}</span>}
              </div>
              <svg width={W} height={H} role="img" aria-label={tx("chartAria", { label: target.label })} style={{ display: "block", userSelect: "none" }}>
                <rect x={x(180)} y={M.t} width={x(360) - x(180)} height={H - M.t - M.b} fill="var(--ut-dustseason)" />
                <text x={x(180) + 4} y={M.t + 10} style={axisText}>{tx("dustSeasonBand")}</text>
                {ticks.map(t => (
                  <g key={t}>
                    <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="var(--ut-grid)" />
                    <text x={M.l - 5} y={y(t) + 3} textAnchor="end" style={axisText}>{fmtNum(t, t % 1 ? 1 : 0)}</text>
                  </g>
                ))}
                <text x={4} y={M.t + 2} style={axisText}>τ</text>
                <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--ut-axis)" />
                {SEASONS.map(s => (
                  <g key={s.ls}>
                    <line x1={x(s.ls)} x2={x(s.ls)} y1={H - M.b} y2={H - M.b + 3} stroke="var(--ut-axis)" />
                    <text x={x(s.ls)} y={H - 14} textAnchor={s.ls === 0 ? "start" : "middle"} style={axisText}>{s.ls}°</text>
                    <text x={x(s.ls)} y={H - 3} textAnchor={s.ls === 0 ? "start" : "middle"} style={{ ...axisText, fontSize: 9 }}>{tx(s.axisKey)}</text>
                  </g>
                ))}
                <path d={band} fill="var(--ut-band)" stroke="none" />
                <path d={path(data.scenarios.clim)} fill="none" stroke="var(--ut-muted)" strokeWidth="1.3" strokeDasharray="5 3" />
                {shown.map(yr => {
                  const d = byYear[String(yr)], sp = splitPaths(d.tau, d.rel, px, y);
                  return (
                    <g key={yr} fill="none" stroke={colorOf(yr)} strokeLinejoin="round">
                      <path d={sp.solid} strokeWidth="1.8" />
                      {sp.weak && <path d={sp.weak} strokeWidth="1.4" strokeDasharray="2 3" opacity="0.7" />}
                    </g>
                  );
                })}
                {currentLs != null && (
                  <g pointerEvents="none">
                    <line x1={x(currentLs)} x2={x(currentLs)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" strokeDasharray="2 2" />
                    <text x={x(currentLs) + (currentLs > 300 ? -4 : 4)} y={M.t + 22} textAnchor={currentLs > 300 ? "end" : "start"} style={{ ...axisText, fill: "var(--ut-ink2)" }}>{tx("currentLs", { v: currentLs.toFixed(0) })}</text>
                  </g>
                )}
                {hover && (
                  <g pointerEvents="none">
                    <line x1={px(hover.i)} x2={px(hover.i)} y1={M.t} y2={H - M.b} stroke="var(--ut-ink2)" />
                    {shown.map(yr => <circle key={yr} cx={px(hover.i)} cy={y(byYear[String(yr)].tau[hover.i])} r="3.5" fill={colorOf(yr)} stroke="var(--ut-surface)" strokeWidth="1.5" />)}
                  </g>
                )}
                <rect data-testid="dust-hit" x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} fill="transparent" style={{ cursor: "crosshair" }}
                  onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
              </svg>
              <div style={{ fontSize: 9.5, color: "var(--ut-muted)", textAlign: "right" }}>{tx("axisNote", { p: REL_LOW * 100 })}</div>
              {hover && (
                <Tip x={px(hover.i)} y={hover.y} width={W}>
                  <div style={{ fontWeight: 700 }}>Ls {ls[hover.i].toFixed(1)}° · {marsSeason(ls[hover.i], language)}{isDustSeason(ls[hover.i]) ? tx("dustSeasonTag") : ""}</div>
                  {(["warm", "clim", "cold"] as const).map(k => (
                    <div key={k} style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                      <span style={{ color: "var(--ut-muted)" }}>{tx(SCENARIO_KEYS[k])}</span><span>{fmtNum(data.scenarios[k][hover.i], 2)}</span>
                    </div>
                  ))}
                  {shown.map(yr => {
                    const d = byYear[String(yr)], v = d.tau[hover.i];
                    return (
                      <div key={yr} style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                        <span style={{ color: colorOf(yr) }}>MY{yr}</span>
                        <span>{fmtNum(v, 2)} · {dustLevel(v, language)}{d.rel[hover.i] < REL_LOW ? tx("lowReliability") : ""}</span>
                      </div>
                    );
                  })}
                </Tip>
              )}
            </div>
          );
        }}
      </ChartFrame>
    </div>
  );
}
