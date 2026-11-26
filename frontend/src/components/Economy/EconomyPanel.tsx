/**
 * 侧栏「经济」面板：宏观 / 金融 / 能源 / 贸易指标。
 *
 * 免密钥即用：美国财政部（收益率+债务）、世界银行（主要经济体宏观）、UN Comtrade（贸易流）。
 * 需免费密钥：FRED（22 项美国宏观指标）、EIA（原油/天然气价格）—— 未配置时显示申请指引。
 *
 * 贸易流为按需加载（UN Comtrade preview 接口串行且较慢，首次约数十秒，之后服务端缓存 24h）。
 */

import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { ECONOMY_PANEL_TEXT } from "../../i18n/catalogs/economyPanelUi";
import { useEffect, useState } from "react";
import apiClient from "../../api/client";
import ForexPanel from "./ForexPanel";
import NasdaqPanel from "./NasdaqPanel";
import ThematicControls from "./ThematicControls";

interface Indicator {
  id: string; name: string; unit: string; group?: string;
  value: number; date: string; prev: number | null; change: number | null;
}
interface WbValue { country: string; code: string; year: string; value: number; }
interface TradeValue { country: string; code: number; value: number; }

/** 大数按中文习惯缩写（万亿/十亿/亿/万） */
function bigNum(v: number, unit = ""): string {
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toFixed(2)} 万亿${unit}`;
  if (a >= 1e8) return `${(v / 1e8).toFixed(2)} 亿${unit}`;
  if (a >= 1e4) return `${(v / 1e4).toFixed(2)} 万${unit}`;
  return `${v.toFixed(2)} ${unit}`.trim();
}

function fmtVal(v: number, unit: string): string {
  if (unit === "%") return `${v.toFixed(2)}%`;
  if (unit === "指数") return v.toFixed(2);
  if (unit === "美元" || unit === "百万美元" || unit === "十亿美元") return bigNum(v);
  return `${v.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} ${unit}`.trim();
}

export default function EconomyPanel({ onOpenKeys }: { onOpenKeys?: () => void } = {}) {
  return (
    <div>
      <ThematicControls domain="economy" />
      <NasdaqPanel />
      <ForexPanel onOpenKeys={onOpenKeys} />
      <TreasurySection />
      <FredSection />
      <EnergySection />
      <WorldBankSection />
      <TradeSection />
    </div>
  );
}

// ── 美国国债与联邦债务（免密钥）───────────────────────────────────────────────
function TreasurySection() {
  const tx = usePanelCatalog(ECONOMY_PANEL_TEXT, "economyPanelUi");
  const [rates, setRates] = useState<{ name: string; rate: number; date: string }[]>([]);
  const [debt, setDebt] = useState<{ total: number; date: string; change: number | null } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get("/economy/treasury")
      .then((r) => { setRates(r.data?.rates ?? []); setDebt(r.data?.debt ?? null); })
      .catch(() => { /* */ })
      .finally(() => setLoading(false));
  }, []);

  // 只呈现主要券种，避免长尾条目淹没面板
  const KEY_ROWS = ["Treasury Bills", "Treasury Notes", "Treasury Bonds",
    "Treasury Inflation-Protected Securities (TIPS)"];
  const ZH: Record<string, string> = {
    "Treasury Bills": "短期国库券 (T-Bills)",
    "Treasury Notes": "中期国债 (T-Notes)",
    "Treasury Bonds": "长期国债 (T-Bonds)",
    "Treasury Inflation-Protected Securities (TIPS)": "通胀保值债券 (TIPS)",
  };
  const shown = rates.filter((r) => KEY_ROWS.includes(r.name));

  return (
    <Section title={tx("messageUsTreasuriesTreasuryDepartment")} note="免密钥">
      {loading && <Hint text="加载中…" />}
      {!loading && debt && (
        <div style={{
          padding: "8px 9px", marginBottom: 8,
          border: "1px solid var(--border-2)", background: "var(--bg-2, #10161f)",
        }}>
          <div style={{ fontSize: 9.5, color: "var(--text-3)", letterSpacing: "0.06em" }}>{tx("messageTotalFederalDebt")}</div>
          <div style={{
            fontSize: 17, fontWeight: 700, fontFamily: "var(--font-mono)",
            color: "var(--accent-hi)", marginTop: 2,
          }}>${bigNum(debt.total)}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>
            {debt.date}
            {debt.change != null && (
              <span style={{ color: debt.change >= 0 ? "var(--critical)" : "var(--normal)", marginLeft: 6 }}>
                {debt.change >= 0 ? "▲" : "▼"} ${bigNum(Math.abs(debt.change))}
              </span>
            )}
          </div>
        </div>
      )}
      {shown.map((r) => (
        <Row key={r.name} label={ZH[r.name] ?? r.name} value={`${r.rate.toFixed(3)}%`} />
      ))}
      {!loading && shown.length === 0 && !debt && <Hint text="财政部数据暂不可用。" />}
    </Section>
  );
}

// ── FRED 宏观指标（需密钥）────────────────────────────────────────────────────
function FredSection() {
  const tx = usePanelCatalog(ECONOMY_PANEL_TEXT, "economyPanelUi");
  const [items, setItems] = useState<Indicator[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get("/economy/fred")
      .then((r) => {
        setItems(r.data?.indicators ?? []);
        setEnabled(r.data?.enabled !== false);
        setNote(r.data?.note ?? "");
      })
      .catch(() => setEnabled(false))
      .finally(() => setLoading(false));
  }, []);

  // 按分组归类呈现
  const groups = items.reduce<Record<string, Indicator[]>>((acc, it) => {
    (acc[it.group || "其他"] ||= []).push(it);
    return acc;
  }, {});

  return (
    <Section title={tx("messageUsMacroIndicatorsFred")} note={enabled ? "22 项" : "需密钥"}>
      {loading && <Hint text="加载中…" />}
      {!loading && !enabled && <Hint text={note} />}
      {Object.entries(groups).map(([g, list]) => (
        <div key={g} style={{ marginBottom: 6 }}>
          <div style={{
            fontSize: 9, color: "var(--text-3)", letterSpacing: "0.08em",
            margin: "6px 0 3px", fontWeight: 700,
          }}>{g}</div>
          {list.map((it) => (
            <Row key={it.id} label={it.name} value={fmtVal(it.value, it.unit)}
              change={it.change} sub={it.date} />
          ))}
        </div>
      ))}
    </Section>
  );
}

// ── EIA 能源价格（需密钥）─────────────────────────────────────────────────────
function EnergySection() {
  const tx = usePanelCatalog(ECONOMY_PANEL_TEXT, "economyPanelUi");
  const [items, setItems] = useState<Indicator[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get("/economy/energy")
      .then((r) => {
        setItems(r.data?.prices ?? []);
        setEnabled(r.data?.enabled !== false);
        setNote(r.data?.note ?? "");
      })
      .catch(() => setEnabled(false))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Section title={tx("messageEnergyPricesEia")} note={enabled ? "" : "需密钥"}>
      {loading && <Hint text="加载中…" />}
      {!loading && !enabled && <Hint text={note} />}
      {items.map((it) => (
        <Row key={it.id} label={it.name} value={`${it.value.toFixed(2)} ${it.unit}`}
          change={it.change} sub={it.date} />
      ))}
    </Section>
  );
}

// ── 世界银行（免密钥）─────────────────────────────────────────────────────────
function WorldBankSection() {
  const tx = usePanelCatalog(ECONOMY_PANEL_TEXT, "economyPanelUi");
  const [inds, setInds] = useState<{ id: string; name: string; unit: string }[]>([]);
  const [sel, setSel] = useState("NY.GDP.MKTP.CD");
  const [vals, setVals] = useState<WbValue[]>([]);
  const [meta, setMeta] = useState<{ name: string; unit: string; note?: string }>({ name: "", unit: "" });
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiClient.get("/economy/worldbank/indicators")
      .then((r) => setInds(r.data?.indicators ?? [])).catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false); setVals([]);
    apiClient.get("/economy/worldbank", { params: { indicator: sel }, signal: controller.signal })
      .then((r) => {
        setVals(r.data?.values ?? []);
        setMeta({ name: r.data?.name ?? "", unit: r.data?.unit ?? "", note: r.data?.note });
      })
      .catch(() => { if (!controller.signal.aborted) { setVals([]); setError(true); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [sel]);

  const max = vals.length ? Math.max(...vals.map((v) => Math.abs(v.value))) : 1;

  return (
    <Section title={tx("messageMajorEconomiesWorldBank")} note="免密钥">
      <select value={sel} onChange={(e) => setSel(e.target.value)}
        style={{
          width: "100%", padding: "6px 8px", fontSize: 11, cursor: "pointer", marginBottom: 7,
          background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
        }}>
        {inds.map((i) => <option key={i.id} value={i.id}>{i.name}（{i.unit}）</option>)}
      </select>
      {loading && <Hint text="加载中…" />}
      {error && <Hint text="世界银行数据暂不可用，请稍后重试。" />}
      {!loading && !error && vals.length === 0 && <Hint text="该指标暂无数据。" />}
      {!loading && !error && <Hint text={`${meta.unit} · ${meta.note ?? "年度官方统计"}`} />}
      {vals.map((v) => (
        <BarRow key={v.code} label={v.country} sub={v.year}
          value={meta.unit === "%" ? `${v.value.toFixed(2)}%` : bigNum(v.value, meta.unit)}
          pct={Math.abs(v.value) / max} />
      ))}
    </Section>
  );
}

// ── UN Comtrade 贸易流（免密钥，按需加载）─────────────────────────────────────
function TradeSection() {
  const tx = usePanelCatalog(ECONOMY_PANEL_TEXT, "economyPanelUi");
  const [cmds, setCmds] = useState<{ code: string; name: string }[]>([]);
  const [cmd, setCmd] = useState("27");
  const [flow, setFlow] = useState<"X" | "M">("X");
  const [vals, setVals] = useState<TradeValue[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiClient.get("/economy/trade/commodities")
      .then((r) => setCmds(r.data?.commodities ?? [])).catch(() => {});
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const r = await apiClient.get("/economy/trade", {
        params: { commodity: cmd, flow, year: 2023 },
        timeout: 180000,      // preview 接口串行较慢，首次需放宽超时
      });
      setVals(r.data?.values ?? []);
      setLoaded(true);
    } catch {
      setVals([]); setLoaded(true);
    } finally {
      setLoading(false);
    }
  };

  const max = vals.length ? Math.max(...vals.map((v) => v.value)) : 1;

  return (
    <Section title={tx("messageStrategicCommodityTradeFlowsUnComtrade")} note="免密钥">
      <select value={cmd} onChange={(e) => { setCmd(e.target.value); setLoaded(false); setVals([]); }}
        style={{
          width: "100%", padding: "6px 8px", fontSize: 11, cursor: "pointer", marginBottom: 6,
          background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
        }}>
        {cmds.map((c) => <option key={c.code} value={c.code}>HS{c.code} · {c.name}</option>)}
      </select>
      <div style={{ display: "flex", gap: 1, marginBottom: 7 }}>
        {(["X", "M"] as const).map((f) => (
          <button key={f} onClick={() => { setFlow(f); setLoaded(false); setVals([]); }} style={{
            flex: 1, padding: "5px 6px", fontSize: 10.5, cursor: "pointer",
            fontWeight: flow === f ? 700 : 400,
            border: `1px solid ${flow === f ? "var(--accent)" : "var(--border-2)"}`,
            background: flow === f ? "var(--accent-dim)" : "transparent",
            color: flow === f ? "var(--accent-hi)" : "var(--text-2)",
          }}>{f === "X" ? tx("messageExports") : tx("messageImports")}</button>
        ))}
      </div>
      {!loaded && !loading && (
        <button onClick={load} style={{
          width: "100%", padding: "7px 8px", fontSize: 11, cursor: "pointer",
          background: "var(--accent-dim)", border: "1px solid var(--accent)", color: "var(--accent-hi)",
        }}>{tx("messageQuery2023TradeAmount")}</button>
      )}
      {loading && <Hint text="查询中…（UN Comtrade 逐国查询，首次约需 30-60 秒，之后有缓存）" />}
      {loaded && !loading && vals.length === 0 && <Hint text="未取得数据，可能触发了接口速率限制，请稍后重试。" />}
      {vals.map((v) => (
        <BarRow key={v.code} label={v.country} value={`$${bigNum(v.value)}`} pct={v.value / max} />
      ))}
    </Section>
  );
}

// ── 复用小组件 ────────────────────────────────────────────────────────────────
function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        marginBottom: 7, paddingBottom: 5, borderBottom: "1px solid var(--border)",
      }}>
        <span style={{
          fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "var(--text-1)",
        }}>{title}</span>
        {note && <span style={{ fontSize: 8.5, color: "var(--text-3)", letterSpacing: "0.06em" }}>{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Row({ label, value, change, sub }: {
  label: string; value: string; change?: number | null; sub?: string;
}) {
  return (
    <div style={{
      display: "flex", alignItems: "baseline", gap: 8,
      padding: "4px 2px", borderBottom: "1px solid var(--border-2)",
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: 11, color: "var(--text-2)",
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}>{label}</div>
        {sub && <div style={{ fontSize: 8.5, color: "var(--text-3)" }}>{sub}</div>}
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <span style={{
          fontSize: 11.5, fontFamily: "var(--font-mono)", color: "var(--text-1)", fontWeight: 600,
        }}>{value}</span>
        {change != null && change !== 0 && (
          <span style={{
            fontSize: 9, marginLeft: 5, fontFamily: "var(--font-mono)",
            color: change > 0 ? "var(--critical)" : "var(--normal)",
          }}>{change > 0 ? "▲" : "▼"}{Math.abs(change).toFixed(2)}</span>
        )}
      </div>
    </div>
  );
}

/** 带占比条的行（用于跨国对比） */
function BarRow({ label, sub, value, pct }: {
  label: string; sub?: string; value: string; pct: number;
}) {
  return (
    <div style={{ padding: "5px 2px", borderBottom: "1px solid var(--border-2)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ flex: 1, fontSize: 11, color: "var(--text-2)" }}>
          {label}
          {sub && <span style={{ fontSize: 8.5, color: "var(--text-3)", marginLeft: 4 }}>{sub}</span>}
        </span>
        <span style={{
          fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--text-1)", fontWeight: 600,
        }}>{value}</span>
      </div>
      <div style={{ height: 3, background: "var(--border-2)", marginTop: 3 }}>
        <div style={{
          height: "100%", width: `${Math.max(1, Math.min(100, pct * 100))}%`,
          background: "var(--accent)", opacity: 0.75,
        }} />
      </div>
    </div>
  );
}

const Hint = ({ text }: { text: string }) => (
  <div style={{ fontSize: 10, color: "var(--text-3)", padding: "6px 2px", lineHeight: 1.6 }}>{text}</div>
);
