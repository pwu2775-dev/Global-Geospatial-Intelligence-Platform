/**
 * 太阳系工作区的工具浮层：顶栏搜索、图层开关、两目标测距。
 * 这些组件只负责界面；场景状态与位置由工作区通过 props / 取值函数提供。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AU_KM } from "./solarKepler";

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
const LAYER_GROUPS: { title: string; items: [keyof SolarLayerState, string, string][] }[] = [
  { title: "天体", items: [
    ["moons", "行星卫星", "靠近母星后显示"], ["dwarfs", "矮行星", "含轨道"], ["asteroids", "小行星", "选中后画轨道"],
    ["comets", "彗星与星际天体", "选中后画轨道"], ["craft", "航天器", "JPL Horizons"],
    ["sats", "空间站与卫星", "地球 / 月球 / 火星周围，靠近后显示"] ] },
  { title: "空间天气", items: [["helio", "日球层空间天气", "DONKI CME 锥体 / 耀斑 / 专题面板"], ["parker", "帕克螺旋", "按实测太阳风速，需先开空间天气"], ["magneto", "地球磁层与辐射带", "磁层顶/弓激波/辐射带，随太阳风变化；拉近地球看"]] },
  { title: "小天体带", items: [["asteroidBelt", "小行星带", "JPL 真实根数 3.3 万颗，含专题面板"], ["kuiperBelt", "柯伊伯带", "全部已知海王星外天体，按动力学分类着色"], ["oortCloud", "奥尔特云", "推断范围示意，拉远到 150 AU 外显示"], ["halley", "哈雷彗星", "常显轨道、彗尾与回归年表"]] },
  { title: "动力学", items: [["lagrange", "拉格朗日点与希尔球", "日–行星与地–月 L1–L5，含零速度曲线面板"]] },
  { title: "标注", items: [["orbits", "行星轨迹", "DE440 历史轨迹"], ["labels", "目标名称", ""]] },
  { title: "天球", items: [
    ["constellations", "星座连线", "IAU 88 星座"], ["constellationNames", "星座名称", ""], ["milkyWay", "银河光带", "按银道坐标生成的示意"] ] },
];

export function SolarLayersPanel({ layers, onChange, onClose }: { layers: SolarLayerState; onChange: (next: SolarLayerState) => void; onClose: () => void }) {
  return (
    <aside className="solar-popover solar-layers" aria-label="图层">
      <header><strong>图层</strong><button onClick={onClose} aria-label="关闭图层">✕</button></header>
      {LAYER_GROUPS.map(group => (
        <section key={group.title}>
          <h4>{group.title}</h4>
          {group.items.map(([key, label, hint]) => (
            <label key={key} className="solar-layer-row">
              <span>{label}{hint && <small>{hint}</small>}</span>
              <span className="toggle-switch"><input type="checkbox" checked={!!layers[key]} aria-label={label}
                onChange={e => onChange({ ...layers, [key]: e.target.checked })} /><span className="toggle-slider" /></span>
            </label>
          ))}
        </section>
      ))}
    </aside>
  );
}

export interface TargetOption { id: number; name: string; group: string; en?: string }

/** 距离读数：公里、AU 与单程光行时。 */
export function describeSeparation(km: number): { km: string; au: string; light: string } {
  const seconds = km / 299_792.458;
  const light = seconds < 60 ? `${seconds.toFixed(2)} 秒`
    : seconds < 3600 ? `${Math.floor(seconds / 60)} 分 ${Math.round(seconds % 60)} 秒`
    : `${Math.floor(seconds / 3600)} 小时 ${Math.round((seconds % 3600) / 60)} 分`;
  return { km: km >= 1e7 ? `${(km / 1e6).toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 百万 km` : `${Math.round(km).toLocaleString("zh-CN")} km`,
    au: `${(km / AU_KM).toFixed(km / AU_KM < 0.1 ? 6 : 4)} AU`, light };
}

function TargetSelect({ value, options, label, onChange }: { value: number; options: TargetOption[]; label: string; onChange: (id: number) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, TargetOption[]>();
    for (const o of options) (map.get(o.group) ?? map.set(o.group, []).get(o.group)!).push(o);
    return [...map.entries()];
  }, [options]);
  return (
    <select aria-label={label} value={value} onChange={e => onChange(Number(e.target.value))}>
      {groups.map(([group, items]) => <optgroup key={group} label={group}>{items.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>)}
    </select>
  );
}

export function SolarMeasure({ a, b, options, separationKm, onChange, onClose }: {
  a: number; b: number; options: TargetOption[];
  /** 当前模拟时刻两目标间的距离（km）；任一目标暂无位置时返回 null。 */
  separationKm: () => number | null;
  onChange: (a: number, b: number) => void; onClose: () => void;
}) {
  const [km, setKm] = useState<number | null>(null);
  const getter = useRef(separationKm); getter.current = separationKm;
  useEffect(() => {
    const tick = () => setKm(getter.current());
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [a, b]);
  const text = km !== null ? describeSeparation(km) : null;
  return (
    <aside className="solar-popover solar-measure" aria-label="测距">
      <header><strong>测距</strong><button onClick={onClose} aria-label="关闭测距">✕</button></header>
      <div className="solar-measure-pair">
        <TargetSelect label="测距起点" value={a} options={options} onChange={id => onChange(id, b)} />
        <button className="solar-measure-swap" aria-label="交换起点与终点" title="交换" onClick={() => onChange(b, a)}>⇄</button>
        <TargetSelect label="测距终点" value={b} options={options} onChange={id => onChange(a, id)} />
      </div>
      {text ? <dl className="solar-measure-readout" aria-live="off">
        <div><dt>距离</dt><dd>{text.km}</dd></div>
        <div><dt>天文单位</dt><dd>{text.au}</dd></div>
        <div><dt>单程光行时</dt><dd>{text.light}</dd></div>
      </dl> : <p>{a === b ? "请选择两个不同的目标。" : "其中一个目标在当前时刻没有可用位置。"}</p>}
      <small>随模拟时间实时更新；小天体与卫星为根数传播的近似位置。</small>
    </aside>
  );
}

export function SolarSearch({ options, onPick }: { options: TargetOption[]; onPick: (id: number) => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const needle = text.trim().toLowerCase();
  const hits = useMemo(() => needle
    ? options.filter(o => o.name.toLowerCase().includes(needle) || (o.en ?? "").toLowerCase().includes(needle)).slice(0, 9)
    : [], [needle, options]);
  const pick = (o: TargetOption) => { onPick(o.id); setText(""); setOpen(false); };
  return (
    <div className="solar-search-box" role="search">
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="7" cy="7" r="4.6" /><path d="M10.6 10.6 L14 14" strokeLinecap="round" /></svg>
      <input aria-label="搜索并前往目标" placeholder="搜索行星、卫星、小行星、彗星、航天器" value={text} role="combobox" aria-expanded={open && hits.length > 0} aria-controls="solar-search-list"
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
          <span>{o.name}</span><small>{o.group}</small></li>)}
        {!hits.length && <li className="is-empty">没有匹配的可定位目标</li>}
      </ul>}
    </div>
  );
}
