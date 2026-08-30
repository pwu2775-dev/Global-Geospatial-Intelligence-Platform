/**
 * RECON 网络情报工具箱状态：六工具各自的查询/结果/加载态（切侧栏标签页不丢），
 * 以及跨工具共享的地图 pin 集（osint-recon 图层的数据源）。
 *
 * pin 只在用户点「定位」时产生（或 DNS 的「定位全部 A/AAAA」批量动作），
 * 不做任何自动打点。首个 pin 入库时自动激活 osint-recon 图层，让查询者
 * 不用再手动去图层面板找开关。
 */

import { create } from "zustand";
import type {
  BtcWallet, CveResult, DnsResult, EthWallet, IpIntel, SslResult, WhoisResult,
} from "../api/recon";
import { mergePins, type ReconPin } from "../utils/reconPins";
import { useMapStore } from "./mapStore";

export const RECON_LAYER_ID = "osint-recon";

interface QueryState<T> {
  result: T | null;
  loading: boolean;
  error: string | null;
}

interface ReconState {
  pins: ReconPin[];
  addPins: (pins: ReconPin[]) => void;
  clearPins: () => void;

  dns: QueryState<DnsResult> & { query: string; type: string };
  ip: QueryState<IpIntel> & { query: string };
  whois: QueryState<WhoisResult> & { query: string };
  ssl: QueryState<SslResult> & { query: string; port: string };
  cve: QueryState<CveResult> & { query: string; severity: string };
  btc: QueryState<BtcWallet> & { query: string };
  eth: QueryState<EthWallet> & { query: string };

  setDnsQuery: (v: string) => void;
  setDnsType: (v: string) => void;
  setDns: (patch: Partial<QueryState<DnsResult>>) => void;
  setIpQuery: (v: string) => void;
  setIp: (patch: Partial<QueryState<IpIntel>>) => void;
  setWhoisQuery: (v: string) => void;
  setWhois: (patch: Partial<QueryState<WhoisResult>>) => void;
  setSslQuery: (v: string) => void;
  setSslPort: (v: string) => void;
  setSsl: (patch: Partial<QueryState<SslResult>>) => void;
  setCveQuery: (v: string) => void;
  setCveSeverity: (v: string) => void;
  setCve: (patch: Partial<QueryState<CveResult>>) => void;
  setBtcQuery: (v: string) => void;
  setBtc: (patch: Partial<QueryState<BtcWallet>>) => void;
  setEthQuery: (v: string) => void;
  setEth: (patch: Partial<QueryState<EthWallet>>) => void;
}

function makeTool<T>() {
  return { query: "", result: null, loading: false, error: null } as QueryState<T>;
}

export const useReconStore = create<ReconState>((set, get) => ({
  pins: [],
  addPins: (incoming) => {
    set({ pins: mergePins(get().pins, incoming) });
    // 首个 pin 落图时自动打开图层（已开则不动用户的开关状态）
    const ms = useMapStore.getState();
    if (!ms.activeLayerIds.has(RECON_LAYER_ID)) {
      ms.setActiveLayers([...ms.activeLayerIds, RECON_LAYER_ID]);
    }
  },
  clearPins: () => set({ pins: [] }),

  dns: { ...makeTool<DnsResult>(), query: "", type: "A" },
  ip: { ...makeTool<IpIntel>(), query: "" },
  whois: { ...makeTool<WhoisResult>(), query: "" },
  ssl: { ...makeTool<SslResult>(), query: "", port: "443" },
  cve: { ...makeTool<CveResult>(), query: "", severity: "" },
  btc: { ...makeTool<BtcWallet>(), query: "" },
  eth: { ...makeTool<EthWallet>(), query: "" },

  setDnsQuery: (v) => set((s) => ({ dns: { ...s.dns, query: v } })),
  setDnsType: (v) => set((s) => ({ dns: { ...s.dns, type: v } })),
  setDns: (patch) => set((s) => ({ dns: { ...s.dns, ...patch } })),
  setIpQuery: (v) => set((s) => ({ ip: { ...s.ip, query: v } })),
  setIp: (patch) => set((s) => ({ ip: { ...s.ip, ...patch } })),
  setWhoisQuery: (v) => set((s) => ({ whois: { ...s.whois, query: v } })),
  setWhois: (patch) => set((s) => ({ whois: { ...s.whois, ...patch } })),
  setSslQuery: (v) => set((s) => ({ ssl: { ...s.ssl, query: v } })),
  setSslPort: (v) => set((s) => ({ ssl: { ...s.ssl, port: v } })),
  setSsl: (patch) => set((s) => ({ ssl: { ...s.ssl, ...patch } })),
  setCveQuery: (v) => set((s) => ({ cve: { ...s.cve, query: v } })),
  setCveSeverity: (v) => set((s) => ({ cve: { ...s.cve, severity: v } })),
  setCve: (patch) => set((s) => ({ cve: { ...s.cve, ...patch } })),
  setBtcQuery: (v) => set((s) => ({ btc: { ...s.btc, query: v } })),
  setBtc: (patch) => set((s) => ({ btc: { ...s.btc, ...patch } })),
  setEthQuery: (v) => set((s) => ({ eth: { ...s.eth, query: v } })),
  setEth: (patch) => set((s) => ({ eth: { ...s.eth, ...patch } })),
}));
