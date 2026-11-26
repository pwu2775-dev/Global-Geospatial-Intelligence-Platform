/** 月球 / 火星表面的图层面板（地名、着陆点）、搜索与要素 / 测距卡片。 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { orbiterAt, orbiterInclinationDeg, type OrbiterFix, type OrbiterTrack } from "./solarOrbiters";
import { bodyRotationRate } from "./solarRotation";
import { axisInfo } from "./solarAxis";
import { SITE_KIND_COLOR, landingAgencyName, landingSiteKind, landingSiteName, landingSiteNote, sitesOf, type SiteBody, type SiteKind } from "./solarLandingSites";
import { formatDecimal, formatNumber, localeTag, useLanguage } from "../../i18n";
import { textOf, useCatalog } from "../../i18n/catalog";
import type { Language } from "../../i18n/types";
import { NAME_KINDS, type FeatureName, type NameKind, type OverlayState, type PickedFeature, type SurfaceMeasureResult } from "./solarSurfaceOverlay";
import { SOLAR_SURFACE_LAYERS_TEXT, SURFACE_BODY_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

/** IAU 地貌类型（海 / 撞击坑 / 山脉 / 峡谷 / 高地）→ 目录键。 */
const KIND_KEY: Record<NameKind, string> = { m: "kindM", c: "kindC", r: "kindR", v: "kindV", t: "kindT" };
const SITE_ORDER: SiteKind[] = ["crewed", "rover", "lander", "sample", "crash", "impact"];

/** 表面天体的通行译名（SURFACE_BODY_TEXT，两具天体都有条目）。 */
const surfaceBodyName = (body: SiteBody, language: Language) =>
  textOf(language, SURFACE_BODY_TEXT[body], "solarSystemWorkspace", `surface:${body}`);

/** 最多 n 位小数的本地化数字（不补零），用于公里读数。 */
const numMax = (v: number, language: Language, digits: number) =>
  v.toLocaleString(localeTag(language), { maximumFractionDigits: digits });

export const formatLonLat = (lon: number, lat: number, language: Language = "zh-CN") =>
  `${formatDecimal(Math.abs(lat), language, 3)}°${lat >= 0 ? "N" : "S"} · ${formatDecimal(Math.abs(lon), language, 3)}°${lon >= 0 ? "E" : "W"}`;

function Toggle({ label, hint, checked, onChange, swatch }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; swatch?: string }) {
  return (
    <label className="solar-layer-row">
      <span>{swatch && <i className="solar-layer-swatch" style={{ background: swatch }} />}{label}{hint && <small>{hint}</small>}</span>
      <span className="toggle-switch"><input type="checkbox" checked={checked} aria-label={label} onChange={e => onChange(e.target.checked)} /><span className="toggle-slider" /></span>
    </label>
  );
}

export function SurfaceLayersPanel({ body, state, onChange, names, orbiters, onOpenPanel, onClose, onSelect, extra }: {
  body: SiteBody; state: OverlayState; onChange: (next: OverlayState) => void; names: FeatureName[]; orbiters: OrbiterTrack[]; onOpenPanel: () => void; onClose: () => void; onSelect: (p: PickedFeature) => void; extra?: ReactNode;
}) {
  const language = useLanguage();
  const t = useCatalog(SOLAR_SURFACE_LAYERS_TEXT, "solarSystemWorkspace");
  const [query, setQuery] = useState("");
  const sites = useMemo(() => sitesOf(body), [body]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [] as PickedFeature[];
    const out: PickedFeature[] = [];
    for (const o of orbiters) if (o.name.toLowerCase().includes(q) || o.agency.toLowerCase().includes(q)) out.push({ type: "orbiter", orbiter: o });
    for (const s of sites) if (`${s.zh} ${s.name} ${landingSiteName(s, language)} ${landingAgencyName(s.agencyCode, language)}`.toLowerCase().includes(q)) out.push({ type: "site", site: s });
    for (const f of names) { if (out.length >= 14) break; if (`${f.zh} ${f.name}`.toLowerCase().includes(q)) out.push({ type: "name", feature: f }); }
    return out.slice(0, 14);
  }, [query, sites, names, orbiters, language]);
  const tilt = axisInfo(body, language);
  const bodyLabel = surfaceBodyName(body, language);
  const siteCount = (k: SiteKind) => sites.filter(s => s.kind === k).length;
  return (
    <aside className="solar-popover solar-layers solar-surface-layers" aria-label={t("layersAria")}>
      <header><strong>{t("panelTitle", { body: bodyLabel })}</strong><button onClick={onClose} aria-label={t("closeLayers")}>✕</button></header>
      <input className="solar-search solar-surface-search" aria-label={t("searchAria")} placeholder={t("searchPh")} value={query} onChange={e => setQuery(e.target.value)} />
      {query.trim() && <div className="solar-surface-results">
        {results.length === 0 && <p>{t("noMatch")}</p>}
        {results.map(p => p.type === "orbiter"
          ? <button key={`o${p.orbiter.id}`} onClick={() => onSelect(p)}><span><i className="solar-layer-swatch" style={{ background: "#ffb454" }} />{p.orbiter.name}</span><small>{t("orbiterPrefix")}{p.orbiter.agency}</small></button>
          : p.type === "site"
          ? <button key={p.site.id} onClick={() => onSelect(p)}><span><i className="solar-layer-swatch" style={{ background: SITE_KIND_COLOR[p.site.kind] }} />{landingSiteName(p.site, language)}</span><small>{landingAgencyName(p.site.agencyCode, language)} · {p.site.year}</small></button>
          : <button key={`${p.feature.name}-${p.feature.lon}`} onClick={() => onSelect(p)}><span>{language === "zh-CN" && p.feature.zh ? p.feature.zh : p.feature.name}</span><small>{t(KIND_KEY[p.feature.kind])} · {formatDecimal(p.feature.diameterKm, language, 0, true)} km</small></button>)}
      </div>}
      <section>
        <h4>{t("namesHeading")}</h4>
        <Toggle label={t("namesToggle")} hint={t("namesHint", { n: formatNumber(names.length, language) })} checked={state.names} onChange={v => onChange({ ...state, names: v })} />
        {state.names && NAME_KINDS.map(k => <Toggle key={k} label={t(KIND_KEY[k])} checked={state.nameKinds[k]} onChange={v => onChange({ ...state, nameKinds: { ...state.nameKinds, [k]: v } })} />)}
      </section>
      <section>
        <h4>{t("missionsHeading")}</h4>
        <Toggle label={t("sitesToggle")} hint={t("sitesHint", { n: formatNumber(sites.length, language) })} checked={state.sites} onChange={v => onChange({ ...state, sites: v })} />
        {state.sites && SITE_ORDER.filter(k => siteCount(k) > 0).map(k => <Toggle key={k} label={landingSiteKind(k, language)} hint={formatNumber(siteCount(k), language)} swatch={SITE_KIND_COLOR[k]} checked={state.siteKinds[k]} onChange={v => onChange({ ...state, siteKinds: { ...state.siteKinds, [k]: v } })} />)}
      </section>
      <section>
        <h4>{t("rotationHeading")}</h4>
        <Toggle label={t("axisToggle")} hint={t("axisHint", { deg: tilt.toOrbitDeg.toFixed(2), ref: tilt.orbitRef })} swatch="#8fe3ff" checked={!!state.axis} onChange={v => onChange({ ...state, axis: v })} />
      </section>
      <section>
        <h4>{t("orbitersHeading")}</h4>
        <Toggle label={t("orbitersToggle")} hint={orbiters.length ? t("orbitersOnline", { n: formatNumber(orbiters.length, language) }) : t("orbitersPending")} swatch="#ffb454" checked={state.orbiters} onChange={v => onChange({ ...state, orbiters: v })} />
      </section>
      {extra}
      <button className="solar-header-btn solar-surface-link" onClick={onOpenPanel}>{t("openMissions")}</button>
      <p className="solar-surface-note">{t("panelNote")}</p>
    </aside>
  );
}

const RADIUS_KM = { moon: 1737.4, mars: 3389.5 } as const;

function OrbiterBody({ orbiter, body }: { orbiter: OrbiterTrack; body: SiteBody }) {
  const language = useLanguage();
  const t = useCatalog(SOLAR_SURFACE_LAYERS_TEXT, "solarSystemWorkspace");
  const [fix, setFix] = useState<OrbiterFix | null>(null);
  const [incl, setIncl] = useState<number | null>(null);
  useEffect(() => {
    const rate = bodyRotationRate(body === "moon" ? 301 : 499) ?? 0;
    const tick = () => {
      setFix(orbiterAt(orbiter.samples, Date.now(), RADIUS_KM[body]));
      setIncl(orbiterInclinationDeg(orbiter.samples, Date.now(), RADIUS_KM[body], rate));
    };
    tick();
    const tmr = setInterval(tick, 1000);
    return () => clearInterval(tmr);
  }, [orbiter, body]);
  return (
    <>
      <dl>
        <dt>{t("orbiterAgency")}</dt><dd>{orbiter.agency}</dd>
        <dt>{t("orbiterSubpoint")}</dt><dd>{fix ? formatLonLat(fix.lon, fix.lat, language) : t("outOfWindow")}</dd>
        <dt>{t("surfaceAltitude")}</dt><dd>{fix ? `${numMax(fix.altKm, language, 1)} km` : "—"}</dd>
        <dt>{t("orbitalInclination")}</dt><dd>{incl !== null ? `${incl.toFixed(2)}°` : "—"}</dd>
      </dl>
      <p>{t("orbiterNote")}</p>
    </>
  );
}

export function SurfaceFeatureCard({ picked, body, onOpenPanel, onClose }: { picked: PickedFeature; body: SiteBody; onOpenPanel: () => void; onClose: () => void }) {
  const language = useLanguage();
  const t = useCatalog(SOLAR_SURFACE_LAYERS_TEXT, "solarSystemWorkspace");
  const planet = surfaceBodyName(body, language);
  if (picked.type === "orbiter") {
    return (
      <aside className="solar-popover solar-surface-card" aria-label={t("orbiterCardAria")}>
        <header><strong>{picked.orbiter.name}</strong><button onClick={onClose} aria-label={t("closeDetails")}>✕</button></header>
        <OrbiterBody orbiter={picked.orbiter} body={body} />
        <button className="solar-header-btn solar-surface-link" onClick={onOpenPanel}>{t("openSpacePanel")}</button>
      </aside>
    );
  }
  return (
    <aside className="solar-popover solar-surface-card" aria-label={t("featureCardAria")}>
      <header><strong>{picked.type === "name" ? (language === "zh-CN" && picked.feature.zh ? picked.feature.zh : picked.feature.name) : landingSiteName(picked.site, language)}</strong><button onClick={onClose} aria-label={t("closeDetails")}>✕</button></header>
      {picked.type === "name" ? <dl>
        {picked.feature.zh && <><dt>{t("iauName")}</dt><dd>{picked.feature.name}</dd></>}
        <dt>{t("category")}</dt><dd>{t(KIND_KEY[picked.feature.kind])}</dd>
        <dt>{t("diameter")}</dt><dd>{numMax(picked.feature.diameterKm, language, 1)} km</dd>
        <dt>{t("center")}</dt><dd>{formatLonLat(picked.feature.lon, picked.feature.lat, language)}</dd>
      </dl> : <dl>
        <dt>{t("mission")}</dt><dd>{picked.site.name}</dd>
        <dt>{t("siteType")}</dt><dd><i className="solar-layer-swatch" style={{ background: SITE_KIND_COLOR[picked.site.kind] }} />{landingSiteKind(picked.site.kind, language)} · {landingAgencyName(picked.site.agencyCode, language)} · {picked.site.year}</dd>
        <dt>{t("position")}</dt><dd>{formatLonLat(picked.site.lon, picked.site.lat, language)}{picked.site.approximate ? t("approximate") : ""}</dd>
      </dl>}
      {picked.type === "site" && <p>{landingSiteNote(picked.site, language)}</p>}
      {picked.type === "site" && <button className="solar-header-btn solar-surface-link" onClick={onOpenPanel}>{t("openPlanetMissions", { planet })}</button>}
      {picked.type === "name" && <p>{t("iauNote", { planet })}</p>}
    </aside>
  );
}

export function SurfaceMeasureCard({ result, onClose }: { result: SurfaceMeasureResult | null; onClose: () => void }) {
  const language = useLanguage();
  const t = useCatalog(SOLAR_SURFACE_LAYERS_TEXT, "solarSystemWorkspace");
  return (
    <aside className="solar-popover solar-surface-card" aria-label={t("measureAria")}>
      <header><strong>{t("measureTitle")}</strong><button onClick={onClose} aria-label={t("closeMeasure")}>✕</button></header>
      {!result && <p>{t("measureHint")}</p>}
      {result && !result.b && <p>{t("firstPoint", { ll: formatLonLat(result.a.lon, result.a.lat, language) })}</p>}
      {result?.b && <dl>
        <dt>{t("surfaceDistance")}</dt><dd>{numMax(result.distanceKm!, language, 2)} km</dd>
        <dt>{t("straightDistance")}</dt><dd>{numMax(result.straightKm!, language, 2)} km</dd>
        <dt>{t("startBearing")}</dt><dd>{t("bearingValue", { deg: result.bearingDeg!.toFixed(1) })}</dd>
        <dt>{t("startPoint")}</dt><dd>{formatLonLat(result.a.lon, result.a.lat, language)} · {t("elevationValue", { v: formatNumber(Math.round(result.a.heightM), language) })}</dd>
        <dt>{t("endPoint")}</dt><dd>{formatLonLat(result.b.lon, result.b.lat, language)} · {t("elevationValue", { v: formatNumber(Math.round(result.b.heightM), language) })}</dd>
        <dt>{t("heightDiff")}</dt><dd>{formatNumber(Math.round(result.b.heightM - result.a.heightM), language)} m</dd>
      </dl>}
      {result?.b && <p>{t("measureRestart")}</p>}
    </aside>
  );
}
