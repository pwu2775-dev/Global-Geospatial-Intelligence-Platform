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
import '../Economy/forex.css';
const geom = makePanelGeom(560, 710, 75);
const modes: { id: SiteMode; label: string }[] = [{ id: 'slope', label: '坡度' }, { id: 'aspect', label: '坡向' }, { id: 'earthwork', label: '挖填方' }];
const directions = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const slopeLimits = [0, 5, 15, 25, 35, 45, 90];
export default function SiteAnalysisPanel() {
  const state = useSiteAnalysisStore(), region = useRegionExportStore();
  const [resolution, setResolution] = useState(25), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [baselineInput, setBaselineInput] = useState(String(state.baseline));
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (!state.open) { request.current?.abort(); setBusy(false); } }, [state.open]);
  useEffect(() => {
    if (!state.sample) return;
    try { useSiteAnalysisStore.setState({ result: analyzeSite(state.sample.rows, state.sample.bbox, state.baseline, state.sample.polygon) }); }
    catch { useSiteAnalysisStore.setState({ result: null }); setError('网格不完整或分析范围无效'); }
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
    try { analyzeSite([[0, 0], [0, 0]], bbox, 0); } catch (e) { setError((e as Error).message); return; }
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); useSiteAnalysisStore.setState({ sample: null, result: null });
    const polygon = region.polygon?.map(p => [p[0], p[1]] as [number, number]) ?? null;
    try {
      const response = await apiClient.get('/osint/elevation-grid', { signal: controller.signal, timeout: 180000, params: { bbox: bbox.join(','), cols: resolution, rows: resolution } });
      const data = response.data;
      if (!Array.isArray(data.rows) || data.rows.length !== resolution || data.rows.some((r: unknown[]) => !Array.isArray(r) || r.length !== resolution) || !Array.isArray(data.bbox) || data.bbox.some((v: number, i: number) => v !== bbox[i])) throw Error('高程响应不完整');
      const loaded: SiteSample = { rows: data.rows, bbox, polygon, sampledAt: new Date().toISOString() };
      if (!controller.signal.aborted) useSiteAnalysisStore.setState({ sample: loaded });
    } catch { if (!controller.signal.aborted) setError('高程采样失败或返回不完整，请稍后重试；未生成替代地形。'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  // A changed shared export selection must not masquerade as the currently sampled site.
  useEffect(() => { request.current?.abort(); setBusy(false); useSiteAnalysisStore.setState({ sample: null, result: null }); }, [region.bbox, region.polygon]);
  const result = state.result;
  const bins = useMemo(() => {
    if (!result?.area) return [];
    const labels = state.mode === 'aspect' ? [...directions, '平地'] : slopeLimits.slice(0, -1).map((v, i) => `${v}–${slopeLimits[i + 1]}°`);
    const sums = labels.map(() => 0);
    result.cells.forEach(c => { const index = state.mode === 'aspect' ? c.aspect == null ? 8 : Math.floor((c.aspect + 22.5) / 45) % 8 : Math.min(5, slopeLimits.slice(1).findIndex(v => c.slope < v)); sums[index < 0 ? 5 : index] += c.area; });
    return labels.map((name, i) => ({ code: String(i), name, flag: null, period: null, status: 'ok', value: sums[i] / result.area * 100 }));
  }, [result, state.mode]);
  if (!state.open) return null;
  const fmt = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  return <FloatingPanel title="场地分析 · 坡度 / 坡向 / 挖填方" ariaLabel="场地分析窗口" geom={geom} minW={340} onClose={() => { region.setDrawMode('off'); useSiteAnalysisStore.setState({ open: false }); }}>
    {() => <div className="fx-root cl-root" style={{ padding: 12 }}>
      <style>{CLIMATE_THEME_CSS}</style>
      <nav style={{ display: 'flex', gap: 6 }}>{modes.map(m => <button key={m.id} aria-pressed={state.mode === m.id} onClick={() => useSiteAnalysisStore.setState({ mode: m.id })}>{m.label}</button>)}</nav>
      <p>复用区域数据选区；不新增测面积、剖面或等高线入口。</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button onClick={() => pick('rect')}>矩形选区</button><button onClick={() => pick('polygon')}>多边形选区</button>{region.drawMode !== 'off' && <button onClick={() => region.setDrawMode('off')}>取消绘制</button>}</div>
      {region.drawMode !== 'off' && <p role="status">{region.drawMode === 'rect' ? '在地图上按住并拖动框选；可先拖开此窗口。' : '在地图上单击添加顶点，双击完成；可先拖开此窗口。'}</p>}
      {region.bbox && <p>选区：{[region.bbox.west, region.bbox.south, region.bbox.east, region.bbox.north].map(v => v.toFixed(5)).join(', ')}{region.polygon && ' · 多边形边缘按网格中心裁切'}</p>}
      <label>采样网格 <select value={resolution} disabled={busy} onChange={e => setResolution(Number(e.target.value))}><option value={25}>25 × 25（快速）</option><option value={45}>45 × 45（较细）</option></select></label>{' '}
      <button disabled={!region.bbox || busy || region.drawMode !== 'off'} onClick={sample}>采样并分析</button>{busy && <button onClick={() => { request.current?.abort(); setBusy(false); }}>取消采样</button>}
      {busy && <p role="status">正在读取既有高程服务，可能需要数十秒…</p>}{error && <p role="alert">{error}</p>}
      {state.mode === 'slope' && <p><label><input type="checkbox" checked={state.percent} onChange={e => useSiteAnalysisStore.setState({ percent: e.target.checked })} /> 地图显示百分比坡度（100% = 45°）</label></p>}
      {state.mode === 'earthwork' && <p><label>水平设计高程（m）<input aria-label="设计高程" type="number" step="0.1" value={baselineInput} onChange={e => { setBaselineInput(e.target.value); const v = e.target.valueAsNumber; if (Number.isFinite(v)) useSiteAnalysisStore.setState({ baseline: v }); }} /></label>{baselineInput === '' && <span> 请填写设计高程；下方保留最近有效设计面的结果。</span>}<br />挖方＝地面高于设计面，填方＝地面低于设计面；改变设计面复用已采样数据。</p>}
      {result && <>
        <p>有效平面面积 {fmt(result.area)} m² · {result.cells.length} 格有效 / {result.missing} 格缺失<br />采样步长约 {fmt(result.dx)} × {fmt(result.dy)} m</p>
        {state.mode === 'earthwork' ? <p><strong>挖方 {fmt(result.cut)} m³<br />填方 {fmt(result.fill)} m³</strong><br />净挖方（挖−填）{fmt(result.cut - result.fill)} m³ · 设计面 {result.baseline} m</p> : <MacroCompareChart rows={bins} label={state.mode === 'aspect' ? '坡向面积分布' : '坡度面积分布'} unit="%" source="由原始 DEM 网格推算 · 面积加权" period={null} />}
        <p><label><input type="checkbox" checked={state.show} onChange={e => useSiteAnalysisStore.setState({ show: e.target.checked })} /> 显示分析覆盖层</label>{' '}<button onClick={() => exportMacro(`site-${state.mode}`, [['西', '南', '东', '北', '高程m', '坡度°', '坡度%', '下坡朝向°', '设计高程m', '平面面积m²', '挖方m³', '填方m³', '来源', '采样时间'], ...result.cells.map(c => [...c.bbox, c.elevation, c.slope, c.percent, c.aspect, result.baseline, c.area, c.cut, c.fill, 'Open-Meteo elevation / SRTM', state.sample?.sampledAt])])}>导出网格 CSV</button></p>
        <p>采样时间：{state.sample?.sampledAt}</p>
      </>}
      <p>来源：现有 Open-Meteo elevation / SRTM 高程服务（约 90 m）。采样更密不代表源精度提高。坡向以北为 0°、顺时针，为下坡方向；平地单列。挖填方为 DEM 与水平设计面的几何估算，不包含建筑、地下结构或土方松实系数，不能替代工程测量。</p>
    </div>}
  </FloatingPanel>;
}
