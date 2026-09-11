/**
 * 核打击推演控制面板：选取爆心与当量 → 调用 /simulation/nuclear → 念出完整结果。
 *
 * 界面上必须始终能看出**哪些数字是实测、哪些是模型估计**：气象/高程/OSM 人口
 * 任一信源不可用时都要显式标出，人口缺 population 标签时的按等级估算也要标出。
 * 把估算值和实测值混在一起展示，是这类推演最容易误导人的地方。
 */

import { useEffect, useState } from "react";
import { ArrowRight, Crosshair, Download, Radiation, TriangleAlert, Wind } from "lucide-react";
import apiClient from "../../api/client";
import { useMap } from "../MapView/MapView";
import { useSimulationStore, type BurstType, type Weapon } from "../../store/simulationStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import {
  EFFECT_COLOR, EFFECT_LABEL, EFFECT_ORDER,
  bearingToCompass, buildExportFilename, falloutDoseRateAtHour, formatDistance, formatPeople, formatYield,
} from "../../utils/nuclearSim";

const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 11, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-2)",
});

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

const DAMAGE_COLOR: Record<string, string> = {
  全毁: "#ff3b30", 严重破坏: "#ff8c2b", 中度破坏: "#ffd166",
  轻度破坏: "#8fd0ff", 玻璃破损: "#9db3c4", 完好: "#5fbf7a",
};

const SOURCE_ZH: Record<string, string> = {
  weather: "气象", elevation: "高程", population: "人口/设施", terrain_shielding: "地形通视",
};

export default function NuclearPanel() {
  const map = useMap();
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
    if (!map) { setError("地图尚未就绪"); return; }
    const c = map.getCenter();
    setGroundZero({ lat: c.lat, lon: c.lng });
  };

  const run = async () => {
    if (!groundZero) { setError("请先选取爆心位置"); return; }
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
        ? "参数不合法：请检查当量与爆心坐标。"
        : "推演服务暂不可达，请稍后重试（未把失败当作无影响结果）。");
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
    const payload = { exported_at: exportedAt, export_source: "GGIP 核打击推演", ...result };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = buildExportFilename(
      result.meta.ground_zero.lat, result.meta.ground_zero.lon,
      result.meta.yield_kt, result.meta.burst, exportedAt,
    );
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      {/* ── 爆心 ── */}
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Crosshair size={12} strokeWidth={1.8} />爆心位置
      </div>
      <div style={{ display: "flex", gap: 1, marginBottom: 6 }}>
        <button onClick={() => setPickMode(!pickMode)} style={segBtn(pickMode)}>
          {pickMode ? "点击地图选取…" : "在地图上取点"}
        </button>
        <button onClick={useMapCenter} style={segBtn(false)}>用当前地图中心</button>
      </div>
      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 10px", marginBottom: 4 }}>
        {groundZero ? (
          <Row label="坐标" value={`${groundZero.lat.toFixed(4)}°, ${groundZero.lon.toFixed(4)}°`} />
        ) : (
          <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
            尚未选取爆心。取点后将拉取该位置的实时气象、地形高程与周边人口/设施用于综合推演。
          </div>
        )}
        {meta?.elevation_m != null && <Row label="地面高程" value={`${meta.elevation_m.toFixed(0)} m`} />}
      </div>

      {/* ── 当量 ── */}
      <div className="section-label" style={{ marginTop: 14 }}>当量来源</div>
      <select
        value={weaponId ?? ""}
        onChange={(e) => (e.target.value ? setWeaponId(e.target.value) : setWeaponId(null))}
        style={{
          width: "100%", boxSizing: "border-box", padding: "6px 8px", fontSize: 11,
          background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none",
        }}
      >
        <option value="">自定义当量</option>
        {weapons.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name} · {w.country} · {formatYield(w.yield_kt)}
          </option>
        ))}
      </select>
      {selected ? (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
          {selected.category} · 裂变份额 {(selected.fission_fraction * 100).toFixed(0)}%
          {selected.note ? ` · ${selected.note}` : ""}
          <div style={{ marginTop: 2 }}>资料来源：{selected.source}</div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
            <span>当量</span>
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
      <div className="section-label" style={{ marginTop: 14 }}>起爆方式</div>
      <div style={{ display: "flex", gap: 1 }}>
        {([["air", "空中起爆"], ["surface", "接触地爆"]] as [BurstType, string][]).map(([id, label]) => (
          <button key={id} onClick={() => setBurst(id)} style={segBtn(burst === id)}>{label}</button>
        ))}
      </div>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 5 }}>
        {burst === "air"
          ? `最优起爆高度约 ${meta ? meta.optimum_burst_height_m.toFixed(0) : Math.round(60 * Math.cbrt(effectiveYield))} m（对 5 psi 覆盖面积最大）；火球不触地，基本无局地放射性沉降。`
          : "火球触地卷起大量土壤，形成弹坑与显著的下风向放射性沉降；同当量下冲击波作用半径反而小于最优高度空爆。"}
      </div>

      {burst === "air" && (() => {
        const optimum = meta ? meta.optimum_burst_height_m : 60 * Math.cbrt(effectiveYield);
        const sliderMax = Math.max(5000, Math.round(optimum * 4));
        const current = burstHeightM ?? Math.round(optimum);
        return (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>
              <span>空爆高度（可自定义）</span>
              <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>
                {burstHeightM == null ? `${Math.round(optimum)} m（最优）` : `${current} m`}
              </span>
            </div>
            <input
              type="range" min={0} max={sliderMax} step={10} value={current}
              onChange={(e) => setBurstHeightM(Number(e.target.value))}
              style={{ width: "100%", accentColor: "var(--accent, #44ff88)" }}
            />
            {burstHeightM != null && (
              <button onClick={() => setBurstHeightM(null)} style={{ ...segBtn(false), fontSize: 9, padding: "3px 6px", marginTop: 4 }}>
                恢复最优高度
              </button>
            )}
            <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.6, marginTop: 4 }}>
              若爆心周边地形最高点达到或超过此高度，火球会直接触及地表，推演会自动降级为等效接触地爆。
            </div>
          </>
        );
      })()}

      {/* ── 气象 ── */}
      <div className="section-label" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 5 }}>
        <Wind size={12} strokeWidth={1.8} />气象条件
      </div>
      <div style={{ display: "flex", gap: 1 }}>
        <button onClick={() => setUseHistorical(false)} style={segBtn(!useHistorical)}>实时</button>
        <button onClick={() => setUseHistorical(true)} style={segBtn(useHistorical)}>历史</button>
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
        {loading ? "正在推演…" : "运行推演"}
      </button>
      {loading && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6, marginTop: 6 }}>
          需要综合气象、地形起伏、人口与设施等多个信源，人口密集区域可能需要一分钟左右，请耐心等待。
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
            <ArrowRight size={13} strokeWidth={1.8} />以此灾害做疏散推演
          </button>
          <button onClick={exportJson} style={{
            ...segBtn(false), width: "100%", marginTop: 14, display: "flex",
            alignItems: "center", justifyContent: "center", gap: 6,
          }}>
            <Download size={13} strokeWidth={1.8} />导出完整数据（JSON）
          </button>
          {meta.degraded && (
            <Note text={`部分信源不可用：${Object.entries(meta.sources)
              .filter(([, v]) => v !== "ok" && v !== "skipped")
              .map(([k]) => SOURCE_ZH[k] ?? k).join("、")}。效应环仍按物理模型算出，但对应的综合评估项已降级或缺失。`} />
          )}
          {meta.terrain_obstructs_burst && (
            <Note text={`设定的空爆高度 ${meta.burst_height_m.toFixed(0)} m 低于爆心周边地形最高点（相对高差约 ${meta.peak_terrain_relief_m?.toFixed(0)} m），火球会直接触及地表——本次推演已按等效接触地爆计算（弹坑、放射性沉降均已计入）。`} />
          )}

          <Card title="总体评估">
            <Row label="当量" value={formatYield(meta.yield_kt)} />
            <Row label="裂变份额" value={`${(meta.fission_fraction * 100).toFixed(0)}%`} />
            <Row label="最大效应半径" value={formatDistance(result.max_radius_km)} />
            <Row label="暴露人口" value={`${formatPeople(sum.casualties.exposed_population)} 人`} />
            <Row label="估计死亡" value={`${formatPeople(sum.casualties.fatalities)} 人`} />
            <Row label="估计受伤" value={`${formatPeople(sum.casualties.injuries)} 人`} />
            <Row label="次生火灾风险" value={`${sum.fire_risk.level}（${sum.fire_risk.score}）`} />
          </Card>

          <Card title="爆云估算">
            <Row label="云底（地面以上）" value={formatDistance(sum.cloud.cloud_base_m / 1000)} />
            <Row label="云顶（地面以上）" value={formatDistance(sum.cloud.cloud_top_m / 1000)} />
            <Row label="云冠半径" value={formatDistance(sum.cloud.cap_radius_m / 1000)} />
            <Row label="菌柄半径" value={formatDistance(sum.cloud.stem_radius_m / 1000)} />
            {meta.elevation_m != null && (
              <Row label="估算云顶海拔" value={formatDistance((sum.cloud.cloud_top_m + meta.elevation_m) / 1000)} />
            )}
            <Note tone="info" text={`${sum.cloud.source}。爆云尺度受大气稳定度、对流层顶、起爆环境和观测时刻显著影响，仅用于量级可视化。`} />
          </Card>

          <Card title="实测气象输入">
            <Row label="观测时刻" value={meta.weather.observed_at ?? "—"} dim={meta.sources.weather !== "ok"} />
            <Row label="气温 / 湿度" value={`${meta.weather.temperature_c.toFixed(1)} °C / ${meta.weather.humidity.toFixed(0)}%`} />
            <Row label="云量 / 降水" value={`${meta.weather.cloud_cover.toFixed(0)}% / ${meta.weather.precipitation.toFixed(1)} mm`} />
            <Row label="风速 / 来向" value={`${meta.weather.wind_speed_kmh.toFixed(0)} km/h / ${bearingToCompass(meta.weather.wind_from_deg)}风`} />
            <Row label="下风向（羽流指向）" value={`${bearingToCompass(meta.downwind_bearing)}（${meta.downwind_bearing.toFixed(0)}°）`} />
            <Row label="热辐射大气透过率" value={`${(meta.visibility_factor * 100).toFixed(0)}%`} />
            {meta.sources.weather !== "ok" && <Note text="气象信源不可达，以上为温带内陆缺省假设值，热辐射与沉降羽流据此计算，仅供参考。" />}
          </Card>

          {/* 后端 summary 按半径升序（由内向外）给出，正好是"最严重在前"的阅读顺序 */}
          <Card title="冲击波超压环">
            {sum.overpressure.map((o) => (
              <Row key={o.psi} label={`${o.psi} psi`} value={formatDistance(o.radius_km)} />
            ))}
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
              {sum.overpressure[0]?.label}
            </div>
          </Card>

          <Card title="热辐射与核辐射">
            {sum.thermal.map((t) => (
              <Row key={t.degree} label={`${["", "一", "二", "三"][t.degree]}度烧伤`} value={formatDistance(t.radius_km)} />
            ))}
            {sum.radiation.map((r) => (
              <Row key={r.rem} label={`早期核辐射 ${r.rem} rem`} value={formatDistance(r.radius_km)} />
            ))}
            <Row label="火球" value={formatDistance(sum.fireball.radius_km)} />
            {sum.crater.radius_km > 0 && (
              <Row label="弹坑" value={`半径 ${formatDistance(sum.crater.radius_km)} · 深 ${sum.crater.depth_m.toFixed(0)} m`} />
            )}
            <Note tone="info" text="热辐射需直视才致伤，山体与建筑遮蔽后不会造成烧伤；效应圈本身是理想化的同心圆，未按地形改形，但下方人口/设施暴露评估已按地形通视对被地形挡住的目标做了折算。" />
          </Card>

          {sum.fallout.length > 0 ? (
            <Card title="放射性沉降">
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", margin: "0 0 3px" }}>
                <span>起爆后经过</span>
                <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>
                  H+{falloutHours < 1 ? `${Math.round(falloutHours * 60)} 分钟` : `${falloutHours} 小时`}
                </span>
              </div>
              <input type="range" min={0.25} max={72} step={0.25} value={falloutHours}
                onChange={(e) => setFalloutHours(Number(e.target.value))}
                style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 8 }} />
              {sum.fallout.map((f) => (
                <Row key={f.dose_rate} label={`范围边界（H+1 时 ${f.dose_rate} rad/h）`}
                  value={`当前 ${falloutDoseRateAtHour(f.dose_rate, falloutHours).toFixed(falloutDoseRateAtHour(f.dose_rate, falloutHours) < 10 ? 1 : 0)} rad/h`} />
              ))}
              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
                羽流指向{bearingToCompass(meta.downwind_bearing)}，由爆心实测风速 {meta.weather.wind_speed_kmh.toFixed(0)} km/h 拉伸。
                强度只取决于裂变当量（{formatYield(meta.yield_kt * meta.fission_fraction)}），聚变份额几乎不产生沉降。
                剂量率按 Way-Wigner 经验衰减规律（t 的 -1.2 次方）随时间下降，但每个环所覆盖的地理范围本身
                是按 H+1 时刻的强度反解出来的，不随本进度条重新变形——这是模型的简化。
              </div>
            </Card>
          ) : (
            <Card title="放射性沉降">
              <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.7 }}>
                空中起爆火球不触地，裂变产物随高空气流扩散为全球本底，不形成显著局地沉降热点。
                切换到「接触地爆」可推演下风向沉降羽流。
              </div>
            </Card>
          )}

          {sum.casualties.zones.some((z) => z.population > 0) && (
            <Card title="分环人口暴露">
              {sum.casualties.zones.filter((z) => z.population > 0).map((z) => (
                <Row key={z.psi} label={`≥${z.psi} psi 带`}
                  value={`${formatPeople(z.population)} 人 · 死 ${formatPeople(z.fatalities)}`} />
              ))}
              <Note text="人口按 OSM 聚落点还原成均匀密度圆盘后与各环求交分摊；缺 population 标签的聚落按等级取典型量级估算，非实测。地形通视遮蔽的聚落已按折算后的暴露人口计入，见下方聚落清单。" />
            </Card>
          )}

          {sum.places.length > 0 && (
            <Card title={`范围内聚落（${sum.places.length}）`}>
              {sum.places.slice(0, 25).map((p, i) => (
                <div key={`${p.name}-${i}`} style={{
                  display: "flex", justifyContent: "space-between", gap: 8,
                  fontSize: 11, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
                }}>
                  <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.name}
                    {p.terrain_shielded && <span style={{ color: DAMAGE_COLOR["轻度破坏"], marginLeft: 5, fontSize: 9 }}>地形遮蔽</span>}
                    {p.population_estimated && <span style={{ color: "var(--text-3)", marginLeft: 5, fontSize: 9 }}>估算</span>}
                  </span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)", flexShrink: 0 }}>
                    {formatPeople(p.population_exposed)}/{formatPeople(p.population)} 人
                  </span>
                </div>
              ))}
            </Card>
          )}

          {sum.facilities.length > 0 && (
            <Card title={`范围内关键设施（${sum.facility_count}）`}>
              {sum.facilities.slice(0, 25).map((f, i) => (
                <div key={`${f.name}-${i}`} style={{
                  display: "flex", justifyContent: "space-between", gap: 8,
                  fontSize: 11, padding: "3px 0", borderBottom: "1px solid var(--border-2)",
                }}>
                  <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ color: "var(--text-3)", marginRight: 5 }}>{f.category}</span>{f.name}
                    {f.terrain_shielded && <span style={{ color: "var(--text-3)", marginLeft: 5, fontSize: 9 }}>（地形遮蔽）</span>}
                  </span>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 6, flexShrink: 0 }}>
                    <span style={{ fontSize: 9.5, fontWeight: 700, color: DAMAGE_COLOR[f.damage_severity] ?? "var(--text-2)" }}>
                      {f.damage_severity}
                    </span>
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>
                      {formatDistance(f.distance_km)}
                    </span>
                  </span>
                </div>
              ))}
              {sum.facility_count > 25 && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 5 }}>
                  仅列出最近 25 项，共 {sum.facility_count} 项。
                </div>
              )}
              <Note text="毁伤等级按设施所在超压环换算；若沿途被地形挡住会降半档，绕射与二次效应未做精确力学建模，量级参考用。" />
            </Card>
          )}

          {(sum.infrastructure_outage.power.total_count > 0
            || sum.infrastructure_outage.water.total_count > 0
            || sum.infrastructure_outage.telecom.total_count > 0) && (
            <Card title="关键基础设施中断评估">
              {([["power", "电力"], ["water", "供水"], ["telecom", "通信"]] as const).map(([key, label]) => {
                const o = sum.infrastructure_outage[key];
                return (
                  <Row key={key} label={label}
                    value={o.total_count === 0 ? "范围内无数据" : `${o.status}（毁 ${o.destroyed_count}/${o.total_count}）`}
                    dim={o.total_count === 0} />
                );
              })}
              <Note text="取范围内该类设施中毁伤最严重的一处代表整体状态——关心的是最坏情况下这片区域会不会断，不是设施平均健康度；未建模电网/管网冗余路径与备用电源，量级参考用。" />
            </Card>
          )}

          {/* ── 图层显示开关 ── */}
          <div className="section-label" style={{ marginTop: 14 }}>图层显示</div>
          <div style={{ borderBottom: "1px solid var(--border-2)", marginBottom: 7, paddingBottom: 5 }}>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "5px 0" }}>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-1)" }}>范围文字</div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>关键圈常显，放大后补充次级阈值</div>
              </div>
              <div className="toggle-switch" style={{ flexShrink: 0 }}>
                <input type="checkbox" checked={showEffectLabels} onChange={(e) => setShowEffectLabels(e.target.checked)} />
                <span className="toggle-slider" />
              </div>
            </label>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "5px 0" }}>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-1)" }}>爆云高度</div>
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>按真实米制海拔竖立的抽象三维线框</div>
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
                }}>{EFFECT_LABEL[kind]}</button>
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
            基于公开出版的核武器<b>效应</b>标度律（Glasstone &amp; Dolan 1977、OTA 1979），
            用于后果评估与防灾研究的量级估算，不含任何武器设计信息。推演会结合爆心的
            实时/历史气象、地形高程与周边人口、关键设施分布综合给出结果。
          </span>
        </div>
      )}
    </div>
  );
}
