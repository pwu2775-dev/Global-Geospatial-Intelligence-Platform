/**
 * RECON 网络情报面板（与「制裁检索」同设计语言）：DNS / IP 情报 / WHOIS / SSL
 * 证书 / CVE / 加密钱包+OFAC 比对，全部被动查询。
 *
 * 地图集成约定：一切有真实坐标的结果（IP 情报、DNS A/AAAA 解析定位、WHOIS 注册国、
 * SSL 证书主机）行内有「定位」按钮——打 pin 到 osint-recon 图层并 flyTo；
 * 无地理属性的结果（CVE/钱包）不编造坐标。口径随行注明：IP 为城市级估算，
 * WHOIS 注册地≠实际运营地。
 *
 * 多语言：文案走 RECON_PANEL_TEXT 三语目录（useCatalog 渲染期取词，模块顶层
 * 绝不调用）；后端原始字符串（source、resolver_note、CVE 描述、注册商、warning
 * 明细等）保留为数据；已知枚举（CVE 严重度）直接用上游英文 id。
 */

import { useState } from "react";
import { useMapStore } from "../../store/mapStore";
import { useReconStore } from "../../store/reconStore";
import { RECON_LAYER_ID } from "../../store/reconStore";
import type { ReconPin } from "../../utils/reconPins";
import { pinFromIpIntel, pinFromWhoisCountry } from "../../utils/reconPins";
import {
  btcWallet, cveSearch, dnsLookup, ethWallet, ipIntel, sslCheck, whoisLookup,
  type DnsResult, type IpIntel, type WhoisResult,
} from "../../api/recon";
import { useCatalog } from "../../i18n/catalog";
import { RECON_PANEL_TEXT } from "../../i18n/catalogs/reconPanelUi";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import ThreatIntelSection from "./ThreatIntelSection";

const DNS_TYPES = ["A", "AAAA", "MX", "NS", "TXT", "CNAME", "SOA"];
const SEVERITY_IDS = ["", "LOW", "MEDIUM", "HIGH", "CRITICAL"];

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

function PinBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} style={{
      fontSize: 10, padding: "2px 8px", cursor: "pointer", flexShrink: 0,
      border: "1px solid var(--accent)", background: "transparent", color: "var(--accent-hi)",
    }}>{label}</button>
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

/** 打 pin + 飞过去：city 级 z11，country 级 z5。 */
function usePinFly() {
  const flyTo = useMapStore((s) => s.flyTo);
  return (pin: ReconPin) => {
    useReconStore.getState().addPins([pin]);
    flyTo(pin.lat, pin.lon, pin.precision === "country" ? 5 : 11);
  };
}

// ── DNS ──────────────────────────────────────────────────────────────────────

function DnsTool() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const st = useReconStore((s) => s.dns);
  const setQ = useReconStore((s) => s.setDnsQuery);
  const setType = useReconStore((s) => s.setDnsType);
  const setDns = useReconStore((s) => s.setDns);
  const pinFly = usePinFly();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const q = st.query.trim();
    if (!q) return;
    setDns({ loading: true, error: null, result: null });
    try {
      const r = await dnsLookup(q, st.type);
      setDns({ result: r, loading: false });
    } catch (e) {
      setDns({ error: apiErr(e, tx), loading: false });
    }
  };

  const locateOne = async (ip: string) => {
    try {
      const intel = await ipIntel(ip);
      const pin = pinFromIpIntel(intel);
      if (pin) pinFly(pin);
    } catch (e) {
      setDns({ error: apiErr(e, tx) });
    }
  };

  const locateAll = async () => {
    const r = st.result as DnsResult | null;
    if (!r) return;
    const ips = [...new Set(r.answers.filter((a) => a.type === "A" || a.type === "AAAA")
      .map((a) => a.data))].slice(0, 8);
    setBusy(true);
    const pins: ReconPin[] = [];
    for (const ip of ips) {
      try {
        const intel = await ipIntel(ip);
        const p = pinFromIpIntel(intel);
        if (p) pins.push(p);
      } catch { /* 单个失败不影响其余 */ }
    }
    setBusy(false);
    if (pins.length) {
      useReconStore.getState().addPins(pins);
      const first = pins[0];
      useMapStore.getState().flyTo(first.lat, first.lon, 11);
    } else {
      setDns({ error: tx("locateNoneFailed") });
    }
  };

  const r = st.result;
  const aRecords = r?.answers.filter((a) => a.type === "A" || a.type === "AAAA") ?? [];
  return (
    <Section title={tx("dnsTitle")} note={tx("dnsNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="example.com" style={inputStyle} />
        <select value={st.type} onChange={(e) => setType(e.target.value)} style={{
          ...inputStyle, flex: "0 0 64px", cursor: "pointer",
        }}>
          {DNS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button onClick={run} style={runBtnStyle}>{tx("dnsRun")}</button>
      </div>
      <Loading on={st.loading} text={tx("loading")} />
      <ErrorLine error={st.error} />
      {r && (
        <>
          <div style={{ fontSize: 9.5, color: "var(--text-3)", marginBottom: 4 }}>
            {r.source} · {r.resolver_note}
          </div>
          {aRecords.length > 1 && (
            <button onClick={locateAll} disabled={busy} style={{
              ...runBtnStyle, marginBottom: 6, opacity: busy ? 0.5 : 1,
            }}>{busy ? tx("locating") : tx("locateAllA", { n: aRecords.length })}</button>
          )}
          {r.answers.length === 0 && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>{tx("dnsNoRecords", { qtype: r.qtype })}</div>
          )}
          {r.answers.map((a, i) => (
            <div key={i} style={cardStyle}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 9, padding: "1px 5px", border: "1px solid var(--border-2)", color: "var(--accent-hi)" }}>{a.type}</span>
                <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", wordBreak: "break-all", flex: 1, color: "var(--text-1)" }}>{a.data}</span>
                {(a.type === "A" || a.type === "AAAA") && (
                  <PinBtn onClick={() => locateOne(a.data)} label={tx("pinLabel")} />
                )}
              </div>
              {a.ttl != null && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>TTL {a.ttl}s</div>
              )}
            </div>
          ))}
        </>
      )}
    </Section>
  );
}

// ── IP 情报 ──────────────────────────────────────────────────────────────────

function IpTool() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const st = useReconStore((s) => s.ip);
  const setQ = useReconStore((s) => s.setIpQuery);
  const setIp = useReconStore((s) => s.setIp);
  const pinFly = usePinFly();

  const run = async () => {
    const q = st.query.trim();
    if (!q) return;
    setIp({ loading: true, error: null, result: null });
    try {
      const r = await ipIntel(q);
      setIp({ result: r, loading: false });
    } catch (e) {
      setIp({ error: apiErr(e, tx), loading: false });
    }
  };

  const r = st.result as IpIntel | null;
  return (
    <Section title={tx("ipTitle")} note={tx("ipNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="8.8.8.8" style={inputStyle} />
        <button onClick={run} style={runBtnStyle}>{tx("run")}</button>
      </div>
      <Loading on={st.loading} text={tx("loading")} />
      <ErrorLine error={st.error} />
      {r && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.ip}</div>
            {r.lat != null && r.lon != null && (
              <PinBtn onClick={() => { const p = pinFromIpIntel(r); if (p) pinFly(p); }} label={tx("pinLabel")} />
            )}
          </div>
          <Row label={tx("labelLocation")} value={[r.city, r.region, r.country].filter(Boolean).join(", ") || "—"} />
          <Row label="ASN" value={r.asn != null ? `AS${r.asn}` : "—"} />
          <Row label={tx("labelOrg")} value={r.org ?? r.isp ?? "—"} />
          <Row label={tx("labelSource")} value={`${r.source} · ${r.precision}`} />
        </div>
      )}
    </Section>
  );
}

// ── WHOIS ────────────────────────────────────────────────────────────────────

function WhoisTool() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const st = useReconStore((s) => s.whois);
  const setQ = useReconStore((s) => s.setWhoisQuery);
  const setWhois = useReconStore((s) => s.setWhois);
  const pinFly = usePinFly();

  const run = async () => {
    const q = st.query.trim();
    if (!q) return;
    setWhois({ loading: true, error: null, result: null });
    try {
      const r = await whoisLookup(q);
      setWhois({ result: r, loading: false });
    } catch (e) {
      setWhois({ error: apiErr(e, tx), loading: false });
    }
  };

  const r = st.result as WhoisResult | null;
  const cent = r?.registrant_centroid ?? null;
  return (
    <Section title={tx("whoisTitle")} note={tx("whoisNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="example.com / 8.8.8.8" style={inputStyle} />
        <button onClick={run} style={runBtnStyle}>{tx("run")}</button>
      </div>
      <Loading on={st.loading} text={tx("loading")} />
      <ErrorLine error={st.error} />
      {r && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.query}</div>
            {cent && <PinBtn onClick={() => { const p = pinFromWhoisCountry(r.query, cent, r.registrar); if (p) pinFly(p); }} label={tx("pinLabel")} />}
          </div>
          <Row label={tx("labelSource")} value={r.source ?? "—"} />
          {r.kind === "domain" ? (
            <>
              <Row label={tx("labelRegistrar")} value={r.registrar ?? "—"} />
              <Row label={tx("labelRegistered")} value={r.created ?? "—"} />
              <Row label={tx("labelExpires")} value={r.expires ?? "—"} />
              {r.nameservers.length > 0 && <Row label="NS" value={r.nameservers.slice(0, 4).join(", ")} />}
              {r.registrant?.org && <Row label={tx("labelRegistrant")} value={r.registrant.org} />}
              {r.registrant?.country && <Row label={tx("labelRegistrantCountry")} value={r.registrant.country} />}
              {r.registrant_note && (
                <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>{r.registrant_note}</div>
              )}
            </>
          ) : (
            <>
              <Row label={tx("labelNetworkName")} value={r.network_name ?? "—"} />
              <Row label={tx("labelCountry")} value={r.country ?? "—"} />
              {r.range && <Row label={tx("labelRange")} value={`${r.range[0] ?? "?"} ~ ${r.range[1] ?? "?"}`} />}
            </>
          )}
          {cent && (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>
              {tx("locateCaliber", { country: cent.country_name })}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

// ── SSL 证书 ─────────────────────────────────────────────────────────────────

function SslTool() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const st = useReconStore((s) => s.ssl);
  const setQ = useReconStore((s) => s.setSslQuery);
  const setPort = useReconStore((s) => s.setSslPort);
  const setSsl = useReconStore((s) => s.setSsl);
  const pinFly = usePinFly();

  const run = async () => {
    const q = st.query.trim();
    if (!q) return;
    setSsl({ loading: true, error: null, result: null });
    try {
      const r = await sslCheck(q, st.port);
      setSsl({ result: r, loading: false });
    } catch (e) {
      setSsl({ error: apiErr(e, tx), loading: false });
    }
  };

  const r = st.result;
  return (
    <Section title={tx("sslTitle")} note={tx("sslNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="example.com" style={inputStyle} />
        <select value={st.port} onChange={(e) => setPort(e.target.value)} style={{
          ...inputStyle, flex: "0 0 68px", cursor: "pointer",
        }}>
          <option value="443">443</option>
          <option value="8443">8443</option>
        </select>
        <button onClick={run} style={runBtnStyle}>{tx("sslRun")}</button>
      </div>
      <Loading on={st.loading} text={tx("loading")} />
      <ErrorLine error={st.error} />
      {r && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.host}:{r.port}</div>
            {r.geo && <PinBtn onClick={() => { const p = pinFromIpIntel(r.geo!, "host"); if (p) pinFly(p); }} label={tx("pinLabel")} />}
          </div>
          <Row label={tx("labelIssuedTo")} value={[r.leaf.subject_cn, r.leaf.subject_org].filter(Boolean).join(" / ") || "—"} />
          <Row label={tx("labelIssuer")} value={[r.leaf.issuer_cn, r.leaf.issuer_org].filter(Boolean).join(" / ") || "—"} />
          <Row label={tx("labelValidity")} value={`${(r.leaf.not_before ?? "").slice(0, 10)} → ${(r.leaf.not_after ?? "").slice(0, 10)}`} />
          <Row label={tx("labelDaysLeft")} value={r.leaf.days_left >= 0 ? tx("daysLeft", { n: r.leaf.days_left }) : tx("expiredDays", { n: -r.leaf.days_left })} />
          {r.leaf.san_dns.length > 0 && <Row label="SAN" value={tx("sanItems", { n: r.leaf.san_dns.length, list: r.leaf.san_dns.slice(0, 4).join(", ") })} />}
          {r.leaf.signature_algorithm && <Row label={tx("labelSigAlg")} value={r.leaf.signature_algorithm} />}
          <Row label={tx("labelChainDepth")} value={tx("chainDepth", { n: Math.max(r.chain.length, 1) })} />
          {r.verify_error && (
            <div style={{ fontSize: 10, color: "var(--red)", marginTop: 4 }}>{tx("verifyFailed", { err: r.verify_error })}</div>
          )}
          {r.warnings.map((w, i) => (
            <div key={i} style={{ fontSize: 10, color: "var(--red)", marginTop: 3 }}>⚠ {w}</div>
          ))}
        </div>
      )}
    </Section>
  );
}

// ── CVE ──────────────────────────────────────────────────────────────────────

const SEV_COLOR: Record<string, string> = {
  LOW: "#8bd450", MEDIUM: "#e8c14a", HIGH: "#f0883e", CRITICAL: "#f0524a",
};

function CveTool() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const st = useReconStore((s) => s.cve);
  const setQ = useReconStore((s) => s.setCveQuery);
  const setSev = useReconStore((s) => s.setCveSeverity);
  const setCve = useReconStore((s) => s.setCve);

  const run = async () => {
    const q = st.query.trim();
    if (!q) return;
    setCve({ loading: true, error: null, result: null });
    try {
      const r = await cveSearch(q, 20, st.severity);
      setCve({ result: r, loading: false });
    } catch (e) {
      setCve({ error: apiErr(e, tx), loading: false });
    }
  };

  const r = st.result;
  return (
    <Section title={tx("cveTitle")} note={tx("cveNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder={tx("cvePlaceholder")} style={inputStyle} />
        <select value={st.severity} onChange={(e) => setSev(e.target.value)} style={{
          ...inputStyle, flex: "0 0 92px", cursor: "pointer",
        }}>
          {SEVERITY_IDS.map((s) => <option key={s} value={s}>{s === "" ? tx("sevAll") : s}</option>)}
        </select>
        <button onClick={run} style={runBtnStyle}>{tx("cveRun")}</button>
      </div>
      <Loading on={st.loading} text={tx("loading")} />
      <ErrorLine error={st.error} />
      {r && (
        <>
          <div className="section-label" style={{ marginBottom: 6 }}>
            {tx("matches", { n: r.total })}{r.rate_limited ? tx("rateLimitedSuffix") : ""}
          </div>
          {r.items.length === 0 && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>{tx("noMatches")}</div>
          )}
          {r.items.map((it) => (
            <div key={it.id} style={{ ...cardStyle, borderLeftColor: SEV_COLOR[it.cvss.severity ?? ""] ?? "var(--border-2)" }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{it.id}</span>
                {it.cvss.severity && (
                  <span style={{ fontSize: 9, padding: "1px 5px", border: `1px solid ${SEV_COLOR[it.cvss.severity]}`, color: SEV_COLOR[it.cvss.severity] }}>
                    {it.cvss.severity}{it.cvss.base != null ? ` ${it.cvss.base}` : ""}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 3, lineHeight: 1.45 }}>
                {it.description.length > 180 ? `${it.description.slice(0, 180)}…` : it.description}
              </div>
              {it.references[0] && (
                <a href={it.references[0]} target="_blank" rel="noreferrer"
                  style={{ fontSize: 9.5, color: "var(--accent-hi)", wordBreak: "break-all" }}>
                  {it.references[0]}
                </a>
              )}
            </div>
          ))}
        </>
      )}
    </Section>
  );
}

// ── 加密钱包 ─────────────────────────────────────────────────────────────────

function OfacBadge({ listed, asset, source, tx }: {
  listed: boolean; asset: string; source: string;
  tx: (id: string, values?: Record<string, string | number>) => string;
}) {
  if (!listed) {
    return <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3 }}>{tx("ofacMiss", { asset })}</div>;
  }
  return (
    <div style={{ fontSize: 10.5, color: "var(--red)", fontWeight: 700, marginTop: 4 }}>
      {tx("ofacHit", { asset, source })}
    </div>
  );
}

function WalletTool() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const btc = useReconStore((s) => s.btc);
  const eth = useReconStore((s) => s.eth);
  const setBtcQ = useReconStore((s) => s.setBtcQuery);
  const setBtc = useReconStore((s) => s.setBtc);
  const setEthQ = useReconStore((s) => s.setEthQuery);
  const setEth = useReconStore((s) => s.setEth);

  const runBtc = async () => {
    const q = btc.query.trim();
    if (!q) return;
    setBtc({ loading: true, error: null, result: null });
    try { setBtc({ result: await btcWallet(q), loading: false }); }
    catch (e) { setBtc({ error: apiErr(e, tx), loading: false }); }
  };
  const runEth = async () => {
    const q = eth.query.trim();
    if (!q) return;
    setEth({ loading: true, error: null, result: null });
    try { setEth({ result: await ethWallet(q), loading: false }); }
    catch (e) { setEth({ error: apiErr(e, tx), loading: false }); }
  };

  return (
    <Section title={tx("walletTitle")} note={tx("walletNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={btc.query} onChange={(e) => setBtcQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") runBtc(); }}
          placeholder={tx("btcPlaceholder")} style={inputStyle} />
        <button onClick={runBtc} style={runBtnStyle}>{tx("track")}</button>
      </div>
      <Loading on={btc.loading} text={tx("loading")} />
      <ErrorLine error={btc.error} />
      {btc.result && (
        <div style={{ ...cardStyle, borderLeftColor: btc.result.ofac.listed ? "var(--red)" : "var(--accent)" }}>
          <Row label={tx("labelBalance")} value={`${btc.result.balance_btc} BTC`} />
          <Row label={tx("labelTotalReceived")} value={`${btc.result.received_btc} BTC`} />
          <Row label={tx("labelTotalSent")} value={`${btc.result.sent_btc} BTC`} />
          <Row label={tx("labelTxCount")} value={`${btc.result.tx_count}${btc.result.mempool_tx_count ? tx("pendingSuffix", { n: btc.result.mempool_tx_count }) : ""}`} />
          <OfacBadge listed={btc.result.ofac.listed} asset={btc.result.ofac.asset} source={btc.result.ofac.source} tx={tx} />
          {btc.result.recent_txs.slice(0, 5).map((t) => (
            <Row key={t.txid ?? Math.random()} label={t.confirmed ? tx("txConfirmed") : tx("txPending")}
              value={`${t.net_btc >= 0 ? "+" : ""}${t.net_btc} BTC · ${(t.txid ?? "").slice(0, 12)}…`} />
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 6, margin: "10px 0 6px" }}>
        <input value={eth.query} onChange={(e) => setEthQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") runEth(); }}
          placeholder={tx("ethPlaceholder")} style={inputStyle} />
        <button onClick={runEth} style={runBtnStyle}>{tx("track")}</button>
      </div>
      <Loading on={eth.loading} text={tx("loading")} />
      <ErrorLine error={eth.error} />
      {eth.result && (
        <div style={{ ...cardStyle, borderLeftColor: eth.result.ofac.listed ? "var(--red)" : "var(--accent)" }}>
          <Row label={tx("labelBalance")} value={eth.result.balance_eth != null ? `${eth.result.balance_eth} ETH` : "—"} />
          <Row label={tx("labelType")} value={eth.result.is_contract ? tx("contractAddress") : tx("externalAccount")} />
          {eth.result.tx_count != null && <Row label={tx("labelTxCount")} value={String(eth.result.tx_count)} />}
          <OfacBadge listed={eth.result.ofac.listed} asset={eth.result.ofac.asset} source={eth.result.ofac.source} tx={tx} />
          {eth.result.recent_txs.slice(0, 5).map((t) => (
            <Row key={t.hash ?? Math.random()} label={tx("txConfirmed")}
              value={`${t.value_eth ?? "?"} ETH · ${t.status ?? "—"} · ${(t.hash ?? "").slice(0, 12)}…`} />
          ))}
        </div>
      )}
    </Section>
  );
}

// ── 面板主体 ─────────────────────────────────────────────────────────────────

export default function ReconPanel() {
  const tx = useCatalog(RECON_PANEL_TEXT, "reconPanel");
  const pinCount = useReconStore((s) => s.pins.length);
  const clearPins = useReconStore((s) => s.clearPins);
  const flyTo = useMapStore((s) => s.flyTo);

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        {tx("intro", { layer: RECON_LAYER_ID, count: pinCount })}
        {pinCount > 0 && (
          <button onClick={clearPins} style={{
            fontSize: 9.5, marginLeft: 6, padding: "1px 6px", cursor: "pointer",
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
          }}>{tx("clearAllPins")}</button>
        )}
      </div>

      <DnsTool />
      <IpTool />
      <WhoisTool />
      <SslTool />
      <CveTool />
      <WalletTool />
      <ThreatIntelSection />

      {pinCount > 0 && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>
          {tx("pinsHint")}
          <button onClick={() => flyTo(30, 40, 1.6)} style={{
            fontSize: 9.5, marginLeft: 6, padding: "1px 6px", cursor: "pointer",
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
          }}>{tx("zoomGlobal")}</button>
        </div>
      )}
    </div>
  );
}

// ── 错误兜底：后端 detail 保留原文，只有本地兜底消息随语言 ─────────────────────

type ApiErrTx = (id: string) => string;

function apiErr(e: unknown, tx: ApiErrTx): string {
  // 演示模式读不到快照：不叫用户重试（isDemo 为编译期常量，普通构建下分支摇掉）
  if (isDemo) return demoText("unavailableQuery") ?? "";
  const r = (e as { response?: { data?: { detail?: unknown } } } | null)?.response;
  const d = r?.data?.detail;
  if (typeof d === "string") return d;
  if (d != null) return JSON.stringify(d);
  return tx("apiErrorFallback");
}
