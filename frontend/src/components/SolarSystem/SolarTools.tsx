/**
 * 太阳系工作区的工具浮层：顶栏搜索、图层开关、两目标测距。
 * 这些组件只负责界面；场景状态与位置由工作区通过 props / 取值函数提供。
 * 文案全部在三语目录 SOLAR_TOOLS_TEXT 里，渲染期用 useCatalog 取值。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AU_KM } from "./solarKepler";
import { fill, textOf, useCatalog } from "../../i18n/catalog";
import type { Language } from "../../i18n/types";
import { formatDecimal, useLanguage } from "../../i18n";
import { bodyName } from "./solarFormat";
import { SOLAR_TOOLS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { isDemo, DEMO_SOLAR_NO_DATA_LAYERS } from "../../demo";
import { DemoNoDataTag } from "../../demo/DemoUi";

export interface SolarLayerState {
  orbits: boolean; labels: boolean; constellations: boolean; constellationNames: boolean; milkyWay: boolean;
  moons: boolean; dwarfs: boolean; asteroids: boolean; comets: boolean; craft: boolean; sats: boolean;
  /** 日球层空间天气（CME 锥体、耀斑方向）与帕克螺旋；旧存档里没有这两个键，按关闭处理。 */
  helio?: boolean; parker?: boolean;
  /** 地球磁层与辐射带（Shue 磁层顶、弓激波、偶极辐射带、等离子体层顶）。 */
  magneto?: boolean;
  /** 拉格朗日点与希尔球（日–行星、地–月）。 */
  lagrange?: boolean;
  /** 小行星带 / 柯伊伯带（SBDB 真实根数）与奥尔特云（推断范围示意）。 */
  asteroidBelt?: boolean; kuiperBelt?: boolean; oortCloud?: boolean;
  /** 哈雷彗星常显轨道与专题页。 */
  halley?: boolean;
}
export const DEFAULT_LAYERS: SolarLayerState = {
  orbits: true, labels: true, constellations: false, constellationNames: false, milkyWay: true,
  moons: true, dwarfs: true, asteroids: false, comets: true, craft: true, sats: true,
  helio: false, parker: true,
};

/** 图层分组只存键，文案在渲染期按当前语言取，避免模块顶层绑定中文。 */
interface LayerItemDef { key: keyof SolarLayerState; labelKey: string; hintKey?: string }
interface LayerGroupDef { titleKey: string; items: LayerItemDef[] }

const LAYER_GROUPS: LayerGroupDef[] = [
  { titleKey: "groupBodies", items: [
    { key: "moons", labelKey: "layerMoons", hintKey: "hintMoons" },
    { key: "dwarfs", labelKey: "layerDwarfs", hintKey: "hintDwarfs" },
    { key: "asteroids", labelKey: "layerAsteroids", hintKey: "hintAsteroids" },
    { key: "comets", labelKey: "layerComets", hintKey: "hintComets" },
    { key: "craft", labelKey: "layerCraft", hintKey: "hintCraft" },
    { key: "sats", labelKey: "layerSats", hintKey: "hintSats" } ] },
  { titleKey: "groupWeather", items: [
    { key: "helio", labelKey: "layerHelio", hintKey: "hintHelio" },
    { key: "parker", labelKey: "layerParker", hintKey: "hintParker" },
    { key: "magneto", labelKey: "layerMagneto", hintKey: "hintMagneto" } ] },
  { titleKey: "groupBelts", items: [
    { key: "asteroidBelt", labelKey: "layerAsteroidBelt", hintKey: "hintAsteroidBelt" },
    { key: "kuiperBelt", labelKey: "layerKuiperBelt", hintKey: "hintKuiperBelt" },
    { key: "oortCloud", labelKey: "layerOortCloud", hintKey: "hintOortCloud" },
    { key: "halley", labelKey: "layerHalley", hintKey: "hintHalley" } ] },
  { titleKey: "groupDynamics", items: [
    { key: "lagrange", labelKey: "layerLagrange", hintKey: "hintLagrange" } ] },
  { titleKey: "groupLabels", items: [
    { key: "orbits", labelKey: "layerOrbits", hintKey: "hintOrbits" },
    { key: "labels", labelKey: "layerLabels" } ] },
  { titleKey: "groupSky", items: [
    { key: "constellations", labelKey: "layerConstellations", hintKey: "hintConstellations" },
    { key: "constellationNames", labelKey: "layerConstellationNames" },
    { key: "milkyWay", labelKey: "layerMilkyWay", hintKey: "hintMilkyWay" } ] },
];

export function SolarLayersPanel({ layers, onChange, onClose }: { layers: SolarLayerState; onChange: (next: SolarLayerState) => void; onClose: () => void }) {
  const t = useCatalog(SOLAR_TOOLS_TEXT, "solarSystemWorkspace");
  return (
    <aside className="solar-popover solar-layers" aria-label={t("layersAria")}>
      <header><strong>{t("layersTitle")}</strong><button onClick={onClose} aria-label={t("closeLayers")}>✕</button></header>
      {LAYER_GROUPS.map(group => (
        <section key={group.titleKey}>
          <h4>{t(group.titleKey)}</h4>
          {group.items.map(item => (
            <label key={item.key} className="solar-layer-row" style={isDemo && DEMO_SOLAR_NO_DATA_LAYERS.has(item.key) ? { opacity: 0.55 } : undefined}>
              <span>{t(item.labelKey)}{isDemo && DEMO_SOLAR_NO_DATA_LAYERS.has(item.key) && <DemoNoDataTag />}{item.hintKey && <small>{t(item.hintKey)}</small>}</span>
              <span className="toggle-switch"><input type="checkbox" checked={!!layers[item.key]} aria-label={t(item.labelKey)}
                onChange={e => onChange({ ...layers, [item.key]: e.target.checked })} /><span className="toggle-slider" /></span>
            </label>
          ))}
        </section>
      ))}
    </aside>
  );
}

export interface TargetOption { id: number; name: string; group: string; en?: string }

/** 距离读数：公里、AU 与单程光行时。数字走 Intl，单位与语序按 SOLAR_TOOLS_TEXT 模板。 */
export function describeSeparation(km: number, language: Language = "zh-CN"): { km: string; au: string; light: string } {
  const unit = (key: string, values: Record<string, string | number>) =>
    fill(textOf(language, SOLAR_TOOLS_TEXT[key], "solarSystemWorkspace", key), values);
  const seconds = km / 299_792.458;
  const light = seconds < 60 ? unit("lightSeconds", { v: formatDecimal(seconds, language, 2) })
    : seconds < 3600 ? unit("lightMinSec", { m: Math.floor(seconds / 60), s: Math.round(seconds % 60) })
    : unit("lightHourMin", { h: Math.floor(seconds / 3600), m: Math.round((seconds % 3600) / 60) });
  const au = km / AU_KM;
  return {
    km: km >= 1e7
      ? unit("millionKm", { v: formatDecimal(km / 1e6, language, 2, true) })
      : unit("kmValue", { v: formatDecimal(Math.round(km), language, 0, true) }),
    au: unit("auValue", { v: au.toFixed(au < 0.1 ? 6 : 4) }),
    light,
  };
}

function TargetSelect({ value, options, label, onChange }: { value: number; options: TargetOption[]; label: string; onChange: (id: number) => void }) {
  const language = useLanguage();
  const groups = useMemo(() => {
    const map = new Map<string, TargetOption[]>();
    for (const o of options) (map.get(o.group) ?? map.set(o.group, []).get(o.group)!).push(o);
    return [...map.entries()];
  }, [options]);
  return (
    <select aria-label={label} value={value} onChange={e => onChange(Number(e.target.value))}>
      {groups.map(([group, items]) => <optgroup key={group} label={group}>{items.map(o => <option key={o.id} value={o.id}>{bodyName(o.id, language, o.name)}</option>)}</optgroup>)}
    </select>
  );
}

export function SolarMeasure({ a, b, options, separationKm, onChange, onClose }: {
  a: number; b: number; options: TargetOption[];
  /** 当前模拟时刻两目标间的距离（km）；任一目标暂无位置时返回 null。 */
  separationKm: () => number | null;
  onChange: (a: number, b: number) => void; onClose: () => void;
}) {
  const t = useCatalog(SOLAR_TOOLS_TEXT, "solarSystemWorkspace");
  const language = useLanguage();
  const [km, setKm] = useState<number | null>(null);
  const getter = useRef(separationKm); getter.current = separationKm;
  useEffect(() => {
    const tick = () => setKm(getter.current());
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [a, b]);
  const text = km !== null ? describeSeparation(km, language) : null;
  return (
    <aside className="solar-popover solar-measure" aria-label={t("measureAria")}>
      <header><strong>{t("measureTitle")}</strong><button onClick={onClose} aria-label={t("closeMeasure")}>✕</button></header>
      <div className="solar-measure-pair">
        <TargetSelect label={t("measureStart")} value={a} options={options} onChange={id => onChange(id, b)} />
        <button className="solar-measure-swap" aria-label={t("swapAria")} title={t("swapTitle")} onClick={() => onChange(b, a)}>⇄</button>
        <TargetSelect label={t("measureEnd")} value={b} options={options} onChange={id => onChange(a, id)} />
      </div>
      {text ? <dl className="solar-measure-readout" aria-live="off">
        <div><dt>{t("distanceLabel")}</dt><dd>{text.km}</dd></div>
        <div><dt>{t("auLabel")}</dt><dd>{text.au}</dd></div>
        <div><dt>{t("lightTimeLabel")}</dt><dd>{text.light}</dd></div>
      </dl> : <p>{a === b ? t("sameTarget") : t("noPosition")}</p>}
      <small>{t("measureNote")}</small>
    </aside>
  );
}

export function SolarSearch({ options, onPick }: { options: TargetOption[]; onPick: (id: number) => void }) {
  const t = useCatalog(SOLAR_TOOLS_TEXT, "solarSystemWorkspace");
  const language = useLanguage();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const needle = text.trim().toLowerCase();
  const hits = useMemo(() => needle
    ? options.filter(o => bodyName(o.id, language, o.name).toLowerCase().includes(needle) || (o.en ?? "").toLowerCase().includes(needle)).slice(0, 9)
    : [], [needle, options, language]);
  const pick = (o: TargetOption) => { onPick(o.id); setText(""); setOpen(false); };
  return (
    <div className="solar-search-box" role="search">
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7" cy="7" r="4.6" /><path d="M10.6 10.6 L14 14" strokeLinecap="round" /></svg>
      <input aria-label={t("searchAria")} placeholder={t("searchPh")} value={text} role="combobox" aria-expanded={open && hits.length > 0} aria-controls="solar-search-list"
        onChange={e => { setText(e.target.value); setOpen(true); setCursor(0); }}
        onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); setCursor(c => Math.min(hits.length - 1, c + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setCursor(c => Math.max(0, c - 1)); }
          else if (e.key === "Enter" && hits[cursor]) { e.preventDefault(); pick(hits[cursor]); }
          else if (e.key === "Escape" && text) { e.stopPropagation(); setText(""); }
        }} />
      {open && needle && <ul id="solar-search-list" role="listbox">
        {hits.map((o, i) => <li key={o.id} role="option" aria-selected={i === cursor} onMouseDown={e => { e.preventDefault(); pick(o); }} onMouseEnter={() => setCursor(i)}>
          <span>{bodyName(o.id, language, o.name)}</span><small>{o.group}</small></li>)}
        {!hits.length && <li className="is-empty">{t("searchNoHit")}</li>}
      </ul>}
    </div>
  );
}
