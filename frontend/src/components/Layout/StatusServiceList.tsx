/**
 * 外部服务实时状态/延迟监控——扁平列表视图。
 *
 * 用 SSE（/status/services/stream）渐进式加载：约 40 项探测耗时不一（几十毫秒到
 * 8s 超时都有），不再等全部探测完再一次性铺满列表——探测到一个就追加显示一个，
 * 列表下方用一行文字标注"正在检测…/检测完成"。
 */

import { useEffect, useRef, useState } from "react";
import { usePolling } from "../../hooks/usePolling";
import { STATUS_COLOR, STATUS_LABEL, type Svc, type StatusResp } from "../../utils/statusCategories";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { formatNumber, formatTime } from "../../i18n/format";
import { STATUS_UI } from "../../i18n/catalogs/statusChrome";
import { statusSourceError, statusSourceName } from "../../i18n/statusNames";
import { isDemo } from "../../demo";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export default function StatusServiceList() {
  const { language } = useI18n();
  const t = useCatalog(STATUS_UI, "statusChrome");
  const [services, setServices] = useState<Svc[]>([]);
  const [summary, setSummary] = useState<StatusResp["summary"] | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [streaming, setStreaming] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  // 按 name 存量更新，而不是每轮探测都先清空列表再重新填——否则每 15s 轮询一次
  // 就整屏闪空再刷回来，视觉上就是"反复加载闪来闪去"。存量 Map 让上一轮的数据
  // 全程可见，这一轮探测到誰就地刷新誰，界面不会出现空白瞬间。
  const byName = useRef<Map<string, Svc>>(new Map());

  const load = () => {
    const received = new Set<string>();
    esRef.current?.close();
    setStreaming(true);

    const es = new EventSource(`${API}/status/services/stream`);
    esRef.current = es;

    es.onmessage = (e) => {
      try {
        const svc: Svc = JSON.parse(e.data);
        const id = svc.id ?? svc.name;
        received.add(id);
        byName.current.set(id, svc);
        setServices(Array.from(byName.current.values()));
      } catch { /* 单条解析失败跳过，不中断整体流 */ }
    };
    es.addEventListener("done", (e: any) => {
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
    es.onerror = () => { setStreaming(false); es.close(); };
  };

  // 面板不可见时无需持续探活；演示模式没有后端可探，跳过 SSE、面板按现有失败路径显示
  usePolling(load, 15000, { enabled: !isDemo });

  // 切走这个子页面时关掉还没跑完的连接，避免残留连接持续推送到已卸载的组件
  useEffect(() => () => esRef.current?.close(), []);

  const statusText = (status: string) => (STATUS_UI[`st.${status}`] ? t(`st.${status}`) : STATUS_LABEL[status] || status);
  const categoryText = (id: string) => (STATUS_UI[`cat.${id}`] ? t(`cat.${id}`) : id);
  const tiles = [
    { id: "up", value: summary?.up, color: "var(--live)" },
    { id: "slow", value: summary?.slow, color: "var(--elevated)" },
    { id: "down", value: summary?.down, color: "var(--critical)" },
    { id: "unknown", value: summary ? summary.unknown ?? 0 : undefined, color: "var(--text-3)" },
  ] as const;

  return (
    <div>
      {/* 汇总 */}
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {tiles.map((tile) => (
          <div key={tile.id} style={{ flex: 1, minWidth: 0, border: "1px solid var(--border)", background: "var(--bg-2)", padding: "6px 4px", textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: tile.color, fontFamily: "var(--font-mono)" }}>{tile.value == null ? "—" : formatNumber(tile.value, language)}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)", overflowWrap: "anywhere", lineHeight: 1.35 }}>{statusText(tile.id)}</div>
          </div>
        ))}
      </div>

      <div className="section-label" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{t("external")}</span>
        <span style={{ cursor: "pointer", color: streaming ? "var(--text-3)" : "var(--accent-cyan)", flexShrink: 0 }} onClick={load}>
          {streaming ? t("checking") : t("refresh")}
        </span>
      </div>

      {services.map((s) => (
        <div key={s.id ?? s.name} style={{
          display: "flex", alignItems: "flex-start", gap: 8,
          padding: "6px 0", borderBottom: "1px solid var(--border-2)",
        }}>
          <span style={{
            width: 7, height: 7, borderRadius: "50%", flexShrink: 0, marginTop: 4,
            background: STATUS_COLOR[s.status], boxShadow: s.status === "up" ? `0 0 4px ${STATUS_COLOR[s.status]}` : "none",
          }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "var(--text-1)", overflowWrap: "anywhere", lineHeight: 1.4 }}>{statusSourceName(s, language)}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)", overflowWrap: "anywhere" }}>{categoryText(s.category)}</div>
          </div>
          <div style={{ textAlign: "right", flex: "0 1 46%", minWidth: 0 }}>
            <div style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: STATUS_COLOR[s.status], fontWeight: 600, overflowWrap: "anywhere" }}>
              {s.latency_ms != null ? `${formatNumber(s.latency_ms, language)}ms` : statusText(s.status)}
            </div>
            <div title={statusSourceError(s, language)} style={{ fontSize: 9, color: "var(--text-3)", overflowWrap: "anywhere", lineHeight: 1.4 }}>
              {s.http ? `HTTP ${s.http}` : (statusSourceError(s, language) || statusText(s.status))}
            </div>
          </div>
        </div>
      ))}

      <div style={{ fontSize: 10, color: streaming ? "var(--accent-cyan)" : "var(--text-3)", textAlign: "center", padding: "8px 0 2px", overflowWrap: "anywhere" }}>
        {streaming
          ? t("loading", { n: formatNumber(services.length, language) })
          : services.length > 0
            ? t("loaded")
            : t("notYet")}
      </div>

      {!streaming && checkedAt != null && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, textAlign: "right", overflowWrap: "anywhere" }}>
          {t("updated", { time: formatTime(checkedAt * 1000, language) })}
        </div>
      )}
    </div>
  );
}
