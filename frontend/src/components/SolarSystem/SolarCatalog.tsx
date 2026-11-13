/**
 * 目标目录浮层：对齐 NASA Eyes「Menu」的五列目录观感（深色遮罩 + 细分割线 +
 * 小标题 + 细体条目）。实时目标来自 DE440 / Horizons / CNEOS 链路；目录条目
 * 来自后端 /catalog 静态事实表（断网可用），点击打开目标详情卡，不伪造位置。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Body, Mode, Approach, EventKind, CatalogCategory, CatalogEntry } from "./solarTypes";
import { eventName, formatAu } from "./solarFormat";
import { SOLAR_STORIES, type SolarStory } from "./solarStories";
import VoyagerHero from "./VoyagerHero";

export interface SolarCatalogProps {
  open: boolean;
  onClose: () => void;
  query: string;
  onQuery: (value: string) => void;
  bodies: Body[];
  craft: Body[];
  catalog: CatalogCategory[] | null;
  events: Approach[] | null;
  eventKind: EventKind | null;
  eventBusy: boolean;
  eventError: string;
  mode: Mode;
  onFocus: (body: Body) => void;
  onSelectEntry: (entry: CatalogEntry) => void;
  onLocate: (item: Approach) => void;
  onLoadEvents: (kind: EventKind) => void;
  onStory: (story: SolarStory) => void;
  onMode: (mode: Mode) => void;
  /** 该数字 id 是否已作为根数目标出现在场景里（可飞往）。 */
  locatable?: (id: number) => boolean;
  onLocateVoyager?: (id: number) => void;
}

function Column({ title, count, action, children }: { title: string; count: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="solar-catalog-col">
      <h3>{title}</h3>
      <div className="solar-catalog-items">{children}</div>
      <div className="solar-catalog-count">{count}</div>
      {action && <div className="solar-catalog-action">{action}</div>}
    </section>
  );
}

const catalogId = (entry: CatalogEntry) => String(entry.id);

export default function SolarCatalog(props: SolarCatalogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(props.onClose); onCloseRef.current = props.onClose;
  // 淡入淡出：打开时立即挂载并播放进场动画；关闭时先播放 220ms 退场动画再卸载。
  const [rendered, setRendered] = useState(props.open);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (props.open) { setRendered(true); setLeaving(false); return; }
    if (!rendered) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduce) { setRendered(false); return; }
    setLeaving(true);
    const timer = window.setTimeout(() => { setRendered(false); setLeaving(false); }, 220);
    return () => window.clearTimeout(timer);
  }, [props.open]);
  useEffect(() => {
    if (!props.open) return;
    const previous = document.activeElement as HTMLElement | null;
    const el = dialog.current;
    el?.querySelector<HTMLInputElement>("input")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {e.preventDefault();e.stopPropagation();onCloseRef.current();return;}
      if (e.key !== "Tab") return;
      const items = Array.from(el?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,[tabindex="0"]') ?? []);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {e.preventDefault();last?.focus();}
      else if (!e.shiftKey && document.activeElement === last) {e.preventDefault();first?.focus();}
    };
    el?.addEventListener("keydown",key);
    return () => {el?.removeEventListener("keydown",key);if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[props.open]);
  if (!rendered) return null;
  const { query, onQuery, bodies, craft, catalog, events, eventKind, eventBusy, eventError, mode } = props;
  const needle = query.trim().toLowerCase();
  const match = (text: string) => !needle || text.toLowerCase().includes(needle);
  const category = (key: string) => catalog?.find(c => c.key === key)?.items ?? [];
  const inEntry = (entry: CatalogEntry) => match(entry.name) || (entry.en ? match(entry.en) : false);
  const matchesBody = (b:Body) => match(b.name) || (catalog?.flatMap(c=>c.items).some(e=>String(e.id)===String(b.id) && inEntry(e)) ?? false);
  const shownBodies = bodies.filter(matchesBody);
  const shownCraft = craft.filter(matchesBody);
  // 行星与月球列：实时天体（可聚焦）在前，目录卫星条目在后；月球的 id 301 已在实时数据里。
  const liveIds = new Set([...bodies, ...craft].map(b => String(b.id)));
  const moons = category("planets").filter(e => e.type === "moon" && inEntry(e) && !liveIds.has(catalogId(e)));
  const smallBodies = category("small").filter(inEntry);
  const comets = category("comets").filter(inEntry);
  const craftEntries = category("spacecraft").filter(e => inEntry(e) && !liveIds.has(catalogId(e)));
  const neos = eventKind === "all" ? events : null;
  const cometEvents = eventKind === "comet" ? events : null;
  const shownEvents = (list: Approach[] | null) => (list ?? []).filter(e => match(eventName(e)));

  const canFly = (entry: CatalogEntry) => typeof entry.id === "number" && Boolean(entry.elements) && (props.locatable?.(entry.id) ?? true);
  const mark = (entry: CatalogEntry) => canFly(entry) ? <i className="solar-catalog-live" title="可在场景中定位" aria-hidden="true" /> : null;
  // 卫星按母星分组，读起来是「木星系 / 土星系」而不是一长串名字。
  const moonGroups: [string, CatalogEntry[]][] = [];
  for (const entry of moons) {
    const key = entry.parent ?? "其他";
    const group = moonGroups.find(g => g[0] === key);
    if (group) group[1].push(entry); else moonGroups.push([key, [entry]]);
  }
  const dwarfs = smallBodies.filter(e => e.type === "dwarf");
  const asteroids = smallBodies.filter(e => e.type !== "dwarf");
  const total = (key: string) => category(key).length;
  const stats: [string, number][] = [
    ["行星与月球", bodies.length], ["卫星", category("planets").filter(e => e.type === "moon" && e.id !== 301).length],
    ["矮行星与小行星", total("small")], ["彗星", total("comets")], ["航天器", total("spacecraft")], ["星座", 88],
  ];

  return (
    <div ref={dialog} className={`solar-catalog${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-label="目标目录" aria-hidden={leaving || undefined}>
      <div className="solar-catalog-top">
        <VoyagerHero active={props.open && !leaving} onLocate={props.onLocateVoyager} onStory={story => { props.onStory(story); props.onClose(); }} />
        <div className="solar-catalog-intro">
          <div className="solar-catalog-bar">
            <div><strong>GGIP</strong><span>目标目录</span><small title="行星与月球位置来自 DE440，航天器来自 JPL Horizons；卫星、矮行星、小行星与彗星由 JPL 轨道根数做二体传播，属近似位置。接近事件来自 CNEOS CAD，不代表撞击风险。">DE440 · JPL HORIZONS · SBDB · CNEOS</small></div>
            <button onClick={props.onClose} aria-label="关闭目标目录">✕</button>
          </div>
          <p className="solar-catalog-lede">从行星到星际访客：选择一个目标，镜头会沿对数航线飞过去。带绿点的条目可在场景中实时定位。</p>
          <input className="solar-catalog-search" aria-label="搜索目标" placeholder="搜索天体、航天器或小天体（支持英文名）"
            value={query} onChange={e => onQuery(e.target.value)} />
          <dl className="solar-catalog-stats">
            {stats.map(([label, value]) => <div key={label}><dd>{value}</dd><dt>{label}</dt></div>)}
          </dl>
        </div>
      </div>
      <div className="solar-catalog-grid">
        <Column title="导览故事" count="时间跳转 · 星历回放">
          {SOLAR_STORIES.filter(s=>match(s.title)||match(s.note)).map(s => (
            <button key={s.title} onClick={() => { props.onStory(s); props.onClose(); }}>
              <span>{s.title}</span><small>{s.note}</small>
            </button>
          ))}
        </Column>
        <Column title="行星与月球" count={`DE440 ${bodies.length} 个 · 卫星 ${moons.length} 颗 · 日心 ICRF`}>
          {shownBodies.map(b => (
            <button key={b.id} onClick={() => { props.onFocus(b); props.onClose(); }}>
              <span><i className="solar-catalog-live" aria-hidden="true" />{b.name}</span><small>{Math.hypot(...b.position_au).toFixed(3)} AU · DE440</small>
            </button>
          ))}
          {!shownBodies.length && !moons.length && <p>{needle ? "无匹配目标" : "星历尚未载入"}</p>}
          {moonGroups.map(([parent, list]) => (
            <div className="solar-catalog-group" key={parent}>
              <div className="solar-catalog-subhead">{parent}系 · {list.length}</div>
              {list.map(entry => (
                <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
                  <span>{mark(entry)}{entry.name}</span><small>{entry.radius_km ? `半径 ${entry.radius_km} km` : `绕 ${parent}`}{entry.year_days ? ` · 周期 ${entry.year_days} 天` : ""}</small>
                </button>
              ))}
            </div>
          ))}
        </Column>
        <Column title="矮行星与小行星" count={`${smallBodies.length} 个 · JPL SBDB 根数传播`}>
          {dwarfs.length > 0 && <div className="solar-catalog-subhead">矮行星 · {dwarfs.length}</div>}
          {dwarfs.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{mark(entry)}{entry.name}</span><small>{entry.radius_km ? `半径 ${entry.radius_km} km` : "矮行星"}{entry.period_years ? ` · 公转 ${entry.period_years} 年` : ""}</small>
            </button>
          ))}
          {asteroids.length > 0 && <div className="solar-catalog-subhead">小行星 · {asteroids.length}</div>}
          {asteroids.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{mark(entry)}{entry.name}</span><small>{entry.radius_km ? `半径 ${entry.radius_km} km` : "小行星"}{entry.period_years ? ` · 公转 ${entry.period_years} 年` : ""}</small>
            </button>
          ))}
          {!smallBodies.length && <p>{needle ? "无匹配目标" : "目录尚未载入"}</p>}
          <div className="solar-catalog-subhead">近地天体接近</div>
          <div className="solar-catalog-action" style={{ marginTop: 0 }}>
            <button disabled={eventBusy} onClick={() => void props.onLoadEvents("all")}>{eventBusy ? "查询中…" : "查询近期接近"}</button>
          </div>
          {shownEvents(neos).map((e, i) => (
            <button key={`${e.des}-${e.cd}-${i}`} disabled={eventBusy} onClick={() => { void props.onLocate(e); props.onClose(); }}>
              <span>{eventName(e)}</span><small>{e.cd} · {formatAu(e.dist)} AU</small>
            </button>
          ))}
          {neos && !shownEvents(neos).length && <p>该范围内暂无返回记录</p>}
        </Column>
        <Column title="彗星" count={`目录 ${comets.length} 条 · CNEOS 接近记录非撞击预警`}>
          {comets.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{mark(entry)}{entry.name}</span><small>{entry.period_years ? `公转周期约 ${entry.period_years} 年` : "星际天体 · 双曲线轨道"}</small>
            </button>
          ))}
          {!comets.length && !cometEvents?.length && <p>{needle ? "无匹配目标" : "目录尚未载入"}</p>}
          <div className="solar-catalog-subhead">彗星接近事件</div>
          <div className="solar-catalog-action" style={{ marginTop: 0 }}>
            <button disabled={eventBusy} onClick={() => void props.onLoadEvents("comet")}>{eventBusy ? "查询中…" : "查询彗星接近"}</button>
          </div>
          {shownEvents(cometEvents).map((e, i) => (
            <button key={`${e.des}-${e.cd}-${i}`} disabled={eventBusy} onClick={() => { void props.onLocate(e); props.onClose(); }}>
              <span>{eventName(e)}</span><small>{e.cd} · {formatAu(e.dist)} AU</small>
            </button>
          ))}
          {cometEvents && !shownEvents(cometEvents).length && <p>该范围内暂无返回记录</p>}
        </Column>
        <Column title="航天器与表面" count={`实时轨道 ${shownCraft.length} 台 · 目录 ${craftEntries.length} 条`}>
          {shownCraft.map(b => (
            <button key={b.id} onClick={() => { props.onFocus(b); props.onClose(); }}>
              <span><i className="solar-catalog-live" aria-hidden="true" />{b.name}</span><small>{Math.hypot(...b.position_au).toFixed(2)} AU · 日心</small>
            </button>
          ))}
          {craftEntries.length > 0 && <div className="solar-catalog-subhead">目录航天器</div>}
          {craftEntries.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{entry.name}</span><small>{entry.status ?? "任务档案"}</small>
            </button>
          ))}
          {!shownCraft.length && !craftEntries.length && <p>当前时刻无可用轨道</p>}
          <div className="solar-catalog-modes">
            {(["space", "moon", "mars"] as const).map((m, i) => (
              <button key={m} aria-pressed={mode === m} onClick={() => { props.onMode(m); props.onClose(); }}>
                {["太阳系全景", "月球表面", "火星表面"][i]}
              </button>
            ))}
          </div>
        </Column>
      </div>
      {eventError && <p className="solar-catalog-error" role="alert">{eventError}</p>}
    </div>
  );
}
