// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
vi.mock('../Layout/FloatingPanel',()=>({default:({children}:any)=><div>{children({w:1000,h:700})}</div>,makePanelGeom:()=>({})}));
vi.mock('../Macro/MacroCharts',()=>({MacroTrendChart:({label}:any)=><div>{label}</div>}));
vi.mock('../../api/client',()=>({default:{get:vi.fn()}}));
import apiClient from '../../api/client';
import SolarWorkspace from './SolarWorkspace';
import SolarOpenButton from './SolarOpenButton';
import { useSolarStore } from '../../store/solarStore';
afterEach(()=>{cleanup();vi.clearAllMocks();useSolarStore.setState({open:false,tab:'realtime'});});
it('opens the existing window through the related menu launcher',()=>{
 render(<SolarOpenButton tab="daylight"/>);fireEvent.click(screen.getByRole('button'));expect(useSolarStore.getState().open).toBe(true);expect(useSolarStore.getState().tab).toBe('daylight');
});
it('keeps local astronomical daylight available when the radiation source fails',async()=>{
 useSolarStore.setState({open:true,tab:'daylight'});vi.mocked(apiClient.get).mockRejectedValue({});render(<SolarWorkspace/>);
 await waitFor(()=>expect(screen.getByRole('alert')).toBeTruthy());expect(screen.getByRole('button',{name:'导出天文日长'})).toBeTruthy();expect(screen.getByText(/不等于气象实测日照时数/)).toBeTruthy();
});
it('displays CME catalog details without inventing a geographic eruption point',async()=>{
 useSolarStore.setState({open:true,tab:'events'});
 vi.mocked(apiClient.get).mockResolvedValue({data:{source:'NASA',source_url:'https://ccmc.gsfc.nasa.gov/',fetched_at:'2024-05-01',note:'catalog',count:1,monthly:[],events:[{id:'CME-one',time:'2024-05-01T00:00Z',kind:'CME',speed:null,solar_longitude:null,instruments:[],linked:[],url:null}]}});
 render(<SolarWorkspace/>);await waitFor(()=>expect(screen.getByRole('button',{name:/CME-one/})).toBeTruthy());fireEvent.click(screen.getByRole('button',{name:/CME-one/}));expect(screen.getByRole('button',{name:'查看该时刻太阳直射点（非爆发位置）'})).toBeTruthy();expect(screen.getByText('来源分析说明')).toBeTruthy();
});

it('clamps archive years when switching from the longer solar wind history',async()=>{
 useSolarStore.setState({open:true,tab:'history'});
 vi.mocked(apiClient.get).mockResolvedValue({data:{source:'NASA',source_url:'https://omniweb.gsfc.nasa.gov/',fetched_at:'2024',note:'data',events:[],monthly:[],days:[],episodes:[]}});
 render(<SolarWorkspace/>);fireEvent.change(screen.getByLabelText('太阳数据年份'),{target:{value:'1963'}});
 fireEvent.click(screen.getByRole('button',{name:'太阳事件档案'}));
 await waitFor(()=>expect((screen.getByLabelText('太阳数据年份') as HTMLSelectElement).value).toBe('2010'));
 expect(vi.mocked(apiClient.get).mock.calls.some(([url,cfg])=>String(url).endsWith('/events')&&cfg?.params?.year===1963)).toBe(false);
});
