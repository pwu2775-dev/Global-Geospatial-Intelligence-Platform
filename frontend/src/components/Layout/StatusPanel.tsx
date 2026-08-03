/** 外部服务实时状态/延迟监控面板。 */

import { useEffect, useState } from "react";
import apiClient from "../../api/client";

interface Svc {
  name: string; category: string; status: "up" | "slow" | "down";
  http: number | null; latency_ms: number | null; error?: string;
}
interface StatusResp {
  services: Svc[];
  summary: { up: number; slow: number; down: number; total: number };
  checked_at: number;
}

const COLOR: Record<string, string> = { up: "#44ff88", slow: "#ffaa00", down: "#ff4444" };
const LABEL: Record<string, string> = { up: "正常", slow: "缓慢", down: "中断" };
const CAT_ZH: Record<string, string> = {
  weather: "气象", hazard: "灾害", geo: "地质", military: "军事", aircraft: "航空",
  infra: "基础设施", imagery: "影像", search: "搜索", basemap: "底图", internal: "内部",
};

export default function StatusPanel() {
  const [data, setData] = useState<StatusResp | null>(null);
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    apiClient.get<StatusResp>("/status/services", { timeout: 30000 })
      .then((r) => setData(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  return (
    <div>
      {/* 汇总 */}
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {([["正常", data?.summary.up, "#44ff88"], ["缓慢", data?.summary.slow, "#ffaa00"], ["中断", data?.summary.down, "#ff4444"]] as const).map(([l, v, c]) => (
          <div key={l} style={{ flex: 1, border: "1px solid var(--border)", background: "var(--bg-2)", padding: "6px 4px", textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: c, fontFamily: "var(--font-mono)" }}>{v ?? "—"}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{l}</div>
          </div>
        ))}
      </div>

      <div className="section-label" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>外部服务</span>
        <span style={{ cursor: "pointer", color: loading ? "var(--text-3)" : "var(--accent-cyan)" }} onClick={load}>
          {loading ? "检测中…" : "刷新"}
        </span>
      </div>

      {!data && <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 0" }}>正在检测服务延迟…</div>}

      {data?.services.map((s) => (
        <div key={s.name} style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "6px 0", borderBottom: "1px solid var(--border-2)",
        }}>
          <span style={{
            width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
            background: COLOR[s.status], boxShadow: s.status === "up" ? `0 0 4px ${COLOR[s.status]}` : "none",
          }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{CAT_ZH[s.category] ?? s.category}</div>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: COLOR[s.status], fontWeight: 600 }}>
              {s.latency_ms != null ? `${s.latency_ms}ms` : LABEL[s.status]}
            </div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>
              {s.http ? `HTTP ${s.http}` : (s.error || LABEL[s.status])}
            </div>
          </div>
        </div>
      ))}

      {data && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, textAlign: "right" }}>
          更新于 {new Date(data.checked_at * 1000).toLocaleTimeString("zh-CN", { hour12: false })} · 每 15s 刷新
        </div>
      )}
    </div>
  );
}
