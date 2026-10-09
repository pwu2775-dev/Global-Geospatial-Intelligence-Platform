/** 雨滴流向的进度条：四阶段指示 + 估算百分比 + 实时计数（已流长度/当前高程/步数）。 */

import { STAGE_LABELS, progressPct, type RainProgress as P } from "../../store/rainPathStore";

const ORDER = ["dem", "trace", "rivers", "admin"] as const;

export default function RainProgress({ p }: { p: P }) {
  const pct = Math.round(progressPct(p));
  const cur = p.stage === "done" ? 4 : ORDER.indexOf(p.stage as (typeof ORDER)[number]);
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="雨滴流向演算进度"
      style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-2)" }}>
        <span>{p.stage === "done" ? "演算完成" : p.text}</span>
        <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{pct}%</span>
      </div>
      <div style={{ height: 5, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: p.stage === "done" ? "var(--live)" : "var(--info)", transition: "width .25s" }} />
      </div>
      <div style={{ display: "flex", gap: 4, fontSize: 9 }}>
        {STAGE_LABELS.map((s, i) => {
          const done = i < cur || p.stage === "done";
          const on = i === cur;
          return (
            <span key={s.key} style={{
              flex: 1, textAlign: "center", padding: "1px 0", borderRadius: 2,
              color: done ? "var(--live)" : on ? "var(--info)" : "var(--text-3)",
              border: `1px solid ${done ? "rgba(68,255,136,.4)" : on ? "rgba(74,179,255,.5)" : "var(--border)"}`,
            }}>{done ? "✓ " : ""}{s.label}</span>
          );
        })}
      </div>
      {p.stage !== "dem" && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
          已流 {p.km.toFixed(1)} km · 当前高程 {p.elev != null ? `${Math.round(p.elev)} m` : "—"} · {p.steps} 步 · {p.tiles} 块 DEM
          {p.adminTotal > 0 && !p.traceDone ? "" : p.adminTotal > 0 ? ` · 行政区 ${p.adminDone}/${p.adminTotal}` : ""}
        </div>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)" }}>百分比为估算（追踪阶段按已下降高程占比推算，终点未知）</div>
    </div>
  );
}
