/**
 * 官方气象预警区块（右侧详情面板 · 天气）。
 *
 * Open-Meteo 不提供气象预警，项目此前只有覆盖美国的 NWS 地图图层。
 * 这里聚合 OpenWeatherMap One Call alerts 与和风天气「实时天气预警 v1」。
 * 端点始终 200：无预警 / 未配密钥 / 单源失败都整块隐藏，不占版面、不伪造数据。
 */

import { useEffect, useState } from "react";
import {
  fetchWeatherAlerts,
  type WeatherAlert,
  type WeatherAlertsResponse,
} from "../../api/weatherAlerts";
import { useCatalog } from "../../i18n/catalog";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";

const SEVERITY_KEYS: Record<string, string> = {
  extreme: "alertSeverityExtreme", severe: "alertSeveritySevere", moderate: "alertSeverityModerate", minor: "alertSeverityMinor", unknown: "alertSeverityUnknown",
};

const LEVEL_COLOR: Record<string, string> = {
  extreme: "#d9736a", severe: "#e08a4a", moderate: "#d7a24a", minor: "#6f9fd8", unknown: "#8b96a5",
  red: "#d9736a", orange: "#e08a4a", amber: "#d7a24a", yellow: "#d7c24a",
  blue: "#6f9fd8", green: "#6fcf97", purple: "#a07ac4", white: "#aab4c0", gray: "#8b96a5",
};

function levelColor(a: WeatherAlert): string {
  return LEVEL_COLOR[a.color || ""] || LEVEL_COLOR[a.severity || ""] || "#8b96a5";
}

/** 统一按浏览器本地时区显示；两家上游分别是 ISO 字符串与 Unix 秒归一化后的 ISO。 */
function fmtTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Line({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--text-2)", marginTop: 2 }}>
      <span style={{ color: "var(--text-faint)" }}>{label}</span>{value}
    </div>
  );
}

function AlertCard({ a }: { a: WeatherAlert }) {
  const tx = useCatalog(P6C_MISC, "p6cMisc");
  const [expanded, setExpanded] = useState(false);
  const color = levelColor(a);
  const period = [fmtTime(a.effective_at || a.issued_at), fmtTime(a.expire_at)]
    .filter(Boolean).join(" → ");
  const desc = a.description || "";
  const long = desc.length > 96;
  return (
    <div style={{
      border: "1px solid var(--border-2)", borderLeft: `3px solid ${color}`,
      background: "var(--bg-2)", padding: "7px 9px", marginBottom: 6,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)", lineHeight: 1.45 }}>
          {a.headline}
        </span>
        <span style={{ fontSize: 9, color, border: "1px solid currentColor", padding: "0 4px", whiteSpace: "nowrap" }}>
          {SEVERITY_KEYS[a.severity || ""] ? tx(SEVERITY_KEYS[a.severity || ""]) : (a.color ? a.color : tx("alertFallback"))}
        </span>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 3, lineHeight: 1.5 }}>
        {[a.sender, a.event, a.source_name, a.message_type === "cancel" ? tx("alertCancelled") : null]
          .filter(Boolean).join(" · ")}
      </div>
      {period && (
        <div style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-2)", marginTop: 4 }}>
          {period}
        </div>
      )}
      {desc && (
        <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.6, marginTop: 4 }}>
          {long && !expanded ? `${desc.slice(0, 96)}…` : desc}
        </div>
      )}
      {expanded && (
        <>
          <Line label={tx("alertDefenseGuideLabel")} value={a.instruction} />
          <Line label={tx("alertCriteriaLabel")} value={a.criteria} />
          <Line label={tx("alertUrgencyLabel")} value={[a.urgency, a.certainty].filter(Boolean).join(" / ") || null} />
          <Line label={tx("alertIssuedLabel")} value={fmtTime(a.issued_at)} />
          <Line label={tx("alertOnsetLabel")} value={fmtTime(a.onset_at)} />
          <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.5, marginTop: 4 }}>
            {a.attribution}
          </div>
        </>
      )}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          marginTop: 5, background: "transparent", border: "1px solid var(--border-2)",
          color: "var(--text-dim)", fontSize: 9, padding: "2px 7px", cursor: "pointer",
        }}
      >
        {expanded ? tx("alertCollapse") : tx("alertDetails")}
      </button>
    </div>
  );
}

export default function WeatherAlerts({ lat, lon }: { lat: number; lon: number }) {
  const tx = useCatalog(P6C_MISC, "p6cMisc");
  const [data, setData] = useState<WeatherAlertsResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    fetchWeatherAlerts(lat, lon, controller.signal)
      .then((v) => { if (!controller.signal.aborted) setData(v); })
      .catch(() => { /* 端点失败整块隐藏，不影响天气面板其余内容 */ });
    return () => controller.abort();
  }, [lat, lon]);

  if (!data || data.alerts.length === 0) return null;

  return (
    <div style={{ marginTop: 12 }}>
      <div className="section-label" style={{ marginTop: 12, marginBottom: 6 }}>
        {tx("alertHeading", { n: data.alerts.length })}
      </div>
      {data.alerts.map((a) => <AlertCard key={a.id} a={a} />)}
      <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.55 }}>
        {data.notes[0]}{tx("alertDataSource", { sources: data.sources.filter((s) => s.status === "ok").map((s) => s.name).join(" / ") || tx("alertNoConfiguredSource") })}
      </div>
    </div>
  );
}
