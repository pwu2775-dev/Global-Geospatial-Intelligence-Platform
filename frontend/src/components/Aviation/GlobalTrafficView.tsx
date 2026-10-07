/** 全球航班通行量：OpenSky 当前能收到的 ADS-B 目标汇总。口径与覆盖偏差在页内写明。 */

import { useEffect, useState } from "react";
import { fetchGlobalTraffic, type GlobalTraffic } from "../../api/aviation";

const card = { border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" } as const;
const mono = { fontFamily: '"JetBrains Mono", monospace' } as const;

export function Bars({ rows, total }: { rows: { name: string; count: number }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div style={{ marginBottom: 12 }}>
      {rows.map((r) => (
        <div key={r.name} style={{ padding: "3px 0", fontSize: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "var(--text-2)" }}>{r.name}</span>
            <span style={{ ...mono, color: "var(--text-1)" }}>
              {r.count.toLocaleString()}<span style={{ color: "var(--text-3)", fontSize: 9 }}> · {total ? Math.round((r.count / total) * 100) : 0}%</span>
            </span>
          </div>
          <div style={{ height: 3, background: "var(--bg-3, #1b2430)", marginTop: 2 }}>
            <div style={{ height: 3, width: `${(r.count / max) * 100}%`, background: "var(--accent)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Trend({ history }: { history: GlobalTraffic["history"] }) {
  if (history.length < 2) {
    return <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 12 }}>趋势：服务端每 10 分钟采样一次，至少 2 个采样点后显示（重启后清空）。</div>;
  }
  const W = 280, H = 44;
  const vals = history.map((h) => h.airborne);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(1, hi - lo);
  const pts = history.map((h, i) => `${(i / (history.length - 1)) * W},${H - 3 - ((h.airborne - lo) / span) * (H - 6)}`).join(" ");
  return (
    <div style={{ marginBottom: 12 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="空中目标数趋势">
        <polyline points={pts} fill="none" stroke="var(--accent-hi)" strokeWidth={1.4} />
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", ...mono }}>
        <span>{lo.toLocaleString()}</span><span>近 {history.length} 个采样点（每 10 分钟）</span><span>{hi.toLocaleString()}</span>
      </div>
    </div>
  );
}

export default function GlobalTrafficView() {
  const [data, setData] = useState<GlobalTraffic | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => fetchGlobalTraffic()
      .then((d) => { if (alive) { setData(d); setErr(null); } })
      .catch((e) => { if (alive) setErr(e?.response?.data?.error || e?.message || "加载失败"); });
    load();
    const t = setInterval(load, 10 * 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  if (err && !data) return <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>全球通行量暂不可用：{err}</div>;
  if (!data) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>加载全球目标汇总…（OpenSky 全量约 10 秒）</div>;

  const cards: [string, number, string][] = [
    ["当前收到的目标", data.total, "个"], ["空中", data.airborne, "架"], ["地面", data.on_ground, "架"],
  ];
  const at = new Date(data.updated * 1000).toLocaleTimeString("zh-CN", { hour12: false });
  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 12 }}>
        {cards.map(([label, v, unit]) => (
          <div key={label} style={card}>
            <div className="section-label" style={{ marginBottom: 4 }}>{label}</div>
            <div style={{ ...mono, fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>
              {v.toLocaleString()}<span style={{ fontSize: 8, color: "var(--text-3)", fontWeight: 400, marginLeft: 2 }}>{unit}</span>
            </div>
          </div>
        ))}
      </div>
      {data.stale && (
        <div style={{ fontSize: 9, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 10 }}>
          上游暂不可用，显示的是 {at} 的旧快照。
        </div>
      )}
      <div className="section-label">空中目标趋势</div>
      <Trend history={data.history} />
      <div className="section-label">按区域（粗略分区）</div>
      <Bars rows={data.by_region} total={data.airborne} />
      <div className="section-label">按高度段（空中）</div>
      <Bars rows={data.by_altitude.map((b) => ({ name: b.label, count: b.count }))} total={data.airborne} />
      <div className="section-label">按注册国 Top 10</div>
      <Bars rows={data.by_country} total={data.total} />
      {data.avg_speed_kmh != null && (
        <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 10 }}>空中目标平均地速 <b style={mono}>{data.avg_speed_kmh.toLocaleString()}</b> km/h</div>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.6 }}>
        {data.attribution}更新于 {at}，每 10 分钟刷新。
      </div>
    </div>
  );
}
