/**
 * 雨滴流向分析浮窗：演算期间显示进度；完成后给出概览、高程剖面（悬停联动地图上的点）、
 * 流经水体（河流/湖库，含公里区间与汇流顺序）、经过区域、坡度分级与海拔带占比，并如实写出数据局限。
 * 浮窗用 createPortal 挂到 body（FloatingPanel），可拖动缩放；关闭后可从图层面板重新打开。
 */

import { useMemo, useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { useRainPathStore } from "../../store/rainPathStore";
import { adminKm, analyzeRain, flowChain, kindZh, mergeWaters, type RainAnalysis } from "../../utils/rainAnalysis";
import { usePlotStore } from "../../store/plotStore";
import { useMapStore } from "../../store/mapStore";
import RainProgress from "./RainProgress";

const geom = makePanelGeom(560, 760, 56);
const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", color: "var(--text-1)" };
const h: React.CSSProperties = { fontSize: 11, color: "var(--text-1)", fontWeight: 600, margin: "12px 0 5px", borderBottom: "1px solid var(--border-2)", paddingBottom: 3 };
const muted: React.CSSProperties = { fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 };

function Card({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div style={{ border: "1px solid var(--border)", padding: "6px 8px", background: "var(--surface)" }}>
      <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{k}</div>
      <div style={{ ...mono, fontSize: 15 }}>{v}</div>
      {sub && <div style={{ fontSize: 9, color: "var(--text-3)" }}>{sub}</div>}
    </div>
  );
}

function Bar({ label, share, km, color }: { label: string; share: number; km: number; color: string }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "150px 1fr 90px", gap: 8, alignItems: "center", fontSize: 10, color: "var(--text-2)", marginBottom: 3 }}>
      <span>{label}</span>
      <div style={{ height: 8, background: "var(--surface)", border: "1px solid var(--border)" }}>
        <div style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%`, height: "100%", background: color }} />
      </div>
      <span style={{ ...mono, textAlign: "right" }}>{(share * 100).toFixed(0)}% · {km.toFixed(1)} km</span>
    </div>
  );
}

function Profile({ a, onHover, height }: { a: RainAnalysis; onHover: (i: number | null) => void; height: number }) {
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
  const ticks = [0, 0.5, 1].map((t) => minE + (maxE - minE) * t);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} onMouseMove={move}
        onMouseLeave={() => { setHi(null); onHover(null); }} role="img" aria-label="流路高程剖面">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--border-2)" strokeDasharray="2 3" />
            <text x={L - 4} y={y(t) + 3} textAnchor="end" fontSize="9" fill="var(--text-3)">{Math.round(t)} m</text>
          </g>
        ))}
        <path d={`${d}L${x(km[km.length - 1])},${y(minE)}L${x(0)},${y(minE)}Z`} fill="rgba(74,179,255,.16)" />
        <path d={d} fill="none" stroke="var(--info)" strokeWidth="1.6" />
        <text x={L} y={H - 5} fontSize="9" fill="var(--text-3)">0 km</text>
        <text x={W - R} y={H - 5} textAnchor="end" fontSize="9" fill="var(--text-3)">{a.totalKm.toFixed(1)} km</text>
        {hi != null && (
          <g>
            <line x1={x(km[hi])} x2={x(km[hi])} y1={T} y2={H - B} stroke="#fff" strokeOpacity=".5" />
            <circle cx={x(km[hi])} cy={y(elev[hi])} r="3.5" fill="#fff" stroke="#0b5fa8" strokeWidth="1.5" />
          </g>
        )}
      </svg>
      <div style={{ ...muted, minHeight: 16 }}>
        {hi != null ? <>距落点 <span style={mono}>{km[hi].toFixed(1)} km</span> · 高程 <span style={mono}>{Math.round(elev[hi])} m</span></> : "移动鼠标查看沿程高程（地图上同步显示位置）"}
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

  const a = useMemo(() => (result ? analyzeRain(result.coords) : null), [result]);
  const waters = useMemo(() => mergeWaters([...(context?.rivers ?? []), ...(context?.waters ?? [])]), [context]);
  const admin = useMemo(() => (result && a && context ? adminKm(context.admin, result.coords, a.cumKm) : []), [result, a, context]);
  if (!panelOpen) return null;

  const hp = hover != null && result ? result.coords[hover] : null;
  const chain = flowChain(waters.filter((w) => w.kind !== "lake" && w.kind !== "pond" && w.kind !== "reservoir"));
  const last = waters[waters.length - 1];

  return (
    <FloatingPanel title="雨滴流向分析" ariaLabel="雨滴流向分析浮窗" geom={geom} onClose={() => setOpen(false)} minW={420} minH={360}
      meta={result ? (
        <div>落点 <span style={mono}>{result.start.lat.toFixed(4)}°, {result.start.lon.toFixed(4)}°</span>　DEM：{result.dem.source}（z{result.dem.zoom}）</div>
      ) : undefined}>
      {() => (
        <div style={{ paddingBottom: 8 }}>
          {progress && progress.stage !== "done" && <div style={{ marginBottom: 8 }}><RainProgress p={progress} /></div>}
          {error && <div style={{ color: "var(--critical)", fontSize: 11 }}>{error}</div>}
          {!result && loading && !error && <div style={muted}>结果出来后这里会显示概览、高程剖面、流经水体与地形分析。</div>}

          {result && a && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
                <Card k="流程" v={`${a.totalKm.toFixed(1)} km`} sub={`直线 ${a.straightKm.toFixed(1)} km`} />
                <Card k="落差" v={`${Math.round(a.dropM)} m`} sub={`${Math.round(a.startElev)} → ${Math.round(a.endElev)} m`} />
                <Card k="平均坡度" v={`${a.avgSlopePct.toFixed(1)}%`} sub={a.maxSlope ? `最陡约 ${a.maxSlope.pct.toFixed(0)}%（${a.maxSlope.atKm.toFixed(1)} km 处）` : undefined} />
                <Card k="曲折度" v={a.sinuosity.toFixed(2)} sub={a.sinuosity < 1.15 ? "近直线" : a.sinuosity < 1.5 ? "中等蜿蜒" : "高度蜿蜒"} />
              </div>
              {result.river_km != null && result.river_km > 0 && (
                <div style={{ ...muted, marginTop: 4 }}>
                  路径来源：沿 OSM 河道 <span style={mono}>{result.river_km.toFixed(1)} km</span>（地图实线）
                  {(result.dem_km ?? 0) > 0.05 && <> + DEM 地形下坡 <span style={mono}>{(result.dem_km ?? 0).toFixed(1)} km</span>（地图虚线，可信度较低）</>}
                </div>
              )}
              <div style={{ ...muted, marginTop: 4 }}>终止：{result.stop_text}{result.pits_crossed > 0 ? `；途中穿越 ${result.pits_crossed} 处洼地/平地` : ""}</div>

              <div style={h}>沿程高程剖面</div>
              <Profile a={a} height={150} onHover={setHover} />
              {hp && (
                <div style={{ ...muted }}>
                  <button style={{ border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 10, padding: "1px 6px", cursor: "pointer" }}
                    onClick={() => flyTo(hp[1], hp[0], 13)}>飞到此处</button>
                </div>
              )}

              <div style={h}>流经水体</div>
              {!context && <div style={muted}>正在查询沿途河流与湖库（OSM）…</div>}
              {context && waters.length === 0 && <div style={muted}>未匹配到命名水体（OSM 可能未收录，或流路主要在山坡/城区）。</div>}
              {waters.length > 0 && (
                <>
                  <table style={{ width: "100%", fontSize: 10.5, color: "var(--text-2)", borderCollapse: "collapse" }}>
                    <thead><tr style={{ color: "var(--text-3)", textAlign: "left" }}><th>名称</th><th>类型</th><th>流程区间</th><th style={{ textAlign: "right" }}>长度</th></tr></thead>
                    <tbody>
                      {waters.map((w) => (
                        <tr key={w.name} style={{ borderTop: "1px solid var(--border-2)" }}>
                          <td style={{ color: "var(--text-1)" }}>{w.name}</td><td>{kindZh(w.kind)}</td>
                          <td style={mono}>{w.from_km.toFixed(1)}–{w.to_km.toFixed(1)} km</td>
                          <td style={{ ...mono, textAlign: "right" }}>{Math.max(0, w.to_km - w.from_km).toFixed(1)} km</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {chain && <div style={{ ...muted, marginTop: 4 }}>汇流顺序（按首次出现）：{chain}{result.stop === "sea" ? " → 入海" : ""}</div>}
                  {last && result.stop === "sea" && <div style={muted}>末段水体：{last.name}（{kindZh(last.kind)}）</div>}
                </>
              )}

              <div style={h}>水文特征</div>
              {!context && <div style={muted}>正在查询河流流量与海温…</div>}
              {context && !context.hydrology && <div style={muted}>未取得水文数据。</div>}
              {context?.hydrology && (
                <>
                  {context.hydrology.discharge.length > 0 ? (
                    <table style={{ width: "100%", fontSize: 10.5, color: "var(--text-2)", borderCollapse: "collapse" }}>
                      <thead><tr style={{ color: "var(--text-3)", textAlign: "left" }}><th>位置</th><th style={{ textAlign: "right" }}>当前流量</th><th style={{ textAlign: "right" }}>近 3 天均值</th><th style={{ textAlign: "right" }}>预报峰值</th></tr></thead>
                      <tbody>
                        {context.hydrology.discharge.map((d) => (
                          <tr key={d.km} style={{ borderTop: "1px solid var(--border-2)" }}>
                            <td style={mono}>{d.km.toFixed(1)} km 处</td>
                            <td style={{ ...mono, textAlign: "right" }}>{d.current} m³/s</td>
                            <td style={{ ...mono, textAlign: "right" }}>{d.past_mean} m³/s</td>
                            <td style={{ ...mono, textAlign: "right" }}>{d.forecast_max ?? "—"}{d.forecast_max != null ? " m³/s" : ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : <div style={muted}>该流路附近没有 GloFAS 河网格点（小溪或干旱区常见）。</div>}
                  {context.hydrology.sst && (
                    <div style={{ ...muted, marginTop: 4 }}>入海口海表温度：<span style={mono}>{context.hydrology.sst.value} {context.hydrology.sst.unit}</span></div>
                  )}
                  <div style={{ ...muted, marginTop: 3 }}>河流水温：无免费的全球开放数据，未提供。{context.hydrology.caveat}</div>
                  {context.hydrology.notes.map((n) => <div key={n} style={{ ...muted, color: "var(--amber)" }}>{n}</div>)}
                </>
              )}

              <div style={h}>经过区域</div>
              {!context && <div style={muted}>正在反查行政区…</div>}
              {context && admin.length === 0 && <div style={muted}>未取得行政区（Nominatim 未返回）。</div>}
              {admin.map((r) => (
                <div key={r.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-2)" }}>
                  <span style={{ color: "var(--text-1)" }}>{r.name}</span><span style={mono}>约 {r.km.toFixed(1)} km 处</span>
                </div>
              ))}

              <div style={h}>地形分析</div>
              <div style={{ ...muted, marginBottom: 3 }}>坡度分级（沿程占比，≥250 m 窗口）</div>
              {a.slopeClasses.map((s) => <Bar key={s.label} label={`${s.label}（${s.range}）`} share={s.share} km={s.km} color={s.color} />)}
              <div style={{ ...muted, margin: "8px 0 3px" }}>海拔带（沿程占比）</div>
              {a.bands.map((b) => <Bar key={b.label} label={b.label} share={b.share} km={b.km} color="#7fb8ff" />)}

              <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                <button style={{ border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 10, padding: "2px 8px", cursor: "pointer" }}
                  onClick={() => usePlotStore.getState().addLine(result.coords.map((c) => [c[0], c[1]] as [number, number]), { color: "#4ab3ff", arrow: true })}>存为标绘路径</button>
              </div>

              <div style={h}>说明与局限</div>
              <div style={muted}>
                {result.caveat}。<br />
                混合追踪：山坡/陡地按 DEM 最陡下降（D8，虚线）走，碰到 OSM 河道（≤80 m）就吸附上去，之后沿河道下游连接一路走（实线，OSM 按下游方向绘制，个别水道方向可能录反）；≤20 m 的平坦低地不做洼地穿越，走不下去就停并说明。分汊三角洲只走一条主线。<br />
                坡度/海拔带来自抽稀后的折线，只反映沿程大趋势；水体按 OSM 命名要素就近匹配，可能缺失或误配；大型湖泊（多边形关系）未纳入。<br />
                {context?.attribution ?? "河名/湖库 © OpenStreetMap contributors (ODbL)；行政区 Nominatim"}
              </div>
              {[...(result.notes ?? []), ...(context?.notes ?? [])].map((n) => <div key={n} style={{ ...muted, color: "var(--amber)" }}>{n}</div>)}
            </>
          )}
        </div>
      )}
    </FloatingPanel>
  );
}
