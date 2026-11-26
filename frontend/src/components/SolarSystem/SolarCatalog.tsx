/**
 * 目标目录浮层：对齐 NASA Eyes「Menu」的五列目录观感（深色遮罩 + 细分割线 +
 * 小标题 + 细体条目）。实时目标来自 DE440 / Horizons / CNEOS 链路；目录条目
 * 来自后端 /catalog 静态事实表（断网可用），点击打开目标详情卡，不伪造位置。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Body, Mode, Approach, EventKind, CatalogCategory, CatalogEntry } from "./solarTypes";
import { eventName, formatAu } from "./solarFormat";
import { SOLAR_STORIES, storyTitle, storyNote, type SolarStory } from "./solarStories";
import { useLanguage } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { SOLAR_CATALOG_TEXT, SOLAR_BELTS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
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
  // hooks 必须在早期 return 之前调用（目录关闭时提前返回 null）。
  const t = useCatalog(SOLAR_CATALOG_TEXT, "solarSystemWorkspace");
  const belts = useCatalog(SOLAR_BELTS_TEXT, "solarSystemWorkspace");
  const language = useLanguage();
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
  const mark = (entry: CatalogEntry) => canFly(entry) ? <i className="solar-catalog-live" title={t("liveMarkTitle")} aria-hidden="true" /> : null;
  // 卫星按母星分组，读起来是「木星系 / 土星系」而不是一长串名字。
  const moonGroups: [string, CatalogEntry[]][] = [];
  for (const entry of moons) {
    const key = entry.parent ?? belts("classOther");
    const group = moonGroups.find(g => g[0] === key);
    if (group) group[1].push(entry); else moonGroups.push([key, [entry]]);
  }
  const dwarfs = smallBodies.filter(e => e.type === "dwarf");
  const asteroids = smallBodies.filter(e => e.type !== "dwarf");
  const total = (key: string) => category(key).length;
  const stats: [string, number][] = [
    [t("groupPlanets"), bodies.length], [t("statsMoons"), category("planets").filter(e => e.type === "moon" && e.id !== 301).length],
    [t("statsDwarfs"), total("small")], [t("groupComet"), total("comets")], [t("groupCraft"), total("spacecraft")], [t("statsConstellations"), 88],
  ];

  return (
    <div ref={dialog} className={`solar-catalog${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-label={t("barTitle")} aria-hidden={leaving || undefined}>
      <div className="solar-catalog-top">
        <VoyagerHero active={props.open && !leaving} onLocate={props.onLocateVoyager} onStory={story => { props.onStory(story); props.onClose(); }} />
        <div className="solar-catalog-intro">
          <div className="solar-catalog-bar">
            <div><strong>GGIP</strong><span>{t("barTitle")}</span><small title={t("barNote")}>DE440 · JPL HORIZONS · SBDB · CNEOS</small></div>
            <button onClick={props.onClose} aria-label={t("ariaCloseCatalog")}>✕</button>
          </div>
          <p className="solar-catalog-lede">{t("lede")}</p>
          <input className="solar-catalog-search" aria-label={t("searchAria")} placeholder={t("searchPh")}
            value={query} onChange={e => onQuery(e.target.value)} />
          <dl className="solar-catalog-stats">
            {stats.map(([label, value]) => <div key={label}><dd>{value}</dd><dt>{label}</dt></div>)}
          </dl>
        </div>
      </div>
      <div className="solar-catalog-grid">
        <Column title={t("colStories")} count={t("countStories")}>
          {SOLAR_STORIES.filter(s=>match(storyTitle(s, language))||match(storyNote(s, language))).map(s => (
            <button key={s.title} onClick={() => { props.onStory(s); props.onClose(); }}>
              <span>{storyTitle(s, language)}</span><small>{storyNote(s, language)}</small>
            </button>
          ))}
        </Column>
        <Column title={t("groupPlanets")} count={t("countPlanets", { n: bodies.length, m: moons.length })}>
          {shownBodies.map(b => (
            <button key={b.id} onClick={() => { props.onFocus(b); props.onClose(); }}>
              <span><i className="solar-catalog-live" aria-hidden="true" />{b.name}</span><small>{Math.hypot(...b.position_au).toFixed(3)} AU · DE440</small>
            </button>
          ))}
          {!shownBodies.length && !moons.length && <p>{needle ? t("noMatch") : t("ephNotLoaded")}</p>}
          {moonGroups.map(([parent, list]) => (
            <div className="solar-catalog-group" key={parent}>
              <div className="solar-catalog-subhead">{t("moonGroup", { parent, n: list.length })}</div>
              {list.map(entry => (
                <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
                  <span>{mark(entry)}{entry.name}</span><small>{entry.radius_km ? t("radiusKm", { n: entry.radius_km }) : t("orbitsAround", { p: parent })}{entry.year_days ? ` · ${t("periodDays", { n: entry.year_days })}` : ""}</small>
                </button>
              ))}
            </div>
          ))}
        </Column>
        <Column title={t("statsDwarfs")} count={t("countSmall", { n: smallBodies.length })}>
          {dwarfs.length > 0 && <div className="solar-catalog-subhead">{t("subDwarfs", { n: dwarfs.length })}</div>}
          {dwarfs.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{mark(entry)}{entry.name}</span><small>{entry.radius_km ? t("radiusKm", { n: entry.radius_km }) : t("dwarfLabel")}{entry.period_years ? ` · ${t("periodYears", { n: entry.period_years })}` : ""}</small>
            </button>
          ))}
          {asteroids.length > 0 && <div className="solar-catalog-subhead">{t("subAsteroids", { n: asteroids.length })}</div>}
          {asteroids.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{mark(entry)}{entry.name}</span><small>{entry.radius_km ? t("radiusKm", { n: entry.radius_km }) : t("asteroidLabel")}{entry.period_years ? ` · ${t("periodYears", { n: entry.period_years })}` : ""}</small>
            </button>
          ))}
          {!smallBodies.length && <p>{needle ? t("noMatch") : t("catNotLoaded")}</p>}
          <div className="solar-catalog-subhead">{t("neoHeading")}</div>
          <div className="solar-catalog-action" style={{ marginTop: 0 }}>
            <button disabled={eventBusy} onClick={() => void props.onLoadEvents("all")}>{eventBusy ? t("querying") : t("btnQueryNeo")}</button>
          </div>
          {shownEvents(neos).map((e, i) => (
            <button key={`${e.des}-${e.cd}-${i}`} disabled={eventBusy} onClick={() => { void props.onLocate(e); props.onClose(); }}>
              <span>{eventName(e, language)}</span><small>{e.cd} · {formatAu(e.dist)} AU</small>
            </button>
          ))}
          {neos && !shownEvents(neos).length && <p>{t("noRecords")}</p>}
        </Column>
        <Column title={t("groupComet")} count={t("countComets", { n: comets.length })}>
          {comets.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{mark(entry)}{entry.name}</span><small>{entry.period_years ? t("periodYearsAbout", { n: entry.period_years }) : t("interstellar")}</small>
            </button>
          ))}
          {!comets.length && !cometEvents?.length && <p>{needle ? t("noMatch") : t("catNotLoaded")}</p>}
          <div className="solar-catalog-subhead">{t("cometEventsHeading")}</div>
          <div className="solar-catalog-action" style={{ marginTop: 0 }}>
            <button disabled={eventBusy} onClick={() => void props.onLoadEvents("comet")}>{eventBusy ? t("querying") : t("btnQueryComet")}</button>
          </div>
          {shownEvents(cometEvents).map((e, i) => (
            <button key={`${e.des}-${e.cd}-${i}`} disabled={eventBusy} onClick={() => { void props.onLocate(e); props.onClose(); }}>
              <span>{eventName(e, language)}</span><small>{e.cd} · {formatAu(e.dist)} AU</small>
            </button>
          ))}
          {cometEvents && !shownEvents(cometEvents).length && <p>{t("noRecords")}</p>}
        </Column>
        <Column title={t("craftAndSurfaceTitle")} count={t("countCraft", { a: shownCraft.length, b: craftEntries.length })}>
          {shownCraft.map(b => (
            <button key={b.id} onClick={() => { props.onFocus(b); props.onClose(); }}>
              <span><i className="solar-catalog-live" aria-hidden="true" />{b.name}</span><small>{Math.hypot(...b.position_au).toFixed(2)} AU · {t("heliocentricShort")}</small>
            </button>
          ))}
          {craftEntries.length > 0 && <div className="solar-catalog-subhead">{t("subCatalogCraft")}</div>}
          {craftEntries.map(entry => (
            <button key={catalogId(entry)} onClick={() => { props.onSelectEntry(entry); props.onClose(); }}>
              <span>{entry.name}</span><small>{entry.status ?? t("statusFallback")}</small>
            </button>
          ))}
          {!shownCraft.length && !craftEntries.length && <p>{t("noOrbitNow")}</p>}
          <div className="solar-catalog-modes">
            {(["space", "moon", "mars"] as const).map((m, i) => (
              <button key={m} aria-pressed={mode === m} onClick={() => { props.onMode(m); props.onClose(); }}>
                {[t("catalogModeSpace"), t("catalogModeMoon"), t("catalogModeMars")][i]}
              </button>
            ))}
          </div>
        </Column>
      </div>
      {eventError && <p className="solar-catalog-error" role="alert">{eventError}</p>}
    </div>
  );
}
