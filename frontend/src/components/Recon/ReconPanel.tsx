/**
 * RECON 网络情报面板（与「制裁检索」同设计语言）：DNS / IP 情报 / WHOIS / SSL
 * 证书 / CVE / 加密钱包+OFAC 比对，全部被动查询。
 *
 * 地图集成约定：一切有真实坐标的结果（IP 情报、DNS A/AAAA 解析定位、WHOIS 注册国、
 * SSL 证书主机）行内有「定位」按钮——打 pin 到 osint-recon 图层并 flyTo；
 * 无地理属性的结果（CVE/钱包）不编造坐标。口径随行注明：IP 为城市级估算，
 * WHOIS 注册地≠实际运营地。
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
import ThreatIntelSection from "./ThreatIntelSection";

const DNS_TYPES = ["A", "AAAA", "MX", "NS", "TXT", "CNAME", "SOA"];
const SEVERITIES = [
  { id: "", name: "全部" }, { id: "LOW", name: "LOW" }, { id: "MEDIUM", name: "MEDIUM" },
  { id: "HIGH", name: "HIGH" }, { id: "CRITICAL", name: "CRITICAL" },
];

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

function apiErr(e: unknown): string {
  const r = (e as { response?: { data?: { detail?: unknown } } } | null)?.response;
  const d = r?.data?.detail;
  if (typeof d === "string") return d;
  if (d != null) return JSON.stringify(d);
  return "查询失败，请稍后重试";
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

function PinBtn({ onClick, label = "定位" }: { onClick: () => void; label?: string }) {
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

function Loading({ on }: { on: boolean }) {
  if (!on) return null;
  return <div style={{ color: "var(--text-3)", fontSize: 11, margin: "4px 0" }}>查询中…（部分信源较慢）</div>;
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
      setDns({ error: apiErr(e), loading: false });
    }
  };

  const locateOne = async (ip: string) => {
    try {
      const intel = await ipIntel(ip);
      const pin = pinFromIpIntel(intel);
      if (pin) pinFly(pin);
    } catch (e) {
      setDns({ error: apiErr(e) });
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
      setDns({ error: "未能定位任何记录（信源不可达或均为无坐标结果）" });
    }
  };

  const r = st.result;
  const aRecords = r?.answers.filter((a) => a.type === "A" || a.type === "AAAA") ?? [];
  return (
    <Section title="DNS 解析" note="经 DoH 公共解析器（Google→Cloudflare 兜底）。A/AAAA 记录可定位到地图。">
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="example.com" style={inputStyle} />
        <select value={st.type} onChange={(e) => setType(e.target.value)} style={{
          ...inputStyle, flex: "0 0 64px", cursor: "pointer",
        }}>
          {DNS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button onClick={run} style={runBtnStyle}>解析</button>
      </div>
      <Loading on={st.loading} />
      <ErrorLine error={st.error} />
      {r && (
        <>
          <div style={{ fontSize: 9.5, color: "var(--text-3)", marginBottom: 4 }}>
            {r.source} · {r.resolver_note}
          </div>
          {aRecords.length > 1 && (
            <button onClick={locateAll} disabled={busy} style={{
              ...runBtnStyle, marginBottom: 6, opacity: busy ? 0.5 : 1,
            }}>{busy ? "定位中…" : `定位全部 A/AAAA（${aRecords.length} 条，≤8）`}</button>
          )}
          {r.answers.length === 0 && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>无 {r.qtype} 记录。</div>
          )}
          {r.answers.map((a, i) => (
            <div key={i} style={cardStyle}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 9, padding: "1px 5px", border: "1px solid var(--border-2)", color: "var(--accent-hi)" }}>{a.type}</span>
                <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", wordBreak: "break-all", flex: 1, color: "var(--text-1)" }}>{a.data}</span>
                {(a.type === "A" || a.type === "AAAA") && (
                  <PinBtn onClick={() => locateOne(a.data)} />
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
      setIp({ error: apiErr(e), loading: false });
    }
  };

  const r = st.result as IpIntel | null;
  return (
    <Section title="IP 情报" note="地理/ASN/运营方。城市级估算口径（±数十公里），非精确位置。">
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="8.8.8.8" style={inputStyle} />
        <button onClick={run} style={runBtnStyle}>查询</button>
      </div>
      <Loading on={st.loading} />
      <ErrorLine error={st.error} />
      {r && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.ip}</div>
            {r.lat != null && r.lon != null && (
              <PinBtn onClick={() => { const p = pinFromIpIntel(r); if (p) pinFly(p); }} />
            )}
          </div>
          <Row label="位置" value={[r.city, r.region, r.country].filter(Boolean).join(", ") || "—"} />
          <Row label="ASN" value={r.asn != null ? `AS${r.asn}` : "—"} />
          <Row label="运营方" value={r.org ?? r.isp ?? "—"} />
          <Row label="来源" value={`${r.source} · ${r.precision}`} />
        </div>
      )}
    </Section>
  );
}

// ── WHOIS ────────────────────────────────────────────────────────────────────

function WhoisTool() {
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
      setWhois({ error: apiErr(e), loading: false });
    }
  };

  const r = st.result as WhoisResult | null;
  const cent = r?.registrant_centroid ?? null;
  return (
    <Section title="WHOIS / RDAP" note="域名或 IP 注册信息。注册国可打国家级 pin——注册地≠实际运营地。">
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="example.com / 8.8.8.8" style={inputStyle} />
        <button onClick={run} style={runBtnStyle}>查询</button>
      </div>
      <Loading on={st.loading} />
      <ErrorLine error={st.error} />
      {r && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.query}</div>
            {cent && <PinBtn onClick={() => { const p = pinFromWhoisCountry(r.query, cent, r.registrar); if (p) pinFly(p); }} />}
          </div>
          <Row label="来源" value={r.source ?? "—"} />
          {r.kind === "domain" ? (
            <>
              <Row label="注册商" value={r.registrar ?? "—"} />
              <Row label="注册" value={r.created ?? "—"} />
              <Row label="到期" value={r.expires ?? "—"} />
              {r.nameservers.length > 0 && <Row label="NS" value={r.nameservers.slice(0, 4).join(", ")} />}
              {r.registrant?.org && <Row label="注册人" value={r.registrant.org} />}
              {r.registrant?.country && <Row label="注册地" value={r.registrant.country} />}
              {r.registrant_note && (
                <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>{r.registrant_note}</div>
              )}
            </>
          ) : (
            <>
              <Row label="网段名" value={r.network_name ?? "—"} />
              <Row label="国家" value={r.country ?? "—"} />
              {r.range && <Row label="范围" value={`${r.range[0] ?? "?"} ~ ${r.range[1] ?? "?"}`} />}
            </>
          )}
          {cent && (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>
              定位口径：{cent.country_name} 国家质心（国家级）
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

// ── SSL 证书 ─────────────────────────────────────────────────────────────────

function SslTool() {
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
      setSsl({ error: apiErr(e), loading: false });
    }
  };

  const r = st.result;
  return (
    <Section title="SSL / TLS 证书" note="直连目标端口取真实证书链并解析；结果附带主机 IP 的城市级定位。">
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
        <button onClick={run} style={runBtnStyle}>检查</button>
      </div>
      <Loading on={st.loading} />
      <ErrorLine error={st.error} />
      {r && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{r.host}:{r.port}</div>
            {r.geo && <PinBtn onClick={() => { const p = pinFromIpIntel(r.geo!, "host"); if (p) pinFly(p); }} />}
          </div>
          <Row label="颁发给" value={[r.leaf.subject_cn, r.leaf.subject_org].filter(Boolean).join(" / ") || "—"} />
          <Row label="颁发者" value={[r.leaf.issuer_cn, r.leaf.issuer_org].filter(Boolean).join(" / ") || "—"} />
          <Row label="有效期" value={`${(r.leaf.not_before ?? "").slice(0, 10)} → ${(r.leaf.not_after ?? "").slice(0, 10)}`} />
          <Row label="剩余" value={r.leaf.days_left >= 0 ? `${r.leaf.days_left} 天` : `已过期 ${-r.leaf.days_left} 天`} />
          {r.leaf.san_dns.length > 0 && <Row label="SAN" value={`${r.leaf.san_dns.length} 项：${r.leaf.san_dns.slice(0, 4).join(", ")}`} />}
          {r.leaf.signature_algorithm && <Row label="签名算法" value={r.leaf.signature_algorithm} />}
          <Row label="链深度" value={`${Math.max(r.chain.length, 1)} 级`} />
          {r.verify_error && (
            <div style={{ fontSize: 10, color: "var(--red)", marginTop: 4 }}>验证失败：{r.verify_error}</div>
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
      setCve({ error: apiErr(e), loading: false });
    }
  };

  const r = st.result;
  return (
    <Section title="CVE 漏洞检索" note="NVD API 2.0（免密钥限流 5 次/30 秒）。无地理属性，不打点。">
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={st.query} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="产品/组件关键字" style={inputStyle} />
        <select value={st.severity} onChange={(e) => setSev(e.target.value)} style={{
          ...inputStyle, flex: "0 0 92px", cursor: "pointer",
        }}>
          {SEVERITIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button onClick={run} style={runBtnStyle}>检索</button>
      </div>
      <Loading on={st.loading} />
      <ErrorLine error={st.error} />
      {r && (
        <>
          <div className="section-label" style={{ marginBottom: 6 }}>
            匹配 {r.total} 条{r.rate_limited ? "（免密钥限流中）" : ""}
          </div>
          {r.items.length === 0 && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>未找到匹配项。</div>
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

function OfacBadge({ listed, asset, source }: { listed: boolean; asset: string; source: string }) {
  if (!listed) {
    return <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3 }}>OFAC 比对：未命中（{asset}）</div>;
  }
  return (
    <div style={{ fontSize: 10.5, color: "var(--red)", fontWeight: 700, marginTop: 4 }}>
      ⚠ OFAC 制裁地址（{asset}）· {source}
    </div>
  );
}

function WalletTool() {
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
    catch (e) { setBtc({ error: apiErr(e), loading: false }); }
  };
  const runEth = async () => {
    const q = eth.query.trim();
    if (!q) return;
    setEth({ loading: true, error: null, result: null });
    try { setEth({ result: await ethWallet(q), loading: false }); }
    catch (e) { setEth({ error: apiErr(e), loading: false }); }
  };

  return (
    <Section title="加密钱包追踪" note="BTC（blockstream.info）/ ETH（Blockscout）余额与近期交易，自动比对 OFAC 制裁地址清单。无地理属性，不打点。">
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input value={btc.query} onChange={(e) => setBtcQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") runBtc(); }}
          placeholder="BTC 地址（bc1… / 1… / 3…）" style={inputStyle} />
        <button onClick={runBtc} style={runBtnStyle}>追踪</button>
      </div>
      <Loading on={btc.loading} />
      <ErrorLine error={btc.error} />
      {btc.result && (
        <div style={{ ...cardStyle, borderLeftColor: btc.result.ofac.listed ? "var(--red)" : "var(--accent)" }}>
          <Row label="余额" value={`${btc.result.balance_btc} BTC`} />
          <Row label="累计收入" value={`${btc.result.received_btc} BTC`} />
          <Row label="累计支出" value={`${btc.result.sent_btc} BTC`} />
          <Row label="交易数" value={`${btc.result.tx_count}${btc.result.mempool_tx_count ? ` (+${btc.result.mempool_tx_count} 待确认)` : ""}`} />
          <OfacBadge listed={btc.result.ofac.listed} asset={btc.result.ofac.asset} source={btc.result.ofac.source} />
          {btc.result.recent_txs.slice(0, 5).map((t) => (
            <Row key={t.txid ?? Math.random()} label={t.confirmed ? "交易" : "待确认"}
              value={`${t.net_btc >= 0 ? "+" : ""}${t.net_btc} BTC · ${(t.txid ?? "").slice(0, 12)}…`} />
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 6, margin: "10px 0 6px" }}>
        <input value={eth.query} onChange={(e) => setEthQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") runEth(); }}
          placeholder="ETH 地址（0x…）" style={inputStyle} />
        <button onClick={runEth} style={runBtnStyle}>追踪</button>
      </div>
      <Loading on={eth.loading} />
      <ErrorLine error={eth.error} />
      {eth.result && (
        <div style={{ ...cardStyle, borderLeftColor: eth.result.ofac.listed ? "var(--red)" : "var(--accent)" }}>
          <Row label="余额" value={eth.result.balance_eth != null ? `${eth.result.balance_eth} ETH` : "—"} />
          <Row label="类型" value={eth.result.is_contract ? "合约地址" : "外部账户"} />
          {eth.result.tx_count != null && <Row label="交易数" value={String(eth.result.tx_count)} />}
          <OfacBadge listed={eth.result.ofac.listed} asset={eth.result.ofac.asset} source={eth.result.ofac.source} />
          {eth.result.recent_txs.slice(0, 5).map((t) => (
            <Row key={t.hash ?? Math.random()} label="交易"
              value={`${t.value_eth ?? "?"} ETH · ${t.status ?? "—"} · ${(t.hash ?? "").slice(0, 12)}…`} />
          ))}
        </div>
      )}
    </Section>
  );
}

// ── 面板主体 ─────────────────────────────────────────────────────────────────

export default function ReconPanel() {
  const pinCount = useReconStore((s) => s.pins.length);
  const clearPins = useReconStore((s) => s.clearPins);
  const flyTo = useMapStore((s) => s.flyTo);

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        被动网络情报工具箱（全部免密钥信源，无端口扫描）。有坐标的结果经「定位」按钮
        打到地图「RECON 定位结果」图层（{RECON_LAYER_ID}，当前 {pinCount} 个 pin）。
        {pinCount > 0 && (
          <button onClick={clearPins} style={{
            fontSize: 9.5, marginLeft: 6, padding: "1px 6px", cursor: "pointer",
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
          }}>清空全部定位</button>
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
          提示：图层未开启时首次「定位」会自动打开「RECON 定位结果」图层；
          也可随时在图层面板「网络情报」分组手动开关。
          <button onClick={() => flyTo(30, 40, 1.6)} style={{
            fontSize: 9.5, marginLeft: 6, padding: "1px 6px", cursor: "pointer",
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-3)",
          }}>缩放到全球</button>
        </div>
      )}
    </div>
  );
}
