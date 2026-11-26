/**
 * 雨滴流向分析浮窗：演算期间显示进度；完成后给出概览、高程剖面（悬停联动地图上的点）、
 * 流经水体（河流/湖库，含公里区间与汇流顺序）、经过区域、坡度分级与海拔带占比，并如实写出数据局限。
 * 浮窗用 createPortal 挂到 body（FloatingPanel），可拖动缩放；关闭后可从图层面板重新打开。
 *
 * 多语言：标题、卡片、表头、空态/错误、剖面提示与说明段落全部走 RAIN_PATH_TEXT 三语目录；
 * 取词发生在渲染期（useCatalog / useI18n），模块顶层零翻译调用。
 *  - utils/rainAnalysis 产出的中文标签（坡度分级、海拔带、水体类型）经 *_KEY 映射到目录键，
 *    映射不到时原样显示，避免上游改动把界面变空；
 *  - 数值一律走 Intl（formatDecimal / formatNumber），单位符号保留 km / m / m³/s；
 *  - 后端原始文案（stop_text / caveat / notes / attribution / 水文 caveat）保持数据原样。
 */

import { useMemo, useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { useRainPathStore } from "../../store/rainPathStore";
import { adminKm, analyzeRain, flowChain, mergeWaters, type RainAnalysis } from "../../utils/rainAnalysis";
import { usePlotStore } from "../../store/plotStore";
import { useMapStore } from "../../store/mapStore";
import RainProgress from "./RainProgress";
import { useCatalog } from "../../i18n/catalog";
import { formatDecimal, formatNumber, useI18n, type Language } from "../../i18n";
import {
  BAND_LABEL_KEY, RAIN_PATH_TEXT, SLOPE_LABEL_KEY, WATER_KIND_KEY,
} from "../../i18n/catalogs/rainPathAnalysisUi";

const geom = makePanelGeom(560, 760, 56);
const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", color: "var(--text-1)" };
/** 日文界面：等宽栈里只有拉丁字形，把日文字体排在 CJK 位，避免汉字落到简体字形。 */
const monoJa: React.CSSProperties = {
  fontFamily: "'Cascadia Code','JetBrains Mono','SF Mono','Consolas','DejaVu Sans Mono',"
    + "'Noto Sans JP Variable','Hiragino Sans','Yu Gothic','Meiryo',monospace",
  color: "var(--text-1)",
};
const h: React.CSSProperties = { fontSize: 11, color: "var(--text-1)", fontWeight: 600, margin: "12px 0 5px", borderBottom: "1px solid var(--border-2)", paddingBottom: 3 };
const muted: React.CSSProperties = { fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 };

/** 含汉字的等宽读数用日文字体栈（ja），纯数字沿用全局等宽。 */
const monoOf = (lang: Language): React.CSSProperties => (lang === "ja" ? monoJa : mono);

/** 与 useCatalog 返回值同签名；只在渲染期 / 事件里调用。 */
type PanelText = (id: string, values?: Record<string, string | number>) => string;

/** 水体类型取词：上游 kind 未收录时回退「水系」，不返回空串。 */
const waterKindText = (t: PanelText, kind: string): string =>
  t(WATER_KIND_KEY[kind] ?? "waterKindWaterSystem");

/** 坡度分级取词：上游 label 未收录时原样显示。 */
const slopeLabelText = (t: PanelText, label: string): string => {
  const key = SLOPE_LABEL_KEY[label];
  return key ? t(key) : label;
};

/** 海拔带取词：上游 label 未收录时原样显示。 */
const bandLabelText = (t: PanelText, label: string): string => {
  const key = BAND_LABEL_KEY[label];
  return key ? t(key) : label;
};

function Card({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div style={{ border: "1px solid var(--border)", padding: "6px 8px", background: "var(--surface)" }}>
      <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{k}</div>
      <div style={{ ...mono, fontSize: 15 }}>{v}</div>
      {sub && <div style={{ fontSize: 9, color: "var(--text-3)" }}>{sub}</div>}
    </div>
  );
}

function Bar({ label, share, km, color, lang }: { label: string; share: number; km: number; color: string; lang: Language }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "190px 1fr 92px", gap: 8, alignItems: "center", fontSize: 10, color: "var(--text-2)", marginBottom: 3 }}>
      <span>{label}</span>
      <div style={{ height: 8, background: "var(--surface)", border: "1px solid var(--border)" }}>
        <div style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, height: "100%", background: color }} />
      </div>
      <span style={{ ...mono, textAlign: "right" }}>
        {formatDecimal(share * 100, lang, 0)}% · {formatDecimal(km, lang, 1)} km
      </span>
    </div>
  );
}

function Profile({ a, onHover, height }: { a: RainAnalysis; onHover: (i: number | null) => void; height: number }) {
  const t = useCatalog(RAIN_PATH_TEXT, "rainPath");
  const { language } = useI18n();
  const W = 520, H = height, L = 40, R = 8, T = 8, B = 20;
  const [hi, setHi] = useState<number | null>(null);
  const { km, elev } = a.profile;
  const maxE = Math.max(...elev, 1), minE = Math.min(...elev, 0);
  const x = (v: number) => L + (v / (km[km.length - 1] || 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - minE) / (maxE - minE || 1)) * (H - T - B);
  const d = km.map((k, i) => `${i ? "L" : "M"}${x(k).toFixed(1)},${y(elev[i]).toFixed(1)}`).join("");
  const move = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const target = ((px - L) / (W - L - R)) * (km[km.length - 1] || 1);
    let best = 0;
    for (let i = 1; i < km.length; i++) if (Math.abs(km[i] - target) < Math.abs(km[best] - target)) best = i;
    setHi(best); onHover(best);
  };
  const ticks = [0, 0.5, 1].map((f) => minE + (maxE - minE) * f);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} onMouseMove={move}
        onMouseLeave={() => { setHi(null); onHover(null); }} role="img" aria-label={t("profileAria")}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="var(--border-2)" strokeDasharray="2 3" />
            <text x={L - 4} y={y(tick) + 3} textAnchor="end" fontSize="9" fill="var(--text-3)">
              {formatNumber(Math.round(tick), language)} m
            </text>
          </g>
        ))}
        <path d={`${d}L${x(km[km.length - 1])},${y(minE)}L${x(0)},${y(minE)}Z`} fill="rgba(74,179,255,.16)" />
        <path d={d} fill="none" stroke="var(--info)" strokeWidth="1.6" />
        <text x={L} y={H - 5} fontSize="9" fill="var(--text-3)">0 km</text>
        <text x={W - R} y={H - 5} textAnchor="end" fontSize="9" fill="var(--text-3)">
          {formatDecimal(a.totalKm, language, 1)} km
        </text>
        {hi != null && (
          <g>
            <line x1={x(km[hi])} x2={x(km[hi])} y1={T} y2={H - B} stroke="#fff" strokeOpacity=".5" />
            <circle cx={x(km[hi])} cy={y(elev[hi])} r="3.5" fill="#fff" stroke="#0b5fa8" strokeWidth="1.5" />
          </g>
        )}
      </svg>
      <div style={{ ...muted, minHeight: 16 }}>
        {hi != null
          ? t("profileHover", {
              km: `${formatDecimal(km[hi], language, 1)} km`,
              elev: `${formatNumber(Math.round(elev[hi]), language)} m`,
            })
          : t("profileHint")}
      </div>
    </div>
  );
}

export default function RainPathAnalysis() {
  const { panelOpen, result, context, progress, error, loading } = useRainPathStore();
  const setOpen = useRainPathStore((s) => s.setPanelOpen);
  const flyTo = useMapStore((s) => s.flyTo);
  const hover = useRainPathStore((s) => s.hover);
  const setHover = useRainPathStore((s) => s.setHover);
  // 文案与数字格式都在渲染期取：语言切换后本组件重渲染即换词。
  const t = useCatalog(RAIN_PATH_TEXT, "rainPath");
  const { language } = useI18n();
  const monoStyle = monoOf(language);

  const kmText = (v: number) => `${formatDecimal(v, language, 1)} km`;
  const mText = (v: number) => `${formatNumber(Math.round(v), language)} m`;
  const pctText = (v: number) => `${formatDecimal(v, language, 1)}%`;
  const flowText = (v: number) => `${formatNumber(v, language)} m³/s`;

  const a = useMemo(() => (result ? analyzeRain(result.coords, language) : null), [result, language]);
  const waters = useMemo(() => mergeWaters([...(context?.rivers ?? []), ...(context?.waters ?? [])]), [context]);
  const admin = useMemo(() => (result && a && context ? adminKm(context.admin, result.coords, a.cumKm) : []), [result, a, context]);
  if (!panelOpen) return null;

  const hp = hover != null && result ? result.coords[hover] : null;
  const chain = flowChain(waters.filter((w) => w.kind !== "lake" && w.kind !== "pond" && w.kind !== "reservoir"));
  const last = waters[waters.length - 1];

  return (
    <FloatingPanel title={t("panelTitle")} ariaLabel={t("panelAria")} geom={geom} onClose={() => setOpen(false)} minW={420} minH={360}
      meta={result ? (
        <div>{t("metaLine", {
          coord: `${formatDecimal(result.start.lat, language, 4)}°, ${formatDecimal(result.start.lon, language, 4)}°`,
          source: result.dem.source,
          zoom: formatNumber(result.dem.zoom, language),
        })}</div>
      ) : undefined}>
      {() => (
        <div style={{ paddingBottom: 8 }}>
          {progress && progress.stage !== "done" && <div style={{ marginBottom: 8 }}><RainProgress p={progress} /></div>}
          {error && <div style={{ color: "var(--critical)", fontSize: 11 }}>{error}</div>}
          {!result && loading && !error && <div style={muted}>{t("emptyHint")}</div>}

          {result && a && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
                <Card k={t("cardRun")} v={kmText(a.totalKm)} sub={t("cardRunSub", { v: kmText(a.straightKm) })} />
                <Card k={t("cardDrop")} v={mText(a.dropM)} sub={`${mText(a.startElev)} → ${mText(a.endElev)}`} />
                <Card k={t("cardAvgSlope")} v={pctText(a.avgSlopePct)} sub={a.maxSlope
                  ? t("cardSlopeSub", {
                      pct: formatDecimal(a.maxSlope.pct, language, 0),
                      km: formatDecimal(a.maxSlope.atKm, language, 1),
                    })
                  : undefined} />
                <Card k={t("cardSinuosity")} v={formatDecimal(a.sinuosity, language, 2)} sub={a.sinuosity < 1.15
                  ? t("sinuosityStraight")
                  : a.sinuosity < 1.5 ? t("sinuosityModerate") : t("sinuosityHigh")} />
              </div>
              {result.river_km != null && result.river_km > 0 && (
                <div style={{ ...muted, marginTop: 4 }}>
                  {t("sourceRiverLead", { km: kmText(result.river_km) })}
                  {(result.dem_km ?? 0) > 0.05 && <> {t("sourceDem", { km: kmText(result.dem_km ?? 0) })}</>}
                </div>
              )}
              <div style={{ ...muted, marginTop: 4 }}>
                {t("stopLine", { text: result.stop_text })}
                {result.pits_crossed > 0 ? t("pitsNote", { n: formatNumber(result.pits_crossed, language) }) : ""}
              </div>

              <div style={h}>{t("profileTitle")}</div>
              <Profile a={a} height={150} onHover={setHover} />
              {hp && (
                <div style={{ ...muted }}>
                  <button style={{ border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 10, padding: "1px 6px", cursor: "pointer" }}
                    onClick={() => flyTo(hp[1], hp[0], 13)}>{t("flyHere")}</button>
                </div>
              )}

              <div style={h}>{t("watersTitle")}</div>
              {!context && <div style={muted}>{t("watersLoading")}</div>}
              {context && waters.length === 0 && <div style={muted}>{t("watersEmpty")}</div>}
              {waters.length > 0 && (
                <>
                  <table style={{ width: "100%", fontSize: 10.5, color: "var(--text-2)", borderCollapse: "collapse" }}>
                    <thead><tr style={{ color: "var(--text-3)", textAlign: "left" }}>
                      <th>{t("thName")}</th><th>{t("thType")}</th><th>{t("thRange")}</th>
                      <th style={{ textAlign: "right" }}>{t("thLength")}</th>
                    </tr></thead>
                    <tbody>
                      {waters.map((w) => (
                        <tr key={w.name} style={{ borderTop: "1px solid var(--border-2)" }}>
                          <td style={{ color: "var(--text-1)" }}>{w.name}</td><td>{waterKindText(t, w.kind)}</td>
                          <td style={monoStyle}>{formatDecimal(w.from_km, language, 1)}–{formatDecimal(w.to_km, language, 1)} km</td>
                          <td style={{ ...monoStyle, textAlign: "right" }}>{formatDecimal(Math.max(0, w.to_km - w.from_km), language, 1)} km</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {chain && (
                    <div style={{ ...muted, marginTop: 4 }}>
                      {t("chainLine", { chain })}{result.stop === "sea" ? t("chainToSea") : ""}
                    </div>
                  )}
                  {last && result.stop === "sea" && (
                    <div style={muted}>{t("lastWater", { name: last.name, kind: waterKindText(t, last.kind) })}</div>
                  )}
                </>
              )}

              <div style={h}>{t("hydroTitle")}</div>
              {!context && <div style={muted}>{t("hydroLoading")}</div>}
              {context && !context.hydrology && <div style={muted}>{t("hydroEmpty")}</div>}
              {context?.hydrology && (
                <>
                  {context.hydrology.discharge.length > 0 ? (
                    <table style={{ width: "100%", fontSize: 10.5, color: "var(--text-2)", borderCollapse: "collapse" }}>
                      <thead><tr style={{ color: "var(--text-3)", textAlign: "left" }}>
                        <th>{t("thPosition")}</th>
                        <th style={{ textAlign: "right" }}>{t("thCurrentFlow")}</th>
                        <th style={{ textAlign: "right" }}>{t("thPastMean")}</th>
                        <th style={{ textAlign: "right" }}>{t("thForecastPeak")}</th>
                      </tr></thead>
                      <tbody>
                        {context.hydrology.discharge.map((d) => (
                          <tr key={d.km} style={{ borderTop: "1px solid var(--border-2)" }}>
                            <td style={monoStyle}>{t("atKm", { v: formatDecimal(d.km, language, 1) })}</td>
                            <td style={{ ...monoStyle, textAlign: "right" }}>{flowText(d.current)}</td>
                            <td style={{ ...monoStyle, textAlign: "right" }}>{flowText(d.past_mean)}</td>
                            <td style={{ ...monoStyle, textAlign: "right" }}>{d.forecast_max != null ? flowText(d.forecast_max) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : <div style={muted}>{t("dischargeEmpty")}</div>}
                  {context.hydrology.sst && (
                    <div style={{ ...muted, marginTop: 4 }}>
                      {t("sstLabel")}
                      <span style={monoStyle}>
                        {formatNumber(context.hydrology.sst.value, language)} {context.hydrology.sst.unit}
                      </span>
                    </div>
                  )}
                  <div style={{ ...muted, marginTop: 3 }}>{t("riverTempNote")}{context.hydrology.caveat}</div>
                  {context.hydrology.notes.map((n) => <div key={n} style={{ ...muted, color: "var(--amber)" }}>{n}</div>)}
                </>
              )}

              <div style={h}>{t("adminTitle")}</div>
              {!context && <div style={muted}>{t("adminLoading")}</div>}
              {context && admin.length === 0 && <div style={muted}>{t("adminEmpty")}</div>}
              {admin.map((r) => (
                <div key={r.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-2)" }}>
                  <span style={{ color: "var(--text-1)" }}>{r.name}</span>
                  <span style={monoStyle}>{t("adminAt", { v: formatDecimal(r.km, language, 1) })}</span>
                </div>
              ))}

              <div style={h}>{t("terrainTitle")}</div>
              <div style={{ ...muted, marginBottom: 3 }}>{t("slopeScale")}</div>
              {a.slopeClasses.map((s) => (
                <Bar key={s.label} lang={language}
                  label={t("slopeBarLabel", { label: slopeLabelText(t, s.label), range: s.range })}
                  share={s.share} km={s.km} color={s.color} />
              ))}
              <div style={{ ...muted, margin: "8px 0 3px" }}>{t("bandScale")}</div>
              {a.bands.map((b) => (
                <Bar key={b.label} lang={language} label={bandLabelText(t, b.label)} share={b.share} km={b.km} color="#7fb8ff" />
              ))}

              <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                <button style={{ border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 10, padding: "2px 8px", cursor: "pointer" }}
                  onClick={() => usePlotStore.getState().addLine(result.coords.map((c) => [c[0], c[1]] as [number, number]), { color: "#4ab3ff", arrow: true })}>
                  {t("savePlot")}
                </button>
              </div>

              <div style={h}>{t("caveatTitle")}</div>
              <div style={muted}>
                {result.caveat}<br />
                {t("caveatTrace")}<br />
                {t("caveatSlope")}<br />
                {context?.attribution ?? t("attributionFallback")}
              </div>
              {[...(result.notes ?? []), ...(context?.notes ?? [])].map((n) => (
                <div key={n} style={{ ...muted, color: "var(--amber)" }}>{n}</div>
              ))}
            </>
          )}
        </div>
      )}
    </FloatingPanel>
  );
}
