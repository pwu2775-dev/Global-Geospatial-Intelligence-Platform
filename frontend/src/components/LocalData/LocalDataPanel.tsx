/**
 * 侧栏「本地数据」面板：列出本地数据库(历史台风、气候数据)的存在状态、大小、更新时间，
 * 支持下载/更新/检查上游更新/删除。update_available 三态严格区分：
 * true=有可用更新，false=已是最新，null=未检查或无法判断(绝不显示成最新)。
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useLocalDataStore } from "../../store/localDataStore";
import { safeUrl } from "../../utils/html";
import type { DatasetProgress, DatasetState, LocalDataset } from "../../utils/globalClimate/types";

export function formatBytes(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${u[i]}`;
}

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
}

function localTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("zh-CN", { hour12: false });
}

const STATE_META: Record<DatasetState, { label: string; color: string }> = {
  absent: { label: "未下载", color: "var(--text-3)" },
  ready: { label: "已就绪", color: "#4ade80" },
  downloading: { label: "下载中", color: "var(--accent-hi, #60a5fa)" },
  building: { label: "构建中", color: "#fbbf24" },
  error: { label: "出错", color: "#f87171" },
};

const btn = (primary = false, danger = false): CSSProperties => ({
  padding: "4px 9px", fontSize: 10.5, cursor: "pointer", background: primary ? "var(--accent-dim)" : "transparent",
  color: danger ? "#f87171" : primary ? "var(--accent-hi)" : "var(--text-2)",
  border: `1px solid ${danger ? "#f8717166" : "var(--border-2)"}`,
});

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 6, fontSize: 10, lineHeight: 1.5 }}>
      <span style={{ width: 58, flexShrink: 0, color: "var(--text-3)" }}>{k}</span>
      <span style={{ flex: 1, minWidth: 0, color: "var(--text-2)", overflowWrap: "anywhere" }}>{children}</span>
    </div>
  );
}

function UpdateStatus({ d }: { d: LocalDataset }) {
  if (!d.exists) return <span style={{ color: "var(--text-3)" }}>—</span>;
  if (d.update_available === true) return <span data-testid="upd-true" style={{ color: "#fbbf24" }}>有可用更新</span>;
  if (d.update_available === false) return <span data-testid="upd-false" style={{ color: "#4ade80" }}>已是最新</span>;
  return <span data-testid="upd-null" style={{ color: "var(--text-3)" }}>未检查</span>;
}

function ProgressBar({ p, state }: { p: DatasetProgress | undefined; state: DatasetState }) {
  const building = state === "building" || p?.phase === "build";
  const frac = p?.fraction;
  return (
    <div style={{ marginTop: 6 }}>
      {building ? (
        <div style={{ fontSize: 10.5, color: "#fbbf24" }}>正在构建索引{p?.message ? `：${p.message}` : "…"}</div>
      ) : (
        <>
          <div
            role="progressbar" aria-label="下载进度"
            aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={frac != null ? Math.round(frac * 100) : undefined}
            style={{ height: 6, background: "var(--border-2)", position: "relative", overflow: "hidden" }}
          >
            <div style={{
              position: "absolute", top: 0, bottom: 0, background: "var(--accent)",
              left: frac != null ? 0 : "30%", width: frac != null ? `${Math.min(100, frac * 100)}%` : "40%",
              opacity: frac != null ? 1 : 0.6,
            }} />
          </div>
          <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2 }}>
            {frac != null
              ? `${(frac * 100).toFixed(0)}%（${formatBytes(p?.bytes_done)} / ${formatBytes(p?.bytes_total)}）`
              : `已下载 ${formatBytes(p?.bytes_done ?? 0)}（总大小未知）`}
          </div>
        </>
      )}
    </div>
  );
}

function DatasetCard({ d }: { d: LocalDataset }) {
  const progress = useLocalDataStore((s) => s.progress[d.id]);
  const checking = useLocalDataStore((s) => !!s.checking[d.id]);
  const err = useLocalDataStore((s) => s.itemError[d.id]);
  const { download, check, remove } = useLocalDataStore.getState();
  const [confirmDel, setConfirmDel] = useState(false);
  const busy = d.state === "downloading" || d.state === "building";
  const meta = STATE_META[d.state] ?? STATE_META.absent;
  const big = d.id === "ibtracs";
  const link = safeUrl(d.source_url) !== "#" ? d.source_url : null;

  return (
    <div
      data-testid={`ds-${d.id}`}
      style={{
        border: `1px solid ${big ? "var(--accent)" : "var(--border-2)"}`, padding: 8, marginBottom: 8,
        background: big ? "var(--accent-dim)" : "var(--bg-2, #10161f)", boxSizing: "border-box", maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", minWidth: 0, overflowWrap: "anywhere" }}>{d.name}</span>
        <span data-testid="state-badge" style={{
          fontSize: 9.5, padding: "1px 6px", border: `1px solid ${meta.color}`, color: meta.color, flexShrink: 0,
        }}>{meta.label}</span>
      </div>
      {d.description && <div style={{ fontSize: 10, color: "var(--text-3)", margin: "3px 0 5px", overflowWrap: "anywhere" }}>{d.description}</div>}
      {big && !d.exists && (
        <div style={{ fontSize: 10, color: "#fbbf24", marginBottom: 5 }}>
          下载量级大(约 {d.approx_download_mb} MB)，首次构建索引需要几分钟，请保持面板打开。
        </div>
      )}
      <Row k="来源">
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{d.source_name}</a> : d.source_name}
      </Row>
      <Row k="许可">{d.license_note || "—"}</Row>
      <Row k="大小">{d.exists ? formatBytes(d.size_bytes) : "—"}</Row>
      <Row k={d.id === "ibtracs" ? "风暴数" : "记录数"}>{d.exists && d.records != null ? d.records.toLocaleString("zh-CN") : "—"}</Row>
      <Row k="本地更新">
        {d.exists && d.fetched_at ? `${localTime(d.fetched_at)}（${relativeTime(d.fetched_at)}）` : "—"}
      </Row>
      <Row k="更新状态"><UpdateStatus d={d} /></Row>
      <Row k="上次检查">{d.last_checked_at ? `${localTime(d.last_checked_at)}（${relativeTime(d.last_checked_at)}）` : "从未检查"}</Row>

      {busy && <ProgressBar p={progress} state={d.state} />}
      {err && <div role="alert" style={{ fontSize: 10.5, color: "#f87171", marginTop: 5, overflowWrap: "anywhere" }}>{err}</div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
        {!d.exists && (
          <button aria-label={`下载 ${d.name}`} disabled={busy} style={btn(true)} onClick={() => download(d.id)}>
            {busy ? "下载中…" : `下载（约 ${d.approx_download_mb} MB）`}
          </button>
        )}
        {d.exists && (
          <button aria-label={`更新 ${d.name}`} disabled={busy} style={btn(d.update_available === true)} onClick={() => download(d.id)}>更新</button>
        )}
        <button aria-label={`检查 ${d.name} 更新`} disabled={busy || checking || !d.exists} style={btn()} onClick={() => check(d.id)}>
          {checking ? "检查中…" : "检查更新"}
        </button>
        {d.exists && !confirmDel && (
          <button aria-label={`删除 ${d.name}`} disabled={busy} style={btn(false, true)} onClick={() => setConfirmDel(true)}>删除</button>
        )}
        {d.exists && confirmDel && (
          <>
            <span style={{ fontSize: 10.5, color: "#f87171", alignSelf: "center" }}>确认删除本地数据？</span>
            <button aria-label={`确认删除 ${d.name}`} style={btn(false, true)} onClick={() => { setConfirmDel(false); remove(d.id); }}>确认</button>
            <button aria-label="取消删除" style={btn()} onClick={() => setConfirmDel(false)}>取消</button>
          </>
        )}
      </div>
    </div>
  );
}

export default function LocalDataPanel() {
  const datasets = useLocalDataStore((s) => s.datasets);
  const loading = useLocalDataStore((s) => s.loading);
  const error = useLocalDataStore((s) => s.error);
  const checkingAny = useLocalDataStore((s) => Object.values(s.checking).some(Boolean));
  const { load, checkAll, stopPolling } = useLocalDataStore.getState();

  useEffect(() => {
    load();
    return () => stopPolling(); // 卸载时清理轮询，避免泄漏
  }, [load, stopPolling]);

  const ready = datasets.filter((d) => d.exists).length;
  const total = datasets.reduce((a, d) => a + (d.exists ? d.size_bytes ?? 0 : 0), 0);
  const groups: { key: LocalDataset["group"]; title: string }[] = [
    { key: "typhoon", title: "台风" }, { key: "climate", title: "气候" },
  ];

  return (
    <div>
      <div style={{ border: "1px solid var(--border-2)", padding: 8, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: "var(--text-2)" }} data-testid="summary">
          已就绪 <strong>{ready}/{datasets.length}</strong> · 总占用 <strong>{formatBytes(total)}</strong>
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <button aria-label="检查全部更新" disabled={checkingAny || ready === 0} style={btn(true)} onClick={() => checkAll()}>
            {checkingAny ? "检查中…" : "检查全部更新"}
          </button>
          <button aria-label="刷新" disabled={loading} style={btn()} onClick={() => load()}>{loading ? "刷新中…" : "刷新"}</button>
        </div>
      </div>
      {error && <div role="alert" style={{ fontSize: 11, color: "#f87171", marginBottom: 8, overflowWrap: "anywhere" }}>{error}</div>}
      {!error && loading && datasets.length === 0 && <div style={{ fontSize: 10.5, color: "var(--text-3)" }}>加载中…</div>}
      {groups.map((g) => {
        const items = datasets.filter((d) => d.group === g.key);
        if (!items.length) return null;
        return (
          <div key={g.key} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)", marginBottom: 6 }}>{g.title}</div>
            {items.map((d) => <DatasetCard key={d.id} d={d} />)}
          </div>
        );
      })}
    </div>
  );
}
