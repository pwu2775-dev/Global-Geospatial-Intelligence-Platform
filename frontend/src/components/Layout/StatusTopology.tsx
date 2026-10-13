/**
 * 状态拓扑图：前端 → 后端 → 各信源分类 → 具体信源，可视化整条链路的连通性；
 * 下方另有"共享资源依赖"——像 MapTiler 密钥、Overpass 这类被多个功能共用的
 * 资源，坏了会连带影响哪些图层/工具、具体怎么降级，一并列出来。
 *
 * 同样走 SSE 渐进式加载（/status/services/stream），不等全部探测完才显示。
 */

import { useEffect, useRef, useState } from "react";
import { usePolling } from "../../hooks/usePolling";
import { STATUS_COLOR, STATUS_LABEL, summarizeByCategory, type Svc, type StatusResp } from "../../utils/statusCategories";
import { DEPENDENCIES, resolveDependencyStatus } from "../../utils/statusDependencies";
import { activeMaptilerKey, hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import StatusFullTopology from "./StatusFullTopology";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

function NodeBox({ label, sub, color }: { label: string; sub: string; color: string }) {
  return (
    <div style={{
      border: `1px solid ${color}`, background: "var(--bg-2)", padding: "8px 18px",
      textAlign: "center", minWidth: 150,
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)" }}>{label}</div>
      <div style={{ fontSize: 9, color, marginTop: 2 }}>{sub}</div>
    </div>
  );
}

function Connector({ color }: { color: string }) {
  return <div style={{ width: 1, height: 14, background: color }} />;
}

const UNKNOWN_COLOR = "var(--text-3)";

export default function StatusTopology() {
  const [services, setServices] = useState<Svc[]>([]);
  const [summary, setSummary] = useState<StatusResp["summary"] | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [everConnected, setEverConnected] = useState(false);
  const [failed, setFailed] = useState(false);
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [openDep, setOpenDep] = useState<string | null>(null);
  const [showFull, setShowFull] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  // 存量按 name 就地刷新，不清空重填——避免每 15s 轮询一次就整屏闪空再刷回来。
  const byName = useRef<Map<string, Svc>>(new Map());

  const load = () => {
    const received = new Set<string>();
    esRef.current?.close();
    setStreaming(true);
    setFailed(false);

    const es = new EventSource(`${API}/status/services/stream`);
    esRef.current = es;

    es.onmessage = (e) => {
      setEverConnected(true);
      try {
        const svc: Svc = JSON.parse(e.data);
        received.add(svc.name);
        byName.current.set(svc.name, svc);
        setServices(Array.from(byName.current.values()));
      } catch { /* */ }
    };
    es.addEventListener("done", (e: any) => {
      setEverConnected(true);
      try {
        const payload = JSON.parse(e.data);
        setSummary(payload.summary);
        setCheckedAt(payload.checked_at);
        for (const name of byName.current.keys()) if (!received.has(name)) byName.current.delete(name);
        setServices(Array.from(byName.current.values()));
      } catch { /* */ }
      setStreaming(false);
      es.close();
    });
    es.onerror = () => { setStreaming(false); setFailed(true); es.close(); };
  };

  usePolling(load, 15000);
  useEffect(() => () => esRef.current?.close(), []);

  const backendUp = everConnected && !failed;
  const cats = services.length > 0 ? summarizeByCategory(services) : [];
  const openCatSummary = cats.find((c) => c.category === openCat) ?? null;

  const mapTilerConfigured = hasAnyMaptilerKey();
  const mapTilerActive = !!activeMaptilerKey();

  return (
    <div>
      {/* 核心链路：前端 —— 后端 API */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <NodeBox label="前端" sub="当前浏览器会话" color="var(--live)" />
        <Connector color={backendUp ? "var(--live)" : failed ? "var(--critical)" : UNKNOWN_COLOR} />
        <NodeBox
          label="后端 API"
          sub={backendUp ? "FastAPI · 可达" : failed ? "无法连接" : "检测中…"}
          color={backendUp ? "var(--live)" : failed ? "var(--critical)" : UNKNOWN_COLOR}
        />
        <Connector color={backendUp ? "var(--border-2)" : UNKNOWN_COLOR} />
      </div>

      {failed && (
        <div style={{ fontSize: 11, color: "var(--critical)", textAlign: "center", padding: "8px 0" }}>
          无法连接后端，拓扑图无法展开——检查后端进程是否在运行
        </div>
      )}

      {/* 各信源分类：从后端这根总线上挂下来的分支，点击展开具体信源 */}
      {cats.length > 0 && (
        <div style={{ borderTop: "1px solid var(--border-2)", paddingTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}>
            <button
              onClick={() => setShowFull(true)}
              style={{
                fontSize: 10, padding: "4px 10px", cursor: "pointer",
                background: "var(--bg-2)", border: "1px solid var(--accent-cyan)", color: "var(--accent-cyan)",
              }}
            >
              展开完整拓扑（逐个信源 → 具体消费方）
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
            {cats.map((c) => {
              const active = openCat === c.category;
              return (
                <button
                  key={c.category}
                  onClick={() => setOpenCat(active ? null : c.category)}
                  style={{
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                    padding: "6px 10px", cursor: "pointer", minWidth: 58,
                    background: active ? "var(--accent-dim)" : "var(--bg-2)",
                    border: `1px solid ${active ? STATUS_COLOR[c.worst] : "var(--border-2)"}`,
                    borderTop: `3px solid ${STATUS_COLOR[c.worst]}`,
                    color: "var(--text-1)", fontSize: 10,
                  }}
                >
                  <span>{c.label}</span>
                  <span style={{ fontSize: 9, color: "var(--text-3)" }}>{c.services.length} 项</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 展开的分类详情 */}
      {openCatSummary && (
        <div style={{ marginTop: 10, borderTop: "1px dashed var(--border-2)", paddingTop: 8 }}>
          <div className="section-label">{openCatSummary.label}</div>
          {openCatSummary.services.map((s) => (
            <div key={s.name} style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "5px 0", borderBottom: "1px solid var(--border-2)",
            }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: STATUS_COLOR[s.status] }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {s.name}
              </span>
              <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: STATUS_COLOR[s.status], flexShrink: 0 }}>
                {s.latency_ms != null ? `${s.latency_ms}ms` : STATUS_LABEL[s.status]}
              </span>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontSize: 10, color: streaming ? "var(--accent-cyan)" : "var(--text-3)", textAlign: "center", padding: "8px 0 2px" }}>
        {streaming
          ? `正在加载…（已 ${services.length} 项）`
          : services.length > 0
            ? "加载完成"
            : failed ? "" : "尚未检测"}
      </div>

      {/* ── 共享资源依赖：一个密钥/信源坏了，牵连哪些功能 ── */}
      <div style={{ marginTop: 14, borderTop: "1px solid var(--border-2)", paddingTop: 10 }}>
        <div className="section-label">共享资源依赖</div>
        {DEPENDENCIES.map((dep) => {
          const r = resolveDependencyStatus(dep, services, mapTilerConfigured, mapTilerActive);
          const color = r.status === "unknown" ? UNKNOWN_COLOR : STATUS_COLOR[r.status];
          const active = openDep === dep.id;
          return (
            <div key={dep.id} style={{ marginBottom: 4 }}>
              <button
                onClick={() => setOpenDep(active ? null : dep.id)}
                style={{
                  display: "flex", alignItems: "center", gap: 8, width: "100%",
                  padding: "6px 8px", cursor: "pointer", textAlign: "left",
                  background: active ? "var(--accent-dim)" : "var(--bg-2)",
                  border: `1px solid ${active ? color : "var(--border-2)"}`,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: color }} />
                <span style={{ flex: 1, fontSize: 11, color: "var(--text-1)" }}>{dep.label}</span>
                <span style={{ fontSize: 9, color, flexShrink: 0 }}>{r.note}</span>
                <span style={{ fontSize: 9, color: "var(--text-3)", flexShrink: 0 }}>{dep.effects.length} 项受影响</span>
              </button>
              {active && (
                <div style={{ padding: "6px 10px", border: "1px solid var(--border-2)", borderTop: "none", background: "var(--bg-1)" }}>
                  {dep.effects.map((eff) => (
                    <div key={eff.feature} style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>
                      <div style={{ fontSize: 10, color: "var(--text-1)" }}>{eff.feature}</div>
                      <div style={{ fontSize: 9, color: "var(--text-3)" }}>{eff.effect}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!streaming && checkedAt != null && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, textAlign: "right" }}>
          {cats.length} 个分类 · {summary?.total ?? services.length} 项信源 · 更新于 {new Date(checkedAt * 1000).toLocaleTimeString("zh-CN", { hour12: false })}
        </div>
      )}

      {showFull && <StatusFullTopology services={services} onClose={() => setShowFull(false)} />}
    </div>
  );
}
