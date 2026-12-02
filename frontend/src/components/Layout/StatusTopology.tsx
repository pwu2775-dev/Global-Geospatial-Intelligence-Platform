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
import { DEPENDENCIES, resolveDependencyStatus, type DependencyEntry } from "../../utils/statusDependencies";
import { activeMaptilerKey, hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import StatusFullTopology from "./StatusFullTopology";
import { useI18n } from "../../i18n";
import { statusSourceError, statusSourceName } from "../../i18n/statusNames";
import { useCatalog } from "../../i18n/catalog";
import { formatTime } from "../../i18n/format";
import { STATUS_UI } from "../../i18n/catalogs/statusChrome";
import { isDemo } from "../../demo";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

function NodeBox({ label, sub, color }: { label: string; sub: string; color: string }) {
  return (
    <div style={{
      border: `1px solid ${color}`, background: "var(--bg-2)", padding: "8px 18px",
      textAlign: "center", width: "100%", maxWidth: 280, minWidth: 0, boxSizing: "border-box",
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", overflowWrap: "anywhere", lineHeight: 1.35 }}>{label}</div>
      <div style={{ fontSize: 9, color, marginTop: 2, overflowWrap: "anywhere", lineHeight: 1.4 }}>{sub}</div>
    </div>
  );
}

function Connector({ color }: { color: string }) {
  return <div style={{ width: 1, height: 14, background: color }} />;
}

const UNKNOWN_COLOR = "var(--text-3)";

export default function StatusTopology() {
  const { language } = useI18n();
  const t = useCatalog(STATUS_UI, "statusChrome");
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
        const id = svc.id ?? svc.name;
        received.add(id);
        byName.current.set(id, svc);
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

  usePolling(load, 15000, { enabled: !isDemo });
  useEffect(() => () => esRef.current?.close(), []);

  const backendUp = everConnected && !failed;
  const cats = services.length > 0 ? summarizeByCategory(services) : [];
  const openCatSummary = cats.find((c) => c.category === openCat) ?? null;

  const mapTilerConfigured = hasAnyMaptilerKey();
  const mapTilerActive = !!activeMaptilerKey();

  const statusText = (status: string) => (STATUS_UI[`st.${status}`] ? t(`st.${status}`) : STATUS_LABEL[status] || status);
  const categoryText = (id: string) => (STATUS_UI[`cat.${id}`] ? t(`cat.${id}`) : id);
  const depText = (id: string, fallback: string) => (STATUS_UI[id] ? t(id) : fallback);
  const dependencyNote = (dep: DependencyEntry) => {
    if (dep.kind === "frontend-key") {
      if (!mapTilerConfigured) return t("noteNoKey");
      if (!mapTilerActive) return t("noteKeysDead");
      return t("noteOk");
    }
    const match = services.find((s) => s.name === dep.statusServiceName);
    if (!match) return t("noteNotProbed");
    if (match.latency_ms != null) return `${match.latency_ms}ms`;
    return statusSourceError(match, language) ?? "";
  };

  return (
    <div>
      {/* 核心链路：前端 —— 后端 API */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <NodeBox label={t("nodeFront")} sub={t("nodeFrontSub")} color="var(--live)" />
        <Connector color={backendUp ? "var(--live)" : failed ? "var(--critical)" : UNKNOWN_COLOR} />
        <NodeBox
          label={t("nodeApi")}
          sub={backendUp ? t("apiUp") : failed ? t("apiDown") : t("apiChecking")}
          color={backendUp ? "var(--live)" : failed ? "var(--critical)" : UNKNOWN_COLOR}
        />
        <Connector color={backendUp ? "var(--border-2)" : UNKNOWN_COLOR} />
      </div>

      {failed && (
        <div style={{ fontSize: 11, color: "var(--critical)", textAlign: "center", padding: "8px 8px", overflowWrap: "anywhere", lineHeight: 1.5 }}>
          {t("failBody")}
        </div>
      )}

      {/* 各信源分类：从后端这根总线上挂下来的分支，点击展开具体信源 */}
      {cats.length > 0 && (
        <div style={{ borderTop: "1px solid var(--border-2)", paddingTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}>
            <button
              onClick={() => setShowFull(true)}
              style={{
                fontSize: 10, padding: "4px 10px", cursor: "pointer", maxWidth: "100%",
                background: "var(--bg-2)", border: "1px solid var(--accent-cyan)", color: "var(--accent-cyan)",
                whiteSpace: "normal", lineHeight: 1.4, overflowWrap: "anywhere",
              }}
            >
              {t("openFull")}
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
                    padding: "6px 10px", cursor: "pointer", minWidth: 58, maxWidth: 160,
                    background: active ? "var(--accent-dim)" : "var(--bg-2)",
                    border: `1px solid ${active ? STATUS_COLOR[c.worst] : "var(--border-2)"}`,
                    borderTop: `3px solid ${STATUS_COLOR[c.worst]}`,
                    color: "var(--text-1)", fontSize: 10,
                  }}
                >
                  <span style={{ overflowWrap: "anywhere", lineHeight: 1.35, whiteSpace: "normal" }}>{categoryText(c.category)}</span>
                  <span style={{ fontSize: 9, color: "var(--text-3)" }}>{t("countItems", { n: c.services.length })}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 展开的分类详情 */}
      {openCatSummary && (
        <div style={{ marginTop: 10, borderTop: "1px dashed var(--border-2)", paddingTop: 8 }}>
          <div className="section-label" style={{ overflowWrap: "anywhere" }}>{categoryText(openCatSummary.category)}</div>
          {openCatSummary.services.map((s) => (
            <div key={s.id ?? s.name} style={{
              display: "flex", alignItems: "flex-start", gap: 8,
              padding: "5px 0", borderBottom: "1px solid var(--border-2)",
            }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, marginTop: 4, background: STATUS_COLOR[s.status] }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: "var(--text-1)", overflowWrap: "anywhere", lineHeight: 1.4 }}>
                {statusSourceName(s, language)}
              </span>
              <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: STATUS_COLOR[s.status], flexShrink: 0, overflowWrap: "anywhere" }}>
                {s.latency_ms != null ? `${s.latency_ms}ms` : statusText(s.status)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontSize: 10, color: streaming ? "var(--accent-cyan)" : "var(--text-3)", textAlign: "center", padding: "8px 0 2px", overflowWrap: "anywhere" }}>
        {streaming
          ? t("loading", { n: services.length })
          : services.length > 0
            ? t("loaded")
            : failed ? "" : t("notYet")}
      </div>

      {/* ── 共享资源依赖：一个密钥/信源坏了，牵连哪些功能 ── */}
      <div style={{ marginTop: 14, borderTop: "1px solid var(--border-2)", paddingTop: 10 }}>
        <div className="section-label" style={{ overflowWrap: "anywhere" }}>{t("shared")}</div>
        {DEPENDENCIES.map((dep) => {
          const r = resolveDependencyStatus(dep, services, mapTilerConfigured, mapTilerActive);
          const color = r.status === "unknown" ? UNKNOWN_COLOR : STATUS_COLOR[r.status];
          const active = openDep === dep.id;
          const note = dependencyNote(dep);
          return (
            <div key={dep.id} style={{ marginBottom: 4 }}>
              <button
                onClick={() => setOpenDep(active ? null : dep.id)}
                style={{
                  display: "flex", alignItems: "flex-start", flexWrap: "wrap", gap: 8, width: "100%",
                  padding: "6px 8px", cursor: "pointer", textAlign: "left",
                  background: active ? "var(--accent-dim)" : "var(--bg-2)",
                  border: `1px solid ${active ? color : "var(--border-2)"}`,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, marginTop: 4, background: color }} />
                <span style={{ flex: "1 1 140px", minWidth: 0, fontSize: 11, color: "var(--text-1)", overflowWrap: "anywhere", lineHeight: 1.4 }}>{depText(`dep.${dep.id}.label`, dep.label)}</span>
                <span style={{ fontSize: 9, color, flex: "1 1 120px", minWidth: 0, overflowWrap: "anywhere", lineHeight: 1.4 }}>{note}</span>
                <span style={{ fontSize: 9, color: "var(--text-3)", flex: "0 0 auto", overflowWrap: "anywhere" }}>{t("affected", { n: dep.effects.length })}</span>
              </button>
              {active && (
                <div style={{ padding: "6px 10px", border: "1px solid var(--border-2)", borderTop: "none", background: "var(--bg-1)" }}>
                  {dep.effects.map((eff, i) => (
                    <div key={eff.feature} style={{ padding: "4px 0", borderBottom: "1px solid var(--border-2)" }}>
                      <div style={{ fontSize: 10, color: "var(--text-1)", overflowWrap: "anywhere", lineHeight: 1.45 }}>{depText(`dep.${dep.id}.f${i}`, eff.feature)}</div>
                      <div style={{ fontSize: 9, color: "var(--text-3)", overflowWrap: "anywhere", lineHeight: 1.45 }}>{depText(`dep.${dep.id}.e${i}`, eff.effect)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!streaming && checkedAt != null && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 10, textAlign: "right", overflowWrap: "anywhere", lineHeight: 1.45 }}>
          {t("footer", { cats: cats.length, n: summary?.total ?? services.length, time: formatTime(checkedAt * 1000, language) })}
        </div>
      )}

      {showFull && <StatusFullTopology services={services} onClose={() => setShowFull(false)} />}
    </div>
  );
}
