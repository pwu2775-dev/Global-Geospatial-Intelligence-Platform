/** 海运要冲通行量：PortWatch(IMF) 28 个海上咽喉要道的日度过船量（滞后约 7 天），按船型拆分，标出拥堵。 */

import { useMemo } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_MARITIME_TEXT } from "../../i18n/catalogs/p6bMaritime";
import { loadChokepoints } from "../../api/maritime";
import { useAsync } from "../../hooks/useAsync";
import { summarizeChokepoints, type ChokepointRow } from "../../utils/maritimeStats";
import { useMapStore } from "../../store/mapStore";

const mono = { fontFamily: "var(--font-mono)" } as const;

export default function ChokepointView() {
  const t = useCatalog(P6B_MARITIME_TEXT, "p6bMaritime");
  const { data, error, loading } = useAsync(loadChokepoints);
  const flyTo = useMapStore((s) => s.flyTo);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const sum = useMemo(() => (data ? summarizeChokepoints(data.rows) : null), [data]);

  if (loading) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>{t("cp.loading")}</div>;
  if (error || !data || !sum) return <div style={{ fontSize: 11, color: "var(--critical)" }}>{t("cp.unavailable")}{error ?? t("ps.noData")}{t("cp.retry")}</div>;

  const open = (r: ChokepointRow) => {
    if (!activeLayerIds.has("routes-chokepoints")) toggleLayer("routes-chokepoints");
    flyTo(r.lat, r.lon, 6);
  };
  const max = Math.max(1, ...sum.ranked.map((r) => r.n_total ?? 0));

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 8 }}>
        {t("cp.summaryPrefix", { date: data.date ?? "—", count: sum.count })}<b style={mono}>{sum.total.toLocaleString()}</b>{t("cp.summarySuffix")}
        {sum.congested.length > 0 && <span style={{ color: "var(--elevated)" }}>{t("cp.congested", { count: sum.congested.length })}</span>}
      </div>
      {sum.ranked.map((r) => {
        const util = r.utilization;
        return (
          <div key={r.portid} onClick={() => open(r)} style={{ padding: "5px 2px", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600 }}>
                {r.name_zh ?? r.name}{r.name_zh && <span style={{ fontSize: 9, color: "var(--text-3)", fontWeight: 400 }}> {r.name}</span>}
              </span>
              <span style={{ ...mono, fontSize: 11, fontWeight: 700, color: "var(--accent-hi)" }}>{(r.n_total ?? 0).toLocaleString()}</span>
            </div>
            <div style={{ height: 3, background: "var(--bg-3, #1b2430)", margin: "3px 0" }}>
              <div style={{ height: 3, width: `${((r.n_total ?? 0) / max) * 100}%`, background: util != null && util > 1 ? "var(--elevated)" : "var(--accent)" }} />
            </div>
            <div style={{ fontSize: 9, color: "var(--text-3)", ...mono }}>
              {t("cp.tanker", { count: r.n_tanker ?? "—" })} · {t("cp.container", { count: r.n_container ?? "—" })}
              {util != null && <span style={{ color: util > 1 ? "var(--elevated)" : undefined }}>{t("cp.utilization", { value: Math.round(util * 100) })}</span>}
            </div>
          </div>
        );
      })}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {t("cp.note")}
      </div>
    </div>
  );
}
