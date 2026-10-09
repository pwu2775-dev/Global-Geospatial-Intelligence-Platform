/**
 * 雨滴流向图层面板（嵌在图层面板该图层下方）：演算进度 + 结论摘要 + 打开/清除。
 * 详细的水体、地形与剖面分析在浮窗 RainPathAnalysis 里。
 */

import { useRainPathStore } from "../../store/rainPathStore";
import RainProgress from "./RainProgress";

const btn: React.CSSProperties = {
  border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 10,
  padding: "2px 8px", cursor: "pointer", borderRadius: 3,
};
const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 8 };
const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", color: "var(--text-1)" };

export default function RainPathPanel() {
  const { result, progress, error, panelOpen } = useRainPathStore();
  const clear = useRainPathStore((s) => s.clear);
  const setOpen = useRainPathStore((s) => s.setPanelOpen);

  if (!result && !progress && !error) {
    return <div style={{ marginTop: 6, fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>在地图上右键任意陆地位置，选择「雨滴流向何处」。</div>;
  }
  return (
    <div style={{ marginTop: 6, fontSize: 10, color: "var(--text-2)", display: "flex", flexDirection: "column", gap: 4 }}>
      {progress && progress.stage !== "done" && <RainProgress p={progress} />}
      {error && <div style={{ color: "var(--critical)" }}>{error}</div>}
      {result && (
        <>
          <div style={row}><span>落点 → 终点高程</span><span style={mono}>{Math.round(result.start_elev_m)} → {Math.round(result.end_elev_m)} m</span></div>
          <div style={row}><span>流程 / 落差</span><span style={mono}>{result.length_km} km / {Math.round(result.drop_m)} m</span></div>
          <div style={{ color: "var(--text-3)" }}>{result.stop_text}</div>
        </>
      )}
      <div style={{ display: "flex", gap: 4, marginTop: 2 }}>
        {(result || progress) && !panelOpen && <button style={btn} onClick={() => setOpen(true)}>打开分析面板</button>}
        <button style={btn} onClick={clear}>清除</button>
      </div>
      <div style={{ color: "var(--text-3)", lineHeight: 1.5 }}>DEM 推算，仅作示意；详细水体与地形分析见分析浮窗。</div>
    </div>
  );
}
