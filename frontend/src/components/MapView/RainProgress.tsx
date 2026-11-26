/** 雨滴流向的进度条：四阶段指示 + 估算百分比 + 实时计数（已流长度/当前高程/步数）。 */

import { STAGE_LABELS, progressPct, type RainProgress as P } from "../../store/rainPathStore";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

const ORDER = ["dem", "trace", "rivers", "admin"] as const;
const STAGE_KEY: Record<string, string> = {
  dem: "rainStageDem", trace: "rainStageTrace", rivers: "rainStageRivers", admin: "rainStageAdmin",
};

export default function RainProgress({ p }: { p: P }) {
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");
  const pct = Math.round(progressPct(p));
  const cur = p.stage === "done" ? 4 : ORDER.indexOf(p.stage as (typeof ORDER)[number]);
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tx("rainProgressAria")}
      style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-2)" }}>
        <span>{p.stage === "done" ? tx("rainProgressDone") : p.text}</span>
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
            }}>{done ? "✓ " : ""}{tx(STAGE_KEY[s.key])}</span>
          );
        })}
      </div>
      {p.stage !== "dem" && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
          {tx("rainProgressFlowed")}{p.km.toFixed(1)}{tx("rainProgressKm")}{tx("rainProgressCurrentElevation")}{p.elev != null ? `${Math.round(p.elev)} m` : "—"} · {p.steps}{tx("rainProgressSteps")}{p.tiles}{tx("rainProgressTiles")}
          {p.adminTotal > 0 && !p.traceDone ? "" : p.adminTotal > 0 ? `${tx("rainProgressAdmin")}${p.adminDone}/${p.adminTotal}` : ""}
        </div>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)" }}>{tx("rainProgressEstimate")}</div>
    </div>
  );
}
