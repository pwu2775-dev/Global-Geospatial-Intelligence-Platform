/**
 * 宏观「医疗 / 科技」域子页：指标卡网格（复用既有 snapshot 管线，报告期/缺失口径
 * 与总览一致）+ 地图联动——任一指标可一键上色国家专题地图（复用 thematic 管线，
 * 年份取该指标自身最新报告期，避免硬编码年份落在缺测年），并提供对应事件图层的
 * 一键开关（医疗：WHO 暴发通报/ReliefWeb；科技：OONI/断网/C2）。
 *
 * 诚实口径：缺失显示「缺失」、源失败显示「源不可用」；方向性指标（自付占比、
 * 儿童死亡率）在卡片口径文案中标注"越低越好"，专题地图的渐变仍是低→高，读数时注意。
 */

import { useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import { MACRO_DOMAIN_SECTION_TEXT } from "../../i18n/catalogs/macroDomainSectionUi";
import { localizeMacroSnapshot } from "../../i18n/catalogs/p7Macro";
import { macroUnit } from "../../i18n/catalogs/macroIndicators";
import { P6B_POWER_MACRO_TEXT } from "../../i18n/catalogs/p6bPowerMacro";
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Biohazard, CircleDot, Cpu, MapPinned, Palette, RadioTower, WifiOff, X } from "lucide-react";
import MacroSparkline from "./MacroSparkline";
import type { MacroIndicator, MacroSnapshot } from "../../api/macro";
import { fetchMacroSeries } from "../../api/macro";
import { formatMetric } from "./macroUi";
import { useMacroStore } from "../../store/macroStore";
import { useMapStore } from "../../store/mapStore";
import { useThematicStore, type ThematicDomain } from "../../store/thematicStore";

export type DomainKey = "health" | "tech" | "education";
const DOMAIN: Record<DomainKey, ThematicDomain> = { health: "health", tech: "tech", education: "education" };
const DOMAIN_TITLE = { health: "domainHealthTitle", tech: "domainTechTitle", education: "domainEducationTitle" } as const;
const DOMAIN_NOTE = {
  health: "domainHealthNote",
  tech: "domainTechNote",
  education: "domainEducationNote",
} as const;

const EVENT_LAYERS: Record<DomainKey, { id: string; name: string; Icon: typeof Activity }[]> = {
  health: [
    { id: "osint-outbreaks", name: "eventWhoOutbreaks", Icon: Biohazard },
    { id: "osint-humanitarian", name: "eventReliefWeb", Icon: Activity },
  ],
  tech: [
    { id: "osint-ooni", name: "eventOoni", Icon: RadioTower },
    { id: "osint-outages", name: "eventIoda", Icon: WifiOff },
    { id: "osint-cyber", name: "eventBotnetC2", Icon: Cpu },
  ],
  education: [],  // 教育无对等事件层；地图联动走专题地图
};

function yearOf(period: string | null | undefined, fallback: number): number {
  const m = /^(\d{4})/.exec(period ?? "");
  const y = m ? Number(m[1]) : NaN;
  return Number.isFinite(y) && y >= 1990 && y <= new Date().getUTCFullYear() ? y : fallback;
}

export default function MacroDomainSection({ domain, snapshot, indicators, error, onTrend }: {
  domain: DomainKey;
  snapshot: MacroSnapshot | null;
  indicators: MacroIndicator[];
  error: boolean;
  /** 打开该指标的趋势页（工作台本地 trendIndicator state 由调用方持有）。 */
  onTrend: (indicatorId: string) => void;
}) {
  const tx = usePanelCatalog(MACRO_DOMAIN_SECTION_TEXT, "macroDomainSectionUi");
  const tp = useCatalog(P6B_POWER_MACRO_TEXT, "p6bPowerMacro");
  const lang = useLanguage();
  const viewSnapshot = useMemo(() => snapshot ? localizeMacroSnapshot(snapshot, lang) : null, [snapshot, lang]);
  const country = useMacroStore((s) => s.country);
  const setTrendIndicator = onTrend;
  const thematic = useThematicStore((s) => s[DOMAIN[domain]]);
  const thematicActive = useThematicStore((s) => s.active);
  const thematicMode = useThematicStore((s) => s.mode);
  const overlayActive = useMapStore((s) => s.activeLayerIds);

  const domainIndicators = useMemo(
    () => indicators.filter((i) => (i as { domain?: string }).domain === domain),
    [indicators, domain],
  );
  // 卡片迷你趋势：/macro/series 年度序列（WDI，后端 6h 缓存；跨页共享缓存）
  const [seriesMap, setSeriesMap] = useState<Record<string, (number | null)[]>>({});
  const seriesSeq = useRef(0);
  const endYear = new Date().getUTCFullYear();
  useEffect(() => {
    if (!domainIndicators.length) return;
    const seq = ++seriesSeq.current;
    const c = new AbortController();
    Promise.all(domainIndicators.map((i) =>
      fetchMacroSeries(country, i.id, 2010, endYear, c.signal)
        .then((r) => [i.id, r.values] as const)
        .catch(() => [i.id, null] as const))).then((rows) => {
      if (seq !== seriesSeq.current || c.signal.aborted) return;
      setSeriesMap(Object.fromEntries(rows.filter(([, v]) => v != null) as [string, (number | null)[]][]));
    });
    return () => c.abort();
  }, [country, domain, domainIndicators]);

  const paintMap = (indicator: string, period: string | null) => {
    const st = useThematicStore.getState();
    st.select(DOMAIN[domain], {
      indicator,
      year: String(yearOf(period, domain === "health" ? 2022 : 2023)),
    });
    st.select(DOMAIN[domain], { year: String(yearOf(period, domain === "health" ? 2022 : 2023)) });
    useThematicStore.setState({ active: DOMAIN[domain] });
  };

  const currentMetric = viewSnapshot?.metrics[thematic.indicator];
  const currentIndicator = domainIndicators.find((i) => i.id === thematic.indicator);

  return (
    <>
      <div className="context"><div><h2>{tp(DOMAIN_TITLE[domain])} · {country === "WLD" ? tx("global") : tx("selectedRegion")}</h2>
        <p>{tp(DOMAIN_NOTE[domain])}</p></div></div>

      {!domainIndicators.length && (
        <div className="macro-message" role="alert">
          {error ? tx("indexUnavailable") : tx("indexLoading")}
        </div>
      )}

      {domainIndicators.length > 0 && <div className="metrics" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
        {domainIndicators.map((i) => {
          const m = viewSnapshot?.metrics[i.id];
          const painted = thematicActive === DOMAIN[domain] && thematic.indicator === i.id;
          return (
            <article className={`metric ${painted ? "selected-metric" : ""}`} key={i.id}
              role="button" tabIndex={0} title={`${i.description} ${m?.note ?? ""}`}
              onClick={() => setTrendIndicator(i.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setTrendIndicator(i.id); } }}>
              <div className="metric-label">{i.label}</div>
              <div className="metric-value">{formatMetric(m?.value, i.unit)}<small>{["%", "‰"].includes(m?.unit ?? i.unit) ? "" : macroUnit(m?.unit ?? i.unit, lang)}</small></div>
              <div className="metric-bottom"><span>{m ? `${m.period ?? tp("metricNoPeriod")} · ${m.source}` : error ? tx("requestFailed") : tx("loading")}</span>
                <span className={m?.status === "failed" ? "change warn" : "change"}>
                  {m?.status === "failed" ? tx("sourceUnavailable") : m?.status === "missing" ? tx("missing") : tp("annualStatistics")}
                </span></div>
              {(() => {
                const sv = seriesMap[i.id];
                // 迷你趋势：完整年度序列（2010→今），与实时页同视觉（缺失断线）；
                // 数据未到/序列全空时不占位，避免整卡跳动
                if (!sv || !sv.some((v) => v != null)) return null;
                return <div style={{ margin: "4px 0 2px" }}><MacroSparkline values={sv} color="var(--accent-hi)" /></div>;
              })()}
              <button className="btn" style={{ marginTop: 6, width: "100%" }}
                title={tx("colorBy", { v1: String(i.label) })}
                onClick={(e) => { e.stopPropagation(); paintMap(i.id, m?.period ?? null); }}>
                <Palette size="1em" />{painted ? tx("alreadyColored") : tp("colorMapButton")}
              </button>
            </article>
          );
        })}
      </div>}

      {/* 地图联动：专题地图状态 + 事件图层开关 */}
      <section className="panel" aria-label={tp("mapLinkage")}>
        <div className="panel-head"><div className="panel-title"><MapPinned size="1.2em" />{tp("mapLinkage")}</div>
          <span className="hint">{tp("thematicEventLayers")}</span></div>
        <div className="panel-footer" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {thematicActive === DOMAIN[domain] ? (
            <>
              <span style={{ fontSize: 11 }}>
                {tx("message")}{currentIndicator?.label ?? thematic.indicator} · {thematic.year}
                {currentMetric?.period ? tp("indicatorPeriodNote", { period: currentMetric.period }) : ""}
              </span>
              <button className="btn" onClick={() => useThematicStore.setState({
                mode: thematicMode === "fill" ? "circles" : "fill",
              })}><CircleDot size="1em" />{thematicMode === "fill" ? tp("switchToCircles") : tx("messageFillColor")}</button>
              <button className="btn" onClick={() => useThematicStore.setState({ active: null })}>
                <X size="1em" />{tx("messageClearColoring")}</button>
            </>
          ) : <span style={{ fontSize: 11, color: "var(--muted)" }}>{tx("messageClickOnTheColorMapButton")}</span>}
        </div>
        <div className="panel-footer" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {EVENT_LAYERS[domain].length === 0 ? null : <span style={{ fontSize: 11, color: "var(--muted)" }}>{tp("eventLayersHeading")}</span>}
          {EVENT_LAYERS[domain].map(({ id, name, Icon }) => {
            const on = overlayActive.has(id);
            return (
              <button key={id} className={`btn ${on ? "active" : ""}`} title={on ? tx("messageClickToCloseThisLayer") : tx("messageClickToOpenThisLayer")}
                onClick={() => useMapStore.getState().toggleLayer(id)}>
                <Icon size="1em" />{tp(name)}{on ? tp("layerOnSuffix") : ""}
              </button>
            );
          })}
          {EVENT_LAYERS[domain].length > 0 && <span style={{ fontSize: 10, color: "var(--muted)" }}>
            {domain === "health"
              ? tp("healthEventNote")
              : tp("techEventNote")}
          </span>}
        </div>
      </section>
    </>
  );
}
