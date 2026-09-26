/** 分层设色地形设置面板（嵌在图层面板该图层下方）：配色方案、透明度、海底、图例、互斥说明。 */

import { useHypsoStore } from "../../store/hypsoStore";
import { SCHEMES, legendStops } from "../../utils/hypsometric";

const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "rgba(68,255,136,0.14)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 7px", cursor: "pointer", borderRadius: 3,
});

export default function HypsometricPanel() {
  const s = useHypsoStore();
  const scheme = SCHEMES.find((x) => x.id === s.scheme)!;
  const stops = legendStops(s.scheme, s.ocean);
  const lo = stops[0].elevation, hi = stops[stops.length - 1].elevation;
  const grad = stops.map((t) => `${t.color} ${((t.elevation - lo) / (hi - lo)) * 100}%`).join(", ");

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {SCHEMES.map((x) => (
          <button key={x.id} title={x.hint} style={chip(s.scheme === x.id)} aria-pressed={s.scheme === x.id} onClick={() => s.setScheme(x.id)}>{x.label}</button>
        ))}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{scheme.hint}</div>

      <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 10, color: "var(--text-2)", marginTop: 6 }}>
        <input type="checkbox" checked={s.ocean} onChange={(e) => s.setOcean(e.target.checked)} />
        给海底地形上色（默认只染陆地，保留底图的海洋）
      </label>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)", width: 28 }}>透明</span>
        <input type="range" min={0.2} max={1} step={0.05} value={s.opacity} onChange={(e) => s.setOpacity(Number(e.target.value))}
          style={{ flex: 1, accentColor: "var(--live)", height: 3 }} />
        <span style={{ fontSize: 9, width: 26, textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{Math.round(s.opacity * 100)}%</span>
      </div>

      <div style={{ height: 8, marginTop: 8, background: `linear-gradient(90deg, ${grad})`, border: "1px solid var(--border)" }} aria-label="海拔色带" />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>
        <span>{lo} m</span><span>{Math.round((lo + hi) / 2)} m</span><span>{hi} m</span>
      </div>

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
        与「地表覆盖 / NDVI / 卫星真彩 / 静止卫星云图」互斥：开启时会自动关闭它们，避免整幅着色互相遮盖。
        与「地形阴影 / 三维地形 / 等高线」互补，可同时开启（色带表达高低，阴影表达起伏）。
        高程来自 AWS Terrain Tiles（Mapzen Terrarium），海底部分分辨率较粗，最高约 z13。
      </div>
    </div>
  );
}
