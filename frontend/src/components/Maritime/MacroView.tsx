/** 全球海运宏观概览：港口在港船舶（按国家/港口）+ 海运要冲日过船量（按船型）。数据均为 PortWatch(IMF)。 */

import { useMemo } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_MARITIME_TEXT } from "../../i18n/catalogs/p6bMaritime";
import { loadChokepoints, loadPorts } from "../../api/maritime";
import { useAsync } from "../../hooks/useAsync";
import { summarizeChokepoints } from "../../utils/maritimeStats";
import { Bars } from "../Aviation/GlobalTrafficView";

const card = { border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" } as const;
const mono = { fontFamily: '"JetBrains Mono", monospace' } as const;

export default function MacroView() {
  const t = useCatalog(P6B_MARITIME_TEXT, "p6bMaritime");
  const ports = useAsync(loadPorts);
  const choke = useAsync(loadChokepoints);

  const p = useMemo(() => {
    if (!ports.data) return null;
    const total = ports.data.reduce((s, r) => s + r.vessels, 0);
    const container = ports.data.reduce((s, r) => s + r.container, 0);
    const byCountry = new Map<string, number>();
    for (const r of ports.data) byCountry.set(r.country, (byCountry.get(r.country) ?? 0) + r.vessels);
    return {
      count: ports.data.length, total, container,
      topCountries: [...byCountry].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count })),
      topPorts: [...ports.data].sort((a, b) => b.vessels - a.vessels).slice(0, 8).map((r) => ({ name: `${r.name} · ${r.country}`, count: r.vessels })),
    };
  }, [ports.data]);
  const c = useMemo(() => (choke.data ? summarizeChokepoints(choke.data.rows) : null), [choke.data]);

  const kpis: [string, string, string][] = [];
  if (p) kpis.push([t("mv.kpi.inPort"), p.total.toLocaleString(), t("mv.kpi.vessels")], [t("mv.kpi.ports"), p.count.toLocaleString(), t("mv.kpi.portUnit")],
    [t("mv.kpi.containerShare"), `${p.total ? Math.round((p.container / p.total) * 100) : 0}`, "%"]);
  if (c) kpis.push([t("mv.kpi.chokeTransits"), c.total.toLocaleString(), t("mv.kpi.transitUnit")], [t("mv.kpi.congested"), String(c.congested.length), `/ ${c.count}`]);

  return (
    <div style={{ fontSize: 12 }}>
      {(ports.loading || choke.loading) && <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 8 }}>{t("mv.loading")}</div>}
      {ports.error && <div style={{ fontSize: 10, color: "var(--critical)", marginBottom: 6 }}>{t("mv.portsFailed")}{ports.error}</div>}
      {choke.error && <div style={{ fontSize: 10, color: "var(--critical)", marginBottom: 6 }}>{t("mv.chokeFailed")}{choke.error}</div>}
      {kpis.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 12 }}>
          {kpis.map(([label, v, unit]) => (
            <div key={label} style={card}>
              <div className="section-label" style={{ marginBottom: 4 }}>{label}</div>
              <div style={{ ...mono, fontSize: 14, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
                {v}<span style={{ fontSize: 8, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>{unit}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {c && c.total > 0 && (
        <>
          <div className="section-label">{choke.data?.date ? t("mv.chokeByTypeDate", { date: choke.data.date }) : t("mv.chokeByType")}</div>
          <Bars rows={[{ name: t("mv.type.tanker"), count: c.tanker }, { name: t("mv.type.container"), count: c.container }, { name: t("mv.type.other"), count: c.other }]} total={c.total} />
          <Bars rows={c.ranked.slice(0, 8).map((r) => ({ name: r.name_zh ?? r.name ?? r.portid, count: r.n_total ?? 0 }))} total={c.total} />
          <div className="section-label">{t("mv.topChokes")}</div>
          <Bars rows={c.ranked.slice(0, 8).map((r) => ({ name: r.name_zh ?? r.name ?? r.portid, count: r.n_total ?? 0 }))} total={c.total} />
        </>
      )}
      {p && (
        <>
          <div className="section-label">{t("mv.topCountries")}</div>
          <Bars rows={p.topCountries} total={p.total} />
          <div className="section-label">{t("mv.topPorts")}</div>
          <Bars rows={p.topPorts} total={p.total} />
        </>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.6 }}>
        {t("mv.note")}
      </div>
    </div>
  );
}
