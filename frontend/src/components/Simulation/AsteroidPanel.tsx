/**
 * 小行星撞击推演控制面板：选取撞击点与天体参数（直径/速度/密度/进入角/来向
 * 方位角/是否海洋）→ 调用 /simulation/asteroid/simulate → 展示动能当量、
 * 空爆判定、成坑/喷出物/海啸/地震震级、冲击波环伤亡估算与基础设施毁伤。
 *
 * 与其它推演联动：可一键移交人员疏散推演与供水供电异常推演（灾害来源
 * source_kind="asteroid"，供给侧假设切换为撞击损毁比例区间）。
 *
 * 多语言：文案全部走 ASTEROID_PANEL_TEXT 三语目录；后端返回的原始字符串
 * （disclaimer、notes、航空器/船舶 status、category 等）保留为数据不做中文
 * 字符串匹配，已知枚举（基础设施 outage 类别、密度预设 id/note）用 id→译名
 * 映射。数字随语言走 Intl。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Orbit, PlugZap, TriangleAlert } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import {
  useAsteroidStore, DENSITY_PRESETS,
  type AsteroidCatalogItem,
} from "../../store/asteroidStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { useLanguage } from "../../i18n/createI18n";
import {
  ASTEROID_PANEL_TEXT, ASTEROID_INFRA_KEY,
  ASTEROID_DENSITY_PRESETS, ASTEROID_DENSITY_NOTES,
} from "../../i18n/catalogs/asteroidPanelUi";
import { openUtilityFrom } from "./UtilityPanel";
import { formatDistance, formatPeople, formatYield } from "../../utils/nuclearSim";
import { Card, DegradedNote, ExportButton, ListRow, Note, Row, exportSimulationResult, segBtn } from "./simUi";

// 契约：与 backend/app/services/asteroid_effects.py 的状态函数输出保持一致
// （航空器/船舶/设施三处兜底均返回 "正常"），后端改词需同步——否则受影响
// 名单过滤会失效（要么永远为空、要么混入正常条目）。
const STATUS_NORMAL = "正常";

export default function AsteroidPanel() {
  const map = useMap();
  const tx = useCatalog(ASTEROID_PANEL_TEXT, "asteroidPanel");
  const language = useLanguage();

  // 数字随语言走 Intl（中文保留千分位习惯，en/ja 用各自 locale）
  const nInt = (v: number): string => v.toLocaleString(language === "zh-CN" ? "zh-CN" : language);
  const nDec1 = (v: number): string =>
    v.toLocaleString(language === "zh-CN" ? "zh-CN" : language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    params, setParams, result, setResult, loading, setLoading, error, setError,
  } = useAsteroidStore();
  const [catalog, setCatalog] = useState<AsteroidCatalogItem[]>([]);

  useEffect(() => {
    if (catalog.length) return;
    apiClient.get("/simulation/asteroid/catalog", { timeout: 20000 })
      .then((r) => setCatalog(r.data.catalog ?? []))
      .catch(() => { /* 目录拉不下来不影响手动参数推演 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 密度预设译名/说明：已知 id → 三语；未知原样保留（是数据不是界面文案）。 */
  const densityName = (id: string, fallbackZh: string): string =>
    ASTEROID_DENSITY_PRESETS[id] ? (ASTEROID_DENSITY_PRESETS[id][language] || fallbackZh) : fallbackZh;
  const densityNote = (zhNote: string): string =>
    ASTEROID_DENSITY_NOTES[zhNote] ? (ASTEROID_DENSITY_NOTES[zhNote][language] || zhNote) : zhNote;

  /** 直径随语言：中文 m/km 一致，en/ja 同用公制（数值走 Intl）。 */
  const fmtDiameter = (v: number): string =>
    v >= 1000 ? `${nDec1(v / 1000)} km` : `${nInt(v)} m`;

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const applyCatalog = (id: string) => {
    const item = catalog.find((c) => c.id === id);
    if (!item) return;
    setParams({
      diameterM: item.diameter_m, velocityKmS: item.velocity_km_s,
      densityKgM3: item.density_kg_m3, angleDeg: item.angle_deg,
    });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoGroundZero")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/asteroid/simulate", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon,
          diameter_m: params.diameterM, velocity_km_s: params.velocityKmS,
          density_kg_m3: params.densityKgM3, angle_deg: params.angleDeg,
          approach_azimuth_deg: params.approachAzimuthDeg,
          ocean_impact: params.oceanImpact,
        },
        timeout: 240000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400 ? tx("errorInvalidParams") : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;
  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("asteroid");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.impact_point);
    useSimulationStore.getState().setActiveSim("evacuation");
  };

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />{tx("impactPoint")}
      </div>
      <div style={{ display: "flex", gap: 1, marginBottom: 6 }}>
        <button onClick={() => setPickMode(!pickMode)} style={segBtn(pickMode)}>
          {pickMode ? tx("pickingOnMap") : tx("pickOnMap")}
        </button>
        <button onClick={useMapCenter} style={segBtn(false)}>{tx("useMapCenter")}</button>
      </div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>
        {groundZero ? (
          <Row label={tx("labelCoordinates")} value={`${groundZero.lat.toFixed(4)}°, ${groundZero.lon.toFixed(4)}°`} />
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
            {tx("emptyGroundZero")}
          </div>
        )}
      </div>

      {catalog.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: 14 }}>{tx("catalogSection")}</div>
          <select value="" onChange={(e) => applyCatalog(e.target.value)}
            style={{ width: "100%", marginTop: 6, padding: "5px 6px", fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)" }}>
            <option value="">{tx("selectCatalogItem")}</option>
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>{tx("catalogOption", { name: c.name, size: fmtDiameter(c.diameter_m) })}</option>
            ))}
          </select>
        </>
      )}

      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Orbit size={12} strokeWidth={1.8} />{tx("bodyParams")}
      </div>
      <div style={{ display: "flex", gap: 1, marginTop: 6 }}>
        {DENSITY_PRESETS.map((p) => (
          <button key={p.id} title={densityNote(p.note)}
            onClick={() => setParams({ densityKgM3: p.density_kg_m3 })}
            style={segBtn(Math.abs(params.densityKgM3 - p.density_kg_m3) < 1)}>
            {densityName(p.id, p.name)}
          </button>
        ))}
      </div>

      {([
        ["diameterLabel", "diameterM", 1, 2000, 1, fmtDiameter],
        ["entryVelocity", "velocityKmS", 11, 72, 0.5, (v: number) => `${nDec1(v)} km/s`],
        ["entryAngle", "angleDeg", 15, 90, 1, (v: number) => `${nInt(v)}°`],
        ["approachAzimuth", "approachAzimuthDeg", 0, 359, 1, (v: number) => `${nInt(v)}°`],
      ] as const).map(([labelKey, key, min, max, step, fmt]) => (
        <div key={key}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx(labelKey)}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{fmt(params[key] as number)}</span>
          </div>
          <input type="range" min={min} max={max} step={step} value={params[key] as number}
            onChange={(e) => setParams({ [key]: Number(e.target.value) } as any)}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }} />
        </div>
      ))}
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, color: "var(--text-2)", marginTop: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={params.oceanImpact} onChange={(e) => setParams({ oceanImpact: e.target.checked })} />
        {tx("oceanImpactLabel")}
      </label>

      <button onClick={run} disabled={loading || !groundZero}
        style={{
          ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700,
          borderColor: groundZero ? "var(--accent)" : "var(--border-2)",
          color: groundZero ? "var(--accent-hi)" : "var(--text-3)",
          cursor: groundZero && !loading ? "pointer" : "not-allowed",
        }}>
        {loading ? tx("running") : tx("runSimulation")}
      </button>
      {error && <Note text={error} />}

      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{ ...segBtn(false), width: "100%", marginTop: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <ArrowRight size={13} strokeWidth={1.8} />{tx("openEvacuation")}
          </button>
          <button onClick={() => openUtilityFrom("asteroid", result)} style={{ ...segBtn(false), width: "100%", marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <PlugZap size={13} strokeWidth={1.8} />{tx("openUtility")}
          </button>
          <ExportButton onClick={() => exportSimulationResult(
            result, tx("exportName"), meta.impact_point.lat, meta.impact_point.lon)} />

          <Card title={tx("overallAssessment")}>
            <Row label={tx("yieldLabel")} value={formatYield(sum.yield_kt)} />
            <Row label={tx("mass")} value={sum.mass_kg >= 1e9 ? `${nDec1(sum.mass_kg / 1e9).replace(/\.0$/, "")} ×10⁹ kg` : `${nDec1(sum.mass_kg / 1e6).replace(/\.0$/, "")} ×10⁶ kg`} />
            <Row label={tx("burstType")} value={sum.burst === "air"
              ? tx("airBurst", { height: formatDistance((sum.burst_height_m ?? 0) / 1000) })
              : tx("surfaceImpact")} />
            <Row label={tx("impactSeismic")} value={`Mw ${sum.seismic_mw}`} />
            <Row label={tx("dustColumnTop")} value={`${formatDistance(sum.cloud.cloud_top_m / 1000)} · ${tx("cloudBaseTail", { base: formatDistance(sum.cloud.cloud_base_m / 1000) })}`}
              dim={sum.cloud.estimated} />
            {sum.crater && (
              <Row label={tx("finalCrater")} value={`${formatDistance(sum.crater.diameter_km)} / ${nInt(sum.crater.depth_m)} m`} />
            )}
          </Card>

          <Card title={tx("casualtiesCard")}>
            <Row label={tx("exposedPopulation")} value={formatPeople(sum.casualties.exposed_population)} />
            <Row label={tx("fatalities")} value={formatPeople(sum.casualties.fatalities)} />
            <Row label={tx("injuries")} value={formatPeople(sum.casualties.injuries)} />
            <Note tone="info" text={tx("casualtiesNote")} />
          </Card>

          <Card title={tx("infrastructureCard")}>
            {Object.entries(sum.infrastructure_outage).map(([key, v]) => (
              <ListRow key={key}
                left={ASTEROID_INFRA_KEY[key] ? tx(ASTEROID_INFRA_KEY[key]) : key}
                right={v.status}
                sub={v.total_count > 0 ? tx("severeDestroyed", { d: nInt(v.destroyed_count), t: nInt(v.total_count) }) : ""} />
            ))}
          </Card>

          <Card title={tx("dustAviationCard")}>
            {sum.dust_plume.enabled ? (
              <>
                <Row label={tx("plumeDownwind")} value={`${nInt(sum.dust_plume.downwind_bearing_deg ?? 0)}° · ${tx("windSpeed", { v: nInt(sum.dust_plume.wind_speed_kmh ?? 0) })}`} />
                {sum.dust_plume.contours.map((c) => (
                  <ListRow key={c.concentration_mg_m3}
                    left={`≥${c.concentration_mg_m3} mg/m³`}
                    right={tx("downwindLength", { d: formatDistance(c.length_km) })}
                    sub={tx("widthHalf", { w: formatDistance(c.width_km / 2) })} />
                ))}
                <Note tone="info" text={tx("aviationThresholdNote")} />
              </>
            ) : (
              <Note tone="info" text={tx("noAviationPlume")} />
            )}
            <div style={{ marginTop: 6 }} />
            {sum.aviation.airports_total > 0 ? (
              sum.aviation.airports.slice(0, 12).map((a) => (
                <ListRow key={`${a.name}-${a.distance_km}`} left={a.name} sub={a.iata ? ` · ${a.iata}` : ""}
                  right={a.status} />
              ))
            ) : (
              <Row label={tx("airportsInRange")} value={tx("airportsNotFound")} dim />
            )}
            {sum.aviation.aircraft_total > 0 && (
              <>
                <Row label={tx("aircraftInRange")} value={tx("countAircraft", { n: nInt(sum.aviation.aircraft_total) })} />
                {Object.entries(sum.aviation.aircraft_status_counts).map(([status, n]) => (
                  <ListRow key={status} left={status} right={tx("countAircraft", { n: nInt(n) })} />
                ))}
                {sum.aviation.aircraft.filter((a) => a.status !== STATUS_NORMAL).slice(0, 10).map((a) => (
                  <ListRow key={a.icao24}
                    left={a.callsign || a.icao24}
                    sub={a.altitude_m != null ? ` · ${nDec1(a.altitude_m / 1000)} km` : ""}
                    right={a.status.length > 14 ? a.status.slice(0, 14) + "…" : a.status} />
                ))}
              </>
            )}
          </Card>

          <Card title={tx("marineCard")}>
            {sum.marine.ships_total > 0 ? (
              <>
                <Row label={tx("shipsInRadius", { r: nInt(Math.round(sum.marine.radius_km)) })} value={tx("countShips", { n: nInt(sum.marine.ships_total) })} />
                {Object.entries(sum.marine.ship_status_counts).map(([status, n]) => (
                  <ListRow key={status} left={status} right={tx("countShips", { n: nInt(n) })} />
                ))}
                {sum.marine.ships.filter((s) => s.status !== STATUS_NORMAL).slice(0, 12).map((s) => (
                  <ListRow key={s.mmsi}
                    left={s.name || `MMSI ${s.mmsi}`}
                    sub={s.type_name ? ` · ${s.type_name}` : ""}
                    right={s.status.length > 14 ? s.status.slice(0, 14) + "…" : s.status} />
                ))}
                <Note tone="info" text={tx("marineNote")} />
              </>
            ) : (
              <Note tone="info" text={tx("marineEmpty")} />
            )}
          </Card>

          {sum.affected_places.length > 0 && (
            <Card title={tx("placesCard")}>
              {sum.affected_places.slice(0, 20).map((p, i) => (
                <ListRow key={`${p.name}-${i}`} left={p.name}
                  sub={p.population_estimated ? tx("popEstimatedTag") : ""}
                  right={`${formatDistance(p.distance_km)} · ${formatPeople(p.population)}`} />
              ))}
            </Card>
          )}

          {sum.notes.map((n, i) => <Note key={i} text={n} />)}
          <DegradedNote sources={meta.sources} />

          <div style={{
            fontSize: 9, lineHeight: 1.7, color: "var(--text-3)",
            marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-2)",
            display: "flex", gap: 6,
          }}>
            <TriangleAlert size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{meta.disclaimer}</span>
          </div>
        </>
      )}

      {!result && (
        <div style={{
          fontSize: 9.5, lineHeight: 1.7, color: "var(--text-3)",
          marginTop: 16, paddingTop: 10, borderTop: "1px solid var(--border-2)",
          display: "flex", gap: 6,
        }}>
          <Orbit size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {tx("idleDisclaimer")}
          </span>
        </div>
      )}
    </div>
  );
}
