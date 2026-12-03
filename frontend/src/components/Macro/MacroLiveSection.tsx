import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { MACRO_LIVE_SECTION_TEXT } from "../../i18n/catalogs/macroLiveSectionUi";
import { MACRO_DATA_TEXT } from "../../i18n/catalogs/macroData";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { fetchMacroLive, fetchMacroLiveFeed, type MacroLiveFeedResponse, type MacroLiveResponse } from "../../api/macroLive";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import { useLanguage } from "../../i18n";

type Bbox = [number, number, number, number];
type RangeMode = "global" | "viewport" | "custom";
type IntervalMs = 0 | 10000 | 30000 | 60000;

interface LivePoint {
  t: number;
  /** 每次轮询记录全部计数（秒级与分钟级），供各卡片各自的迷你趋势使用。 */
  values: Record<string, number | null>;
}

const MAX_BUFFER_SECONDS = 30 * 60;
const MAX_BUFFER_POINTS = 180;
const rangeLabelKeys: Record<RangeMode, string> = { global: "global", viewport: "currentViewport", custom: "customRange" };

const pad2 = (n: number) => String(n).padStart(2, "0");
const clock = (seconds: number) => {
  const d = new Date(seconds * 1000);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};
const numberText = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString();
/** 计数值（航班/船舶/事件次数）按整数滚动显示。 */
const countNumberText = (value: number | null) => value == null ? "—" : Math.round(value).toLocaleString();
/** 日级指标保留小数（指数、利率、油价）。 */
const dailyNumberText = (value: number | null) =>
  value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: 3 });

/**
 * 超大数值的紧凑写法：≥1 万亿用「万亿/T」、≥1 亿用「亿/B」，避免小数仓把数字撑出卡片。
 * 精确值仍通过 title 提示保留（见 daily 卡片）。语言后缀由调用方注入（compactNumberText）。
 */

/** 精确值文本（tooltip / 无障碍用）。 */
const exactNumberText = (value: number | null) =>
  value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: 2 });

/** 数字滚动时长（毫秒）。 */
const ROLL_MS = 620;

/**
 * 数值变化时从旧值滚动到新值的数字。
 *
 *  · 首次渲染、缺失值、或用户开启「减少动态效果」时**直接显示**，不做动画；
 *  · 动画中途再次变化时，从**当前显示值**继续滚动，不跳回上一次的目标值；
 *  · 组件卸载 / 值变化时取消上一帧回调，避免泄漏与叠加。
 *
 * 只做视觉过渡：传入的 value 始终是权威值，动画结束后显示值与之严格相等。
 */
export function RollingNumber({
  value,
  format = numberText,
}: {
  value: number | null;
  format?: (v: number | null) => string;
}) {
  const [shown, setShown] = useState<number | null>(value);
  const shownRef = useRef<number | null>(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const cancel = () => {
      if (rafRef.current != null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    };
    cancel();

    // 缺失、非有限值：直接落到缺失态（不伪造 0）
    if (value == null || !Number.isFinite(value)) {
      shownRef.current = null;
      setShown(null);
      return cancel;
    }

    const from = shownRef.current;
    // 首次渲染或数值未变：不做动画，直接到位
    if (from == null || from === value || typeof window === "undefined") {
      shownRef.current = value;
      setShown(value);
      return cancel;
    }

    const reduced = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof requestAnimationFrame !== "function") {
      shownRef.current = value;
      setShown(value);
      return cancel;
    }

    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ROLL_MS);
      const eased = 1 - Math.pow(1 - t, 3);          // easeOutCubic
      const current = from + (value - from) * eased;
      shownRef.current = current;
      setShown(current);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        shownRef.current = value;                     // 收尾严格落到权威值
        setShown(value);
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(step);
    return cancel;
  }, [value]);

  return <>{format(shown)}</>;
}

/** 日涨跌文本：红涨绿跌（A 股/国内习惯），缺失显示 —。 */
function changeText(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "—";
  return `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`;
}
function changeColor(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "var(--muted)";
  return pct > 0 ? "var(--red)" : pct < 0 ? "var(--green)" : "var(--muted)";
}

/** 极简内联 sparkline：每个指标的迷你趋势（无外部图表库），缺失点断线。 */
function Sparkline({
  values,
  width = 88,
  height = 22,
  color = "var(--muted)",
}: {
  values: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
}) {
  const w = width, h = height;
  // 保留 null 的位置，让缺失点真正断线，而不是被跨过去连成直线
  const segments: string[][] = [[]];
  let min = Infinity, max = -Infinity;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) { segments.push([]); continue; }
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const span = max - min || 1;
  values.forEach((v, i) => {
    if (v == null || !Number.isFinite(v)) return;
    const x = values.length > 1 ? (i / (values.length - 1)) * w : w / 2;
    segments[segments.length - 1].push(`${x},${h - 2 - ((v - min) / span) * (h - 4)}`);
  });
  const drawn = segments.filter(s => s.length > 1);
  if (!drawn.length) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" style={{ display: "block" }}>
      {drawn.map((s, i) => (
        <polyline key={i} points={s.join(" ")} fill="none" stroke={color} strokeWidth={1.4}
          strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />
      ))}
    </svg>
  );
}

/** 用地图中心与缩放级估算当前视口 bbox；拿不到尺寸时返回 null 并退化为全球。 */
export function viewportBbox(longitude: number, latitude: number, zoom: number): Bbox | null {
  if (![longitude, latitude, zoom].every(Number.isFinite)) return null;
  const width = typeof window === "undefined" ? 0 : window.innerWidth;
  const height = typeof window === "undefined" ? 0 : window.innerHeight;
  if (width <= 0 || height <= 0) return null;
  const world = 512 * Math.pow(2, zoom);
  if (!Number.isFinite(world) || world <= 0) return null;
  const lonDelta = (width / 2) * 360 / world;
  const latRad = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180;
  const mercY = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * world;
  const latAt = (pixelY: number) => {
    const n = Math.PI - 2 * Math.PI * pixelY / world;
    return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  };
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const west = clamp(longitude - lonDelta, -180, 180);
  const east = clamp(longitude + lonDelta, -180, 180);
  const north = clamp(latAt(mercY - height / 2), -85.05112878, 85.05112878);
  const south = clamp(latAt(mercY + height / 2), -85.05112878, 85.05112878);
  if (![west, south, east, north].every(Number.isFinite) || west >= east || south >= north) return null;
  return [west, south, east, north];
}

function parseCustom(values: { minLon: string; minLat: string; maxLon: string; maxLat: string }): Bbox | null {
  const nums = [values.minLon, values.minLat, values.maxLon, values.maxLat].map(v => Number(v));
  if (!nums.every(Number.isFinite) || values.minLon.trim() === "" || values.maxLon.trim() === "" || values.minLat.trim() === "" || values.maxLat.trim() === "") return null;
  const [west, south, east, north] = nums;
  if (west < -180 || east > 180 || south < -90 || north > 90) return null;
  if (west >= east || south >= north) return null;
  return [west, south, east, north];
}

const bboxKey = (bbox?: Bbox) => bbox ? bbox.map(v => v.toFixed(4)).join(",") : "global";

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前（无法解析返回 —）。三语按 catalog 取词。 */
function timeAgo(ts: number | null | undefined, tx: (id: string, values?: Record<string, string | number>) => string, nowMs = Date.now()): string {
  if (ts == null || !Number.isFinite(ts)) return "—";
  const diff = Math.max(0, nowMs / 1000 - ts);
  if (diff < 60) return tx("justNow");
  if (diff < 3600) return tx("minutesAgoV1", { v1: Math.floor(diff / 60) });
  if (diff < 86400) return tx("hoursAgoV1", { v1: Math.floor(diff / 3600) });
  return tx("daysAgoV1", { v1: Math.floor(diff / 86400) });
}

/** 情报流类目配色（与卡片主题一致，仅用于小徽标）。 */
const FEED_CATEGORY_COLOR: Record<string, string> = {
  news: "#8fb8d8",
  tech: "#9ec9a6",
  disaster: "#e08a6a",
  health: "#c9a1d8",
  nature: "#7fc9a5",
  quake: "#e7bb72",
  network: "#8fa8c9",
  cyber: "#d98a8a",
};

/** 每个指标的曲线固定配色，便于一眼区分（同指标跨刷新颜色不变）。 */
const METRIC_COLOR: Record<string, string> = {
  flights: "#5aa9e6",      // 蓝：航班
  ships: "#3fbfa8",        // 青：船舶
  earthquakes: "#e7bb72",  // 金：地震
  cyclones: "#e08a6a",     // 橙：气旋
  fires: "#e0655e",        // 红：火点
  outages: "#8fa8c9",      // 灰蓝：断网
  hazards: "#b48cd8",      // 紫：灾害事件
  nasdaq: "#7fc9a5",       // 绿：纳指
  us_mkt_rate: "#8fb8d8",  // 蓝：国债利率
  usdebt: "#c9a1d8",       // 紫：联邦债务
  rwtc: "#e0a86a",         // 琥珀：WTI
  rbrte: "#d98a8a",        // 砖红：Brent
  kev: "#d98a8a",          // 砖红：KEV
};

/** 源状态文案（throttled 是「被限流」，不是「没有事件」）。键在渲染期经 catalog 取词。 */
const FEED_SOURCE_STATUS_KEYS: Record<string, string> = {
  ok: "sourceOk",
  empty: "sourceEmpty",
  failed: "sourceFailed",
  throttled: "sourceThrottled",
  unconfigured: "sourceUnconfigured",
};

export default function MacroLiveSection({ active = true }: { active?: boolean }) {
  const tx = usePanelCatalog(MACRO_LIVE_SECTION_TEXT, "macroLiveSectionUi");
  const language = useLanguage();
  const dataText = usePanelCatalog(MACRO_DATA_TEXT, "macroData");
  const localized = (id: string | null | undefined, original: string, params?: Record<string, string>) => language === "zh-CN" || !id || !MACRO_DATA_TEXT[id] ? original : dataText(id, params);
  const feedTitle = (item: import("../../api/macroLive").MacroLiveFeedItem) => {
    const params = { ...item.title_params };
    if (item.title_id === "feed.title.quake" && !params.place) params.place = dataText("feed.unknownPlace");
    if (item.title_id === "feed.title.outage" && !params.country) params.country = dataText("feed.unknownCountry");
    if (item.title_id === "feed.title.kev" && !params.product) params.product = dataText("feed.unknownProduct");
    return localized(item.title_id, item.title, params);
  };
  const compactNumberText = (value: number | null) => {
    if (value == null) return "—";
    const abs = Math.abs(value);
    if (abs >= 1e12) return `${(value / 1e12).toLocaleString(language, { maximumFractionDigits: 2 })} ${tx("trillion")}`;
    if (abs >= 1e8) return `${(value / 1e8).toLocaleString(language, { maximumFractionDigits: 2 })} ${tx("hundredMillion")}`;
    return dailyNumberText(value);
  };
  const longitude = useMapStore(s => s.longitude);
  const latitude = useMapStore(s => s.latitude);
  const zoom = useMapStore(s => s.zoom);
  const flyTo = useMapStore(s => s.flyTo);
  const [mode, setMode] = useState<RangeMode>("global");
  const [custom, setCustom] = useState({ minLon: "-180", minLat: "-85", maxLon: "180", maxLat: "85" });
  const [interval, setIntervalMs] = useState<IntervalMs>(10000);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<MacroLiveResponse | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [buffer, setBuffer] = useState<LivePoint[]>([]);
  const bufferRef = useRef<LivePoint[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const keyRef = useRef("global");
  // 情报流状态
  const [feed, setFeed] = useState<MacroLiveFeedResponse | null>(null);
  const [feedError, setFeedError] = useState(false);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedCategory, setFeedCategory] = useState<string | null>(null);
  const [feedHours, setFeedHours] = useState(12);
  const feedAbortRef = useRef<AbortController | null>(null);
  const viewport = useMemo(() => viewportBbox(longitude, latitude, zoom), [longitude, latitude, zoom]);
  const customBbox = useMemo(() => parseCustom(custom), [custom]);
  const bbox = mode === "global" ? undefined : mode === "viewport" ? viewport ?? undefined : customBbox ?? undefined;
  const effectiveKey = mode === "custom" && !customBbox
    ? "custom-invalid"
    : mode === "viewport" && !viewport
      ? "viewport-unavailable"
      : bboxKey(bbox);

  const applyPoint = useCallback((result: MacroLiveResponse) => {
    // 记录全部计数（秒级 + 分钟级），每张卡片各自画迷你趋势，避免只有航班/船舶有图。
    const values: Record<string, number | null> = {};
    for (const c of result.counts) values[c.id] = c.value;
    const next = [...bufferRef.current, { t: result.generated_at, values }];
    while (next.length > 1 && next[next.length - 1].t - next[0].t > MAX_BUFFER_SECONDS) next.shift();
    while (next.length > MAX_BUFFER_POINTS) next.shift();
    bufferRef.current = next;
    setBuffer(next);
  }, []);

  const load = useCallback((reset: boolean) => {
    if (mode === "custom" && !customBbox) return;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    keyRef.current = effectiveKey;
    if (reset) {
      bufferRef.current = [];
      setBuffer([]);
      setLoading(true);
    }
    fetchMacroLive(bbox, controller.signal).then(result => {
      if (controller.signal.aborted || keyRef.current !== effectiveKey) return;
      setData(result);
      setError(false);
      setLoading(false);
      applyPoint(result);
    }).catch((err: unknown) => {
      if (controller.signal.aborted || keyRef.current !== effectiveKey) return;
      const e = err as { name?: string; code?: string } | null;
      if (e?.name === "CanceledError" || e?.code === "ERR_CANCELED") return;
      setError(true);
      setLoading(false);
    });
  }, [applyPoint, bbox, customBbox, effectiveKey, mode]);

  useEffect(() => {
    if (mode === "custom" && !customBbox) { setLoading(false); return; }
    load(true);
    return () => abortRef.current?.abort();
  }, [customBbox, load, mode, refresh, interval]);

  usePolling(() => load(false), interval, { enabled: active && interval > 0, immediate: false });

  // ── 情报流：与计数同一套采样间隔；切类目/窗口立即重取 ──────────────────────
  const loadFeed = useCallback(() => {
    const controller = new AbortController();
    feedAbortRef.current?.abort();
    feedAbortRef.current = controller;
    setFeedLoading(true);
    fetchMacroLiveFeed(
      { hours: feedHours, categories: feedCategory ? [feedCategory] : undefined, limit: 80 },
      controller.signal,
    ).then(result => {
      if (controller.signal.aborted) return;
      setFeed(result);
      setFeedError(false);
      setFeedLoading(false);
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return;
      const e = err as { name?: string; code?: string } | null;
      if (e?.name === "CanceledError" || e?.code === "ERR_CANCELED") return;
      setFeedError(true);
      setFeedLoading(false);
    });
  }, [feedCategory, feedHours]);

  useEffect(() => {
    loadFeed();
    return () => feedAbortRef.current?.abort();
  }, [loadFeed, refresh, interval]);

  usePolling(loadFeed, interval, { enabled: active && interval > 0, immediate: false });

  // 从其它子页切回实时页：后台补拉一次（不显示 loading、不清空已有数据/缓冲）
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) { load(false); loadFeed(); }
    wasActive.current = active;
  }, [active, load, loadFeed]);

  /** 某指标的会话内迷你趋势序列（缺失点保留 null，断线不连）。 */
  const seriesOf = useCallback((id: string) => buffer.map(p => p.values[id] ?? null), [buffer]);

  const updateCustom = (key: keyof typeof custom, value: string) => setCustom(prev => ({ ...prev, [key]: value }));

  return <div className="macro-live" data-testid="macro-live">
    <div className="context">
      <div>
        <h2><Activity size="1.1em" />{tx("realTimeMacroTrend")}</h2>
        <p>{tx("flightAndShipCountObservation")}</p>
      </div>
    </div>

    <div style={{ display: "flex", flexWrap: "wrap", gap: ".55em", alignItems: "center", marginBottom: ".65em" }}>
      <div role="group" aria-label={tx("rangeSwitch")} style={{ display: "flex", gap: 2 }}>
        {(Object.keys(rangeLabelKeys) as RangeMode[]).map(id => <button key={id} className={`btn ${mode === id ? "active" : ""}`} aria-pressed={mode === id} onClick={() => setMode(id)}>{tx(rangeLabelKeys[id])}</button>)}
      </div>
      <label style={{ fontSize: ".75em", color: "var(--muted)" }}>{tx("samplingInterval")}
        <select className="select" aria-label={tx("samplingInterval")} value={interval} onChange={e => setIntervalMs(Number(e.target.value) as IntervalMs)} style={{ marginLeft: ".45em" }}>
          <option value={0}>{tx("off")}</option>
          <option value={10000}>10s</option>
          <option value={30000}>30s</option>
          <option value={60000}>60s</option>
        </select>
      </label>
      <button className="btn" onClick={() => setRefresh(n => n + 1)}><RefreshCw size="1em" />{tx("refresh")}</button>
      {data && <span className="hint" data-testid="macro-live-updated">{tx("dataUpdated") + " "} {clock(data.generated_at)}</span>}
    </div>

    {mode === "custom" && <div style={{ display: "flex", flexWrap: "wrap", gap: ".5em", alignItems: "center", marginBottom: ".6em" }}>
      {([
        ["minLon", "minLon", -180, 180],
        ["minLat", "minLat", -90, 90],
        ["maxLon", "maxLon", -180, 180],
        ["maxLat", "maxLat", -90, 90],
      ] as const).map(([key, labelKey, min, max]) => { const label = tx(labelKey); return <label key={key} style={{ fontSize: ".72em", color: "var(--muted)" }}>{label}
        <input aria-label={label} type="number" min={min} max={max} step="any" value={custom[key]} onChange={e => updateCustom(key, e.target.value)} style={{ width: "5.5em", marginLeft: ".35em", background: "var(--raised)", border: "1px solid var(--line)", padding: ".35em .4em" }} />
      </label>; })}
      {!customBbox && <span role="status" style={{ color: "var(--gold)", fontSize: ".7em" }}>{tx("invalidRange")}</span>}
    </div>}

    {mode === "viewport" && !viewport && <p role="status" style={{ color: "var(--gold)", fontSize: ".75em" }}>{tx("viewportError")}</p>}

    {data && <p data-testid="macro-live-note" style={{ margin: "0 0 .7em", color: "var(--muted)", fontSize: ".72em", lineHeight: 1.6 }}>{localized(data.note_id, data.note)}</p>}

    {error && <p role="alert" style={{ color: "var(--red)", fontSize: ".8em" }}>{tx("realtimeDataError")}</p>}
    {!data && loading && !error && <p role="status" className="macro-message">{tx("loadingRealtimeCount")}</p>}

    {data && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: ".55em", marginBottom: ".8em" }}>
      {data.counts.map(c => {
        const unavailable = c.value == null ? c.status === "failed" ? tx("statusUnavailable") : c.status === "unconfigured" ? tx("sourceUnconfigured") : null : null;
        return <article className="panel" data-testid={`macro-live-card-${c.id}`} key={c.id} style={{ padding: ".7em .8em", minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: ".35em", alignItems: "baseline" }}>
            <span style={{ color: "var(--muted)", fontSize: ".72em", lineHeight: 1.35 }}>{localized(c.label_id, c.label)}</span>
            <span style={{ color: "var(--faint)", fontSize: ".6em", whiteSpace: "nowrap" }}>{c.group === "second" ? tx("secondly") : tx("minutely")}</span>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: ".22em", margin: ".3em 0 .18em", fontFamily: 'Consolas,"Cascadia Mono",monospace', fontSize: "1.85em", fontWeight: 600, letterSpacing: "-.04em", fontVariantNumeric: "tabular-nums" }}>
            <span data-testid={`macro-live-value-${c.id}`}><RollingNumber value={c.value} format={countNumberText} /></span>{c.value != null && <small style={{ fontFamily: '"Microsoft YaHei",sans-serif', fontSize: ".4em", fontWeight: 400, letterSpacing: 0, color: "var(--muted)" }}>{localized(c.unit_id, c.unit)}</small>}
          </div>
          {unavailable && <div style={{ color: c.status === "failed" ? "var(--red)" : "var(--gold)", fontSize: ".68em" }}>{unavailable}</div>}
          {c.id === "flights" && (c.airborne != null || c.on_ground != null) && <div style={{ color: "var(--muted)", fontSize: ".68em" }}>{tx("airborne") + " "} {numberText(c.airborne)} {" " + tx("ground") + " "} {numberText(c.on_ground)}</div>}
          {/* 每个指标各自的迷你趋势（会话内采样，缺失断线）；不再用一张大图占满版面 */}
          <div data-testid={`macro-live-spark-${c.id}`} style={{ marginTop: ".3em" }}>
            <Sparkline values={seriesOf(c.id)} width={104} height={20} color={METRIC_COLOR[c.id] ?? "var(--muted)"} />
          </div>
          <div style={{ marginTop: ".25em", color: "var(--faint)", fontSize: ".6em", lineHeight: 1.45 }}>{localized(c.source_id, c.source)} · {localized(c.coverage_id, c.coverage)}</div>
        </article>;
      })}
    </div>}

    <p data-testid="macro-live-buffer" data-points={buffer.length} style={{ margin: ".1em 0 .7em", color: "var(--faint)", fontSize: ".65em" }}>
      {tx("miniTrendSampling")}{buffer.length}{tx("samplingPointsSuffix")}
    </p>

    {data && data.daily.length > 0 && <section className="panel" data-testid="macro-live-daily">
      <div className="panel-head"><div className="panel-title">{tx("dailyMetrics")}</div><span className="hint">{tx("dailyLatestValues")}</span></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: ".55em", padding: ".55em .65em" }}>
        {data.daily.map(d => {
          const unavailable = d.value == null ? d.status === "failed" ? tx("statusUnavailable") : d.status === "unconfigured" ? tx("sourceUnconfigured") : null : null;
          return (
            <article className="panel" data-testid={`macro-live-daily-${d.id}`} key={d.id} style={{ padding: ".65em .7em", minWidth: 0 }}>
              <div style={{ color: "var(--muted)", fontSize: ".72em", lineHeight: 1.35 }}>{localized(d.label_id, d.label)}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: ".22em", margin: ".28em 0 .15em", fontFamily: 'Consolas,"Cascadia Mono",monospace', fontSize: "1.55em", fontWeight: 600, fontVariantNumeric: "tabular-nums", minWidth: 0 }}>
                <span data-testid={`macro-live-daily-value-${d.id}`} title={exactNumberText(d.value)} style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}><RollingNumber value={d.value} format={compactNumberText} /></span>{d.value != null && <small style={{ fontFamily: '"Microsoft YaHei",sans-serif', fontSize: ".42em", fontWeight: 400, color: "var(--muted)", whiteSpace: "nowrap" }}>{localized(d.unit_id, d.unit)}</small>}
              </div>
              {unavailable && <div style={{ color: d.status === "failed" ? "var(--red)" : "var(--gold)", fontSize: ".66em" }}>{unavailable}</div>}
              {d.value != null && (
                <div style={{ display: "flex", alignItems: "center", gap: ".35em", justifyContent: "space-between" }}>
                  <span data-testid={`macro-live-daily-change-${d.id}`} style={{ color: changeColor(d.change_pct), fontSize: ".7em", fontWeight: 600 }}>{changeText(d.change_pct)}</span>
                  <Sparkline values={d.mini_history.map(h => h.value)} color={METRIC_COLOR[d.id] ?? "var(--muted)"} />
                </div>
              )}
              <div style={{ marginTop: ".35em", color: "var(--faint)", fontSize: ".6em", lineHeight: 1.45 }}>{localized(d.source_id, d.source)}{d.date ? ` · ${d.date}` : ""}</div>
            </article>
          );
        })}
      </div>
    </section>}

    <section className="panel" data-testid="macro-live-feed" style={{ marginTop: ".75em" }}>
      <div className="panel-head" style={{ flexWrap: "wrap", gap: ".5em" }}>
        <div className="panel-title">{tx("realtimeIntelligenceStream")}</div>
        <div style={{ display: "flex", alignItems: "center", gap: ".45em" }}>
          <label style={{ fontSize: ".7em", color: "var(--muted)" }}>{tx("timeWindow")}
            <select className="select" aria-label={tx("intelligenceStreamTimeWindow")} value={feedHours}
              onChange={e => setFeedHours(Number(e.target.value))} style={{ marginLeft: ".35em" }}>
              <option value={6}>{tx("sixHours")}</option>
              <option value={12}>{tx("twelveHours")}</option>
              <option value={24}>{tx("twentyFourHours")}</option>
              <option value={72}>{tx("threeDays")}</option>
            </select>
          </label>
          <span className="hint">{feed ? tx("feedUpdatedAt", { v1: clock(feed.generated_at) }) : feedLoading ? tx("loading") : "—"}</span>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: ".3em", padding: ".4em .6em .2em" }} role="group" aria-label={tx("intelligenceCategory")}>
        <button className={`btn ${feedCategory === null ? "active" : ""}`} aria-pressed={feedCategory === null}
          onClick={() => setFeedCategory(null)} data-testid="macro-feed-cat-all">
          {tx("all")}{feed ? ` (${feed.total})` : ""}
        </button>
        {(feed?.categories ?? []).map(c => (
          <button key={c.id} className={`btn ${feedCategory === c.id ? "active" : ""}`}
            aria-pressed={feedCategory === c.id} onClick={() => setFeedCategory(c.id)}
            data-testid={`macro-feed-cat-${c.id}`} title={tx("feedCatTitle", { v1: localized(c.label_id, c.label), v2: c.count })}>
            <span style={{ width: ".5em", height: ".5em", borderRadius: "50%", background: FEED_CATEGORY_COLOR[c.id] ?? "var(--muted)", display: "inline-block", marginRight: ".35em" }} />
            {localized(c.label_id, c.label)} ({c.count})
          </button>
        ))}
      </div>

      {feedError && <p role="alert" style={{ color: "var(--red)", fontSize: ".78em", padding: "0 .7em" }}>{tx("intelligenceStreamLoadFailure")}</p>}
      {!feed && feedLoading && !feedError && <p role="status" className="macro-message">{tx("fetchingRealtimeIntelligence")}</p>}

      {feed && <div style={{ maxHeight: "17em", overflowY: "auto", padding: ".1em .6em .5em" }} data-testid="macro-feed-list">
        {feed.items.length === 0 && <p className="macro-message">{tx("noEntriesInTimeWindow")}</p>}
        {feed.items.map(it => (
          <article key={it.id} data-testid={`macro-feed-item-${it.id}`}
            style={{ display: "flex", gap: ".5em", alignItems: "flex-start", padding: ".34em 0", borderBottom: "1px solid rgba(255,255,255,.045)" }}>
            <span style={{ fontFamily: 'Consolas,"Cascadia Mono",monospace', fontSize: ".66em", color: "var(--faint)", whiteSpace: "nowrap", minWidth: "4.6em", paddingTop: ".15em" }}
              title={it.time ?? undefined}>{timeAgo(it.time_ts, tx, (feed.generated_at ?? Date.now() / 1000) * 1000)}</span>
            <span style={{ fontSize: ".62em", fontWeight: 600, color: FEED_CATEGORY_COLOR[it.category] ?? "var(--muted)", border: `1px solid ${FEED_CATEGORY_COLOR[it.category] ?? "var(--line)"}`, padding: "0 .3em", whiteSpace: "nowrap", marginTop: ".12em" }}>
              {(() => { const cat = feed.categories.find(c => c.id === it.category); return cat ? localized(cat.label_id, cat.label) : it.category; })()}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: ".76em", lineHeight: 1.4, overflowWrap: "anywhere" }}>
                {it.url
                  ? <a href={it.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--ink)", textDecoration: "underline", textDecorationColor: "rgba(255,255,255,.25)" }}>{feedTitle(it)}</a>
                  : <span>{feedTitle(it)}</span>}
                {it.severity && <span style={{ marginLeft: ".4em", fontSize: ".78em", color: it.category === "quake" ? "var(--gold)" : "var(--muted)" }}>{localized(it.severity_id, it.severity)}</span>}
              </div>
              <div style={{ color: "var(--faint)", fontSize: ".62em", marginTop: ".1em" }}>
                {localized(it.source_name_id, it.source_name)}{it.detail ? ` · ${localized(it.detail_id, it.detail, it.detail_params)}` : ""}{it.time ? ` · ${it.time.slice(11, 16)}Z` : ""}
              </div>
            </div>
            {it.lat != null && it.lon != null && (
              <button className="btn" style={{ fontSize: ".62em", padding: ".1em .4em" }}
                onClick={() => flyTo(it.lat as number, it.lon as number, 6)}
                data-testid={`macro-feed-locate-${it.id}`}>{tx("location")}</button>
            )}
          </article>
        ))}
      </div>}

      {feed && <div style={{ padding: ".25em .7em .55em", color: "var(--faint)", fontSize: ".6em", lineHeight: 1.5 }}>
        <div data-testid="macro-feed-sources">
          {tx("sourceStatus")}{feed.sources.map(s => `${localized(s.name_id, s.name)} ${FEED_SOURCE_STATUS_KEYS[s.status] ? tx(FEED_SOURCE_STATUS_KEYS[s.status]) : s.status}${s.status === "ok" ? `(${s.count})` : ""}`).join(" · ")}
        </div>
        <div style={{ marginTop: ".15em" }}>{localized(feed.note_id, feed.note)}</div>
      </div>}
    </section>

    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: ".5em", marginTop: ".7em", color: "var(--faint)", fontSize: ".65em" }}>
      <span>{data ? tx("dataUpdated2", { v1: String(clock(data.generated_at)) }) : tx("noUnifiedDataTime")}</span>
      <span>{tx("noActionOnCardClick")}</span>
    </div>
  </div>;
}
