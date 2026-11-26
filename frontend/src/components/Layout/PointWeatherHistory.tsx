/**
 * 点位历史气象参考图：最高温/最低温/降水/湿度/风速 5 个标签页，各自渲染一份
 * `YearOverlayChart`（直接复用 Climate 模块的年份叠加图组件，逐年同日对比 + 基线带 +
 * 悬停读数 + 图例可隐藏/高亮，不改动该组件本身）。数据来自后端
 * `GET /weather/point-history`（契约见 docs/point-weather-history-design.md）。
 *
 * `YearOverlayChart` 的配色令牌 `--ut-*` 只在 `.cl-root` 作用域内定义（见
 * Climate/charts/common.tsx 的 `CLIMATE_THEME_CSS`，ClimatePanel 就是这样包裹它的），
 * 所以这里只在渲染该图表的这一小段内加上 `.cl-root` 包裹，让复用的图表能正确取色；
 * 本组件自己的其余 UI（标签页、"添加更早年份"表单）一律使用本文件其它 section 已在用的
 * `var(--text-*)`/`var(--border-*)`/`var(--bg-*)` 等全局令牌，不额外发明新的作用域 token。
 */

import { useEffect, useState } from "react";
import { useCatalog, textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import YearOverlayChart from "../Climate/charts/YearOverlayChart";
import { CLIMATE_THEME_CSS } from "../Climate/charts/common";
import FloatingPanel, { makePanelGeom, PanelSampleMeta, localTimeLabel } from "./FloatingPanel";
import { fetchPointWeatherHistory, type WeatherHistoryResponse } from "../../api/weatherHistory";
import type { YearSeries } from "../../utils/globalClimate/analysis";

type MetricKey = "temp_max" | "temp_min" | "precipitation" | "humidity" | "wind";

const TABS: { key: MetricKey; label: string; digits: number }[] = [
  { key: "temp_max", label: "historyTabTempMax", digits: 1 },
  { key: "temp_min", label: "historyTabTempMin", digits: 1 },
  { key: "precipitation", label: "historyTabPrecip", digits: 1 },
  { key: "humidity", label: "historyTabHumidity", digits: 0 },
  { key: "wind", label: "historyTabWind", digits: 0 },
];

const MAX_EXTRA_YEARS = 4;

/** 同一年份不重复，后取（extra）覆盖前面（base）。 */
function mergeYears(base: YearSeries[], extra: YearSeries[]): YearSeries[] {
  const byYear = new Map<number, YearSeries>();
  for (const y of base) byYear.set(y.year, y);
  for (const y of extra) byYear.set(y.year, y);
  return Array.from(byYear.values()).sort((a, b) => a.year - b.year);
}

/** 后端 detail 优先；取不到就退回 axios 的错误信息。 */
function detailOf(err: any): string {
  return err?.response?.data?.detail || err?.message
    || textOf(currentLanguage(), P6A_LAYOUT.commonUnknownError, "p6aLayout", "commonUnknownError");
}

// 浮窗默认尺寸：比侧栏宽得多，好把逐年叠加图和图例都摊开看；geom 是模块级可变对象，
// 关闭再打开沿用上次拖动/缩放的位置和大小（同 DetailPanel.tsx 里 48 小时气象图浮窗的写法）。
const historyGeom = makePanelGeom(900, 620);

export default function PointWeatherHistory({ lat, lon, placeName }: { lat: number; lon: number; placeName?: string | null }) {
  const t = useCatalog(P6A_LAYOUT, "p6aLayout");
  const [data, setData] = useState<WeatherHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<MetricKey>("temp_max");
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [yearInput, setYearInput] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const [floatOpen, setFloatOpen] = useState(false);

  // lat/lon 变化时取消上一个请求（写法参照 WeatherView：AbortController 标记 + stillCurrent 门控）。
  useEffect(() => {
    setData(null); setError(null); setLoading(true);
    setExtraYears([]); setYearInput(""); setAddMsg(null);
    const controller = new AbortController();
    const stillCurrent = () => !controller.signal.aborted;
    fetchPointWeatherHistory(lat, lon)
      .then((resp) => { if (stillCurrent()) { setData(resp); setLoading(false); } })
      .catch((err) => { if (stillCurrent()) { setError(detailOf(err)); setLoading(false); } });
    return () => controller.abort();
  }, [lat, lon]);

  const addYear = () => {
    setAddMsg(null);
    const yr = Number(yearInput);
    if (!yearInput.trim() || !Number.isFinite(yr) || !Number.isInteger(yr)) {
      setAddMsg(t("historyInvalidYear"));
      return;
    }
    if (extraYears.includes(yr)) {
      setAddMsg(t("historyYearExists"));
      return;
    }
    const nextExtra = [...extraYears, yr];
    if (nextExtra.length > MAX_EXTRA_YEARS) {
      setAddMsg(t("historyMaxExtraYears", { n: MAX_EXTRA_YEARS }));
      return;
    }
    setAddBusy(true);
    fetchPointWeatherHistory(lat, lon, nextExtra)
      .then((resp) => {
        setData((prev) => (!prev ? resp : {
          ...resp,
          metrics: {
            temp_max: { ...resp.metrics.temp_max, years: mergeYears(prev.metrics.temp_max.years, resp.metrics.temp_max.years) },
            temp_min: { ...resp.metrics.temp_min, years: mergeYears(prev.metrics.temp_min.years, resp.metrics.temp_min.years) },
            precipitation: { ...resp.metrics.precipitation, years: mergeYears(prev.metrics.precipitation.years, resp.metrics.precipitation.years) },
            humidity: { ...resp.metrics.humidity, years: mergeYears(prev.metrics.humidity.years, resp.metrics.humidity.years) },
            wind: { ...resp.metrics.wind, years: mergeYears(prev.metrics.wind.years, resp.metrics.wind.years) },
          },
        }));
        setExtraYears(nextExtra);
        setYearInput("");
      })
      .catch((err) => setAddMsg(t("historyAddFailed", { detail: detailOf(err) })))
      .finally(() => setAddBusy(false));
  };

  if (loading) {
    return <div style={{ color: "var(--text-muted)", fontSize: 11 }}>{t("historyLoading")}</div>;
  }
  if (error || !data) {
    return (
      <div role="alert" style={{ color: "var(--red)", fontSize: 11 }}>
        {t("historyUnavailable", { detail: error ?? t("commonNoData") })}
      </div>
    );
  }

  const metric = data.metrics[tab];
  const cfg = TABS.find((t) => t.key === tab)!;

  // 标签页 + 图表 + "添加更早年份"表单：内联展示和浮窗里展示的是同一份内容，
  // 抽成函数避免两处 JSX 分叉走样。inModal=true 时整块是纵向弹性布局，图表区 flex:1
  // 占满浮窗拖大后多出来的高度并透传给 YearOverlayChart 的 fill——不这样做的话，
  // 浮窗往下拉大只会撑高外层容器，图表本身还是固定尺寸，下面空出一大块。
  // 内联侧栏（inModal=false）保持原来"高度由内容撑开"的样子，不需要也不应该拉伸。
  const renderBody = (inModal: boolean) => (
    <div style={inModal ? { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } : undefined}>
      <div role="tablist" aria-label={t("historyTabsAria")} style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6, flexShrink: 0 }}>
        {TABS.map((tabCfg) => (
          <button key={tabCfg.key} type="button" role="tab" aria-selected={tab === tabCfg.key} onClick={() => setTab(tabCfg.key)}
            style={{
              padding: "2px 9px", fontSize: 11, cursor: "pointer", borderRadius: 2,
              border: "1px solid " + (tab === tabCfg.key ? "var(--text)" : "var(--border-2)"),
              background: tab === tabCfg.key ? "var(--bg-2)" : "transparent",
              color: tab === tabCfg.key ? "var(--text)" : "var(--text-dim)",
            }}>{t(tabCfg.label)}</button>
        ))}
      </div>

      <div className="cl-root" style={inModal ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } : undefined}>
        <style>{CLIMATE_THEME_CSS}</style>
        <YearOverlayChart
          key={tab}
          title={metric.name_zh}
          unit={metric.unit}
          years={metric.years}
          source={{ name: data.source_name, url: data.source_url, fetchedAt: data.generated_at }}
          note={data.note}
          digits={cfg.digits}
          baseFrom={data.baseline_from}
          baseTo={data.baseline_to}
          fill={inModal}
        />
      </div>

      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", flexShrink: 0 }}>
        <span style={{ fontSize: 10.5, color: "var(--text-dim)" }}>{t("historyAddYears")}</span>
        <input aria-label={t("historyAddYears")} type="number" value={yearInput} onChange={(e) => setYearInput(e.target.value)}
          style={{ width: 68, fontSize: 11, padding: "2px 5px", background: "var(--bg-2)", color: "var(--text)", border: "1px solid var(--border-2)" }} />
        <button type="button" onClick={addYear} disabled={addBusy}
          style={{ fontSize: 11, padding: "2px 8px", cursor: addBusy ? "default" : "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text)" }}>
          {addBusy ? t("historyRequesting") : t("historyAdd")}
        </button>
      </div>
      {addMsg && <div role="status" style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 4, flexShrink: 0 }}>{addMsg}</div>}
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 4 }}>
        <button type="button" aria-label={t("historyFloatAria")} title={t("commonFloatEnlarge")}
          onClick={() => setFloatOpen(true)} style={{
            fontSize: 9, color: "var(--accent-hi, var(--text-2))", background: "transparent",
            border: "1px solid var(--border-2)", borderRadius: 3, padding: "2px 6px", cursor: "pointer",
            display: "flex", alignItems: "center", gap: 3,
          }}>
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 2 H2 V6 M10 2 H14 V6 M6 14 H2 V10 M10 14 H14 V10" /></svg>
          {t("commonFloatView")}
        </button>
      </div>
      {renderBody(false)}
      {floatOpen && (
        <FloatingPanel title={t("historyPanelTitle")} ariaLabel={t("historyPanelAria")} geom={historyGeom} onClose={() => setFloatOpen(false)}
          meta={<PanelSampleMeta placeName={placeName ?? null} lat={lat} lon={lon} timeLabel={localTimeLabel(data.generated_at)} timeCaption={t("historyTimeCaption")} />}>
          {() => renderBody(true)}
        </FloatingPanel>
      )}
    </div>
  );
}
