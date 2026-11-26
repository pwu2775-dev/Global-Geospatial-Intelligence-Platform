/** 月球 / 火星表面的图层面板（地名、着陆点）、搜索与要素 / 测距卡片。 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { orbiterAt, orbiterInclinationDeg, type OrbiterFix, type OrbiterTrack } from "./solarOrbiters";
import { bodyRotationRate } from "./solarRotation";
import { axisInfo } from "./solarAxis";
import { SITE_KIND_COLOR, landingAgencyName, landingSiteKind, landingSiteName, landingSiteNote, sitesOf, type SiteBody, type SiteKind } from "./solarLandingSites";
import { formatDecimal, formatNumber, useLanguage } from "../../i18n";
import { NAME_KINDS, NAME_KIND_LABEL, type FeatureName, type OverlayState, type PickedFeature, type SurfaceMeasureResult } from "./solarSurfaceOverlay";

const TYPE_LABEL: Record<string, string> = { m: "海 / 平原 / 盆地", c: "撞击坑", r: "山脉 / 山峰", v: "峡谷 / 谷地 / 沟槽", t: "高地 / 台地" };
const SITE_ORDER: SiteKind[] = ["crewed", "rover", "lander", "sample", "crash", "impact"];

export const formatLonLat = (lon: number, lat: number) => `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"} · ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`;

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
  const tilt = axisInfo(body);
  const siteCount = (k: SiteKind) => sites.filter(s => s.kind === k).length;
  return (
    <aside className="solar-popover solar-layers solar-surface-layers" aria-label="表面图层">
      <header><strong>{body === "moon" ? "月球" : "火星"}图层</strong><button onClick={onClose} aria-label="关闭图层">✕</button></header>
      <input className="solar-search solar-surface-search" aria-label="搜索地名或着陆点" placeholder="搜索地名、任务（静海、阿波罗、祝融…）" value={query} onChange={e => setQuery(e.target.value)} />
      {query.trim() && <div className="solar-surface-results">
        {results.length === 0 && <p>没有匹配项。</p>}
        {results.map(p => p.type === "orbiter"
          ? <button key={`o${p.orbiter.id}`} onClick={() => onSelect(p)}><span><i className="solar-layer-swatch" style={{ background: "#ffb454" }} />{p.orbiter.name}</span><small>轨道器 · {p.orbiter.agency}</small></button>
          : p.type === "site"
          ? <button key={p.site.id} onClick={() => onSelect(p)}><span><i className="solar-layer-swatch" style={{ background: SITE_KIND_COLOR[p.site.kind] }} />{landingSiteName(p.site, language)}</span><small>{landingAgencyName(p.site.agencyCode, language)} · {p.site.year}</small></button>
          : <button key={`${p.feature.name}-${p.feature.lon}`} onClick={() => onSelect(p)}><span>{language === "zh-CN" && p.feature.zh ? p.feature.zh : p.feature.name}</span><small>{TYPE_LABEL[p.feature.kind]} · {formatDecimal(p.feature.diameterKm, language, 0, true)} km</small></button>)}
      </div>}
      <section>
        <h4>地名（IAU 命名）</h4>
        <Toggle label="显示地名" hint={`${names.length} 个主要地貌`} checked={state.names} onChange={v => onChange({ ...state, names: v })} />
        {state.names && NAME_KINDS.map(k => <Toggle key={k} label={NAME_KIND_LABEL[k]} checked={state.nameKinds[k]} onChange={v => onChange({ ...state, nameKinds: { ...state.nameKinds, [k]: v } })} />)}
      </section>
      <section>
        <h4>航天任务</h4>
        <Toggle label="着陆点与巡视器" hint={`${sites.length} 处`} checked={state.sites} onChange={v => onChange({ ...state, sites: v })} />
        {state.sites && SITE_ORDER.filter(k => siteCount(k) > 0).map(k => <Toggle key={k} label={landingSiteKind(k, language)} hint={formatNumber(siteCount(k), language)} swatch={SITE_KIND_COLOR[k]} checked={state.siteKinds[k]} onChange={v => onChange({ ...state, siteKinds: { ...state.siteKinds, [k]: v } })} />)}
      </section>
      <section>
        <h4>自转</h4>
        <Toggle label="自转轴与轴倾角" hint={`${tilt.toOrbitDeg.toFixed(2)}°（${tilt.orbitRef}）`} swatch="#8fe3ff" checked={!!state.axis} onChange={v => onChange({ ...state, axis: v })} />
      </section>
      <section>
        <h4>轨道器（实时）</h4>
        <Toggle label="轨道器位置与星下点轨迹" hint={orbiters.length ? `${orbiters.length} 台在线` : "载入中或暂无数据"} swatch="#ffb454" checked={state.orbiters} onChange={v => onChange({ ...state, orbiters: v })} />
      </section>
      {extra}
      <button className="solar-header-btn solar-surface-link" onClick={onOpenPanel}>在航天面板查看任务统计 →</button>
      <p className="solar-surface-note">地名来源 USGS《行星命名表》（IAU）；着陆点据各任务公布的位置整理，精度约数百米到数公里。</p>
    </aside>
  );
}

const RADIUS_KM = { moon: 1737.4, mars: 3389.5 } as const;

function OrbiterBody({ orbiter, body }: { orbiter: OrbiterTrack; body: SiteBody }) {
  const [fix, setFix] = useState<OrbiterFix | null>(null);
  const [incl, setIncl] = useState<number | null>(null);
  useEffect(() => {
    const rate = bodyRotationRate(body === "moon" ? 301 : 499) ?? 0;
    const tick = () => {
      setFix(orbiterAt(orbiter.samples, Date.now(), RADIUS_KM[body]));
      setIncl(orbiterInclinationDeg(orbiter.samples, Date.now(), RADIUS_KM[body], rate));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [orbiter, body]);
  return (
    <>
      <dl>
        <dt>机构</dt><dd>{orbiter.agency}</dd>
        <dt>星下点</dt><dd>{fix ? formatLonLat(fix.lon, fix.lat) : "窗口外"}</dd>
        <dt>距表面高度</dt><dd>{fix ? `${fix.altKm.toLocaleString("zh-CN", { maximumFractionDigits: 1 })} km` : "—"}</dd>
        <dt>轨道倾角</dt><dd>{incl !== null ? `${incl.toFixed(2)}°` : "—"}</dd>
      </dl>
      <p>位置为 JPL Horizons 星历计算值（每秒按本机时钟插值），不是实时遥测。橙色闭合曲线是一整圈轨道（惯性系，随天体自转同步转动），航天器始终落在线上。</p>
    </>
  );
}

export function SurfaceFeatureCard({ picked, body, onOpenPanel, onClose }: { picked: PickedFeature; body: SiteBody; onOpenPanel: () => void; onClose: () => void }) {
  const language = useLanguage();
  const planet = body === "moon" ? "月球" : "火星";
  if (picked.type === "orbiter") {
    return (
      <aside className="solar-popover solar-surface-card" aria-label="轨道器详情">
        <header><strong>{picked.orbiter.name}</strong><button onClick={onClose} aria-label="关闭详情">✕</button></header>
        <OrbiterBody orbiter={picked.orbiter} body={body} />
        <button className="solar-header-btn solar-surface-link" onClick={onOpenPanel}>在航天面板查看 →</button>
      </aside>
    );
  }
  return (
    <aside className="solar-popover solar-surface-card" aria-label="地貌与任务详情">
      <header><strong>{picked.type === "name" ? (language === "zh-CN" && picked.feature.zh ? picked.feature.zh : picked.feature.name) : landingSiteName(picked.site, language)}</strong><button onClick={onClose} aria-label="关闭详情">✕</button></header>
      {picked.type === "name" ? <dl>
        {picked.feature.zh && <><dt>IAU 名称</dt><dd>{picked.feature.name}</dd></>}
        <dt>类别</dt><dd>{TYPE_LABEL[picked.feature.kind]}</dd>
        <dt>直径 / 范围</dt><dd>{picked.feature.diameterKm.toLocaleString("zh-CN", { maximumFractionDigits: 1 })} km</dd>
        <dt>中心</dt><dd>{formatLonLat(picked.feature.lon, picked.feature.lat)}</dd>
      </dl> : <dl>
        <dt>任务</dt><dd>{picked.site.name}</dd>
        <dt>类型</dt><dd><i className="solar-layer-swatch" style={{ background: SITE_KIND_COLOR[picked.site.kind] }} />{landingSiteKind(picked.site.kind, language)} · {landingAgencyName(picked.site.agencyCode, language)} · {picked.site.year}</dd>
        <dt>位置</dt><dd>{formatLonLat(picked.site.lon, picked.site.lat)}{picked.site.approximate ? "（约）" : ""}</dd>
      </dl>}
      {picked.type === "site" && <p>{landingSiteNote(picked.site, language)}</p>}
      {picked.type === "site" && <button className="solar-header-btn solar-surface-link" onClick={onOpenPanel}>在航天面板查看{planet}任务统计 →</button>}
      {picked.type === "name" && <p>{planet}地貌名称由国际天文学联合会（IAU）批准；范围圈按公布直径绘制，只表示大致尺度。</p>}
    </aside>
  );
}

export function SurfaceMeasureCard({ result, onClose }: { result: SurfaceMeasureResult | null; onClose: () => void }) {
  return (
    <aside className="solar-popover solar-surface-card" aria-label="表面测距">
      <header><strong>表面测距</strong><button onClick={onClose} aria-label="关闭测距">✕</button></header>
      {!result && <p>在地表依次点击两点，得到沿球面的大圆距离、方位角与高差。</p>}
      {result && !result.b && <p>已选第一点：{formatLonLat(result.a.lon, result.a.lat)}。再点击第二点。</p>}
      {result?.b && <dl>
        <dt>沿球面距离</dt><dd>{result.distanceKm!.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} km</dd>
        <dt>直线距离</dt><dd>{result.straightKm!.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} km</dd>
        <dt>起点方位角</dt><dd>{result.bearingDeg!.toFixed(1)}°（自北顺时针）</dd>
        <dt>起点</dt><dd>{formatLonLat(result.a.lon, result.a.lat)} · 高程 {Math.round(result.a.heightM).toLocaleString("zh-CN")} m</dd>
        <dt>终点</dt><dd>{formatLonLat(result.b.lon, result.b.lat)} · 高程 {Math.round(result.b.heightM).toLocaleString("zh-CN")} m</dd>
        <dt>高差</dt><dd>{Math.round(result.b.heightM - result.a.heightM).toLocaleString("zh-CN")} m</dd>
      </dl>}
      {result?.b && <p>再点击一次可重新开始。高程取自 16 点/度网格，仅反映大尺度地形。</p>}
    </aside>
  );
}
