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
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useLocalDataStore } from "../../store/localDataStore";
import { safeUrl } from "../../utils/html";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import RegionDownloadSection from "./RegionDownloadSection";
import type { DatasetGroup, DatasetProgress, DatasetState, LocalDataset } from "../../utils/globalClimate/types";
import { fill, textOf, useCatalog } from "../../i18n/catalog";
import { useI18n } from "../../i18n";
import { formatNumber, localeTag } from "../../i18n/format";
import type { Language } from "../../i18n";
import { LOCAL_DATA } from "../../i18n/catalogs/localData";
import { DATASET_TEXT } from "../../i18n/catalogs/localDatasetText";
import { isDemo } from "../../demo";
import { DemoGate } from "../../demo/DemoUi";

type Catalog = (id: string, values?: Record<string, string | number>) => string;

export function formatBytes(n: number | null | undefined, language: Language = "zh-CN"): string {
  if (n == null) return "—";
  if (n < 1024) return `${formatNumber(n, language)} B`;
  const u = ["KB", "MB", "GB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  const digits = v >= 100 ? 0 : 1;
  const value = new Intl.NumberFormat(language, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  return `${value} ${u[i]}`;
}

export function relativeTime(iso: string, now = Date.now(), lang: Language = "zh-CN"): string {
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const s = Math.max(0, Math.floor(diff / 1000));
  const say = (id: string, n?: number) => {
    const raw = textOf(lang, LOCAL_DATA[id], "localData", id);
    return n == null ? raw : fill(raw, { n });
  };
  if (s < 60) return say("justNow");
  if (s < 3600) return say("minutesAgo", Math.floor(s / 60));
  if (s < 86400) return say("hoursAgo", Math.floor(s / 3600));
  return say("daysAgo", Math.floor(s / 86400));
}

function localTime(iso: string, lang: Language): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(localeTag(lang), { hour12: false });
}

const STATE_COLOR: Record<DatasetState, string> = {
  absent: "var(--text-3)",
  ready: "var(--normal)",
  downloading: "var(--accent-hi, #60a5fa)",
  building: "var(--amber)",
  error: "var(--critical)",
};

const btn = (primary = false, danger = false): CSSProperties => ({
  padding: "4px 9px", fontSize: 10.5, cursor: "pointer", background: primary ? "var(--accent-dim)" : "transparent",
  color: danger ? "var(--critical)" : primary ? "var(--accent-hi)" : "var(--text-2)",
  border: `1px solid ${danger ? "#f8717166" : "var(--border-2)"}`,
  whiteSpace: "normal", lineHeight: 1.35, height: "auto", overflowWrap: "anywhere", textAlign: "center",
});

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 6, fontSize: 10, lineHeight: 1.45, alignItems: "flex-start" }}>
      <span style={{ flex: "0 0 8.2em", maxWidth: "48%", minWidth: 0, color: "var(--text-3)", overflowWrap: "anywhere" }}>{k}</span>
      <span style={{ flex: "1 1 auto", minWidth: 0, color: "var(--text-2)", overflowWrap: "anywhere" }}>{children}</span>
    </div>
  );
}

function UpdateStatus({ d }: { d: LocalDataset }) {
  const t = useCatalog(LOCAL_DATA, "localData");
  if (!d.exists) return <span style={{ color: "var(--text-3)" }}>—</span>;
  if (d.update_available === true) return <span data-testid="upd-true" style={{ color: "var(--amber)" }}>{t("updTrue")}</span>;
  if (d.update_available === false) return <span data-testid="upd-false" style={{ color: "var(--normal)" }}>{t("updFalse")}</span>;
  return <span data-testid="upd-null" style={{ color: "var(--text-3)" }}>{t("updNull")}</span>;
}

function ProgressBar({ p, state }: { p: DatasetProgress | undefined; state: DatasetState }) {
  const { language } = useI18n();
  const t = useCatalog(LOCAL_DATA, "localData");
  const building = state === "building" || p?.phase === "build";
  const frac = p?.fraction;
  return (
    <div style={{ marginTop: 6 }}>
      {building ? (
        <div style={{ fontSize: 10.5, color: "var(--amber)", overflowWrap: "anywhere" }}>{p?.message ? t("buildingIndexMsg", { msg: p.message }) : t("buildingIndexEllipsis")}</div>
      ) : (
        <>
          <div
            role="progressbar" aria-label={t("progressAria")}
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
          <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 2, overflowWrap: "anywhere" }}>
            {frac != null
              ? t("percentLine", { pct: formatNumber(Math.round(frac * 100), language), done: formatBytes(p?.bytes_done, language), total: formatBytes(p?.bytes_total, language) })
              : t("downloadedUnknown", { size: formatBytes(p?.bytes_done ?? 0, language) })}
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
  const t = useCatalog(LOCAL_DATA, "localData");
  return (
    <div style={{ marginTop: 6, fontSize: 10.5, color: state === "building" ? "var(--amber)" : "var(--accent-hi, #60a5fa)", overflowWrap: "anywhere" }}>
      {p?.message || (state === "building" ? t("buildingIndexEllipsis") : t("regionFetching"))}
    </div>
  );
}

function DatasetCard({ d }: { d: LocalDataset }) {
  const { language } = useI18n();
  const t = useCatalog(LOCAL_DATA, "localData");
  const progress = useLocalDataStore((s) => s.progress[d.id]);
  const checking = useLocalDataStore((s) => !!s.checking[d.id]);
  const err = useLocalDataStore((s) => s.itemError[d.id]);
  const { download, check, remove } = useLocalDataStore.getState();
  const [confirmDel, setConfirmDel] = useState(false);
  const busy = d.state === "downloading" || d.state === "building";
  const metaColor = STATE_COLOR[d.state] ?? STATE_COLOR.absent;
  const metaLabel = t(`state.${d.state in STATE_COLOR ? d.state : "absent"}`);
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
          fontSize: 9.5, padding: "1px 6px", border: `1px solid ${metaColor}`, color: metaColor,
          flex: "0 1 auto", maxWidth: "46%", overflowWrap: "anywhere", lineHeight: 1.35, textAlign: "center",
        }}>{metaLabel}</span>
      </div>
      {d.description && <div style={{ fontSize: 10, color: "var(--text-3)", margin: "3px 0 5px", overflowWrap: "anywhere" }}>{d.description}</div>}
      {big && !d.exists && (
        <div style={{ fontSize: 10, color: "var(--amber)", marginBottom: 5, overflowWrap: "anywhere", lineHeight: 1.5 }}>
          {t("bigWarn", { mb: formatNumber(d.approx_download_mb, language) })}
        </div>
      )}
      <Row k={t("kSource")}>
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{d.source_name}</a> : d.source_name}
      </Row>
      <Row k={t("kLicense")}>{d.license_note || "—"}</Row>
      {isRegion && d.bbox && (
        <Row k={t("kBbox")}>{d.bbox.map((v) => Number(v).toFixed(3)).join(", ")}</Row>
      )}
      <Row k={t("kSize")}>{d.exists ? formatBytes(d.size_bytes, language) : "—"}</Row>
      <Row k={d.id === "ibtracs" ? t("kStorms") : isRegion && d.data_type === "elevation" ? t("kGrid") : t("kRecords")}>
        {d.exists && d.records != null ? d.records.toLocaleString(localeTag(language)) : "—"}
      </Row>
      <Row k={t("kLocal")}>
        {d.exists && d.fetched_at ? t("timePair", { time: localTime(d.fetched_at, language), rel: relativeTime(d.fetched_at, Date.now(), language) }) : "—"}
      </Row>
      <Row k={t("kStatus")}><UpdateStatus d={d} /></Row>
      <Row k={t("kChecked")}>{d.last_checked_at ? t("timePair", { time: localTime(d.last_checked_at, language), rel: relativeTime(d.last_checked_at, Date.now(), language) }) : t("neverChecked")}</Row>
      {isRegion && d.exists && d.warning && (
        <div role="note" style={{ fontSize: 9.5, color: "var(--amber)", marginTop: 4, lineHeight: 1.6, overflowWrap: "anywhere" }}>{t("notePrefix", { text: d.warning })}</div>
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
          <button aria-label={t("ariaDownload", { name: d.name })} disabled={busy} style={btn(true)} onClick={() => download(d.id)}>
            {busy ? t("downloadBusy") : isRegion ? t("generateLocal") : t("downloadAbout", { mb: formatNumber(d.approx_download_mb, language) })}
          </button>
        )}
        {d.exists && (
          <button aria-label={t("ariaUpdate", { name: d.name })} disabled={busy} style={btn(d.update_available === true)} onClick={() => download(d.id)}>
            {isRegion ? t("regenerate") : t("update")}
          </button>
        )}
        <button aria-label={t("ariaCheck", { name: d.name })} disabled={busy || checking || !d.exists} style={btn()} onClick={() => check(d.id)}>
          {checking ? t("checking") : t("checkUpdates")}
        </button>
        {d.exists && !confirmDel && (
          <button aria-label={t("ariaDelete", { name: d.name })} disabled={busy} style={btn(false, true)} onClick={() => setConfirmDel(true)}>{t("delete")}</button>
        )}
        {d.exists && confirmDel && (
          <>
            <span style={{ fontSize: 10.5, color: "var(--critical)", alignSelf: "center", overflowWrap: "anywhere" }}>{t("confirmAsk")}</span>
            <button aria-label={t("ariaConfirmDelete", { name: d.name })} style={btn(false, true)} onClick={() => { setConfirmDel(false); remove(d.id); }}>{t("confirm")}</button>
            <button aria-label={t("ariaCancelDelete")} style={btn()} onClick={() => setConfirmDel(false)}>{t("cancel")}</button>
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

function onlineKeyState(d: LocalDataset, t: Catalog): { label: string; color: string; hint: string } {
  const check = d.key_source ? KEY_CHECKERS[d.key_source] : undefined;
  if (!check) return { label: t("keyServer"), color: "var(--text-3)", hint: "" };
  const env = d.key_source ? KEY_SOURCE_ENV[d.key_source] : undefined;
  if (check()) {
    return {
      label: t("keyOn"), color: "var(--normal)",
      hint: t("keyOnHint"),
    };
  }
  return {
    label: t("keyOff"), color: "var(--amber)",
    hint: env ? t("keyOffEnv", { env }) : t("keyOffPlain"),
  };
}

/**
 * 在线底图资源卡片：只展示来源/许可/密钥状态与"去密钥面板"入口。
 * 刻意不渲染下载/更新/删除——瓦片是按需逐块取的，没有"整份下载"这回事，
 * 给一个必然失败的下载按钮正是本次要修掉的问题。
 */
function OnlineCard({ d, onGoKeys }: { d: LocalDataset; onGoKeys?: () => void }) {
  const t = useCatalog(LOCAL_DATA, "localData");
  const st = onlineKeyState(d, t);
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
          color: "var(--accent-hi, #60a5fa)", flex: "0 1 auto", maxWidth: "46%", overflowWrap: "anywhere", lineHeight: 1.35, textAlign: "center",
        }}>{t("onlineBadge")}</span>
      </div>
      {d.description && <div style={{ fontSize: 10, color: "var(--text-3)", margin: "3px 0 5px", overflowWrap: "anywhere" }}>{d.description}</div>}
      <Row k={t("kSource")}>
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{d.source_name}</a> : d.source_name}
      </Row>
      <Row k={t("kLicense")}>{d.license_note || "—"}</Row>
      <Row k={t("kKey")}>
        <span data-testid="key-state" style={{ color: st.color }}>{st.label}</span>
      </Row>
      {st.hint && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4, lineHeight: 1.6, overflowWrap: "anywhere" }}>{st.hint}</div>
      )}
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6, overflowWrap: "anywhere" }}>
        {t("onlineNote")}
      </div>
      {onGoKeys && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
          <button aria-label={t("ariaOpenKeys", { name: d.name })} style={btn(true)} onClick={onGoKeys}>{t("openKeys")}</button>
        </div>
      )}
    </div>
  );
}

const ALL_GROUPS: DatasetGroup[] = ["typhoon", "climate", "biology", "space", "base", "region", "online"];

function localizeDataset(dataset: LocalDataset, language: Language): LocalDataset {
  if (language === "zh-CN" || dataset.derived || dataset.group === "region") return dataset;
  const row = DATASET_TEXT[dataset.id];
  const field = (key: keyof typeof row) => textOf(language, row?.[key], "localDataset", `${dataset.id}.${key}`, dataset[key]);
  return { ...dataset, name: field("name"), description: field("description"), source_name: field("source_name"), license_note: field("license_note") };
}

export default function LocalDataPanel({ onGoKeys }: { onGoKeys?: () => void } = {}) {
  const { t: tr, language } = useI18n();
  const t = useCatalog(LOCAL_DATA, "localData");
  const datasets = useLocalDataStore((s) => s.datasets);
  const loading = useLocalDataStore((s) => s.loading);
  const error = useLocalDataStore((s) => s.error);
  const checkingAny = useLocalDataStore((s) => Object.values(s.checking).some(Boolean));
  const { load, checkAll, stopPolling } = useLocalDataStore.getState();
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (isDemo) return;
    load();
    return () => stopPolling(); // 卸载时清理轮询，避免泄漏
  }, [load, stopPolling]);

  // 演示版：本地数据下载需要后端写本机，页签已隐藏；被跳转进来时也只给说明卡片
  if (isDemo) return <DemoGate feature="localData" />;

  const localized = useMemo(() => datasets.map((dataset) => localizeDataset(dataset, language)), [datasets, language]);
  const needle = searchQuery.trim().toLocaleLowerCase(language);
  const filteredDatasets = localized.filter((dataset, index) => {
    const original = datasets[index];
    return [dataset.id, dataset.name, dataset.description, dataset.source_name,
      original.name, original.description, original.source_name]
      .some((value) => value?.toLocaleLowerCase(language).includes(needle));
  });

  // 「已就绪 / 总占用」只统计可下载条目：在线底图不落地，把它的 exists=false 算进去
  // 会让汇总永远差几条，也让人以为"有几个没下下来"。
  const downloadable = filteredDatasets.filter((d) => d.kind !== "online");
  const onlineCount = filteredDatasets.length - downloadable.length;
  const ready = downloadable.filter((d) => d.exists).length;
  const total = downloadable.reduce((a, d) => a + (d.exists ? d.size_bytes ?? 0 : 0), 0);

  const activeGroups = ALL_GROUPS.filter((g) => filteredDatasets.some((d) => d.group === g));

  return (
    <div>
      <RegionDownloadSection />
      <div style={{ border: "1px solid var(--border-2)", padding: 8, marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            style={{
              flex: 1, padding: "6px 10px", fontSize: 10.5,
              border: "1px solid var(--border-2)", borderRadius: 4, background: "var(--bg-3)",
              color: "var(--text-1)",
            }}
          />
          <button aria-label={tr("layers.clearSearch")} style={btn()} onClick={() => setSearchQuery("")} title={tr("layers.clearSearch")}>
            ×
          </button>
        </div>
        <div style={{ fontSize: 11, color: "var(--text-2)", overflowWrap: "anywhere", lineHeight: 1.5 }} data-testid="summary">
          {t("readyWord")} <strong>{formatNumber(ready, language)}/{formatNumber(downloadable.length, language)}</strong> · {t("totalWord")} <strong>{formatBytes(total, language)}</strong>
          {onlineCount > 0 && <> · {t("onlineWord")} <strong>{onlineCount}</strong>{t("noLocalParen")}</>}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <button aria-label={t("ariaCheckAll")} disabled={checkingAny || ready === 0} style={btn(true)} onClick={() => checkAll()}>
            {checkingAny ? t("checkAllBusy") : t("checkAll")}
          </button>
          <button aria-label={t("ariaRefresh")} disabled={loading} style={btn()} onClick={() => load()}>{loading ? t("refreshBusy") : t("refresh")}</button>
        </div>
      </div>
      {error && <div role="alert" style={{ fontSize: 11, color: "var(--critical)", marginBottom: 8, overflowWrap: "anywhere" }}>{error}</div>}
      {!error && loading && filteredDatasets.length === 0 && <div style={{ fontSize: 10.5, color: "var(--text-3)" }}>{t("loading")}</div>}
      {activeGroups.map((g) => {
        const items = filteredDatasets.filter((d) => d.group === g);
        if (!items.length) return null;
        return (
          <div key={g} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)", overflowWrap: "anywhere" }}>{t(`group.${g}`)}</span>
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
