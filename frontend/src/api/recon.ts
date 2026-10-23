/** RECON 网络情报工具箱的类型化客户端（后端 /recon 路由）。 */

import apiClient from "./client";

export interface DnsAnswer {
  type: string;
  ttl: number | null;
  data: string;
}
export interface DnsResult {
  name: string;
  qtype: string;
  answers: DnsAnswer[];
  source: string;
  resolver_note: string;
}

export interface IpIntel {
  ip: string;
  lat: number | null;
  lon: number | null;
  city: string | null;
  region: string | null;
  country: string | null;
  country_code: string | null;
  asn: number | null;
  org: string | null;
  isp: string | null;
  timezone: string | null;
  source: string;
  precision: string;
}

export interface WhoisResult {
  query: string;
  kind: "domain" | "ip";
  source: string | null;
  registrar: string | null;
  created: string | null;
  expires: string | null;
  updated: string | null;
  nameservers: string[];
  status: string[];
  network_name?: string | null;
  country?: string | null;
  range?: [string | null, string | null];
  registrant: { org?: string | null; city?: string | null; country?: string | null } | null;
  registrant_note?: string;
  registrant_centroid: { code: string; country_name: string; lat: number; lon: number } | null;
}

export interface CertInfo {
  subject_cn: string | null;
  subject_org: string | null;
  issuer_cn: string | null;
  issuer_org: string | null;
  not_before: string | null;
  not_after: string | null;
  days_left: number;
  san_dns: string[];
  signature_algorithm: string | null;
  serial: string;
}
export interface SslResult {
  host: string;
  port: number;
  leaf: CertInfo;
  chain: CertInfo[];
  verify_error: string | null;
  warnings: string[];
  geo: IpIntel | null;
}

export interface CveItem {
  id: string;
  published: string | null;
  status: string | null;
  description: string;
  cvss: { base: number | null; severity: string | null; vector: string | null };
  references: string[];
}
export interface CveResult {
  keyword: string;
  total: number;
  items: CveItem[];
  rate_limited: boolean;
}

export interface OfacCheck {
  listed: boolean;
  asset: string;
  source: string;
}
export interface BtcWallet {
  address: string;
  received_btc: number;
  sent_btc: number;
  balance_btc: number;
  tx_count: number;
  mempool_tx_count: number;
  recent_txs: {
    txid: string | null;
    time: number | null;
    confirmed: boolean;
    recv_btc: number;
    sent_btc: number;
    net_btc: number;
  }[];
  ofac: OfacCheck;
}
export interface EthWallet {
  address: string;
  balance_eth: number | null;
  tx_count: string | number | null;
  token_transfers_count: string | number | null;
  is_contract: boolean;
  recent_txs: {
    hash: string | null;
    value_eth: number | null;
    time: string | null;
    from: string | null;
    to: string | null;
    status: string | null;
  }[];
  ofac: OfacCheck;
}

const LONG = { timeout: 25000 };

export const dnsLookup = (name: string, type: string) =>
  apiClient.get<DnsResult>("/recon/dns", { params: { name, type }, ...LONG }).then((r) => r.data);
export const ipIntel = (ip: string) =>
  apiClient.get<IpIntel>("/recon/ipintel", { params: { ip }, ...LONG }).then((r) => r.data);
export const whoisLookup = (query: string) =>
  apiClient.get<WhoisResult>("/recon/whois", { params: { query }, ...LONG }).then((r) => r.data);
export const sslCheck = (host: string, port: string) =>
  apiClient.get<SslResult>("/recon/ssl", { params: { host, port }, ...LONG }).then((r) => r.data);
export const cveSearch = (keyword: string, results: number, severity: string) =>
  apiClient.get<CveResult>("/recon/cve", { params: { keyword, results, severity: severity || undefined }, ...LONG }).then((r) => r.data);
export const btcWallet = (address: string) =>
  apiClient.get<BtcWallet>("/recon/wallet/btc", { params: { address }, ...LONG }).then((r) => r.data);
export const ethWallet = (address: string) =>
  apiClient.get<EthWallet>("/recon/wallet/eth", { params: { address }, ...LONG }).then((r) => r.data);

// ── 网络威胁态势（OSINT）：CISA KEV + NVD 最近 CVE ────────────────────────────

export interface KevItem {
  cve: string;
  vendor: string | null;
  product: string | null;
  name: string | null;
  date_added: string | null;
  due_date: string | null;
  due_overdue: boolean | null;
  ransomware: boolean;
  forensic_triage: boolean;
  cwes: string[];
  description: string | null;
  action: string | null;
  notes: string | null;
}

export interface KevSummary {
  total: number | null;
  ransomware_linked: number | null;
  forensic_triage: number | null;
  recent_count: number | null;
  catalog_version: string | null;
  released: string | null;
}

export interface KevResponse {
  summary: KevSummary;
  items: KevItem[];
  days: number;
  source: string;
  note: string;
}

export interface RecentCveItem {
  id: string;
  published: string | null;
  status: string | null;
  description: string;
  cvss: { base: number | null; severity: string | null; vector: string | null };
  references: string[];
}

export interface RecentCveResponse {
  days: number;
  start: string;
  end: string;
  total: number;
  items: RecentCveItem[];
  rate_limited: boolean;
  source: string;
  note: string;
}

export const fetchThreatKev = (days: number, limit: number) =>
  apiClient.get<KevResponse>("/recon/threat/kev", { params: { days, limit }, ...LONG }).then((r) => r.data);
export const fetchThreatRecent = (days: number, limit: number, severity: string) =>
  apiClient.get<RecentCveResponse>("/recon/threat/recent", {
    params: { days, limit, severity: severity || undefined }, ...LONG,
  }).then((r) => r.data);
