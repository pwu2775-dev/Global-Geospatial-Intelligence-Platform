/**
 * 分析面板——天文与光污染分析区块。
 * 以「当前视野中心」为分析对象：光污染等级（Black Marble 点位估算）+ 今晚
 * 晨昏蒙影暗窗时长 + 月相/月照（本地历算）→ 综合观星指数；另叠加 MET Norway
 * Sunrise 3.0 的官方日月事件（月出月落、方位角、中天高度、JPL 星历月相角），
 * 这些是本地近似历算无法提供的。视野移动（moveend 节流防抖）后自动重算。
 */

import { fill, textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { ASTRO_SECTION_TEXT } from "../../i18n/catalogs/astroSectionUi";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MoonStar } from "lucide-react";
import apiClient from "../../api/client";
import {
  fetchAstronomy, localDateAndOffset,
  type AstronomyResponse, type CelestialEvent,
} from "../../api/astronomy";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import {
  moonIlluminationSeries, moonPhase, nextMoonPhases, twilightTimes,
  type TwilightInfo,
} from "../../utils/astronomy";

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "7px 6px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
    </div>
  );
}

function AstroRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", gap: 8 }}>
      <span style={{ color: "var(--text-3)", flexShrink: 0 }}>{label}</span>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)", textAlign: "right" }}>{value}</span>
    </div>
  );
}

/** MET 按请求的 UTC 偏移返回 ISO 时间，直接取墙上时钟 HH:mm 即为本地时间。 */
function evtTime(e: CelestialEvent | null | undefined): string | null {
  return e?.time ? e.time.slice(11, 16) : null;
}
function deg(v: number | null | undefined): string | null {
  return v == null ? null : `${Math.round(v)}°`;
}

const BORTLE_STARGAZING: [number, string][] = [
  [3, "as.bortle3"], [5, "as.bortle5"], [7, "as.bortle7"], [9, "as.bortle9"],
];
const at = (id: string, values?: Record<string, string | number>) => {
  const raw = textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);
  return values ? fill(raw, values) : raw;
};
function stargazingText(bortle: number): string {
  for (const [cap, id] of BORTLE_STARGAZING) if (bortle <= cap) return at(id);
  return at(BORTLE_STARGAZING[BORTLE_STARGAZING.length - 1][1]);
}

export default function AstroSection() {
  const tx = usePanelCatalog(ASTRO_SECTION_TEXT, "astroSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const longitude = useMapStore((s) => s.longitude);
  const latitude = useMapStore((s) => s.latitude);
  const flyTo = useMapStore((s) => s.flyTo);

  const [lp, setLp] = useState<{ available: boolean; luminance?: number; "class"?: string; bortle?: string; note?: string } | null>(null);
  const [tw, setTw] = useState<TwilightInfo | null>(null);
  const [moon, setMoon] = useState(() => moonPhase(new Date()));
  const [series] = useState(() => moonIlluminationSeries(new Date(), 30));
  const [phases, setPhases] = useState(() => nextMoonPhases(new Date(), 4));
  const [center, setCenter] = useState<{ lat: number; lon: number } | null>(null);
  const [astro, setAstro] = useState<AstronomyResponse | null>(null);

  // 视野中心变化（含首次）→ 防抖 800ms 重算
  useEffect(() => {
    const t = setTimeout(() => setCenter({ lat: latitude, lon: longitude }), 800);
    return () => clearTimeout(t);
  }, [latitude, longitude]);

  const loadLp = useCallback(async (lat: number, lon: number) => {
    try {
      const r = await apiClient.get("/weather/light-pollution", { params: { lat, lon } });
      setLp(r.data);
    } catch {
      setLp({ available: false, note: at("as.lpUnavailable") });
    }
  }, []);

  useEffect(() => {
    if (!center) return;
    setTw(twilightTimes(new Date(), center.lat, center.lon));
    setMoon(moonPhase(new Date()));
    setPhases(nextMoonPhases(new Date(), 4));
    loadLp(center.lat, center.lon);
  }, [center, loadLp]);

  // 官方日月事件：免密钥，但按坐标+日期缓存 3 小时；失败静默隐藏，本地历算照常可用
  useEffect(() => {
    if (!center) return;
    const controller = new AbortController();
    const { date, offset } = localDateAndOffset();
    setAstro(null);
    fetchAstronomy(center.lat, center.lon, date, offset, controller.signal)
      .then((v) => { if (!controller.signal.aborted && v.status !== "error") setAstro(v); })
      .catch(() => { /* 整块隐藏 */ });
    return () => controller.abort();
  }, [center]);

  usePolling(() => {
    if (!center) return;
    setTw(twilightTimes(new Date(), center.lat, center.lon));
    setMoon(moonPhase(new Date()));
    loadLp(center.lat, center.lon);
  }, 120000, { enabled: !!center, immediate: false });

  // 综合观星指数：光污染 Bortle（1-9）与月照（0-100）加权
  const bortleNum = useMemo(() => {
    const m = lp?.bortle?.match(/B(\d)/);
    return m ? Number(m[1]) : null;
  }, [lp]);
  const score = useMemo(() => {
    if (bortleNum == null || !tw) return null;
    const lpScore = Math.max(1, 6 - bortleNum);              // B1→5 分 ... B9→-3 → clamp
    const moonScore = 5 - Math.abs(moon.illumination - 50) / 50 * 4;  // 新月/满月两极：新月 5 分
    return Math.max(1, Math.min(5, Math.round((lpScore + moonScore) / 2)));
  }, [bortleNum, moon, tw]);

  // 今晚天文暗窗时长（天文晨昏存在时：astroDusk → 次日 astroDawn）
  const darkWindow = useMemo(() => {
    if (!tw || !tw.astroDusk || !tw.astroDawn) return null;
    const toMin = (s: string | null) => {
      if (!s) return null;
      const [h, m] = s.split(":").map(Number);
      return h * 60 + m;
    };
    const dusk = toMin(tw.astroDusk);
    const dawn = toMin(tw.astroDawn);
    if (dusk == null || dawn == null) return null;
    const minutes = dawn < dusk ? dawn + 1440 - dusk : dawn - dusk;
    return { dusk: tw.astroDusk, dawn: tw.astroDawn, hours: Math.round(minutes / 60 * 10) / 10 };
  }, [tw]);

  const moonRiseSet = astro?.moon
    ? [evtTime(astro.moon.moonrise), evtTime(astro.moon.moonset)].filter(Boolean).join(" / ") || null
    : null;

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><MoonStar size={12} strokeWidth={1.8} />{tx("astronomyAndLightPollutionAnalysis")}</div>
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.55, marginTop: 4, marginBottom: 6 }}>
        {tx("analysisTarget")}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", background: "var(--bg-2)", marginBottom: 8 }}>
        <Kpi value={moon.phase} label={tx("moonPhase", { v1: String(moon.illumination) })} />
        <Kpi value={lp?.available ? `${lp.luminance}` : "—"} label={tx("lightPollutionBrightness", { v1: String(lp?.available ? "" : at("as.unavailableSuffix")) })} />
        <Kpi value={score != null ? `${score} / 5` : "—"} label={tx("starGazingIndex")} />
      </div>

      <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
        {lp && !lp.available ? <Hint text={lp.note || at("as.lpUnavailableHint")} /> : null}
        {lp?.available && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
              <span style={{ color: "var(--text-3)" }}>{tx("lightPollutionLevel")}</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{lp["class"]}（{lp.bortle}）</span>
            </div>
            <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.5 }}>
              {tx("blackMarble2016")}
            </div>
          </>
        )}

        {tw && (
          <div style={{ marginTop: lp?.available ? 8 : 0, paddingTop: lp?.available ? 7 : 0, borderTop: "1px solid var(--border-2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
              <span style={{ color: "var(--text-3)" }}>{tx("astronomicalTwilight")}</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
                {darkWindow ? `${darkWindow.hours} h` : tx("none")}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0" }}>
              <span style={{ color: "var(--text-3)" }}>{tx("astronomicalTwilightStartEnd")}</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>
                {tw.noAstronomicalDark ? tx("noAstronomicalTwilight") : `${tw.astroDawn} / ${tw.astroDusk}`}
              </span>
            </div>
          </div>
        )}
      </div>

      {astro?.moon && (
        <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--text-3)", marginBottom: 5 }}>
            <span>{tx("officialLunarSolarEvent")}</span>
            <span style={{ fontFamily: "var(--font-mono)" }}>{astro.date}</span>
          </div>
          <AstroRow label={tx("moonriseMoonset")} value={moonRiseSet} />
          <AstroRow
            label={tx("moonriseMoonsetAzimuth")}
            value={[deg(astro.moon.moonrise?.azimuth), deg(astro.moon.moonset?.azimuth)].filter(Boolean).join(" / ") || null}
          />
          <AstroRow
            label={tx("officialLunarPhase")}
            value={astro.moon.phase_deg != null
              ? `${astro.moon.phase_name || "—"} · ${Math.round(astro.moon.phase_deg)}°`
              : null}
          />
          <AstroRow
            label={tx("moonTransit")}
            value={astro.moon.high_moon
              ? `${evtTime(astro.moon.high_moon)}${astro.moon.high_moon.elevation != null ? `${at("as.elevation")}${Math.round(astro.moon.high_moon.elevation)}°` : ""}${astro.moon.high_moon.visible === false ? at("as.invisible") : ""}`
              : null}
          />
          <AstroRow
            label={tx("sunTransit")}
            value={astro.sun?.solarnoon
              ? `${evtTime(astro.sun.solarnoon)}${astro.sun.solarnoon.elevation != null ? `${at("as.elevation")}${Math.round(astro.sun.solarnoon.elevation)}°` : ""}${astro.sun.solarnoon.visible === false ? at("as.invisible") : ""}`
              : null}
          />
          <AstroRow
            label={tx("sunriseSunsetAzimuth")}
            value={[deg(astro.sun?.sunrise?.azimuth), deg(astro.sun?.sunset?.azimuth)].filter(Boolean).join(" / ") || null}
          />
          {!moonRiseSet && <Hint text={ta("as.noMoonHint")} />}
          <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.5, marginTop: 5, borderTop: "1px solid var(--border-2)", paddingTop: 5 }}>
            {astro.attribution}{tx("timeFormat") + " "} {astro.offset} {" " + tx("displayApproximation")}
            {astro.status === "partial" ? `；${astro.note}` : ""}
          </div>
        </div>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>{tx("future30DaysMoonIlluminationCurve")}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 1, height: 34, border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "2px" }}>
        {series.map((p, i) => (
          <div
            key={i}
            title={tx("moonIlluminationPercentage", { v1: String(p.date.toLocaleDateString("zh-CN")), v2: String(p.illumination) })}
            style={{ flex: 1, height: `${Math.max(3, p.illumination)}%`, background: p.illumination <= 25 ? "var(--accent)" : "var(--text-faint)", opacity: 0.8 }}
          />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: "var(--text-faint)", marginTop: 2 }}>
        <span>{tx("today")}</span><span>+{series.length - 1} {" " + tx("messageDays")}</span>
      </div>
      {series[0].illumination <= 25 && <Hint text={ta("as.newMoonHint")} />}

      <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>{tx("futureMajorPhases")}</div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {phases.map((p) => (
          <button
            key={p.phase}
            onClick={() => flyTo(latitude, longitude)}
            style={{
              padding: "3px 7px", fontSize: 9, cursor: "default",
              border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)",
            }}
          >
            {p.phase} · {p.date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border)" }}>
        {tx("lunarPhaseTwilight")}
        {bortleNum != null && <div style={{ marginTop: 4 }}>{stargazingText(bortleNum)}</div>}
      </div>
    </div>
  );
}
