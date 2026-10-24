import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { fetchMacroLive, type MacroLiveResponse } from "../../api/macroLive";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";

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
const rangeLabels: Record<RangeMode, string> = { global: "全球", viewport: "当前视口", custom: "自定义" };

const pad2 = (n: number) => String(n).padStart(2, "0");
const clock = (seconds: number) => {
  const d = new Date(seconds * 1000);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};
const numberText = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("zh-CN");
/** 计数值（航班/船舶/事件次数）按整数滚动显示。 */
const countNumberText = (value: number | null) => value == null ? "—" : Math.round(value).toLocaleString("zh-CN");
/** 日级指标保留小数（指数、利率、油价）。 */
const dailyNumberText = (value: number | null) =>
  value == null ? "—" : value.toLocaleString("zh-CN", { maximumFractionDigits: 3 });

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
function Sparkline({ values, width = 88, height = 22 }: { values: (number | null)[]; width?: number; height?: number }) {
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
        <polyline key={i} points={s.join(" ")} fill="none" stroke="var(--muted)" strokeWidth={1.2} />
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

export default function MacroLiveSection() {
  const longitude = useMapStore(s => s.longitude);
  const latitude = useMapStore(s => s.latitude);
  const zoom = useMapStore(s => s.zoom);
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

  usePolling(() => load(false), interval, { enabled: interval > 0, immediate: false });

  /** 某指标的会话内迷你趋势序列（缺失点保留 null，断线不连）。 */
  const seriesOf = useCallback((id: string) => buffer.map(p => p.values[id] ?? null), [buffer]);

  const updateCustom = (key: keyof typeof custom, value: string) => setCustom(prev => ({ ...prev, [key]: value }));

  return <div className="macro-live" data-testid="macro-live">
    <div className="context">
      <div>
        <h2><Activity size="1.1em" />实时宏观态势</h2>
        <p>秒级航班 / 船舶计数与分钟级全球态势 · 观测值非全量</p>
      </div>
    </div>

    <div style={{ display: "flex", flexWrap: "wrap", gap: ".55em", alignItems: "center", marginBottom: ".65em" }}>
      <div role="group" aria-label="范围切换" style={{ display: "flex", gap: 2 }}>
        {(Object.keys(rangeLabels) as RangeMode[]).map(id => <button key={id} className={`btn ${mode === id ? "active" : ""}`} aria-pressed={mode === id} onClick={() => setMode(id)}>{rangeLabels[id]}</button>)}
      </div>
      <label style={{ fontSize: ".75em", color: "var(--muted)" }}>采样间隔
        <select className="select" aria-label="采样间隔" value={interval} onChange={e => setIntervalMs(Number(e.target.value) as IntervalMs)} style={{ marginLeft: ".45em" }}>
          <option value={0}>关</option>
          <option value={10000}>10s</option>
          <option value={30000}>30s</option>
          <option value={60000}>60s</option>
        </select>
      </label>
      <button className="btn" onClick={() => setRefresh(n => n + 1)}><RefreshCw size="1em" />刷新</button>
      {data && <span className="hint" data-testid="macro-live-updated">数据更新于 {clock(data.generated_at)}</span>}
    </div>

    {mode === "custom" && <div style={{ display: "flex", flexWrap: "wrap", gap: ".5em", alignItems: "center", marginBottom: ".6em" }}>
      {([
        ["minLon", "最小经度", -180, 180],
        ["minLat", "最小纬度", -90, 90],
        ["maxLon", "最大经度", -180, 180],
        ["maxLat", "最大纬度", -90, 90],
      ] as const).map(([key, label, min, max]) => <label key={key} style={{ fontSize: ".72em", color: "var(--muted)" }}>{label}
        <input aria-label={label} type="number" min={min} max={max} step="any" value={custom[key]} onChange={e => updateCustom(key, e.target.value)} style={{ width: "5.5em", marginLeft: ".35em", background: "var(--raised)", border: "1px solid var(--line)", padding: ".35em .4em" }} />
      </label>)}
      {!customBbox && <span role="status" style={{ color: "var(--gold)", fontSize: ".7em" }}>请输入有效范围：西 &lt; 东、南 &lt; 北，经度 ±180、纬度 ±90。</span>}
    </div>}

    {mode === "viewport" && !viewport && <p role="status" style={{ color: "var(--gold)", fontSize: ".75em" }}>无法读取当前地图视口，已退化为全球范围；请切换到「全球」或「自定义」。</p>}

    {data && <p data-testid="macro-live-note" style={{ margin: "0 0 .7em", color: "var(--muted)", fontSize: ".72em", lineHeight: 1.6 }}>{data.note}</p>}

    {error && <p role="alert" style={{ color: "var(--red)", fontSize: ".8em" }}>实时数据加载失败，请稍后重试。</p>}
    {!data && loading && !error && <p role="status" className="macro-message">正在获取实时计数…</p>}

    {data && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: ".55em", marginBottom: ".8em" }}>
      {data.counts.map(c => {
        const unavailable = c.value == null ? c.status === "failed" ? "不可用" : c.status === "unconfigured" ? "未配置" : null : null;
        return <article className="panel" data-testid={`macro-live-card-${c.id}`} key={c.id} style={{ padding: ".7em .8em", minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: ".35em", alignItems: "baseline" }}>
            <span style={{ color: "var(--muted)", fontSize: ".72em", lineHeight: 1.35 }}>{c.label}</span>
            <span style={{ color: "var(--faint)", fontSize: ".6em", whiteSpace: "nowrap" }}>{c.group === "second" ? "秒级" : "分钟级"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: ".22em", margin: ".3em 0 .18em", fontFamily: 'Consolas,"Cascadia Mono",monospace', fontSize: "1.85em", fontWeight: 600, letterSpacing: "-.04em", fontVariantNumeric: "tabular-nums" }}>
            <span data-testid={`macro-live-value-${c.id}`}><RollingNumber value={c.value} format={countNumberText} /></span>{c.value != null && <small style={{ fontFamily: '"Microsoft YaHei",sans-serif', fontSize: ".4em", fontWeight: 400, letterSpacing: 0, color: "var(--muted)" }}>{c.unit}</small>}
          </div>
          {unavailable && <div style={{ color: c.status === "failed" ? "var(--red)" : "var(--gold)", fontSize: ".68em" }}>{unavailable}</div>}
          {c.id === "flights" && (c.airborne != null || c.on_ground != null) && <div style={{ color: "var(--muted)", fontSize: ".68em" }}>空中 {numberText(c.airborne)} / 地面 {numberText(c.on_ground)}</div>}
          {/* 每个指标各自的迷你趋势（会话内采样，缺失断线）；不再用一张大图占满版面 */}
          <div data-testid={`macro-live-spark-${c.id}`} style={{ marginTop: ".3em" }}>
            <Sparkline values={seriesOf(c.id)} width={104} height={20} />
          </div>
          <div style={{ marginTop: ".25em", color: "var(--faint)", fontSize: ".6em", lineHeight: 1.45 }}>{c.source} · {c.coverage}</div>
        </article>;
      })}
    </div>}

    <p data-testid="macro-live-buffer" data-points={buffer.length} style={{ margin: ".1em 0 .7em", color: "var(--faint)", fontSize: ".65em" }}>
      迷你趋势为会话内采样（{buffer.length} 个采样点 · 最近 30 分钟）；观测值非全量，受站网覆盖影响，缺失点不连线。
    </p>

    {data && data.daily.length > 0 && <section className="panel" data-testid="macro-live-daily">
      <div className="panel-head"><div className="panel-title">日级指标 · 金融市场 / 能源 / 网络</div><span className="hint">日级以内最新值，非实时成交</span></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: ".55em", padding: ".55em .65em" }}>
        {data.daily.map(d => {
          const unavailable = d.value == null ? d.status === "failed" ? "不可用" : d.status === "unconfigured" ? "未配置" : null : null;
          return (
            <article className="panel" data-testid={`macro-live-daily-${d.id}`} key={d.id} style={{ padding: ".65em .7em", minWidth: 0 }}>
              <div style={{ color: "var(--muted)", fontSize: ".72em", lineHeight: 1.35 }}>{d.label}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: ".22em", margin: ".28em 0 .15em", fontFamily: 'Consolas,"Cascadia Mono",monospace', fontSize: "1.55em", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                <span data-testid={`macro-live-daily-value-${d.id}`}><RollingNumber value={d.value} format={dailyNumberText} /></span>{d.value != null && <small style={{ fontFamily: '"Microsoft YaHei",sans-serif', fontSize: ".42em", fontWeight: 400, color: "var(--muted)" }}>{d.unit}</small>}
              </div>
              {unavailable && <div style={{ color: d.status === "failed" ? "var(--red)" : "var(--gold)", fontSize: ".66em" }}>{unavailable}</div>}
              {d.value != null && (
                <div style={{ display: "flex", alignItems: "center", gap: ".35em", justifyContent: "space-between" }}>
                  <span data-testid={`macro-live-daily-change-${d.id}`} style={{ color: changeColor(d.change_pct), fontSize: ".7em", fontWeight: 600 }}>{changeText(d.change_pct)}</span>
                  <Sparkline values={d.mini_history.map(h => h.value)} />
                </div>
              )}
              <div style={{ marginTop: ".35em", color: "var(--faint)", fontSize: ".6em", lineHeight: 1.45 }}>{d.source}{d.date ? ` · ${d.date}` : ""}</div>
            </article>
          );
        })}
      </div>
    </section>}

    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: ".5em", marginTop: ".7em", color: "var(--faint)", fontSize: ".65em" }}>
      <span>{data ? `数据更新于 ${clock(data.generated_at)}` : "尚未取得统一取数时间"}</span>
      <span>点击数字卡无额外动作（本页是计数屏，详情在地图/专业面板）</span>
    </div>
  </div>;
}
