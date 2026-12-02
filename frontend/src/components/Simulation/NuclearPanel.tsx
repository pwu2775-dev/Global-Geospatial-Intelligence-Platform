/**
 * 核打击推演控制面板：选取爆心与当量 → 调用 /simulation/nuclear → 念出完整结果。
 *
 * 界面上必须始终能看出**哪些数字是实测、哪些是模型估计**：气象/高程/OSM 人口
 * 任一信源不可用时都要显式标出，人口缺 population 标签时的按等级估算也要标出。
 * 把估算值和实测值混在一起展示，是这类推演最容易误导人的地方。
 *
 * 多语言：文案全部走 NUCLEAR_PANEL_TEXT 三语目录；后端返回的原始字符串
 * （武器名、来源、disclaimer、说明）保留为数据不做中文字符串匹配，
 * 已知枚举（毁伤等级、信源键）用 id→译名映射。数字/方位/人数按语言走 Intl。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Download, Radiation, TriangleAlert, Wind } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useSimulationStore, type BurstType, type Weapon } from "../../store/simulationStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useCatalog } from "../../i18n/catalog";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";
import { useLanguage } from "../../i18n/createI18n";
import {
  NUCLEAR_PANEL_TEXT, DAMAGE_SEVERITY_KEY,
} from "../../i18n/catalogs/nuclearPanelUi";
import {
  EFFECT_COLOR, EFFECT_LABEL, EFFECT_ORDER,
  bearingToCompass, buildExportFilename, falloutDoseRateAtHour, formatDistance, formatPeople, formatYield,
} from "../../utils/nuclearSim";
import { downloadBlob } from "../../utils/download";

const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 11, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-2)",
});

// 毁伤等级（中文枚举）→ 颜色。契约：键与 backend/app/services/nuclear_effects.py
// classify_damage() 的输出（_DAMAGE_LABELS + 兜底"完好"）保持一致，后端改词需
// 同步——键落空时设施毁伤列会静默失去颜色（回落 text-2），不会有任何报错。
const DAMAGE_COLOR: Record<string, string> = {
  全毁: "#ff3b30", 严重破坏: "#ff8c2b", 中度破坏: "#ffd166",
  轻度破坏: "#8fd0ff", 玻璃破损: "#9db3c4", 完好: "#5fbf7a",
};

function Row({ label, value, dim }: { label: string; value: string; dim?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 11, padding: "3px 0" }}>
      <span style={{ color: "var(--text-3)", flexShrink: 0 }}>{label}</span>
      <span style={{
        fontFamily: "var(--font-mono)", color: dim ? "var(--text-3)" : "var(--text-1)",
        textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>{value}</span>
    </div>
  );
}

function Note({ text, tone = "warn" }: { text: string; tone?: "warn" | "info" }) {
  const color = tone === "warn" ? "var(--elevated, #d8a840)" : "var(--text-3)";
  return (
    <div style={{ fontSize: 9.5, lineHeight: 1.65, color, borderLeft: `2px solid ${color}`, paddingLeft: 6, marginTop: 8 }}>
      {text}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 14 }}>
      <div className="section-label">{title}</div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
        {children}
      </div>
    </div>
  );
}

/** 毁伤等级：已知中文枚举 → 译名映射；未知值原样保留（是数据不是界面文案）。 */
function damageSeverityName(tx: (id: string) => string, severity: string): string {
  const key = DAMAGE_SEVERITY_KEY[severity];
  return key ? tx(key) : severity;
}

export default function NuclearPanel() {
  const map = useMap();
  const tx = useCatalog(NUCLEAR_PANEL_TEXT, "nuclearPanelUi");
  const language = useLanguage();
  const {
    groundZero, setGroundZero, pickMode, setPickMode,
    weaponId, setWeaponId, yieldKt, setYieldKt, burst, setBurst,
    burstHeightM, setBurstHeightM,
    useHistorical, setUseHistorical, historicalDate, setHistoricalDate,
    weapons, setWeapons, result, setResult, loading, setLoading, error, setError,
    visibleEffects, toggleEffect, setActiveSim,
    showEffectLabels, setShowEffectLabels, showCloudHeight, setShowCloudHeight,
  } = useSimulationStore();
  // 沉降剂量率随时间衰减的进度条——环的地理范围本身不随时间变化（模型
  // 简化，见 falloutDoseRateAtHour 注释），只重算显示的剂量率数值，
  // 纯前端计算不需要重新推演，故不放进 simulationStore
  const [falloutHours, setFalloutHours] = useState(1);

  // 数字分组随语言（en/ja 千分位、ja 万亿习惯由 Intl 决定）
  const nInt = (v: number | string): string => (typeof v === "string" ? v : String(v)).replace(/\B(?=(\d{3})+(?!\d))/g, language === "zh-CN" ? "," : ",");
  const nDec = (v: number | string, digits: number): string => {
    const num = typeof v === "string" ? Number(v) : v;
    if (!Number.isFinite(num)) return String(v);
    return num.toLocaleString(language === "zh-CN" ? "zh-CN" : language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  // 方位译名：八方位 id → 各语言译名（中文与原 bearingToCompass 一致）
  const COMPASS_KEY: Record<string, [string, string, string]> = {
    北: ["北", "N", "北"], 东北: ["东北", "NE", "北東"], 东: ["东", "E", "東"],
    东南: ["东南", "SE", "南東"], 南: ["南", "S", "南"], 西南: ["西南", "SW", "南西"],
    西: ["西", "W", "西"], 西北: ["西北", "NW", "北西"],
  };
  const compass = (deg: number): string => {
    const zh = bearingToCompass(deg);
    const row = COMPASS_KEY[zh];
    if (!row) return zh;
    return language === "zh-CN" ? row[0] : language === "en" ? row[1] : row[2];
  };

  // 参考库一次性加载；失败不阻塞——仍可直接手输当量推演
  useEffect(() => {
    if (weapons.length) return;
    apiClient.get<{ weapons: Weapon[] }>("/simulation/weapons")
      .then((r) => setWeapons(r.data.weapons ?? []))
      .catch(() => { /* 静默：手输当量的路径不依赖参考库 */ });
  }, [weapons.length, setWeapons]);

  const selected = weapons.find((w) => w.id === weaponId) ?? null;
  const effectiveYield = selected ? selected.yield_kt : yieldKt;

  const useMapCenter = () => {
    if (!map) { setError(tx("errorMapNotReady")); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError(tx("errorNoGroundZero")); return; }
    setLoading(true); setError("");
    try {
      const { data } = await apiClient.get("/simulation/nuclear", {
        params: {
          lat: groundZero.lat, lon: groundZero.lon, burst,
          ...(selected ? { weapon_id: selected.id } : { yield_kt: yieldKt }),
          ...(useHistorical ? { at: historicalDate } : {}),
          ...(burst === "air" && burstHeightM != null ? { burst_height_m: burstHeightM } : {}),
        },
        // 后端要访问 Open-Meteo（气象/高程/地形起伏/通视剖面）与 Overpass（人口/设施，
        // 三镜像依次重试，慢镜像单次就要 75s），密集城区叠加多轮取样可能超过一分钟；
        // 15s 的全局默认超时会先把请求掐掉（教训见 road3d 那轮排查，这次同样的坑
        // 又因为新增地形取样把耗时推高而再次触发，所以留了比后端最坏情况更宽的余量）
        timeout: 120000,
      });
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err?.response?.status === 400
        ? tx("errorInvalidParams")
        : isDemo ? demoText("unavailableQuery") ?? "" : tx("errorServiceUnreachable"));
    } finally { setLoading(false); }
  };

  const meta = result?.meta;
  const sum = result?.summary;

  const openEvacuation = () => {
    if (!result) return;
    useEvacuationStore.getState().setHazardKind("nuclear");
    useEvacuationStore.getState().setHazardSourceResult(result);
    useEvacuationStore.getState().setGroundZero(result.meta.ground_zero);
    setActiveSim("evacuation");
  };

  const exportJson = () => {
    if (!result) return;
    const exportedAt = new Date().toISOString();
    const payload = { exported_at: exportedAt, export_source: tx("exportSourceName"), ...result };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      buildExportFilename(
        result.meta.ground_zero.lat, result.meta.ground_zero.lon,
        result.meta.yield_kt, result.meta.burst, exportedAt,
      ));
  };

  const burstOptions: [BurstType, string][] = [
    ["air", tx("airBurst")], ["surface", tx("surfaceBurst")],
  ];
  // 效应大类开关标签随语言（目录键与 utils/nuclearSim 的 EffectKind 一一对应）
  const effectLabel: Record<string, string> = {
    fallout: tx("effectFallout"), thermal: tx("effectThermal"),
    overpressure: tx("effectOverpressure"), radiation: tx("effectRadiation"),
    fireball: tx("effectFireball"), crater: tx("effectCrater"),
  };
  const sourceName = (key: string): string => {
    const map2: Record<string, string> = {
      weather: tx("sourceWeather"), elevation: tx("sourceElevation"),
      population: tx("sourcePopulation"), terrain_shielding: tx("sourceTerrainShielding"),
    };
    return map2[key] ?? key;
  };
  const burnDegreeLabel = (degree: number): string =>
    degree === 1 ? tx("burnDegree1") : degree === 2 ? tx("burnDegree2") : degree === 3 ? tx("burnDegree3") : "";
  // 经过时间：分钟/小时随语言
  const elapsedText = (hours: number): string =>
    hours < 1
      ? `${nInt(Math.round(hours * 60))} ${tx("minutesUnit")}`
      : `${hours} ${tx("hoursUnit")}`;

  return (
    <div>
      {/* ── 爆心 ── */}
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />{tx("groundZeroLocation")}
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
        {meta?.elevation_m != null && <Row label={tx("groundElevation")} value={`${nInt(meta.elevation_m.toFixed(0))} m`} />}
      </div>

      {/* ── 当量 ── */}
      <div className="section-label" style={{ marginTop: 14 }}>{tx("yieldSource")}</div>
      <select
        value={weaponId ?? ""}
        onChange={(e) => (e.target.value ? setWeaponId(e.target.value) : setWeaponId(null))}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">{tx("customYield")}</option>
        {weapons.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name} · {w.country} · {formatYield(w.yield_kt)}
          </option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
          {selected.category} · {tx("fissionShare")} {nInt((selected.fission_fraction * 100).toFixed(0))}%
          {selected.note ? ` · ${selected.note}` : ""}
          <div style={{ marginTop: 2 }}>{tx("dataSourceLine", { source: selected.source })}</div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>{tx("yield")}</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{formatYield(yieldKt)}</span>
          </div>
          {/* 对数刻度：核当量跨 5 个数量级，线性滑块在低当量端完全不可用 */}
          <input
            type="range" min={Math.log10(0.3)} max={Math.log10(50000)} step={0.01}
            value={Math.log10(Math.max(yieldKt, 0.3))}
            onChange={(e) => {
              const v = 10 ** Number(e.target.value);
              setYieldKt(v >= 100 ? Math.round(v / 10) * 10 : Number(v.toFixed(1)));
            }}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }}
          />
        </>
      )}

      {/* ── 起爆方式 ── */}
      <div className="section-label" style={{ marginTop: 14 }}>{tx("burstMode")}</div>
      <div style={{ display: "flex", gap: 1 }}>
        {burstOptions.map(([id, label]) => (
          <button key={id} onClick={() => setBurst(id)} style={segBtn(burst === id)}>{label}</button>
        ))}
      </div>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
        {burst === "air"
          ? tx("airBurstHint", { height: `${nInt(meta ? meta.optimum_burst_height_m.toFixed(0) : String(Math.round(60 * Math.cbrt(effectiveYield))))} m` })
          : tx("surfaceBurstHint")}
      </div>

      {burst === "air" && (() => {
        const optimum = meta ? meta.optimum_burst_height_m : 60 * Math.cbrt(effectiveYield);
        const sliderMax = Math.max(5000, Math.round(optimum * 4));
        const current = burstHeightM ?? Math.round(optimum);
        return (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
              <span>{tx("burstHeightLabel")}</span>
              <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>
                {burstHeightM == null
                  ? tx("optimumHeight", { h: `${nInt(Math.round(optimum))} m` })
                  : `${nInt(current)} m`}
              </span>
            </div>
            <input
              type="range" min={0} max={sliderMax} step={10} value={current}
              onChange={(e) => setBurstHeightM(Number(e.target.value))}
              style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }}
            />
            {burstHeightM != null && (
              <button onClick={() => setBurstHeightM(null)} style={{ ...segBtn(false), fontSize: 9, padding: "3px 6px", marginTop: 4 }}>
                {tx("restoreOptimal")}
              </button>
            )}
            <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.6, marginTop: 4 }}>
              {tx("terrainObstructHint")}
            </div>
          </>
        );
      })()}

      {/* ── 气象 ── */}
      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />{tx("weatherConditions")}
      </div>
      <div style={{ display: "flex", gap: 1 }}>
        <button onClick={() => setUseHistorical(false)} style={segBtn(!useHistorical)}>{tx("realtime")}</button>
        <button onClick={() => setUseHistorical(true)} style={segBtn(useHistorical)}>{tx("historical")}</button>
      </div>
      {useHistorical && (
        <input
          type="date" value={historicalDate} max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => setHistoricalDate(e.target.value)}
          style={{
            width: "100%", boxSizing: "border-box", padding: "5px 8px", fontSize: 11, marginTop: 5,
            background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
          }}
        />
      )}

      <button onClick={run} disabled={loading || !groundZero}
        style={{
          ...segBtn(false), width: "100%", marginTop: 14, padding: "9px 8px", fontWeight: 700,
          borderColor: groundZero ? "var(--accent)" : "var(--border-2)",
          color: groundZero ? "var(--accent-hi)" : "var(--text-3)",
          cursor: groundZero && !loading ? "pointer" : "not-allowed",
        }}>
        {loading ? tx("running") : tx("runSimulation")}
      </button>
      {loading && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 6 }}>
          {tx("loadingHint")}
        </div>
      )}
      {error && <Note text={error} />}

      {/* ── 结果 ── */}
      {result && meta && sum && (
        <>
          <button onClick={openEvacuation} style={{
            ...segBtn(false), width: "100%", marginTop: 14, display: "flex",
            alignItems: "center", justifyContent: "center", gap: 6,
          }}>
            <ArrowRight size={13} strokeWidth={1.8} />{tx("openEvacuation")}
          </button>
          <button onClick={exportJson} style={{
            ...segBtn(false), width: "100%", marginTop: 14, display: "flex",
            alignItems: "center", justifyContent: "center", gap: 6,
          }}>
            <Download size={13} strokeWidth={1.8} />{tx("exportJson")}
          </button>
          {meta.degraded && (
            <Note text={tx("degradedSources", {
              sources: Object.entries(meta.sources)
                .filter(([, v]) => v !== "ok" && v !== "skipped")
                .map(([k]) => sourceName(k))
                .join(language === "ja" ? "、" : language === "en" ? ", " : "、"),
            })} />
          )}
          {meta.terrain_obstructs_burst && (
            <Note text={tx("terrainObstructedNote", {
              height: `${nInt(meta.burst_height_m.toFixed(0))} m`,
              relief: `${nDec(meta.peak_terrain_relief_m ?? 0, 0)} m`,
            })} />
          )}

          <Card title={tx("overallAssessment")}>
            <Row label={tx("yield")} value={formatYield(meta.yield_kt)} />
            <Row label={tx("fissionShare")} value={`${nInt((meta.fission_fraction * 100).toFixed(0))}%`} />
            <Row label={tx("maxEffectRadius")} value={formatDistance(result.max_radius_km)} />
            <Row label={tx("exposedPopulation")} value={tx("peopleCount", { n: formatPeople(sum.casualties.exposed_population) })} />
            <Row label={tx("estimatedFatalities")} value={tx("peopleCount", { n: formatPeople(sum.casualties.fatalities) })} />
            <Row label={tx("estimatedInjuries")} value={tx("peopleCount", { n: formatPeople(sum.casualties.injuries) })} />
            <Row label={tx("fireRisk")} value={`${sum.fire_risk.level}（${nInt(sum.fire_risk.score)}）`} />
          </Card>

          <Card title={tx("cloudEstimates")}>
            <Row label={tx("cloudBase")} value={formatDistance(sum.cloud.cloud_base_m / 1000)} />
            <Row label={tx("cloudTop")} value={formatDistance(sum.cloud.cloud_top_m / 1000)} />
            <Row label={tx("capRadius")} value={formatDistance(sum.cloud.cap_radius_m / 1000)} />
            <Row label={tx("stemRadius")} value={formatDistance(sum.cloud.stem_radius_m / 1000)} />
            {meta.elevation_m != null && (
              <Row label={tx("cloudTopAltitude")} value={formatDistance((sum.cloud.cloud_top_m + meta.elevation_m) / 1000)} />
            )}
            <Note tone="info" text={tx("cloudSourceNote", { source: sum.cloud.source })} />
          </Card>

          <Card title={tx("weatherInput")}>
            <Row label={tx("observedAt")} value={meta.weather.observed_at ?? "—"} dim={meta.sources.weather !== "ok"} />
            <Row label={tx("tempHumidity")} value={`${nDec(meta.weather.temperature_c, 1)} °C / ${nInt(meta.weather.humidity.toFixed(0))}%`} />
            <Row label={tx("cloudPrecip")} value={`${nInt(meta.weather.cloud_cover.toFixed(0))}% / ${nDec(meta.weather.precipitation, 1)} mm`} />
            <Row label={tx("windSpeedDir")} value={`${nInt(meta.weather.wind_speed_kmh.toFixed(0))} km/h / ${tx("windFrom", { dir: compass(meta.weather.wind_from_deg) })}`} />
            <Row label={tx("downwindPlume")} value={`${compass(meta.downwind_bearing)}（${nInt(meta.downwind_bearing.toFixed(0))}°）`} />
            <Row label={tx("thermalTransmissivity")} value={`${nInt((meta.visibility_factor * 100).toFixed(0))}%`} />
            {meta.sources.weather !== "ok" && <Note text={tx("weatherUnavailableNote")} />}
          </Card>

          {/* 后端 summary 按半径升序（由内向外）给出，正好是"最严重在前"的阅读顺序 */}
          <Card title={tx("overpressureRings")}>
            {sum.overpressure.map((o) => (
              <Row key={o.psi} label={`${o.psi} psi`} value={formatDistance(o.radius_km)} />
            ))}
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
              {sum.overpressure[0]?.label}
            </div>
          </Card>

          <Card title={tx("thermalRadiation")}>
            {sum.thermal.map((t) => (
              <Row key={t.degree} label={burnDegreeLabel(t.degree)} value={formatDistance(t.radius_km)} />
            ))}
            {sum.radiation.map((r) => (
              <Row key={r.rem} label={tx("radiationRing", { rem: r.rem })} value={formatDistance(r.radius_km)} />
            ))}
            <Row label={tx("fireball")} value={formatDistance(sum.fireball.radius_km)} />
            {sum.crater.radius_km > 0 && (
              <Row label={tx("crater")} value={tx("craterValue", {
                r: formatDistance(sum.crater.radius_km),
                d: `${nInt(sum.crater.depth_m.toFixed(0))} m`,
              })} />
            )}
            <Note tone="info" text={tx("thermalNote")} />
          </Card>

          {sum.fallout.length > 0 ? (
            <Card title={tx("fallout")}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "0 0 3px" }}>
                <span>{tx("elapsedSinceBurst")}</span>
                <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>
                  H+{elapsedText(falloutHours)}
                </span>
              </div>
              <input type="range" min={0.25} max={72} step={0.25} value={falloutHours}
                onChange={(e) => setFalloutHours(Number(e.target.value))}
                style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />
              {sum.fallout.map((f) => {
                const now = falloutDoseRateAtHour(f.dose_rate, falloutHours);
                return (
                  <Row key={f.dose_rate} label={tx("falloutRing", { dose: f.dose_rate })}
                    value={tx("currentDose", { rate: now.toFixed(now < 10 ? 1 : 0) })} />
                );
              })}
              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
                {tx("falloutNote", {
                  dir: compass(meta.downwind_bearing),
                  wind: nInt(meta.weather.wind_speed_kmh.toFixed(0)),
                  fissionYield: formatYield(meta.yield_kt * meta.fission_fraction),
                })}
              </div>
            </Card>
          ) : (
            <Card title={tx("fallout")}>
              <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
                {tx("falloutEmpty")}
              </div>
            </Card>
          )}

          {sum.casualties.zones.some((z) => z.population > 0) && (
            <Card title={tx("zoneExposure")}>
              {sum.casualties.zones.filter((z) => z.population > 0).map((z) => (
                <Row key={z.psi} label={tx("zoneBand", { psi: z.psi })}
                  value={tx("peopleCountDead", { n: formatPeople(z.population), d: formatPeople(z.fatalities) })} />
              ))}
              <Note text={tx("zoneNote")} />
            </Card>
          )}

          {sum.places.length > 0 && (
            <Card title={tx("placesCard", { count: nInt(sum.places.length) })}>
              {sum.places.slice(0, 25).map((p, i) => (
                <div key={`${p.name}-${i}`} style={{
                  display: "flex", justifyContent: "space-between", gap: 8,
                  fontSize: 11, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
                }}>
                  <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.name}
                    {p.terrain_shielded && <span style={{ color: "#8fd0ff", marginLeft: 5, fontSize: 9 }}>{tx("terrainShielded")}</span>}
                    {p.population_estimated && <span style={{ color: "var(--text-3)", marginLeft: 5, fontSize: 9 }}>{tx("estimatedTag")}</span>}
                  </span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)", flexShrink: 0 }}>
                    {tx("placesValue", { exposed: formatPeople(p.population_exposed), total: formatPeople(p.population) })}
                  </span>
                </div>
              ))}
            </Card>
          )}

          {sum.facilities.length > 0 && (
            <Card title={tx("facilitiesCard", { count: nInt(sum.facility_count) })}>
              {sum.facilities.slice(0, 25).map((f, i) => (
                <div key={`${f.name}-${i}`} style={{
                  display: "flex", justifyContent: "space-between", gap: 8,
                  fontSize: 11, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
                }}>
                  <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ color: "var(--text-3)", marginRight: 5 }}>{f.category}</span>{f.name}
                    {f.terrain_shielded && <span style={{ color: "var(--text-3)", marginLeft: 5, fontSize: 9 }}>（{tx("terrainShielded")}）</span>}
                  </span>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 6, flexShrink: 0 }}>
                    <span style={{
                      fontSize: 9.5, fontWeight: 700,
                      color: DAMAGE_COLOR[f.damage_severity] ?? "var(--text-2)",
                    }}>
                      {damageSeverityName(tx, f.damage_severity)}
                    </span>
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>
                      {formatDistance(f.distance_km)}
                    </span>
                  </span>
                </div>
              ))}
              {sum.facility_count > 25 && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5 }}>
                  {tx("facilitiesLimit", { count: nInt(sum.facility_count) })}
                </div>
              )}
              <Note text={tx("facilitiesNote")} />
            </Card>
          )}

          {(sum.infrastructure_outage.power.total_count > 0
            || sum.infrastructure_outage.water.total_count > 0
            || sum.infrastructure_outage.telecom.total_count > 0) && (
            <Card title={tx("infraOutage")}>
              {(["power", "water", "telecom"] as const).map((key) => {
                const label = key === "power" ? tx("infraPower") : key === "water" ? tx("infraWater") : tx("infraTelecom");
                const o = sum.infrastructure_outage[key];
                return (
                  <Row key={key} label={label}
                    value={o.total_count === 0
                      ? tx("infraNoData")
                      : tx("infraValue", { status: o.status, destroyed: nInt(o.destroyed_count), total: nInt(o.total_count) })}
                    dim={o.total_count === 0} />
                );
              })}
              <Note text={tx("infraNote")} />
            </Card>
          )}

          {/* ── 图层显示开关 ── */}
          <div className="section-label" style={{ marginTop: 14 }}>{tx("layerDisplay")}</div>
          <div style={{ borderBottom: "1px solid var(--border-2)", marginBottom: 7, paddingBottom: 5 }}>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "5px 0" }}>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-1)" }}>{tx("showLabels")}</div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{tx("showLabelsDesc")}</div>
              </div>
              <div className="toggle-switch" style={{ flexShrink: 0 }}>
                <input type="checkbox" checked={showEffectLabels} onChange={(e) => setShowEffectLabels(e.target.checked)} />
                <span className="toggle-slider" />
              </div>
            </label>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "5px 0" }}>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-1)" }}>{tx("showCloud")}</div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{tx("showCloudDesc")}</div>
              </div>
              <div className="toggle-switch" style={{ flexShrink: 0 }}>
                <input type="checkbox" checked={showCloudHeight} onChange={(e) => setShowCloudHeight(e.target.checked)} />
                <span className="toggle-slider" />
              </div>
            </label>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {EFFECT_ORDER.map((kind) => {
              const on = visibleEffects.has(kind);
              return (
                <button key={kind} onClick={() => toggleEffect(kind)} style={{
                  padding: "4px 8px", fontSize: 10, cursor: "pointer",
                  border: `1px solid ${on ? EFFECT_COLOR[kind] : "var(--border-2)"}`,
                  background: on ? "var(--bg-active, rgba(255,255,255,0.05))" : "transparent",
                  color: on ? EFFECT_COLOR[kind] : "var(--text-3)",
                }}>{effectLabel[kind] ?? EFFECT_LABEL[kind]}</button>
              );
            })}
          </div>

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
          <Radiation size={22} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {tx("idleDisclaimer")}
          </span>
        </div>
      )}
    </div>
  );
}
