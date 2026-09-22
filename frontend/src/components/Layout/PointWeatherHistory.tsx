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
import YearOverlayChart from "../Climate/charts/YearOverlayChart";
import { CLIMATE_THEME_CSS } from "../Climate/charts/common";
import { fetchPointWeatherHistory, type WeatherHistoryResponse } from "../../api/weatherHistory";
import type { YearSeries } from "../../utils/globalClimate/analysis";

type MetricKey = "temp_max" | "temp_min" | "precipitation" | "humidity" | "wind";

const TABS: { key: MetricKey; label: string; digits: number }[] = [
  { key: "temp_max", label: "最高温", digits: 1 },
  { key: "temp_min", label: "最低温", digits: 1 },
  { key: "precipitation", label: "降水", digits: 1 },
  { key: "humidity", label: "湿度", digits: 0 },
  { key: "wind", label: "风速", digits: 0 },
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
  return err?.response?.data?.detail || err?.message || "未知错误";
}

export default function PointWeatherHistory({ lat, lon }: { lat: number; lon: number }) {
  const [data, setData] = useState<WeatherHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<MetricKey>("temp_max");
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [yearInput, setYearInput] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addMsg, setAddMsg] = useState<string | null>(null);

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
      setAddMsg("请输入有效的年份");
      return;
    }
    if (extraYears.includes(yr)) {
      setAddMsg("该年份已加入对比");
      return;
    }
    const nextExtra = [...extraYears, yr];
    if (nextExtra.length > MAX_EXTRA_YEARS) {
      setAddMsg(`最多同时对比 ${MAX_EXTRA_YEARS} 个额外年份，请先移除一个`);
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
      .catch((err) => setAddMsg(`追加年份失败：${detailOf(err)}`))
      .finally(() => setAddBusy(false));
  };

  if (loading) {
    return <div style={{ color: "var(--text-muted)", fontSize: 11 }}>历史气象数据加载中…</div>;
  }
  if (error || !data) {
    return (
      <div role="alert" style={{ color: "var(--red)", fontSize: 11 }}>
        历史气象数据暂不可用：{error ?? "无数据"}
      </div>
    );
  }

  const metric = data.metrics[tab];
  const cfg = TABS.find((t) => t.key === tab)!;

  return (
    <div>
      <div role="tablist" aria-label="历史气象指标" style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            style={{
              padding: "2px 9px", fontSize: 11, cursor: "pointer", borderRadius: 2,
              border: "1px solid " + (tab === t.key ? "var(--text)" : "var(--border-2)"),
              background: tab === t.key ? "var(--bg-2)" : "transparent",
              color: tab === t.key ? "var(--text)" : "var(--text-dim)",
            }}>{t.label}</button>
        ))}
      </div>

      <div className="cl-root">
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
        />
      </div>

      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10.5, color: "var(--text-dim)" }}>添加更早年份</span>
        <input aria-label="添加更早年份" type="number" value={yearInput} onChange={(e) => setYearInput(e.target.value)}
          style={{ width: 68, fontSize: 11, padding: "2px 5px", background: "var(--bg-2)", color: "var(--text)", border: "1px solid var(--border-2)" }} />
        <button type="button" onClick={addYear} disabled={addBusy}
          style={{ fontSize: 11, padding: "2px 8px", cursor: addBusy ? "default" : "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text)" }}>
          {addBusy ? "请求中…" : "添加"}
        </button>
      </div>
      {addMsg && <div role="status" style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 4 }}>{addMsg}</div>}
    </div>
  );
}
