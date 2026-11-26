/**
 * 场地分析浮窗：复用区域导出的选区，向既有高程服务（Open-Meteo elevation / SRTM）取
 * 规则网格，产出坡度、坡向与挖填方概览，并可把网格导出为 CSV。浮窗可拖动缩放。
 *
 * 多语言：标题、模式页签、按钮、提示、空态/错误、图表标签、CSV 表头与说明段落全部走
 * SITE_ANALYSIS_TEXT 三语目录；取词发生在渲染期（useCatalog / useI18n），模块顶层零翻译调用。
 *  - 模式与坡向方位按上游 id 建 id→译名映射（SITE_MODE_KEY / SITE_DIRECTION_IDS），
 *    坡度分级区间本身是数值，不翻译；
 *  - 数值与时间一律走 Intl（formatNumber / formatDecimal / formatDateTime），
 *    单位符号保留 m / m² / m³ / ° / %；
 *  - utils/siteAnalysis 抛出的中文校验消息经 SITE_ERROR_KEY 映射到目录键，未收录的原样显示；
 *  - 上游原始内容（高程来源串、采样时间原值）保留为数据，不进目录。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import apiClient from '../../api/client';
import FloatingPanel, { makePanelGeom } from '../Layout/FloatingPanel';
import { useSiteAnalysisStore, type SiteMode, type SiteSample } from '../../store/siteAnalysisStore';
import { useRegionExportStore } from '../../store/regionExportStore';
import { useMapStore } from '../../store/mapStore';
import { useMosaicStore } from '../../store/mosaicStore';
import { usePlotUiStore } from '../../store/plotUiStore';
import { analyzeSite, type SiteBBox } from '../../utils/siteAnalysis';
import { MacroCompareChart } from '../Macro/MacroCharts';
import { CLIMATE_THEME_CSS } from '../Climate/charts/common';
import { exportMacro } from '../Macro/macroUi';
import { useCatalog } from '../../i18n/catalog';
import { formatDateTime, formatDecimal, formatNumber, useI18n } from '../../i18n';
import {
  SITE_ANALYSIS_TEXT, SITE_CSV_HEADER_IDS, SITE_CSV_HEADER_TEXT, SITE_DIRECTION_IDS,
  SITE_DIRECTION_TEXT, SITE_ERROR_KEY, SITE_MODE_KEY, SITE_MODE_TEXT,
} from '../../i18n/catalogs/siteAnalysisUi';
import '../Economy/forex.css';
const geom = makePanelGeom(560, 710, 75);
const MODE_ORDER: SiteMode[] = ['slope', 'aspect', 'earthwork'];
const slopeLimits = [0, 5, 15, 25, 35, 45, 90];
const ELEVATION_SOURCE = 'Open-Meteo elevation / SRTM';
export default function SiteAnalysisPanel() {
  const state = useSiteAnalysisStore(), region = useRegionExportStore();
  const [resolution, setResolution] = useState(25), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [baselineInput, setBaselineInput] = useState(String(state.baseline));
  const request = useRef<AbortController | null>(null);
  // 文案与数字格式都在渲染期取：语言切换后本组件重渲染即换词。
  const t = useCatalog(SITE_ANALYSIS_TEXT, 'siteAnalysis');
  const txMode = useCatalog(SITE_MODE_TEXT, 'siteAnalysis');
  const txDir = useCatalog(SITE_DIRECTION_TEXT, 'siteAnalysis');
  const txCsv = useCatalog(SITE_CSV_HEADER_TEXT, 'siteAnalysis');
  const { language } = useI18n();
  /** 面积、体积、步长等读数：两位小数，随语言分组。 */
  const measure = (v: number) => formatDecimal(v, language, 2, true);
  /** 设计高程读数：一位小数，随语言。 */
  const elevation = (v: number) => formatDecimal(v, language, 1);
  /** 格子计数：整数，随语言分组。 */
  const count = (v: number) => formatNumber(v, language);
  /** 经纬度：五位小数，不做分组，避免读数粘连。 */
  const coord = (v: number) => formatDecimal(v, language, 5);
  /** 采样时间：能解析就按当前语言格式化，否则原样显示上游值。 */
  const stamp = (raw: string | null | undefined) => {
    if (!raw) return '—';
    const parsed = new Date(raw);
    return Number.isFinite(parsed.getTime()) ? formatDateTime(parsed, language) : raw;
  };
  /** 错误：本地消息存目录键，上游消息先映射，映射不到按原文当数据显示。 */
  const errorText = (raw: string) => (Object.prototype.hasOwnProperty.call(SITE_ANALYSIS_TEXT, raw) ? t(raw) : raw);
  const errorKeyOf = (e: unknown) => {
    const message = e instanceof Error ? e.message : '';
    return SITE_ERROR_KEY[message] ?? message;
  };
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (!state.open) { request.current?.abort(); setBusy(false); } }, [state.open]);
  useEffect(() => {
    if (!state.sample) return;
    try { useSiteAnalysisStore.setState({ result: analyzeSite(state.sample.rows, state.sample.bbox, state.baseline, state.sample.polygon) }); }
    catch { useSiteAnalysisStore.setState({ result: null }); setError('errorGridInvalid'); }
  }, [state.sample, state.baseline]);
  const pick = (mode: 'rect' | 'polygon') => {
    request.current?.abort(); setBusy(false); setError('');
    useSiteAnalysisStore.setState({ sample: null, result: null });
    useMapStore.getState().setMeasureMode('off'); useMapStore.getState().setQueryMode('off');
    useMosaicStore.getState().setDrawMode('off'); usePlotUiStore.getState().setTool('off');
    region.setDrawMode(mode, 'site');
  };
  async function sample() {
    if (!region.bbox) return;
    const { west, south, east, north } = region.bbox;
    const bbox: SiteBBox = [west, south, east, north];
    try { analyzeSite([[0, 0], [0, 0]], bbox, 0); } catch (e) { setError(errorKeyOf(e)); return; }
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); useSiteAnalysisStore.setState({ sample: null, result: null });
    const polygon = region.polygon?.map(p => [p[0], p[1]] as [number, number]) ?? null;
    try {
      const response = await apiClient.get('/osint/elevation-grid', { signal: controller.signal, timeout: 180000, params: { bbox: bbox.join(','), cols: resolution, rows: resolution } });
      const data = response.data;
      if (!Array.isArray(data.rows) || data.rows.length !== resolution || data.rows.some((r: unknown[]) => !Array.isArray(r) || r.length !== resolution) || !Array.isArray(data.bbox) || data.bbox.some((v: number, i: number) => v !== bbox[i])) throw Error('elevation-grid: incomplete payload');
      const loaded: SiteSample = { rows: data.rows, bbox, polygon, sampledAt: new Date().toISOString() };
      if (!controller.signal.aborted) useSiteAnalysisStore.setState({ sample: loaded });
    } catch { if (!controller.signal.aborted) setError('errorUpstream'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  // A changed shared export selection must not masquerade as the currently sampled site.
  useEffect(() => { request.current?.abort(); setBusy(false); useSiteAnalysisStore.setState({ sample: null, result: null }); }, [region.bbox, region.polygon]);
  const result = state.result;
  const bins = useMemo(() => {
    if (!result?.area) return [];
    const labels = state.mode === 'aspect'
      ? [...SITE_DIRECTION_IDS.map(id => txDir(`dir${id.toUpperCase()}`)), txDir('flat')]
      : slopeLimits.slice(0, -1).map((v, i) => `${v}–${slopeLimits[i + 1]}°`);
    const sums = labels.map(() => 0);
    result.cells.forEach(c => { const index = state.mode === 'aspect' ? c.aspect == null ? 8 : Math.floor((c.aspect + 22.5) / 45) % 8 : Math.min(5, slopeLimits.slice(1).findIndex(v => c.slope < v)); sums[index < 0 ? 5 : index] += c.area; });
    return labels.map((name, i) => ({ code: String(i), name, flag: null, period: null, status: 'ok', value: sums[i] / result.area * 100 }));
  }, [result, state.mode, txDir]);
  if (!state.open) return null;
  return <FloatingPanel title={t('panelTitle')} ariaLabel={t('panelAria')} geom={geom} minW={340} onClose={() => { region.setDrawMode('off'); useSiteAnalysisStore.setState({ open: false }); }}>
    {() => <div className="fx-root cl-root" style={{ padding: 12 }}>
      <style>{CLIMATE_THEME_CSS}</style>
      <nav style={{ display: 'flex', gap: 6 }}>{MODE_ORDER.map(m => <button key={m} aria-pressed={state.mode === m} onClick={() => useSiteAnalysisStore.setState({ mode: m })}>{txMode(SITE_MODE_KEY[m])}</button>)}</nav>
      <p>{t('reuseHint')}</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button onClick={() => pick('rect')}>{t('pickRect')}</button><button onClick={() => pick('polygon')}>{t('pickPolygon')}</button>{region.drawMode !== 'off' && <button onClick={() => region.setDrawMode('off')}>{t('cancelDraw')}</button>}</div>
      {region.drawMode !== 'off' && <p role="status">{region.drawMode === 'rect' ? t('drawRectHint') : t('drawPolygonHint')}</p>}
      {region.bbox && <p>{t('selectionPrefix')} {[region.bbox.west, region.bbox.south, region.bbox.east, region.bbox.north].map(v => coord(v)).join(', ')}{region.polygon && t('polygonClipNote')}</p>}
      <label>{t('gridLabel')} <select value={resolution} disabled={busy} onChange={e => setResolution(Number(e.target.value))}><option value={25}>{t('gridFast')}</option><option value={45}>{t('gridFine')}</option></select></label>{' '}
      <button disabled={!region.bbox || busy || region.drawMode !== 'off'} onClick={sample}>{t('sampleButton')}</button>{busy && <button onClick={() => { request.current?.abort(); setBusy(false); }}>{t('cancelSample')}</button>}
      {busy && <p role="status">{t('readingStatus')}</p>}{error && <p role="alert">{errorText(error)}</p>}
      {state.mode === 'slope' && <p><label><input type="checkbox" checked={state.percent} onChange={e => useSiteAnalysisStore.setState({ percent: e.target.checked })} /> {t('percentToggle')}</label></p>}
      {state.mode === 'earthwork' && <p><label>{t('baselineLabel')}<input aria-label={t('baselineAria')} type="number" step="0.1" value={baselineInput} onChange={e => { setBaselineInput(e.target.value); const v = e.target.valueAsNumber; if (Number.isFinite(v)) useSiteAnalysisStore.setState({ baseline: v }); }} /></label>{baselineInput === '' && <span>{' '}{t('baselineMissing')}</span>}<br />{t('cutFillNote')}</p>}
      {result && <>
        <p>{t('areaLine', { area: measure(result.area), cells: count(result.cells.length), missing: count(result.missing) })}<br />{t('stepLine', { dx: measure(result.dx), dy: measure(result.dy) })}</p>
        {state.mode === 'earthwork' ? <p><strong>{t('cutLine', { cut: measure(result.cut) })}<br />{t('fillLine', { fill: measure(result.fill) })}</strong><br />{t('netLine', { net: measure(result.cut - result.fill), baseline: elevation(result.baseline) })}</p> : <MacroCompareChart rows={bins} label={state.mode === 'aspect' ? t('aspectDistribution') : t('slopeDistribution')} unit="%" source={t('binsSource')} period={null} />}
        <p><label><input type="checkbox" checked={state.show} onChange={e => useSiteAnalysisStore.setState({ show: e.target.checked })} /> {t('showOverlay')}</label>{' '}<button onClick={() => exportMacro(`site-${state.mode}`, [SITE_CSV_HEADER_IDS.map(id => txCsv(id)), ...result.cells.map(c => [...c.bbox, c.elevation, c.slope, c.percent, c.aspect, result.baseline, c.area, c.cut, c.fill, ELEVATION_SOURCE, state.sample?.sampledAt])])}>{t('exportCsv')}</button></p>
        <p>{t('sampledAt', { time: stamp(state.sample?.sampledAt) })}</p>
      </>}
      <p>{t('sourceNote')}</p>
    </div>}
  </FloatingPanel>;
}
