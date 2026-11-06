/**
 * 侧栏「本地数据」面板：列出本地数据库(历史台风、气候数据、基础数据)的存在状态、大小、更新时间，
 * 支持下载/更新/检查上游更新/删除。update_available 三态严格区分：
 * true=有可用更新，false=已是最新，null=未检查或无法判断(绝不显示成最新)。
 *
 * 条目分两类（后端 DatasetSpec.kind）：
 *  - "file"   可下载的数据集，走下载/更新/检查/删除完整流程；
 *  - "online" 需密钥的在线底图资源，瓦片按需取用、不落地，故只展示来源/许可/
 *             密钥配置状态与"去密钥面板"入口，不提供任何下载按钮。
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useLocalDataStore } from "../../store/localDataStore";
import { safeUrl } from "../../utils/html";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import RegionDownloadSection from "./RegionDownloadSection";
import type { DatasetGroup, DatasetProgress, DatasetState, LocalDataset } from "../../utils/globalClimate/types";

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
  ready: { label: "已就绪", color: "var(--normal)" },
  downloading: { label: "下载中", color: "var(--accent-hi, #60a5fa)" },
  building: { label: "构建中", color: "var(--amber)" },
  error: { label: "出错", color: "var(--critical)" },
};

const btn = (primary = false, danger = false): CSSProperties => ({
  padding: "4px 9px", fontSize: 10.5, cursor: "pointer", background: primary ? "var(--accent-dim)" : "transparent",
  color: danger ? "var(--critical)" : primary ? "var(--accent-hi)" : "var(--text-2)",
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
  if (d.update_available === true) return <span data-testid="upd-true" style={{ color: "var(--amber)" }}>有可用更新</span>;
  if (d.update_available === false) return <span data-testid="upd-false" style={{ color: "var(--normal)" }}>已是最新</span>;
  return <span data-testid="upd-null" style={{ color: "var(--text-3)" }}>未检查</span>;
}

function ProgressBar({ p, state }: { p: DatasetProgress | undefined; state: DatasetState }) {
  const building = state === "building" || p?.phase === "build";
  const frac = p?.fraction;
  return (
    <div style={{ marginTop: 6 }}>
      {building ? (
        <div style={{ fontSize: 10.5, color: "var(--amber)" }}>正在构建索引{p?.message ? `：${p.message}` : "…"}</div>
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

/**
 * 区域数据集的取数进度：Overpass / Open-Meteo 都是一次请求拿全，没有可报的字节数，
 * 所以这里显示后端给的分阶段说明，而不是一个永远 0% 的进度条。
 */
function RegionProgress({ p, state }: { p: DatasetProgress | undefined; state: DatasetState }) {
  return (
    <div style={{ marginTop: 6, fontSize: 10.5, color: state === "building" ? "var(--amber)" : "var(--accent-hi, #60a5fa)" }}>
      {p?.message || (state === "building" ? "正在构建索引…" : "正在取数…")}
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
  // 区域数据集是"按选区从上游派生"的，没有整份上游文件可"更新"，只能按当前上游重新生成
  const isRegion = d.derived === true;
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
        <div style={{ fontSize: 10, color: "var(--amber)", marginBottom: 5 }}>
          下载量级大(约 {d.approx_download_mb} MB)，首次构建索引需要几分钟，请保持面板打开。
        </div>
      )}
      <Row k="来源">
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{d.source_name}</a> : d.source_name}
      </Row>
      <Row k="许可">{d.license_note || "—"}</Row>
      {isRegion && d.bbox && (
        <Row k="选区">{d.bbox.map((v) => Number(v).toFixed(3)).join(", ")}</Row>
      )}
      <Row k="大小">{d.exists ? formatBytes(d.size_bytes) : "—"}</Row>
      <Row k={d.id === "ibtracs" ? "风暴数" : isRegion && d.data_type === "elevation" ? "网格点" : "记录数"}>
        {d.exists && d.records != null ? d.records.toLocaleString("zh-CN") : "—"}
      </Row>
      <Row k="本地更新">
        {d.exists && d.fetched_at ? `${localTime(d.fetched_at)}（${relativeTime(d.fetched_at)}）` : "—"}
      </Row>
      <Row k="更新状态"><UpdateStatus d={d} /></Row>
      <Row k="上次检查">{d.last_checked_at ? `${localTime(d.last_checked_at)}（${relativeTime(d.last_checked_at)}）` : "从未检查"}</Row>
      {isRegion && d.exists && d.warning && (
        <div role="note" style={{ fontSize: 9.5, color: "var(--amber)", marginTop: 4, lineHeight: 1.6 }}>注意：{d.warning}</div>
      )}
      {isRegion && d.exists && d.update_available === null && d.update_reason && (
        // 派生数据无法判断更新时的原因要如实展示，不能只留一个"未检查"让人以为是没点
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.6 }}>{d.update_reason}</div>
      )}

      {busy && (isRegion
        ? <RegionProgress p={progress} state={d.state} />
        : <ProgressBar p={progress} state={d.state} />)}
      {err && <div role="alert" style={{ fontSize: 10.5, color: "var(--critical)", marginTop: 5, overflowWrap: "anywhere" }}>{err}</div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
        {!d.exists && (
          <button aria-label={`下载 ${d.name}`} disabled={busy} style={btn(true)} onClick={() => download(d.id)}>
            {busy ? "下载中…" : isRegion ? "生成到本地" : `下载（约 ${d.approx_download_mb} MB）`}
          </button>
        )}
        {d.exists && (
          <button aria-label={`更新 ${d.name}`} disabled={busy} style={btn(d.update_available === true)} onClick={() => download(d.id)}>
            {isRegion ? "重新生成" : "更新"}
          </button>
        )}
        <button aria-label={`检查 ${d.name} 更新`} disabled={busy || checking || !d.exists} style={btn()} onClick={() => check(d.id)}>
          {checking ? "检查中…" : "检查更新"}
        </button>
        {d.exists && !confirmDel && (
          <button aria-label={`删除 ${d.name}`} disabled={busy} style={btn(false, true)} onClick={() => setConfirmDel(true)}>删除</button>
        )}
        {d.exists && confirmDel && (
          <>
            <span style={{ fontSize: 10.5, color: "var(--critical)", alignSelf: "center" }}>确认删除本地数据？</span>
            <button aria-label={`确认删除 ${d.name}`} style={btn(false, true)} onClick={() => { setConfirmDel(false); remove(d.id); }}>确认</button>
            <button aria-label="取消删除" style={btn()} onClick={() => setConfirmDel(false)}>取消</button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * 信源 id → 前端可探测的密钥状态。
 *
 * 这两块底图是用**构建期环境变量**（VITE_MAPTILER_API_KEY）去拼 style.json 地址的，
 * 而在「密钥」面板里运行时填写的密钥走的是服务端代理轮换，并不参与底图地址拼装——
 * 所以这里只能按环境变量判断，不能拿 /keys/status 的 configured 冒充"底图可用"。
 */
const KEY_CHECKERS: Record<string, () => boolean> = { maptiler: hasAnyMaptilerKey };
const KEY_SOURCE_ENV: Record<string, string> = { maptiler: "VITE_MAPTILER_API_KEY" };

function onlineKeyState(d: LocalDataset): { label: string; color: string; hint: string } {
  const check = d.key_source ? KEY_CHECKERS[d.key_source] : undefined;
  if (!check) return { label: "需服务端配置密钥", color: "var(--text-3)", hint: "" };
  const env = d.key_source ? KEY_SOURCE_ENV[d.key_source] : undefined;
  if (check()) {
    return {
      label: "密钥已配置", color: "var(--normal)",
      hint: "已配置不代表当前一定可用；某把密钥失效或额度耗尽时，地图会自动回退到免密钥底图",
    };
  }
  return {
    label: "密钥未配置", color: "var(--amber)",
    hint: env ? `未配置 ${env} 时这块底图在底图切换器中不可用` : "未配置密钥时这块底图在底图切换器中不可用",
  };
}

/**
 * 在线底图资源卡片：只展示来源/许可/密钥状态与"去密钥面板"入口。
 * 刻意不渲染下载/更新/删除——瓦片是按需逐块取的，没有"整份下载"这回事，
 * 给一个必然失败的下载按钮正是本次要修掉的问题。
 */
function OnlineCard({ d, onGoKeys }: { d: LocalDataset; onGoKeys?: () => void }) {
  const st = onlineKeyState(d);
  const link = safeUrl(d.source_url) !== "#" ? d.source_url : null;
  return (
    <div
      data-testid={`ds-${d.id}`}
      style={{
        border: "1px solid var(--border-2)", padding: 8, marginBottom: 8,
        background: "var(--bg-2, #10161f)", boxSizing: "border-box", maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", minWidth: 0, overflowWrap: "anywhere" }}>{d.name}</span>
        <span data-testid="state-badge" style={{
          fontSize: 9.5, padding: "1px 6px", border: "1px solid var(--accent-hi, #60a5fa)",
          color: "var(--accent-hi, #60a5fa)", flexShrink: 0,
        }}>在线底图</span>
      </div>
      {d.description && <div style={{ fontSize: 10, color: "var(--text-3)", margin: "3px 0 5px", overflowWrap: "anywhere" }}>{d.description}</div>}
      <Row k="来源">
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{d.source_name}</a> : d.source_name}
      </Row>
      <Row k="许可">{d.license_note || "—"}</Row>
      <Row k="密钥">
        <span data-testid="key-state" style={{ color: st.color }}>{st.label}</span>
      </Row>
      {st.hint && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.6 }}>{st.hint}</div>
      )}
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
        瓦片由浏览器按需逐块取用，不存在“整份下载”，故此处不提供下载按钮。
      </div>
      {onGoKeys && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
          <button aria-label={`打开密钥设置（${d.name}）`} style={btn(true)} onClick={onGoKeys}>打开密钥设置</button>
        </div>
      )}
    </div>
  );
}

const ALL_GROUPS: { key: DatasetGroup; title: string }[] = [
  { key: "typhoon", title: "台风" },
  { key: "climate", title: "气候" },
  { key: "biology", title: "生物" },
  { key: "space", title: "航天" },
  { key: "base", title: "基础数据" },
  { key: "region", title: "区域数据（按选区生成）" },
  { key: "online", title: "在线底图（需密钥）" },
];

export default function LocalDataPanel({ onGoKeys }: { onGoKeys?: () => void } = {}) {
  const datasets = useLocalDataStore((s) => s.datasets);
  const loading = useLocalDataStore((s) => s.loading);
  const error = useLocalDataStore((s) => s.error);
  const checkingAny = useLocalDataStore((s) => Object.values(s.checking).some(Boolean));
  const { load, checkAll, stopPolling } = useLocalDataStore.getState();
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    load();
    return () => stopPolling(); // 卸载时清理轮询，避免泄漏
  }, [load, stopPolling]);

  const filteredDatasets = datasets.filter((d) => {
    const lower = searchQuery.toLowerCase();
    return (
      d.name.toLowerCase().includes(lower) ||
      (d.description && d.description.toLowerCase().includes(lower)) ||
      (d.source_name && d.source_name.toLowerCase().includes(lower)) ||
      (d.id.toLowerCase().includes(lower))
    );
  });

  // 「已就绪 / 总占用」只统计可下载条目：在线底图不落地，把它的 exists=false 算进去
  // 会让汇总永远差几条，也让人以为"有几个没下下来"。
  const downloadable = filteredDatasets.filter((d) => d.kind !== "online");
  const onlineCount = filteredDatasets.length - downloadable.length;
  const ready = downloadable.filter((d) => d.exists).length;
  const total = downloadable.reduce((a, d) => a + (d.exists ? d.size_bytes ?? 0 : 0), 0);

  const activeGroups = ALL_GROUPS.filter((g) => filteredDatasets.some((d) => d.group === g.key));

  return (
    <div>
      <RegionDownloadSection />
      <div style={{ border: "1px solid var(--border-2)", padding: 8, marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索数据集名/来源/描述..."
            style={{
              flex: 1, padding: "6px 10px", fontSize: 10.5,
              border: "1px solid var(--border-2)", borderRadius: 4, background: "var(--bg-3)",
              color: "var(--text-1)",
            }}
          />
          <button aria-label="清空搜索" style={btn()} onClick={() => setSearchQuery("")} title="清空搜索">
            ×
          </button>
        </div>
        <div style={{ fontSize: 11, color: "var(--text-2)" }} data-testid="summary">
          已就绪 <strong>{ready}/{downloadable.length}</strong> · 总占用 <strong>{formatBytes(total)}</strong>
          {onlineCount > 0 && <> · 在线底图 <strong>{onlineCount}</strong>（不占本地空间）</>}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <button aria-label="检查全部更新" disabled={checkingAny || ready === 0} style={btn(true)} onClick={() => checkAll()}>
            {checkingAny ? "检查中…" : "检查全部更新"}
          </button>
          <button aria-label="刷新" disabled={loading} style={btn()} onClick={() => load()}>{loading ? "刷新中…" : "刷新"}</button>
        </div>
      </div>
      {error && <div role="alert" style={{ fontSize: 11, color: "var(--critical)", marginBottom: 8, overflowWrap: "anywhere" }}>{error}</div>}
      {!error && loading && filteredDatasets.length === 0 && <div style={{ fontSize: 10.5, color: "var(--text-3)" }}>加载中…</div>}
      {activeGroups.map((g) => {
        const items = filteredDatasets.filter((d) => d.group === g.key);
        if (!items.length) return null;
        return (
          <div key={g.key} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)" }}>{g.title}</span>
            </div>
            {items.map((d) => (d.kind === "online"
              ? <OnlineCard key={d.id} d={d} onGoKeys={onGoKeys} />
              : <DatasetCard key={d.id} d={d} />))}
          </div>
        );
      })}
    </div>
  );
}
