/**
 * 网络威胁态势（OSINT）：CISA KEV 已知被利用漏洞 + NVD 最近发布 CVE +
 * 僵尸网络 C2（复用已有 osint-cyber 图层，本组件不自己发请求）。
 *
 * 诚实口径：KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞，不代表全部漏洞；
 * C2 服务器坐标是托管位置，不等于攻击者位置。缺失字段一律显示 —，不写 0。
 *
 * 多语言：文案走 RECON_THREAT_TEXT 三语目录（useCatalog 渲染期取词，模块顶层
 * 绝不调用）；后端原始字符串（source、note、描述、catalog_version 等）保留为
 * 数据；CVE 严重度直接用上游英文 id。
 */

import { useEffect, useState } from "react";
import { useMapStore } from "../../store/mapStore";
import {
  fetchThreatKev, fetchThreatRecent,
  type KevItem, type KevResponse, type RecentCveItem, type RecentCveResponse,
} from "../../api/recon";
import { useCatalog } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import { RECON_THREAT_TEXT } from "../../i18n/catalogs/reconPanelUi";
import { localizeReconNote } from "../../i18n/catalogs/p7Recon";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";

const KEV_DAYS = [14, 30, 60, 90];
const RECENT_DAYS = [7, 14, 30];
const SEVERITY_IDS = ["", "LOW", "MEDIUM", "HIGH", "CRITICAL"];

/** 与 LayerPanel 中已注册的图层 id 保持一致。 */
export const CYBER_THREAT_LAYER_ID = "osint-cyber";

const inputStyle = {
  flex: 1, padding: "7px 9px", background: "var(--bg-2)",
  border: "1px solid var(--border-strong)", color: "var(--text-1)",
  fontSize: 12, fontFamily: "var(--font-mono)",
} as const;
const runBtnStyle = {
  padding: "7px 12px", cursor: "pointer", border: "1px solid var(--accent)",
  background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700, fontSize: 12,
} as const;
const cardStyle = {
  border: "1px solid var(--border)", borderLeft: "2px solid var(--accent)",
  background: "var(--bg-2)", padding: "7px 9px", marginBottom: 6,
} as const;

const SEV_COLOR: Record<string, string> = {
  LOW: "#8bd450", MEDIUM: "#e8c14a", HIGH: "#f0883e", CRITICAL: "#f0524a",
};

type ApiErrTx = (id: string) => string;

function apiErr(e: unknown, tx: ApiErrTx): string {
  if (isDemo) return demoText("unavailableQuery") ?? "";
  const r = (e as { response?: { data?: { detail?: unknown } } } | null)?.response;
  const d = r?.data?.detail;
  if (typeof d === "string") return d;
  if (d != null) return JSON.stringify(d);
  return tx("apiErrorFallback");
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="section-label" style={{ marginBottom: 6 }}>{title}</div>
      {note && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5, marginBottom: 6 }}>{note}</div>
      )}
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 3, display: "flex", gap: 6 }}>
      <span style={{ color: "var(--text-3)", flexShrink: 0 }}>{label}</span>
      <span style={{ wordBreak: "break-all", fontFamily: "var(--font-mono)" }}>{value}</span>
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return <div style={{ color: "var(--red)", fontSize: 11, margin: "4px 0" }}>{error}</div>;
}

function Loading({ on, text }: { on: boolean; text: string }) {
  if (!on) return null;
  return <div style={{ color: "var(--text-3)", fontSize: 11, margin: "4px 0" }}>{text}</div>;
}

function Badge({ text, color }: { text: string; color: string }) {
  return (
    <span style={{
      fontSize: 9, padding: "1px 5px", border: `1px solid ${color}`, color, flexShrink: 0,
    }}>{text}</span>
  );
}

/** 缺失 = null = —；绝不把缺失写成 0。 */
function numText(n: number | null | undefined): string {
  return n == null ? "—" : String(n);
}

function textOrDash(s: string | null | undefined): string {
  return s == null || s === "" ? "—" : s;
}

// ── CISA KEV ─────────────────────────────────────────────────────────────────

function KevSummaryCards({ summary, days, tx }: {
  summary: KevResponse["summary"] | null; days: number;
  tx: (id: string, values?: Record<string, string | number>) => string;
}) {
  const cards = [
    { label: tx("kevTotal"), value: summary?.total },
    { label: tx("kevRansomwareLinked"), value: summary?.ransomware_linked },
    { label: tx("kevForensicTriage"), value: summary?.forensic_triage },
    { label: tx("kevRecentCount", { n: days }), value: summary?.recent_count },
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6, marginBottom: 6 }}>
      {cards.map((c) => (
        <div key={c.label} style={{ ...cardStyle, marginBottom: 0, borderLeftColor: "var(--border-2)" }}>
          <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{c.label}</div>
          <div style={{
            fontSize: 16, fontWeight: 700, fontFamily: "var(--font-mono)",
            color: "var(--text-1)", marginTop: 2,
          }}>{numText(c.value)}</div>
        </div>
      ))}
    </div>
  );
}

function KevRow({ item, tx }: {
  item: KevItem;
  tx: (id: string, values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((v) => !v);
  return (
    <div style={cardStyle}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
        }}
        style={{ cursor: "pointer", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}
      >
        <span style={{ fontSize: 11.5, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
          {textOrDash(item.cve)}
        </span>
        {item.ransomware && <Badge text={tx("badgeRansomware")} color="var(--red)" />}
        {item.forensic_triage && <Badge text={tx("badgeForensic")} color="var(--accent-hi)" />}
        {item.due_overdue && <Badge text={tx("badgeOverdue")} color="var(--red)" />}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{open ? tx("collapse") : tx("expand")}</span>
      </div>
      <Row label={tx("labelProduct")} value={[item.vendor, item.product].filter(Boolean).join(" / ") || "—"} />
      <Row label={tx("labelDateAdded")} value={textOrDash(item.date_added)} />
      <Row label={tx("labelDueDate")} value={textOrDash(item.due_date)} />
      {open && (
        <>
          {item.name && <Row label={tx("labelName")} value={item.name} />}
          <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 4, lineHeight: 1.5 }}>
            {textOrDash(item.description)}
          </div>
          {item.cwes.length > 0 && <Row label="CWE" value={item.cwes.join(", ")} />}
          {item.action && <Row label={tx("labelAction")} value={item.action} />}
          {item.notes && <Row label={tx("labelNotes")} value={item.notes} />}
        </>
      )}
    </div>
  );
}

function KevBlock() {
  const tx = useCatalog(RECON_THREAT_TEXT, "reconPanel");
  const lang = useLanguage();
  const [days, setDays] = useState(14);
  const [data, setData] = useState<KevResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchThreatKev(days, 50)
      .then((r) => { if (!cancelled) setData(r); })
      .catch((e) => {
        if (!cancelled) {
          setData(null);
          setError(tx("kevError", { err: apiErr(e, tx) }));
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days, tx]);

  return (
    <>
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 10, color: "var(--text-3)" }}>{tx("labelWindow")}</span>
        <select
          aria-label={tx("ariaKevDays")}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          style={{ ...inputStyle, flex: "0 0 96px", cursor: "pointer" }}
        >
          {KEV_DAYS.map((d) => <option key={d} value={d}>{tx("lastNDays", { n: d })}</option>)}
        </select>
      </div>

      <KevSummaryCards summary={data?.summary ?? null} days={days} tx={tx} />
      <Loading on={loading} text={tx("loading")} />
      <ErrorLine error={error} />

      {data && !error && (
        <>
          <div style={{ fontSize: 9.5, color: "var(--text-3)", marginBottom: 4 }}>
            {data.source} · {tx("catalogVersionLabel")} {textOrDash(data.summary.catalog_version)} · {tx("releasedLabel")} {textOrDash(data.summary.released)}
          </div>
          {data.items.length === 0 && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>{tx("kevEmpty")}</div>
          )}
          {data.items.map((it, i) => <KevRow key={it.cve ?? `kev-${i}`} item={it} tx={tx} />)}
          <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5, marginTop: 4 }}>
            {localizeReconNote(data, lang).note}
          </div>
        </>
      )}
    </>
  );
}

// ── NVD 最近 CVE ─────────────────────────────────────────────────────────────

function RecentCveRow({ item }: { item: RecentCveItem }) {
  const sev = item.cvss.severity;
  const color = (sev && SEV_COLOR[sev]) || "var(--border-2)";
  return (
    <div style={{ ...cardStyle, borderLeftColor: color }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
          {textOrDash(item.id)}
        </span>
        {sev && <Badge text={sev} color={color} />}
        {item.cvss.base != null && (
          <span style={{ fontSize: 9.5, color: "var(--text-2)", fontFamily: "var(--font-mono)" }}>
            CVSS {item.cvss.base}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{textOrDash(item.published)}</span>
      </div>
      <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 3, lineHeight: 1.45 }}>
        {item.description.length > 220 ? `${item.description.slice(0, 220)}…` : item.description}
      </div>
      {item.references[0] && (
        <a href={item.references[0]} target="_blank" rel="noreferrer"
          style={{ fontSize: 9.5, color: "var(--accent-hi)", wordBreak: "break-all" }}>
          {item.references[0]}
        </a>
      )}
    </div>
  );
}

function RecentBlock() {
  const tx = useCatalog(RECON_THREAT_TEXT, "reconPanel");
  const [days, setDays] = useState(7);
  const [severity, setSeverity] = useState("");
  const [data, setData] = useState<RecentCveResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      setData(await fetchThreatRecent(days, 20, severity));
    } catch (e) {
      setError(tx("recentError", { err: apiErr(e, tx) }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <select
          aria-label={tx("ariaRecentDays")}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          style={{ ...inputStyle, flex: "0 0 96px", cursor: "pointer" }}
        >
          {RECENT_DAYS.map((d) => <option key={d} value={d}>{tx("lastNDays", { n: d })}</option>)}
        </select>
        <select
          aria-label={tx("ariaRecentSeverity")}
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          style={{ ...inputStyle, flex: "0 0 96px", cursor: "pointer" }}
        >
          {SEVERITY_IDS.map((s) => <option key={s} value={s}>{s === "" ? tx("sevAll") : s}</option>)}
        </select>
        <button onClick={load} style={runBtnStyle}>{tx("recentRun")}</button>
      </div>

      <Loading on={loading} text={tx("loading")} />
      <ErrorLine error={error} />

      {data && !error && (
        <>
          <div style={{ fontSize: 9.5, color: "var(--text-3)", marginBottom: 4 }}>
            {data.source} · {tx("recentCount", { n: data.total })} · {textOrDash(data.start)} → {textOrDash(data.end)}
          </div>
          {data.rate_limited && (
            <div style={{ fontSize: 10, color: "var(--yellow, #e8c14a)", marginBottom: 4 }}>
              {tx("nvdRateLimited")}
            </div>
          )}
          {data.items.length === 0 && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>{tx("recentEmpty")}</div>
          )}
          {data.items.map((it) => <RecentCveRow key={it.id} item={it} />)}
          <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5, marginTop: 4 }}>
            {data.note}
          </div>
        </>
      )}
    </>
  );
}

// ── 僵尸网络 C2（复用已有图层，不自己发请求）─────────────────────────────────

function CyberC2Block() {
  const tx = useCatalog(RECON_THREAT_TEXT, "reconPanel");
  const [hint, setHint] = useState<string | null>(null);

  const openLayer = () => {
    const st = useMapStore.getState();
    const ids = new Set((st.availableLayers ?? []).map((l) => l.id));
    if (ids.size > 0 && !ids.has(CYBER_THREAT_LAYER_ID)) {
      setHint(tx("layerNotRegistered", { layer: CYBER_THREAT_LAYER_ID }));
      return;
    }
    st.toggleLayer(CYBER_THREAT_LAYER_ID);
    setHint(tx("layerToggled"));
  };

  return (
    <div style={cardStyle}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-1)" }}>
        {tx("c2Title")}
      </div>
      <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 3, lineHeight: 1.5 }}>
        {tx("c2Desc")}
      </div>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.5 }}>
        {tx("c2Caveat")}
      </div>
      <button onClick={openLayer} style={{ ...runBtnStyle, marginTop: 6 }}>{tx("viewOnMap")}</button>
      {hint && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>{hint}</div>
      )}
    </div>
  );
}

// ── 区块主体 ─────────────────────────────────────────────────────────────────

export default function ThreatIntelSection() {
  const tx = useCatalog(RECON_THREAT_TEXT, "reconPanel");
  return (
    <Section
      title={tx("threatTitle")}
      note={tx("threatNote")}
    >
      <div className="section-label" style={{ marginBottom: 6 }}>{tx("kevHeading")}</div>
      <KevBlock />

      <div className="section-label" style={{ margin: "14px 0 6px" }}>{tx("recentHeading")}</div>
      <RecentBlock />

      <div className="section-label" style={{ margin: "14px 0 6px" }}>{tx("c2Heading")}</div>
      <CyberC2Block />
    </Section>
  );
}
