/** 全球海运宏观概览：港口在港船舶（按国家/港口）+ 海运要冲日过船量（按船型）。数据均为 PortWatch(IMF)。 */

import { useMemo } from "react";
import { loadChokepoints, loadPorts } from "../../api/maritime";
import { useAsync } from "../../hooks/useAsync";
import { summarizeChokepoints } from "../../utils/maritimeStats";
import { Bars } from "../Aviation/GlobalTrafficView";

const card = { border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" } as const;
const mono = { fontFamily: '"JetBrains Mono", monospace' } as const;

export default function MacroView() {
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
  if (p) kpis.push(["在港船舶", p.total.toLocaleString(), "艘"], ["覆盖港口", p.count.toLocaleString(), "个"],
    ["集装箱船占比", `${p.total ? Math.round((p.container / p.total) * 100) : 0}`, "%"]);
  if (c) kpis.push(["要冲日过船", c.total.toLocaleString(), "艘次"], ["拥堵要冲", String(c.congested.length), `/ ${c.count}`]);

  return (
    <div style={{ fontSize: 12 }}>
      {(ports.loading || choke.loading) && <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 8 }}>加载全球港口与要冲数据…（港口首次约 1 分钟）</div>}
      {ports.error && <div style={{ fontSize: 10, color: "var(--critical)", marginBottom: 6 }}>港口数据不可用：{ports.error}</div>}
      {choke.error && <div style={{ fontSize: 10, color: "var(--critical)", marginBottom: 6 }}>要冲数据不可用：{choke.error}</div>}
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
          <div className="section-label">要冲过船量按船型{choke.data?.date ? `（${choke.data.date}）` : ""}</div>
          <Bars rows={[{ name: "油轮", count: c.tanker }, { name: "集装箱船", count: c.container }, { name: "其他", count: c.other }]} total={c.total} />
          <div className="section-label">过船量最大的要冲</div>
          <Bars rows={c.ranked.slice(0, 8).map((r) => ({ name: r.name_zh ?? r.name ?? r.portid, count: r.n_total ?? 0 }))} total={c.total} />
        </>
      )}
      {p && (
        <>
          <div className="section-label">在港船舶最多的国家</div>
          <Bars rows={p.topCountries} total={p.total} />
          <div className="section-label">在港船舶最多的港口</div>
          <Bars rows={p.topPorts} total={p.total} />
        </>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.6 }}>
        数据：PortWatch（IMF 与牛津大学），基于卫星 AIS 的日度估算：在港船舶为日级、要冲过船量滞后约 7 天，都不是实时。
        这是"能被 AIS 看到的"船舶活动，不等于全球海运贸易量。
      </div>
    </div>
  );
}
