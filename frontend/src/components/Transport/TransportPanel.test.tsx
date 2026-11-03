/** @vitest-environment jsdom */
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TransportPanel from './TransportPanel';
const api = vi.hoisted(() => ({ fetchMacroCatalog: vi.fn(), fetchMacroSeries: vi.fn(), get: vi.fn() }));
vi.mock('../../api/macro', () => ({ fetchMacroCatalog: api.fetchMacroCatalog, fetchMacroSeries: api.fetchMacroSeries, FALLBACK_COUNTRIES: [{code:'CHN', name:'中国', continents:['Asia']}, {code:'USA', name:'美国', continents:['North America']}] }));
vi.mock('../Analysis/AnalysisPanel', () => ({TransitSection: () => <div>城市路网检索</div>}));
vi.mock('../../api/client', () => ({ default: { get: api.get } }));
vi.mock('../Macro/MacroCharts', () => ({ MacroTrendChart: ({label}: {label:string}) => <div>详细趋势 {label}</div>, MacroCompareChart: ({rows}: {rows: {name:string}[]}) => <div>国家分布 {rows.map(r => r.name).join(',')}</div> }));
afterEach(cleanup);
beforeEach(() => {
 vi.clearAllMocks();
 api.fetchMacroCatalog.mockResolvedValue({countries: []});
 api.fetchMacroSeries.mockImplementation(async (country: string, indicator: string) => ({country, indicator, label: indicator, unit:'公里', source:'WDI', note:'年度', status: indicator === 'road_freight' ? 'failed' : 'ok', time:['2020','2021'], values: indicator === 'road_paved_pct' ? [null,null] : [1,2]}));
 api.get.mockImplementation(async (url: string) => url.includes('eurostat') ? {data:{source:'Eurostat',note:'欧洲',metrics:[]}} : {data:{label:'公路',unit:'公里',source:'WDI',rows:[{code:'CHN',name:'中国',value:1},{code:'USA',name:'美国',value:null}]}});
});
describe('陆运看板', () => {
 it('自动加载指标，区分缺失和失败，并切换详细趋势', async () => {
  render(<TransportPanel />);
  fireEvent.change(screen.getByLabelText('陆运地区'), {target:{value:'CHN'}});
  await waitFor(() => expect(api.fetchMacroSeries).toHaveBeenCalledTimes(7));
  expect((await screen.findAllByText('2021 年 · 公里')).length).toBeGreaterThan(0);
  expect(screen.getByText('暂无数据')).toBeTruthy();
  expect(screen.getByText('信源不可用')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: /铁路线路长度/}));
  expect(screen.getByText('详细趋势 rail_length')).toBeTruthy();
 });
 it('全球展示各国同年数据，按大洲筛选', async () => {
  render(<TransportPanel />);
  expect((screen.getByLabelText('陆运地区') as HTMLSelectElement).value).toBe('ALL');
  expect(await screen.findByText('国家分布 中国,美国')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('按洲筛选'), {target:{value:'Asia'}});
  expect(await screen.findByText('国家分布 中国')).toBeTruthy();
  expect(screen.getByText(/1 \/ 1 个经济体有记录/)).toBeTruthy();
 });
 it('默认折叠国家分布，可展开收起并通过标准开关联动专题地图', async () => {
  const rows = Array.from({length: 8}, (_, i) => ({code: `C${i}`, name: `国家${i}`, value: 8-i, period: '2022', status:'ok', flag:null}));
  api.get.mockImplementation(async (url: string) => url.includes('eurostat') ? {data:{source:'Eurostat',note:'欧洲',metrics:[]}} : {data:{label:'铁路',unit:'公里',source:'WDI',rows}});
  render(<TransportPanel />);
  expect(await screen.findByText('国家分布 国家0,国家1,国家2,国家3,国家4')).toBeTruthy();
  const expand = screen.getByRole('button', {name:'展开全部 8 个经济体'});
  expect(expand.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(expand);
  expect(screen.getByText(/国家5,国家6,国家7/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name:'收起国家列表'}));
  expect(screen.queryByText(/国家5,国家6,国家7/)).toBeNull();
  const toggle = screen.getByRole('checkbox', {name:'在地图上显示国家专题'}) as HTMLInputElement;
  fireEvent.click(toggle);
  expect(toggle.checked).toBe(true);
  fireEvent.click(toggle);
 });
 it('国家指标显示真实年度趋势，缺失年份不被连接', async () => {
  api.fetchMacroSeries.mockImplementation(async (country: string, indicator: string) => ({country, indicator, label:indicator, unit:'公里', source:'WDI', note:'年度', status:'ok', time:['2019','2020','2021','2022','2023'], values:[1,2,null,4,5]}));
  render(<TransportPanel />);
  fireEvent.change(screen.getByLabelText('陆运地区'), {target:{value:'CHN'}});
  const preview = await screen.findByRole('img', {name:'铁路线路长度趋势预览'});
  expect(preview.querySelectorAll('polyline')).toHaveLength(2);
  const other = screen.getByRole('img', {name:'公路总里程趋势预览'});
  expect(preview.querySelector('polyline')?.getAttribute('stroke')).not.toBe(other.querySelector('polyline')?.getAttribute('stroke'));
  expect(preview.closest('button')?.classList.contains('production-metric')).toBe(true);
 });

 it('通过专题标签查看公共交通与分类客货运和路网', async () => {
  const metric = (id: string, label: string) => ({id,label,unit:'公里',dataset:'example',status:'ok',rows:[]});
  api.get.mockImplementation(async (url: string) => url.includes('eurostat') ? {data:{source:'Eurostat',note:'欧洲',metrics:[metric('rail_passengers','铁路客运量'),metric('rail_domestic_passengers','铁路国内客运量'),metric('road_domestic_freight','公路国内货运周转量'),metric('motorway_length','高速公路里程')]}} : url.includes('/transport/') ? {data:{features:[]}} : {data:{label:'铁路',unit:'公里',source:'WDI',rows:[]}});
  render(<TransportPanel />);
  fireEvent.click(screen.getByRole('tab', {name:'公共交通'}));
  expect(await screen.findByText('城市路网检索')).toBeTruthy();
  expect(screen.getByRole('checkbox', {name:'荷兰实时公共交通'})).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', {name:'客运'}));
  expect(await screen.findByRole('button', {name:/铁路国内客运量/})).toBeTruthy();
  expect(screen.queryByRole('button', {name:/公路国内货运周转量/})).toBeNull();
  fireEvent.click(screen.getByRole('tab', {name:'货运'}));
  expect(await screen.findByRole('button', {name:/公路国内货运周转量/})).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', {name:'路网'}));
  expect(await screen.findByRole('button', {name:/高速公路里程/})).toBeTruthy();
 });

});
