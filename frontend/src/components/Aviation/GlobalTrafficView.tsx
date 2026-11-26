/** 全球航班通行量：OpenSky 当前能收到的 ADS-B 目标汇总。口径与覆盖偏差在页内写明。 */

import { useEffect, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_AVIATION_TEXT } from "../../i18n/catalogs/p6bAviation";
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

function Trend({ history, t }: { history: GlobalTraffic["history"]; t: ReturnType<typeof useCatalog> }) {
  if (history.length < 2) {
    return <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 12 }}>{t("gt.fewSamples")}</div>;
  }
  const W = 280, H = 44;
  const vals = history.map((h) => h.airborne);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(1, hi - lo);
  const pts = history.map((h, i) => `${(i / (history.length - 1)) * W},${H - 3 - ((h.airborne - lo) / span) * (H - 6)}`).join(" ");
  return (
    <div style={{ marginBottom: 12 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={t("gt.chartAria")}>
        <polyline points={pts} fill="none" stroke="var(--accent-hi)" strokeWidth={1.4} />
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", ...mono }}>
        <span>{lo.toLocaleString()}</span><span>{t("gt.samples", { n: history.length })}</span><span>{hi.toLocaleString()}</span>
      </div>
    </div>
  );
}

export default function GlobalTrafficView() {
  const t = useCatalog(P6B_AVIATION_TEXT, "p6bAviation");
  const [data, setData] = useState<GlobalTraffic | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => fetchGlobalTraffic()
      .then((d) => { if (alive) { setData(d); setErr(null); } })
      .catch((e) => { if (alive) setErr(e?.response?.data?.error || e?.message || t("gt.loadFail")); });
    load();
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  if (err && !data) return <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{t("gt.error", { error: err })}</div>;
  if (!data) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>{t("gt.loading")}</div>;

  const cards: [string, number, string][] = [
    [t("gt.cardTotal"), data.total, t("gt.unitTargets")],
    [t("gt.cardAirborne"), data.airborne, t("gt.unitAircraft")],
    [t("gt.cardGround"), data.on_ground, t("gt.unitAircraft")],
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
          {t("gt.stale", { at })}
        </div>
      )}
      <div className="section-label">{t("gt.trendHeading")}</div>
      <Trend history={data.history} t={t} />
      <div className="section-label">{t("gt.byRegion")}</div>
      <Bars rows={data.by_region} total={data.airborne} />
      <div className="section-label">{t("gt.byAltitude")}</div>
      <Bars rows={data.by_altitude.map((b) => ({ name: b.label, count: b.count }))} total={data.airborne} />
      <div className="section-label">{t("gt.byCountry")}</div>
      <Bars rows={data.by_country} total={data.total} />
      {data.avg_speed_kmh != null && (
        <div style={{ fontSize: 11, color: "var(--text-2)", marginBottom: 10 }}>{t("gt.avgSpeed")} <b style={mono}>{data.avg_speed_kmh.toLocaleString()}</b> km/h</div>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.6 }}>
        {data.attribution}{t("gt.updated", { at })}
      </div>
    </div>
  );
}
