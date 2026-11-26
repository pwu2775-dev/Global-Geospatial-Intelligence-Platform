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
import { useCatalog } from "../../i18n/catalog";
import { SOLAR_HELIO_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

type Helio = ReturnType<typeof useHelio>;
type Tab = "chain" | "arrival" | "verify" | "sep" | "magneto";
const TABS: { id: Tab; key: string }[] = [
  { id: "chain", key: "tabChain" },
  { id: "arrival", key: "tabArrival" },
  { id: "verify", key: "tabVerify" },
  { id: "sep", key: "tabSep" },
  { id: "magneto", key: "tabMagneto" },
];
/** 事件类型 → 译名键 / 颜色。 */
const KIND_KEY: Record<string, string> = { CME: "kindCme", FLR: "kindFlr", SEP: "kindSep", IPS: "kindIps" };
const KIND_COLOR: Record<string, string> = { CME: "#fbbf24", FLR: "#ff7a45", SEP: "#c084fc", IPS: "#38bdf8" };
/** DONKI 目标名 → 译名键（helioAnalysis.TARGET_ZH 的键同名）。 */
const TARGET_KEY: Record<string, string> = {
  Earth: "targetEarth", Mercury: "targetMercury", Venus: "targetVenus", Mars: "targetMars", Jupiter: "targetJupiter", Saturn: "targetSaturn",
  "Parker Solar Probe": "targetParker", Juno: "targetJuno", Lucy: "targetLucy", Psyche: "targetPsyche", BepiColombo: "targetBepiColombo",
  "Solar Orbiter": "targetSolarOrbiter", "Europa Clipper": "targetEuropaClipper", JUICE: "targetJuice",
  "STEREO A": "targetStereoA", "STEREO B": "targetStereoB",
};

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
  const tx = useCatalog(SOLAR_HELIO_TEXT, "solarSystemWorkspace");
  const [tabPick, setTab] = useState<Tab>(helioOn ? "chain" : "magneto");
  const tabs = TABS.filter(({ id }) => (id === "magneto" ? !!magneto : helioOn));
  const tab: Tab = tabs.some(({ id }) => id === tabPick) ? tabPick : tabs[0].id;
  const { events, chains, status, error, condError, selected, setSelected, wind, kp, windSource, windows } = helio;
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const cmes = useMemo(() => events.filter((e) => e.kind === "CME" && e.geometry), [events]);
  const sel = selected ? byId.get(selected) : undefined;
  const posOfLocation = (loc: string) => { const id = TARGET_IDS[loc]; return id == null ? undefined : positionAu(id); };
  const targetLabel = (loc: string, fallback: string) => { const key = TARGET_KEY[loc]; return key ? tx(key) : fallback; };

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
    if (e.kind === "FLR") return { epochMs: Date.parse(e.peak ?? e.time), sourceMs: Date.parse(e.peak ?? e.time), kind: "flare", eventId: e.id, label: tx("impactFlare", { cls: e.class ?? "" }) };
    if (e.kind === "SEP") return { epochMs: Date.parse(e.time), sourceMs: Date.parse(e.time) - 3_600_000, kind: "sep", eventId: e.id, label: tx("impactSep") };
    if (e.kind === "IPS" && e.location === "Earth") return { epochMs: Date.parse(e.time) + 6 * 3_600_000, sourceMs: Date.parse(e.time) - 2 * 86_400_000, kind: "storm", eventId: e.id, label: tx("impactShockStorm") };
    if (e.kind === "CME") {
      const earth = e.enlil?.impacts.find((i) => i.location === "Earth");
      if (earth) return { epochMs: Date.parse(earth.arrival) + 6 * 3_600_000, sourceMs: Date.parse(e.geometry?.time21_5 ?? e.time), kind: "storm", eventId: e.id, label: tx("impactCmeStorm") };
    }
    return null;
  };

  return (
    <aside className="solar-popover solar-dust-panel solar-helio-panel" aria-label={tx("panelAria")}>
      <header><strong>{helioOn ? tx("panelHelioTitle") : tx("panelMagnetoTitle")}</strong><button onClick={onClose} aria-label={tx("closeAria")}>✕</button></header>

      <dl className="solar-dust-readout">
        <div><dt>{tx("readoutWind")}</dt><dd>{wind == null ? "—" : `${Math.round(wind)} km/s`}<small>{windSource ?? tx("windMissing")}</small></dd></div>
        <div><dt>Kp</dt><dd>{kp == null ? "—" : kp.toFixed(1)}</dd></div>
        <div><dt>{tx("readoutEvents")}</dt><dd>{events.length}<small>CME {cmes.length} · SEP {seps.length}</small></dd></div>
      </dl>
{helioOn && (<>
      {status === "loading" && <p className="solar-dust-hint">{tx("loading")}</p>}
      {status === "error" && <p className="solar-dust-hint is-error" role="alert">{error}</p>}
      {status === "none" && <p className="solar-dust-hint">{tx("emptyDonki")}</p>}
      {condError && <p className="solar-dust-hint">{condError}</p>}
      <label className="solar-helio-toggle">
        <input type="checkbox" checked={helio.allCmes} onChange={(e) => helio.setAllCmes(e.target.checked)} />
        <span>{tx("toggleAllCmes")}<small>{tx("toggleAllNote")}</small></span>
      </label>
      </>)}

      <div className="solar-dust-seg" role="tablist" aria-label={tx("tabsAria")} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map(({ id, key }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>{tx(key)}</button>
        ))}
      </div>

      {tab === "magneto" && magneto && <MagnetoTab series={magneto.series} now={magneto.now} epochMs={magneto.epochMs} seek={seek} />}

      {tab === "chain" && (
        <div className="solar-helio-list">
          {chainList.length === 0 && status === "ready" && <p className="solar-dust-hint">{tx("chainEmpty")}</p>}
          {chainList.slice(0, 60).map((c) => (
            <div key={c[0].id} className="solar-helio-chain">
              {c.map((e) => {
                const imp = impact(e);
                return (
                  <div key={e.id} className={`solar-helio-ev${e.id === selected ? " is-sel" : ""}`}>
                    <button className="solar-helio-ev-main" onClick={() => go(e)} title={tx("evSeekTitle")}>
                      <i style={{ background: e.kind === "CME" && e.geometry ? cmeColor(e.geometry.speed) : KIND_COLOR[e.kind] }} />
                      <b>{tx(KIND_KEY[e.kind])}</b>
                      <span>{e.kind === "FLR" ? `${e.class ?? ""} ${e.source_location ?? ""}`
                        : e.kind === "CME" ? (e.geometry ? `${Math.round(e.geometry.speed)} km/s · ${tx("halfAngle", { deg: e.geometry.half_angle })}` : tx("noGeometry"))
                        : e.kind === "IPS" ? e.location ?? "" : ""}</span>
                      <em>{utc(Date.parse(e.kind === "FLR" ? e.peak ?? e.time : e.time))}</em>
                    </button>
                    {imp && <button className="solar-helio-ev-earth" onClick={() => onEarthImpact(imp)} title={tx("earthImpactTitle", { label: imp.label })}>{tx("earthImpact")}</button>}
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
              <option value="">{tx("cmePickPh")}</option>
              {cmes.slice().reverse().map((c) => <option key={c.id} value={c.id}>{c.id.slice(0, 16).replace("T", " ")} · {Math.round(c.geometry!.speed)} km/s</option>)}
            </select>
          </label>
          {sel?.kind === "CME" && sel.geometry ? (() => {
            const t0 = Date.parse(sel.geometry.time21_5);
            const rows = arrivalRows(sel, events, conditionsAt(windows, t0).speed, posOfLocation);
            return (
              <>
                <p className="solar-dust-hint">{tx("cmeDirection", { lon: sel.geometry.lon, lat: sel.geometry.lat, half: sel.geometry.half_angle, time: utc(t0) })}
                  {sel.enlil?.kp_max != null ? ` · ${tx("enlilKpMax", { kp: sel.enlil.kp_max })}` : ""}</p>
                <table className="solar-helio-table">
                  <thead><tr><th>{tx("thTarget")}</th><th>{tx("thAngle")}</th><th>DBM</th><th>ENLIL</th><th>{tx("thObserved")}</th><th>{tx("thErr")}</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.location}>
                        <th>{targetLabel(r.location, r.label)}{r.glancing ? <small>{tx("glancing")}</small> : null}</th>
                        <td>{r.sepDeg == null ? "—" : `${Math.round(r.sepDeg)}°`}</td>
                        <td>{r.dbm == null ? (r.sepDeg != null && sel.geometry && r.sepDeg > sel.geometry.half_angle ? tx("outsideCone") : "—") : utcShort(r.dbm)}</td>
                        <td>{utcShort(r.enlil)}</td>
                        <td>{utcShort(r.observed)}</td>
                        <td>{r.observed == null ? "—" : `${hrs(r.errEnlil)} / ${hrs(r.errDbm)}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="solar-dust-hint">{tx("arrivalHint")}</p>
              </>
            );
          })() : <p className="solar-dust-hint">{tx("arrivalEmpty")}</p>}
        </div>
      )}

      {tab === "verify" && (
        <div>
          <table className="solar-helio-table">
            <thead><tr><th>{tx("thModel")}</th><th>{tx("thSamples")}</th><th>{tx("thBias")}</th><th>MAE</th><th>SD</th><th>{tx("thHit")}</th></tr></thead>
            <tbody>
              <StatRow label={tx("modelEnlil")} s={verifyRes.enlil} />
              <StatRow label={tx("modelDbm")} s={verifyRes.dbm} />
              <tr className="is-ref"><th>{tx("modelScoreboard")}</th><td>1702</td><td>{SCOREBOARD.bias}</td><td>{SCOREBOARD.mae}</td><td>{SCOREBOARD.sd}</td><td>—</td></tr>
            </tbody>
          </table>
          <p className="solar-dust-hint">{tx("verifyHint")}</p>
          {verifyRes.cases.length > 0 && (
            <table className="solar-helio-table">
              <thead><tr><th>CME</th><th>{tx("thTarget")}</th><th>ENLIL</th><th>DBM</th></tr></thead>
              <tbody>{verifyRes.cases.map((c) => (
                <tr key={c.id + c.location}><th>{c.id.slice(5, 16).replace("T", " ")}</th><td>{targetLabel(c.location, c.location)}</td><td>{hrs(c.errEnlil)}</td><td>{hrs(c.errDbm)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}

      {tab === "sep" && (
        <div className="solar-helio-list">
          {seps.length === 0 && <p className="solar-dust-hint">{tx("sepEmpty")}</p>}
          {seps.slice().reverse().map((s) => {
            const src = sepSourceFlare(s, events, chains);
            const t = Date.parse(s.time);
            const rows = src ? connectivity(src, t, conditionsAt(windows, t).speed, observers.map((o) => ({ ...o, position: positionAu(o.id) }))) : [];
            return (
              <div key={s.id} className="solar-helio-chain">
                <div className="solar-helio-ev"><button className="solar-helio-ev-main" onClick={() => go(s)}>
                  <i style={{ background: KIND_COLOR.SEP }} /><b>SEP</b><span>{src ? tx("sepSource", { loc: src.source_location ?? "", kind: src.kind === "FLR" ? src.class ?? tx("kindFlareWord") : "CME" }) : tx("sepNoSource")}</span><em>{utc(t)}</em>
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
          <p className="solar-dust-hint">{tx("sepHint")}</p>
        </div>
      )}

      <button className="solar-detail-action" onClick={onOpenSolarAnalysis}>{tx("openAnalysis")}</button>
      <p className="solar-dust-hint solar-dust-credit">{tx("credit")}</p>
    </aside>
  );
}
