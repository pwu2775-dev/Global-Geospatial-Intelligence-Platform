/**
 * 日球层空间天气专题面板（太阳系工作区左侧，同火星沙尘专题的位置与样式）：
 * 事件链 / 到达预报 / 预报验证 / SEP 磁连通。图层面板里只有开关，统计全部在这里。
 */

import { useMemo, useState } from "react";
import type { Vec3 } from "./helioCoords";
import { arrivalRows, connectivity, sepSourceFlare, verifyWindow, TARGET_IDS } from "./helioAnalysis";
import { SCOREBOARD, type VerifyStats } from "./helioVerify";
import { cmeColor } from "./solarHelioLayer";
import { conditionsAt, type HelioEvent, type EarthImpactRequest } from "../../store/spaceWeatherStore";
import type { useHelio } from "./useHelio";
import MagnetoTab from "./MagnetoTab";
import type { MagnetoState } from "../../utils/magnetosphere";

type Helio = ReturnType<typeof useHelio>;
type Tab = "chain" | "arrival" | "verify" | "sep" | "magneto";
const TABS: [Tab, string][] = [["chain", "事件链"], ["arrival", "到达预报"], ["verify", "预报验证"], ["sep", "SEP 连通"], ["magneto", "磁层"]];
const KIND_ZH: Record<string, string> = { CME: "日冕物质抛射", FLR: "耀斑", SEP: "高能粒子", IPS: "行星际激波" };
const KIND_COLOR: Record<string, string> = { CME: "#fbbf24", FLR: "#ff7a45", SEP: "#c084fc", IPS: "#38bdf8" };

const utc = (ms: number | null | undefined) => ms == null || !Number.isFinite(ms) ? "—" : new Date(ms).toISOString().slice(5, 16).replace("T", " ");
/** 表格里用的短格式：日 时:分（同月份内足够区分，表头注明 UTC）。 */
const utcShort = (ms: number | null | undefined) => ms == null || !Number.isFinite(ms) ? "—" : new Date(ms).toISOString().slice(8, 16).replace("T", " ");
const hrs = (h: number | null) => h == null ? "—" : `${h > 0 ? "+" : ""}${h.toFixed(1)}`;
const num = (v: number | null, d = 1) => v == null ? "—" : v.toFixed(d);

function StatRow({ label, s }: { label: string; s: VerifyStats }) {
  return (
    <tr>
      <th>{label}</th><td>{s.n}</td><td>{num(s.bias)}</td><td>{num(s.mae)}</td><td>{num(s.sd)}</td>
      <td>{s.hitRate == null ? "—" : `${Math.round(s.hitRate * 100)}%`}</td>
    </tr>
  );
}

export default function HelioPanel({ helio, helioOn = true, magneto = null, seek, positionAu, observers, onClose, onEarthImpact, onOpenSolarAnalysis }: {
  helio: Helio; helioOn?: boolean; magneto?: { series: MagnetoState[]; now: MagnetoState | null; epochMs: number } | null;
  seek: (ms: number) => void;
  positionAu: (id: number) => Vec3 | undefined;
  observers: { id: number; name: string }[];
  onClose: () => void;
  onEarthImpact: (r: EarthImpactRequest) => void;
  onOpenSolarAnalysis: () => void;
}) {
  const [tabPick, setTab] = useState<Tab>(helioOn ? "chain" : "magneto");
  const tabs = TABS.filter(([id]) => (id === "magneto" ? !!magneto : helioOn));
  const tab: Tab = tabs.some(([id]) => id === tabPick) ? tabPick : tabs[0][0];
  const { events, chains, status, error, condError, selected, setSelected, wind, kp, windSource, windows } = helio;
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const cmes = useMemo(() => events.filter((e) => e.kind === "CME" && e.geometry), [events]);
  const sel = selected ? byId.get(selected) : undefined;
  const posOfLocation = (loc: string) => { const id = TARGET_IDS[loc]; return id == null ? undefined : positionAu(id); };

  const chainList = useMemo(() => chains
    .map((c) => c.map((id) => byId.get(id)).filter((e): e is HelioEvent => !!e))
    .filter((c) => c.length > 1 || c.some((e) => e.kind !== "FLR" || /^[MX]/i.test(e.class ?? "")))
    .sort((a, b) => b[0].time.localeCompare(a[0].time)), [chains, byId]);

  const verifyRes = useMemo(() => verifyWindow(events, (ms) => conditionsAt(windows, ms).speed,
    (loc) => (loc === "Earth" ? undefined : posOfLocation(loc))), [events, windows]); // eslint-disable-line react-hooks/exhaustive-deps

  const seps = events.filter((e) => e.kind === "SEP");

  const go = (e: HelioEvent) => {
    const t = Date.parse(e.kind === "CME" && e.geometry ? e.geometry.time21_5 : e.peak ?? e.time);
    if (Number.isFinite(t)) seek(t);
    if (e.kind === "CME") { setSelected(e.id); setTab("arrival"); }
  };
  const impact = (e: HelioEvent): EarthImpactRequest | null => {
    if (e.kind === "FLR") return { epochMs: Date.parse(e.peak ?? e.time), sourceMs: Date.parse(e.peak ?? e.time), kind: "flare", eventId: e.id, label: `耀斑 ${e.class ?? ""}` };
    if (e.kind === "SEP") return { epochMs: Date.parse(e.time), sourceMs: Date.parse(e.time) - 3_600_000, kind: "sep", eventId: e.id, label: "太阳高能粒子事件" };
    if (e.kind === "IPS" && e.location === "Earth") return { epochMs: Date.parse(e.time) + 6 * 3_600_000, sourceMs: Date.parse(e.time) - 2 * 86_400_000, kind: "storm", eventId: e.id, label: "激波到达地球后的地磁暴" };
    if (e.kind === "CME") {
      const earth = e.enlil?.impacts.find((i) => i.location === "Earth");
      if (earth) return { epochMs: Date.parse(earth.arrival) + 6 * 3_600_000, sourceMs: Date.parse(e.geometry?.time21_5 ?? e.time), kind: "storm", eventId: e.id, label: "CME 预计到达地球后的地磁暴" };
    }
    return null;
  };

  return (
    <aside className="solar-popover solar-dust-panel solar-helio-panel" aria-label="日球层空间天气">
      <header><strong>{helioOn ? "日球层空间天气" : "地球磁层与辐射带"}</strong><button onClick={onClose} aria-label="关闭空间天气专题">✕</button></header>

      <dl className="solar-dust-readout">
        <div><dt>太阳风（近地）</dt><dd>{wind == null ? "—" : `${Math.round(wind)} km/s`}<small>{windSource ?? "缺测，螺旋按 400"}</small></dd></div>
        <div><dt>Kp</dt><dd>{kp == null ? "—" : kp.toFixed(1)}</dd></div>
        <div><dt>本窗口事件</dt><dd>{events.length}<small>CME {cmes.length} · SEP {seps.length}</small></dd></div>
      </dl>
{helioOn && (<>
      {status === "loading" && <p className="solar-dust-hint">正在从 DONKI 取事件…</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}</p>}
      {status === "none" && <p className="solar-dust-hint">DONKI 从 2010 年开始，当前时间没有目录数据。</p>}
      {condError && <p className="solar-dust-hint">{condError}</p>}
      <label className="solar-helio-toggle">
        <input type="checkbox" checked={helio.allCmes} onChange={(e) => helio.setAllCmes(e.target.checked)} />
        <span>场景里画全部 CME<small>默认只画做过 ENLIL 模拟、≥ 800 km/s 或选中的；前沿显示到 2 AU</small></span>
      </label>
      </>)}

      <div className="solar-dust-seg" role="tablist" aria-label="空间天气子页" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "magneto" && magneto && <MagnetoTab series={magneto.series} now={magneto.now} epochMs={magneto.epochMs} seek={seek} />}

      {tab === "chain" && (
        <div className="solar-helio-list">
          {chainList.length === 0 && status === "ready" && <p className="solar-dust-hint">本时段没有关联事件链。</p>}
          {chainList.slice(0, 60).map((c) => (
            <div key={c[0].id} className="solar-helio-chain">
              {c.map((e) => {
                const imp = impact(e);
                return (
                  <div key={e.id} className={`solar-helio-ev${e.id === selected ? " is-sel" : ""}`}>
                    <button className="solar-helio-ev-main" onClick={() => go(e)} title="把时间轴拨到该事件">
                      <i style={{ background: e.kind === "CME" && e.geometry ? cmeColor(e.geometry.speed) : KIND_COLOR[e.kind] }} />
                      <b>{KIND_ZH[e.kind]}</b>
                      <span>{e.kind === "FLR" ? `${e.class ?? ""} ${e.source_location ?? ""}` : e.kind === "CME" ? (e.geometry ? `${Math.round(e.geometry.speed)} km/s · 半角 ${e.geometry.half_angle}°` : "无几何参数") : e.kind === "IPS" ? e.location ?? "" : ""}</span>
                      <em>{utc(Date.parse(e.kind === "FLR" ? e.peak ?? e.time : e.time))}</em>
                    </button>
                    {imp && <button className="solar-helio-ev-earth" onClick={() => onEarthImpact(imp)} title={`在地球视图查看：${imp.label}`}>地球影响</button>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {tab === "arrival" && (
        <div>
          <label className="solar-helio-pick">
            <span>CME</span>
            <select value={sel?.kind === "CME" ? sel.id : ""} onChange={(e) => { setSelected(e.target.value || null); const c = byId.get(e.target.value); if (c) go(c); }}>
              <option value="">选择一个 CME…</option>
              {cmes.slice().reverse().map((c) => <option key={c.id} value={c.id}>{c.id.slice(0, 16).replace("T", " ")} · {Math.round(c.geometry!.speed)} km/s</option>)}
            </select>
          </label>
          {sel?.kind === "CME" && sel.geometry ? (() => {
            const t0 = Date.parse(sel.geometry.time21_5);
            const rows = arrivalRows(sel, events, conditionsAt(windows, t0).speed, posOfLocation);
            return (
              <>
                <p className="solar-dust-hint">方向 HEEQ 经 {sel.geometry.lon}° 纬 {sel.geometry.lat}° · 半角 {sel.geometry.half_angle}° · 21.5 R☉ 时刻 {utc(t0)}
                  {sel.enlil?.kp_max != null ? ` · ENLIL 估计最大 Kp ${sel.enlil.kp_max}` : ""}</p>
                <table className="solar-helio-table">
                  <thead><tr><th>目标</th><th>夹角</th><th>DBM</th><th>ENLIL</th><th>实测</th><th>误差 E / D</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.location}>
                        <th>{r.label}{r.glancing ? <small> 擦边</small> : null}</th>
                        <td>{r.sepDeg == null ? "—" : `${Math.round(r.sepDeg)}°`}</td>
                        <td>{r.dbm == null ? (r.sepDeg != null && sel.geometry && r.sepDeg > sel.geometry.half_angle ? "锥外" : "—") : utcShort(r.dbm)}</td>
                        <td>{utcShort(r.enlil)}</td>
                        <td>{utcShort(r.observed)}</td>
                        <td>{r.observed == null ? "—" : `${hrs(r.errEnlil)} / ${hrs(r.errDbm)}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="solar-dust-hint">误差单位小时。时间为 UTC「日 时:分」。误差 = 实测 − 预报。DBM 为一维阻力模型（γ = 0.2×10⁻⁷ km⁻¹，风速取发射时实测），只作对照；目标位置取当前模拟时刻（地球按发射时刻计算）。</p>
              </>
            );
          })() : <p className="solar-dust-hint">在事件链里点一个 CME，或从上面的列表选择。</p>}
        </div>
      )}

      {tab === "verify" && (
        <div>
          <table className="solar-helio-table">
            <thead><tr><th>模型</th><th>样本</th><th>偏差</th><th>MAE</th><th>SD</th><th>命中</th></tr></thead>
            <tbody>
              <StatRow label="ENLIL（官方）" s={verifyRes.enlil} />
              <StatRow label="DBM（本页）" s={verifyRes.dbm} />
              <tr className="is-ref"><th>Scoreboard 基准</th><td>1702</td><td>{SCOREBOARD.bias}</td><td>{SCOREBOARD.mae}</td><td>{SCOREBOARD.sd}</td><td>—</td></tr>
            </tbody>
          </table>
          <p className="solar-dust-hint">单位小时；误差 = 实测激波到达 − 预报；命中 = |误差| &lt; 30 h。样本为本窗口（当前与上一个 30 天）里与 CME 关联的实测激波（DONKI IPS）。
            基准来自 CCMC CME Scoreboard（Kay et al. 2024）。样本少时统计不稳定。</p>
          {verifyRes.cases.length > 0 && (
            <table className="solar-helio-table">
              <thead><tr><th>CME</th><th>目标</th><th>ENLIL</th><th>DBM</th></tr></thead>
              <tbody>{verifyRes.cases.map((c) => (
                <tr key={c.id + c.location}><th>{c.id.slice(5, 16).replace("T", " ")}</th><td>{c.location}</td><td>{hrs(c.errEnlil)}</td><td>{hrs(c.errDbm)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}

      {tab === "sep" && (
        <div className="solar-helio-list">
          {seps.length === 0 && <p className="solar-dust-hint">本窗口没有 SEP 事件。</p>}
          {seps.slice().reverse().map((s) => {
            const src = sepSourceFlare(s, events, chains);
            const t = Date.parse(s.time);
            const rows = src ? connectivity(src, t, conditionsAt(windows, t).speed, observers.map((o) => ({ ...o, position: positionAu(o.id) }))) : [];
            return (
              <div key={s.id} className="solar-helio-chain">
                <div className="solar-helio-ev"><button className="solar-helio-ev-main" onClick={() => go(s)}>
                  <i style={{ background: KIND_COLOR.SEP }} /><b>SEP</b><span>{src ? `源 ${src.source_location}（${src.kind === "FLR" ? src.class ?? "耀斑" : "CME"}）` : "未关联到有源位置的耀斑"}</span><em>{utc(t)}</em>
                </button></div>
                {rows.slice(0, 6).map((r) => (
                  <div key={r.id} className="solar-helio-conn">
                    <span>{r.name}</span>
                    <span className="bar"><span style={{ width: `${Math.max(2, 100 - Math.min(180, Math.abs(r.sepLon)) / 1.8)}%` }} /></span>
                    <em>{r.sepLon > 0 ? "+" : ""}{Math.round(r.sepLon)}°</em>
                  </div>
                ))}
              </div>
            );
          })}
          <p className="solar-dust-hint">经度差 = 观测者帕克螺旋足点 − 源经度（HEEQ）。越接近 0°，磁连通越好，高能粒子越早、越强地到达；风速取事件时实测。做法同 Solar-MACH（Gieseler et al. 2023）。航天器位置取当前模拟时刻，请先点事件把时间拨过去。</p>
        </div>
      )}

      <button className="solar-detail-action" onClick={onOpenSolarAnalysis}>全量事件表与太阳风历史（太阳活动）</button>
      <p className="solar-dust-hint solar-dust-credit">
        数据：NASA CCMC DONKI（初步研究产品，CME 方向经度误差可达 ±20°）· NASA OMNIWeb · NOAA SWPC。CME 锥体按 DBM 推进；耀斑方向为放大示意。
      </p>
    </aside>
  );
}
