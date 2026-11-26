/**
 * 航天面板「深空任务」页签：把太阳系工作区（太阳系 / 月球表面 / 火星表面）的数据拉进地图侧栏——
 * 轨道器实时位置、着陆点统计、深空探测器距离，以及与发射时间线的关联；每一项都能一键跳进对应视图并定位。
 * 数据与工作区同源（Horizons 星下点 / 着陆点表 / DE440 + Horizons 航天器），这里不另造一份。
 */
import { useEffect, useMemo, useState } from "react";
import apiClient from "../../api/client";
import { SITE_KIND_COLOR, landingAgencyName, landingSiteKind, landingSiteName, sitesOf, type SiteBody, type SiteKind } from "../SolarSystem/solarLandingSites";
import { formatNumber, useLanguage } from "../../i18n";
import { fill, textOf, useCatalog } from "../../i18n/catalog";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";
import { SOLAR_BODY_TEXT, SOLAR_CATALOG_TEXT, SOLAR_VOYAGER_TEXT, SOLAR_WS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";
import { SPATIAL_QUERY_TEXT } from "../../i18n/catalogs/spatialQueryUi";
import { loadOrbiters, orbiterAt, type OrbiterFix, type OrbiterTrack } from "../SolarSystem/solarOrbiters";
import { openSolarView, useSolarLinkStore, type DeepBody } from "../../store/solarLinkStore";

const BODY_LABEL_ID: Record<DeepBody, string> = { moon: "301", mars: "499", space: "bodySpace" };

function bodyLabel(language: Parameters<typeof textOf>[0], body: DeepBody): string {
  const id = BODY_LABEL_ID[body];
  return id === "bodySpace"
    ? textOf(language, P6C_SPACE[id], "p6cSpace", id)
    : textOf(language, SOLAR_BODY_TEXT[id], "solarSystemWorkspace", id);
}
const RADIUS_KM = { moon: 1737.4, mars: 3389.5 } as const;
const AU_KM = 149_597_870.7;
const KIND_ORDER: SiteKind[] = ["crewed", "rover", "lander", "sample", "crash", "impact"];
const DEEP_KEYWORDS = /moon|lunar|mars|chang'e|change|artemis|tianwen|selene|chandrayaan|luna|mangalyaan|exomars/i;

const box: React.CSSProperties = { border: "1px solid var(--border)", padding: "7px 8px", background: "var(--bg-2)" };
const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" };

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div style={box}>
      <div className="section-label" style={{ marginBottom: 4 }}>{label}</div>
      <div style={{ ...mono, fontSize: 15, fontWeight: 700, color: "var(--accent-hi)", lineHeight: 1 }}>{value}</div>
      {hint && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{hint}</div>}
    </div>
  );
}

function Pill({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      padding: "6px 4px", cursor: "pointer", fontSize: 11, fontWeight: on ? 700 : 400, flex: 1,
      border: `1px solid ${on ? "var(--accent)" : "var(--border-2)"}`, background: on ? "var(--accent-dim)" : "transparent",
      color: on ? "var(--accent-hi)" : "var(--text-3)",
    }}>{children}</button>
  );
}

const fmtLonLat = (lon: number, lat: number) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;

function SurfaceSection({ body, onOpenLaunches }: { body: SiteBody; onOpenLaunches: (q: string) => void }) {
  const language = useLanguage();
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  const [orbiters, setOrbiters] = useState<OrbiterTrack[]>([]);
  const [orbError, setOrbError] = useState("");
  const [fixes, setFixes] = useState<Record<number, OrbiterFix | null>>({});
  const [kind, setKind] = useState<SiteKind | "">("");
  const sites = useMemo(() => sitesOf(body), [body]);
  const planet = bodyLabel(language, body);

  useEffect(() => {
    const c = new AbortController();
    setOrbiters([]); setOrbError("");
    loadOrbiters(body, c.signal).then(rows => { if (!c.signal.aborted) setOrbiters(rows); })
      .catch(() => { if (!c.signal.aborted) setOrbError("orbitersUnavailable"); });
    return () => c.abort();
  }, [body]);

  useEffect(() => {
    const tick = () => setFixes(Object.fromEntries(orbiters.map(o => [o.id, orbiterAt(o.samples, Date.now(), RADIUS_KM[body])])));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [orbiters, body]);

  const byAgency = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of sites) m.set(s.agencyCode, (m.get(s.agencyCode) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [sites]);
  const byKind = useMemo(() => KIND_ORDER.map(k => [k, sites.filter(s => s.kind === k).length] as const).filter(([, n]) => n > 0), [sites]);
  const failed = sites.filter(s => s.kind === "crash" || s.kind === "impact").length;
  const visible = kind ? sites.filter(s => s.kind === kind) : sites;
  const maxAgency = byAgency[0]?.[1] ?? 1;
  const enter = (focus: Parameters<typeof openSolarView>[0]["focus"]) => openSolarView({ mode: body, focus });

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 10 }}>
        <Tile label={tx("landingTile")} value={sites.length} />
        <Tile label={tx("successTile")} value={sites.length - failed} hint={tx("successHint")} />
        <Tile label={tx("orbitersTile")} value={orbiters.length} hint={tx("horizonsEphemeris")} />
      </div>
      <button onClick={() => openSolarView({ mode: body })} style={{
        width: "100%", padding: "8px", marginBottom: 10, cursor: "pointer", fontSize: 12, border: "1px dashed var(--accent)", background: "transparent", color: "var(--accent-hi)",
      }}>{tx("enterSurface", { name: planet })}</button>

      <div className="section-label" style={{ marginBottom: 6 }}>{tx("orbitTrackTitle")}</div>
      {orbError && <div style={{ color: "var(--red)", fontSize: 11 }}>{tx("orbitersUnavailable")}</div>}
      {!orbError && orbiters.length === 0 && <div style={{ fontSize: 11, color: "var(--text-3)", marginBottom: 6 }}>{tx("loadingLong")}</div>}
      <div style={{ marginBottom: 10 }}>
        {orbiters.map(o => {
          const fix = fixes[o.id];
          return (
            <div key={o.id} onClick={() => enter({ kind: "orbiter", id: o.id })} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 2px", borderBottom: "1px solid var(--border-2)", cursor: "pointer" }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#ffb454", flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{o.name}</div>
                <div style={{ fontSize: 9, color: "var(--text-3)" }}>{o.agency}</div>
              </div>
              <div style={{ ...mono, textAlign: "right", fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
                <div>{fix ? fmtLonLat(fix.lon, fix.lat) : "—"}</div>
                <div style={{ color: "var(--accent-hi)" }}>{fix ? `${Math.round(fix.altKm).toLocaleString("zh-CN")} km` : ""}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="section-label" style={{ marginBottom: 6 }}>{tx("landingStats")}</div>
      <div style={{ marginBottom: 8 }}>
        {byAgency.map(([agency, n]) => (
          <div key={agency} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, padding: "2px 0" }}>
            <span style={{ width: 92, color: "var(--text-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{landingAgencyName(agency, language)}</span>
            <span style={{ flex: 1, height: 6, background: "var(--bg-3, var(--border-2))" }}><span style={{ display: "block", height: "100%", width: `${(n / maxAgency) * 100}%`, background: "var(--accent)" }} /></span>
            <span style={{ ...mono, width: 18, textAlign: "right", color: "var(--text-1)" }}>{n}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
        <button onClick={() => setKind("")} style={{ fontSize: 10, padding: "2px 8px", cursor: "pointer", border: `1px solid ${kind === "" ? "var(--accent)" : "var(--border-2)"}`, background: kind === "" ? "var(--accent-dim)" : "transparent", color: kind === "" ? "var(--accent-hi)" : "var(--text-3)" }}>{tx("filterAll", { n: sites.length })}</button>
        {byKind.map(([k, n]) => (
          <button key={k} onClick={() => setKind(kind === k ? "" : k)} style={{ fontSize: 10, padding: "2px 8px", cursor: "pointer", border: `1px solid ${kind === k ? SITE_KIND_COLOR[k] : "var(--border-2)"}`, background: "transparent", color: kind === k ? SITE_KIND_COLOR[k] : "var(--text-3)" }}>{landingSiteKind(k, language)} ({formatNumber(n, language)})</button>
        ))}
      </div>
      <div>
        {[...visible].sort((a, b) => b.year - a.year).map(s => (
          <div key={s.id} onClick={() => enter({ kind: "site", id: s.id })} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 2px", borderBottom: "1px solid var(--border-2)", cursor: "pointer" }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: SITE_KIND_COLOR[s.kind], flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: "var(--text-1)", overflowWrap: "anywhere" }}>{landingSiteName(s, language)}</div>
            <div style={{ ...mono, fontSize: 9.5, color: "var(--text-3)" }}>{landingAgencyName(s.agencyCode, language)} · {s.year}</div>
          </div>
        ))}
      </div>
      <LaunchLink body={body} onOpenLaunches={onOpenLaunches} />
    </>
  );
}

interface LaunchFeatureLite { properties: { id: string; name: string; net: string | null; mission_name: string | null; provider: string | null } }

/** 近期发射里前往月球 / 火星的任务：与面板「即将发射」同一接口（后端缓存 30 分钟）。 */
function LaunchLink({ body, onOpenLaunches }: { body: DeepBody; onOpenLaunches: (q: string) => void }) {
  const language = useLanguage();
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  const [rows, setRows] = useState<LaunchFeatureLite["properties"][] | null>(null);
  useEffect(() => {
    let alive = true;
    apiClient.get<{ features: LaunchFeatureLite[] }>("/space/launches", { params: { days: 30, kind: "upcoming" } })
      .then(r => { if (alive) setRows(r.data.features.map(f => f.properties)); })
      .catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, []);
  const keyword = body === "moon" ? /moon|lunar|chang'e|artemis|selene|chandrayaan|luna/i : body === "mars" ? /mars|tianwen|mangalyaan|exomars/i : DEEP_KEYWORDS;
  const hits = (rows ?? []).filter(p => keyword.test(`${p.name} ${p.mission_name ?? ""}`));
  return (
    <div style={{ marginTop: 12 }}>
      <div className="section-label" style={{ marginBottom: 6, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span>{tx("launchesNext30")}</span>
        {body === "mars" && (
          <button onClick={() => openSolarView({ mode: "space", epochMs: Date.now(), dynamics: { origin: 399, target: 499 } })}
            title={tx("windowTitle")}
            style={{ fontSize: 9, padding: "1px 6px", cursor: "pointer", background: "transparent", color: "var(--accent-hi)", border: "1px solid var(--border-2)" }}>{tx("viewWindow")}</button>
        )}
      </div>
      {rows === null && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{tx("loadingLong")}</div>}
      {rows !== null && hits.length === 0 && <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>{tx("noLaunchToBody", { body: bodyLabel(language, body) })}</div>}
      {hits.map(p => (
        <div key={p.id} onClick={() => onOpenLaunches(p.mission_name || p.name)} style={{ padding: "5px 2px", borderBottom: "1px solid var(--border-2)", cursor: "pointer" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600 }}>{p.name}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)" }}>{[p.provider, p.net ? new Date(p.net).toLocaleDateString("zh-CN") : tx("timeTbd")].filter(Boolean).join(" · ")} {tx("launchTimelineHint")}</div>
        </div>
      ))}
    </div>
  );
}

interface DeepCraft { id: number; name: string; sunAu: number; earthAu: number | null }

function SpaceSection({ onOpenLaunches }: { onOpenLaunches: (q: string) => void }) {
  const language = useLanguage();
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  const txSolar = useCatalog(SOLAR_WS_TEXT, "solarSystemWorkspace");
  const txCatalog = useCatalog(SOLAR_CATALOG_TEXT, "solarSystemWorkspace");
  const txVoyager = useCatalog(SOLAR_VOYAGER_TEXT, "solarSystemWorkspace");
  const txSpatial = useCatalog(SPATIAL_QUERY_TEXT, "spatialQuery");
  const [crafts, setCrafts] = useState<DeepCraft[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    const at = new Date().toISOString();
    (async () => {
      try {
        const [sc, pos] = await Promise.all([
          apiClient.get<{ spacecraft: { id: number; name: string; available: boolean; position_au: number[] | null }[] }>("/space/solar-system/spacecraft-positions", { params: { at }, signal: c.signal, timeout: 90000 }),
          apiClient.get<{ bodies: { id: number; position_au: number[] }[] }>("/space/solar-system/positions", { params: { at }, signal: c.signal }),
        ]);
        const earth = pos.data.bodies.find(b => b.id === 399)?.position_au;
        setCrafts(sc.data.spacecraft.filter(s => s.available && s.position_au).map(s => {
          const p = s.position_au!;
          return { id: s.id, name: s.name, sunAu: Math.hypot(p[0], p[1], p[2]), earthAu: earth ? Math.hypot(p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]) : null };
        }).sort((a, b) => b.sunAu - a.sunAu));
      } catch { if (!c.signal.aborted) setError("craftsUnavailable"); }
    })();
    return () => c.abort();
  }, []);
  const farthest = crafts?.[0];
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 10 }}>
        <Tile label={tx("craftTile")} value={crafts?.length ?? "—"} hint={tx("craftHint")} />
        <Tile label={txSpatial("farthest")} value={farthest ? `${farthest.sunAu.toFixed(1)} AU` : "—"} hint={farthest?.name} />
      </div>
      <button onClick={() => openSolarView({ mode: "space" })} style={{ width: "100%", padding: "8px", marginBottom: 10, cursor: "pointer", fontSize: 12, border: "1px dashed var(--accent)", background: "transparent", color: "var(--accent-hi)" }}>{tx("enterOverview", { name: txSolar("presetAll") })}</button>
      {error && <div style={{ color: "var(--red)", fontSize: 11 }}>{tx("craftsUnavailable")}</div>}
      {!error && crafts === null && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{tx("loadingLong")}</div>}
      {crafts?.map(c => (
        <div key={c.id} onClick={() => openSolarView({ mode: "space", target: c.id })} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 2px", borderBottom: "1px solid var(--border-2)", cursor: "pointer" }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#67e8f9", flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: 600, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</div>
          <div style={{ ...mono, textAlign: "right", fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
            <div>{fill(tx("craftSunAu"), { label: txCatalog("heliocentricShort"), v: c.sunAu.toFixed(c.sunAu < 10 ? 3 : 1) })}</div>
            <div style={{ color: "var(--text-3)" }}>{c.earthAu !== null ? fill(tx("craftEarthAu"), {
              label: textOf(language, SOLAR_BODY_TEXT["399"], "solarSystemWorkspace", "399"),
              v: c.earthAu.toFixed(c.earthAu < 10 ? 3 : 1),
              light: txVoyager("lightTimeLabel"),
              h: ((c.earthAu * AU_KM) / 299792.458 / 3600).toFixed(1),
            }) : ""}</div>
          </div>
        </div>
      ))}
      <LaunchLink body="space" onOpenLaunches={onOpenLaunches} />
    </>
  );
}

export default function DeepSpaceTab({ onOpenLaunches }: { onOpenLaunches: (query: string) => void }) {
  const language = useLanguage();
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  const requested = useSolarLinkStore(s => s.deepBody);
  const clear = useSolarLinkStore(s => s.setDeepBody);
  const [body, setBody] = useState<DeepBody>("moon");
  useEffect(() => { if (requested) { setBody(requested); clear(null); } }, [requested, clear]);
  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 8 }}>
        {tx("deepIntro")}
      </div>
      <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
        {(["moon", "mars", "space"] as DeepBody[]).map(b => <Pill key={b} on={body === b} onClick={() => setBody(b)}>{bodyLabel(language, b)}</Pill>)}
      </div>
      {body === "space" ? <SpaceSection onOpenLaunches={onOpenLaunches} /> : <SurfaceSection key={body} body={body} onOpenLaunches={onOpenLaunches} />}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 12, lineHeight: 1.6 }}>
        {tx("deepFootnote")}
      </div>
    </div>
  );
}
