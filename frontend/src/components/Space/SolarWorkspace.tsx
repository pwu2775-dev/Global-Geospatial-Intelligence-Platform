import { useEffect, useMemo, useState } from 'react';
import { openSolarEvent } from '../../store/solarLinkStore';
import FloatingPanel, { makePanelGeom } from '../Layout/FloatingPanel';
import { MacroTrendChart } from '../Macro/MacroCharts';
import { CLIMATE_THEME_CSS } from '../Climate/charts/common';
import { useSolarStore, type SolarTab } from '../../store/solarStore';
import { useMapStore } from '../../store/mapStore';
import { annualDaylight, daylightHours, solarElevation, solarCsv } from '../../utils/solar';
import { subsolarInfo } from '../../utils/subsolar';
import apiClient from '../../api/client';
import { useCesium } from '../Cesium/CesiumContext';
import { flightActive } from '../../store/flightStore';
import './solar.css';

type SeriesRow = { period?: string; time?: string; spacecraft?: string | null; [key: string]: number | string | null | undefined };
interface SolarEvent { id:string; time:string; peak:string|null; end:string|null; kind:string; class:string|null; speed:number|null; kp:number|null; note:string|null; url:string|null; instruments:string[]; linked:string[]; source_location:string|null; active_region:number|null; solar_latitude:number|null; solar_longitude:number|null; half_angle:number|null; analysis_method:string|null; analysis_most_accurate:boolean|null }
interface SolarData { source:string; source_url:string; fetched_at:string; note:string; year?:number; count?:number; events?:SolarEvent[]; monthly?:SeriesRow[]; rows?:SeriesRow[]; days?:SeriesRow[]; episodes?:{start:string;end:string;hours:number;peak_speed:number}[]; threshold?:number; valid_speed_hours?:number; expected_hours?:number; unit?:string; errors?:Record<string,string>; wind?:{rows:SeriesRow[];latest:SeriesRow}|null; mag?:{rows:SeriesRow[];latest:SeriesRow}|null }
const geom = makePanelGeom(1060,760,45);
const tabs: [SolarTab,string][] = [['realtime','实时太阳风'],['history','历年太阳风'],['events','太阳事件档案'],['cycle','太阳活动周期'],['daylight','日照与辐照']];
const names: Record<string,string> = {CME:'日冕物质抛射',FLR:'太阳耀斑',HSS:'高速太阳风流',GST:'地磁暴',IPS:'行星际激波',SEP:'太阳高能粒子'};
const fmt = (value: unknown, digits=1) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN',{maximumFractionDigits:digits}) : '—';
function csv(rows: object[], label: string) {
  const u=URL.createObjectURL(new Blob([solarCsv(rows as Record<string,unknown>[])],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=u;a.download=`ggip-solar-${label}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function Chart({ rows, field, label, unit, source, select }: { rows:SeriesRow[];field:string;label:string;unit:string;source:string;select?:(period:string)=>void }) {
  return <MacroTrendChart key={label} times={rows.map(r=>String(r.period ?? r.time))} values={rows.map(r=>typeof r[field]==='number'?r[field] as number:null)} label={label} unit={unit} source={source} onSelectPeriod={select}/>;
}
function SolarContent() {
  const {tab,setTab}=useSolarStore();
  const viewer=useCesium();
  const currentYear=new Date().getUTCFullYear();
  const [clock,setClock]=useState(Date.now);
  const [year,setYear]=useState(currentYear-1),[threshold,setThreshold]=useState(600),[kind,setKind]=useState('CME');
  const [point,setPoint]=useState(()=>({lat:useMapStore.getState().latitude,lon:useMapStore.getState().longitude}));
  const [lat,setLat]=useState(point.lat),[lon,setLon]=useState(point.lon);
  const [data,setData]=useState<SolarData|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[nonce,setNonce]=useState(0);
  const [minClass,setMinClass]=useState(''),[minSpeed,setMinSpeed]=useState(0);
  const [query,setQuery]=useState(''),[selected,setSelected]=useState<SolarEvent|null>(null),[eventMonth,setEventMonth]=useState('');
  const [fromYear,setFromYear]=useState(2000),[toYear,setToYear]=useState(currentYear),[page,setPage]=useState(0);
  const minimumYear=tab==='events'?2010:tab==='daylight'?1984:1963;
  useEffect(()=>{setYear(y=>Math.max(minimumYear,y));},[minimumYear]);
  useEffect(()=>{setSelected(null);setEventMonth('');setPage(0);},[kind,year,tab]);
  useEffect(()=>{
    if(year<minimumYear)return;
    const c=new AbortController();setLoading(true);setError('');setData(null);
    const url=tab==='daylight'?'irradiance':tab;
    const params=tab==='history'?{year,threshold}:tab==='events'?{year,kind}:tab==='daylight'?{year,lat:point.lat,lon:point.lon}:undefined;
    apiClient.get<SolarData>(`/space/solar/${url}`,{params,signal:c.signal,timeout:90000}).then(r=>{if(!c.signal.aborted)setData(r.data);})
      .catch(e=>{if(!c.signal.aborted)setError(e.response?.data?.error || '上游数据暂不可用，请稍后重试；没有以零值替代。');})
      .finally(()=>{if(!c.signal.aborted)setLoading(false);});
    return()=>c.abort();
  },[tab,year,threshold,kind,point.lat,point.lon,nonce,minimumYear]);
  useEffect(()=>{if(tab!=='realtime')return;const timer=setInterval(()=>{if(!document.hidden)setNonce(n=>n+1);},300000);return()=>clearInterval(timer);},[tab]);
  useEffect(()=>{if(!['daylight','realtime'].includes(tab))return;const update=()=>{if(!document.hidden)setClock(Date.now());};update();const timer=setInterval(update,30000);document.addEventListener('visibilitychange',update);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};},[tab]);
  const localDays=useMemo(()=>annualDaylight(year,point.lat),[year,point.lat]);
  const events=useMemo(()=> (data?.events ?? []).filter(e=>(!eventMonth || e.time.startsWith(eventMonth)) && (!query || JSON.stringify(e).toLowerCase().includes(query.toLowerCase())) && (kind!=='FLR'||!minClass||(minClass==='M'?/^[MX]/.test(e.class ?? ''):/^X/.test(e.class ?? ''))) && (kind!=='CME'||!minSpeed||(e.speed!=null&&e.speed>=minSpeed))),[data,query,eventMonth,kind,minClass,minSpeed]);
  const cycleRows=useMemo(()=>(data?.rows ?? []).filter(r=>Number(String(r.period).slice(0,4))>=fromYear && Number(String(r.period).slice(0,4))<=toYear),[data,fromYear,toYear]);
  const source=data?`${data.source} · UTC · 缺失不补零`:'';
  const now=clock,sun=subsolarInfo(now);
  const locatePoint=async(lat:number,lon:number,zoom:number)=>{
    if(flightActive()){setError('请先退出模拟飞行，再定位太阳或采样点；未修改飞行相机');return;}
    if(viewer&&!viewer.isDestroyed()){
      const {Cartesian3}=await import('cesium');
      if(!viewer.isDestroyed())viewer.camera.flyTo({destination:Cartesian3.fromDegrees(lon,lat,zoom<=3?12000000:30000),orientation:{heading:0,pitch:-Math.PI/2,roll:0}});
    }else useMapStore.getState().flyTo(lat,lon,zoom);
  };
  const locateSun=(time:number)=>{if(flightActive()){setError('请先退出模拟飞行，再定位太阳直射点');return;}if(!Number.isFinite(time)){setError('该记录缺少有效时间，未执行地图定位');return;}const p=subsolarInfo(time);void locatePoint(p.lat,p.lon,3);useMapStore.getState().setSearchMarker({lat:p.lat,lon:p.lon,label:'该时刻太阳直射点（历算），非爆发地理坐标'});};
  const years=(min:number)=>Array.from({length:currentYear-min+1},(_,i)=>currentYear-i);
  return <div className="solar-workspace cl-root"><style>{CLIMATE_THEME_CSS}</style>
    <div className="solar-toolbar solar-tabs">{tabs.map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}<button style={{marginLeft:'auto'}} onClick={()=>setNonce(n=>n+1)}>刷新</button></div>
    <div className="solar-toolbar">{['history','events','daylight'].includes(tab)&&<label>年份 <select aria-label="太阳数据年份" value={year} onChange={e=>setYear(Number(e.target.value))}>{years(tab==='history'?1963:tab==='events'?2010:1984).map(y=><option key={y}>{y}</option>)}</select></label>}
      {tab==='history'&&<label>高速阈值 <select aria-label="太阳风高速阈值" value={threshold} onChange={e=>setThreshold(Number(e.target.value))}>{[400,500,600,700,800,900,1000].map(n=><option key={n} value={n}>{n} km/s</option>)}</select></label>}
      {tab==='events'&&<><label>事件类型 <select aria-label="太阳事件类型" value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(names).map(([id,label])=><option value={id} key={id}>{label} · {id}</option>)}</select></label><input aria-label="搜索太阳事件" placeholder="事件ID / 活动区 / 说明" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>{kind==='FLR'&&<label>耀斑筛选 <select aria-label="耀斑等级筛选" value={minClass} onChange={e=>{setMinClass(e.target.value);setPage(0);}}><option value="">全部等级</option><option value="M">M 级及以上</option><option value="X">X 级</option></select></label>}{kind==='CME'&&<label>最低速度 <select aria-label="CME 速度筛选" value={minSpeed} onChange={e=>{setMinSpeed(Number(e.target.value));setPage(0);}}>{[0,500,1000,1500,2000].map(n=><option key={n} value={n}>{n?`${n} km/s`:'全部（含未测定）'}</option>)}</select></label>}{eventMonth&&<button onClick={()=>setEventMonth('')}>清除月份 {eventMonth}</button>}</>}
      <button onClick={()=>locateSun(now)}>地图查看当前太阳直射点</button>
    </div>
    {tab==='daylight'&&<div className="solar-toolbar"><label>纬度 <input aria-label="日照纬度" type="number" min="-90" max="90" value={Number.isFinite(lat)?lat:''} onChange={e=>setLat(e.target.valueAsNumber)}/></label><label>经度 <input aria-label="日照经度" type="number" min="-180" max="180" value={Number.isFinite(lon)?lon:''} onChange={e=>setLon(e.target.valueAsNumber)}/></label><button onClick={()=>{if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)setPoint({lat,lon});else setError('纬度须为−90至90，经度须为−180至180');}}>查询点位</button><button onClick={()=>{const s=useMapStore.getState();setLat(s.latitude);setLon(s.longitude);setPoint({lat:s.latitude,lon:s.longitude});}}>使用地图中心</button><button onClick={()=>void locatePoint(point.lat,point.lon,7)}>定位采样点</button></div>}
    {loading&&<p role="status">正在按需加载官方数据…历史目录可能需要数十秒。</p>}
    {error&&<div role="alert" className="solar-error">{error}</div>}
    {data&&<><p className="solar-note"><a href={data.source_url} target="_blank" rel="noreferrer">{data.source}</a> · 获取时间 {data.fetched_at} · 时间统一 UTC</p><p className="solar-note">{data.note}</p>
      {tab==='realtime'&&<>
        {data.wind?.latest.time&&now-Date.parse(String(data.wind.latest.time))>1800000&&<p role="status" className="solar-note">太阳风观测滞后超过30分钟，请以显示的观测时间为准，不能视为当前即时值。</p>}
        <div className="solar-kpis">{[['太阳风速度',data.wind?.latest.speed,'km/s'],['质子密度',data.wind?.latest.density,'cm⁻³'],['磁场 Bt',data.mag?.latest.bt,'nT'],['南北分量 Bz GSM',data.mag?.latest.bz,'nT']].map(([label,value,unit])=><div key={String(label)}>{String(label)}<strong>{fmt(value)} {String(unit)}</strong></div>)}</div>
        <div className="solar-grid">{data.wind?<div className="solar-card"><p className="solar-note">探测器 {data.wind.latest.spacecraft} · 观测 {data.wind.latest.time} UTC</p><Chart rows={data.wind.rows} field="speed" label="太阳风速度" unit="km/s" source={source}/><Chart rows={data.wind.rows} field="density" label="质子密度" unit="cm⁻³" source={source}/><button onClick={()=>csv(data.wind!.rows,'wind')}>导出观测 CSV</button></div>:<p role="alert">太阳风数据暂不可用</p>}{data.mag?<div className="solar-card"><p className="solar-note">探测器 {data.mag.latest.spacecraft} · 观测 {data.mag.latest.time} UTC</p><Chart rows={data.mag.rows} field="bz" label="Bz GSM" unit="nT" source={source}/><Chart rows={data.mag.rows} field="bt" label="磁场强度 Bt" unit="nT" source={source}/></div>:<p role="alert">磁场数据暂不可用</p>}</div>
      </>}
      {tab==='history'&&<>
        <div className="solar-kpis"><div>有效速度观测<strong>{data.valid_speed_hours} / {data.expected_hours} 小时</strong></div><div>高速持续区间（自定阈值）<strong>{data.episodes?.length ?? 0}</strong></div></div>
        <div className="solar-toolbar"><button onClick={()=>csv(data.days ?? [],`omni-${year}`)}>导出日序列 CSV</button><button onClick={()=>csv(data.episodes ?? [],`fast-stream-${year}`)}>导出高速区间 CSV</button></div>
        <div className="solar-grid">{[['speed','日平均太阳风速度','km/s'],['speed_max','日最大小时速度','km/s'],['bz','日平均 Bz GSM','nT'],['kp','日最大 Kp',''],['dst','日最小 Dst','nT'],['density','日平均质子密度','cm⁻³']].map(([field,label,unit])=><div className="solar-card" key={field}><Chart rows={data.days ?? []} field={field} label={label} unit={unit} source={source}/></div>)}</div>
        <h3>高速太阳风持续区间 · 非官方事件目录（最多展示峰值前100条）</h3><div className="solar-tablescroll"><table className="solar-table"><thead><tr><th>起始 UTC</th><th>末个有效小时 UTC</th><th>小时数</th><th>峰值 km/s</th></tr></thead><tbody>{(data.episodes ?? []).slice(0,100).map(e=><tr key={e.start}><td>{e.start}</td><td>{e.end}</td><td>{e.hours}</td><td>{fmt(e.peak_speed)}</td></tr>)}</tbody></table></div>
      </>}
      {tab==='events'&&<>
        <div className="solar-toolbar"><strong>{year} 年 {names[kind]}：目录 {data.count} 条 · 当前筛选 {events.length} 条</strong><button onClick={()=>csv(events,`${kind}-${year}`)}>导出事件 CSV</button></div>
        <Chart rows={data.monthly ?? []} field="value" label={`${names[kind]}月记录数（点击筛选）`} unit="条" source={source} select={period=>{setEventMonth(period);setPage(0);}}/>
        <div className="solar-tablescroll"><table className="solar-table"><thead><tr><th>时间 / ID（UTC）</th><th>等级</th><th>速度 km/s</th><th>Kp</th></tr></thead><tbody>{events.slice(page*50,page*50+50).map(e=><tr key={e.id}><td><button aria-pressed={selected?.id===e.id} onClick={()=>setSelected(e)}>{e.time} · {e.id}</button></td><td>{e.class ?? '—'}</td><td>{fmt(e.speed)}</td><td>{fmt(e.kp)}</td></tr>)}</tbody></table>{!events.length&&<p>当前筛选无目录记录；不表示没有太阳活动。</p>}</div>
        <div className="solar-toolbar"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>上一页</button><span>{page+1} / {Math.max(1,Math.ceil(events.length/50))}</span><button disabled={(page+1)*50>=events.length} onClick={()=>setPage(p=>p+1)}>下一页</button></div>
        {selected&&<section className="solar-card solar-detail"><h3>{selected.id}</h3><dl><dt>目录起始 / 峰值 / 结束 UTC</dt><dd>{selected.time} / {selected.peak ?? '—'} / {selected.end ?? '—'}</dd><dt>仪器</dt><dd>{selected.instruments.join('、')||'未提供'}</dd><dt>太阳表面位置 / 活动区</dt><dd>{selected.source_location ?? '未提供'} / {selected.active_region ?? '—'}</dd><dt>CME 方向（太阳坐标）与半角</dt><dd>纬度 {fmt(selected.solar_latitude)}° · 经度 {fmt(selected.solar_longitude)}° · 半角 {fmt(selected.half_angle)}° · 方法 {selected.analysis_method ?? '未提供'} · 最准确分析标记 {selected.analysis_most_accurate==null?'未提供':selected.analysis_most_accurate?'是':'否'}</dd><dt>来源分析说明</dt><dd>{selected.note ?? '未提供'}</dd><dt>目录关联事件（不自动认定因果）</dt><dd>{selected.linked.join('、')||'未提供'}</dd></dl>{selected.url?.startsWith('https://ccmc.gsfc.nasa.gov/')&&<a href={selected.url} target="_blank" rel="noreferrer">NASA 原始记录 ↗</a>} <button onClick={()=>locateSun(Date.parse(selected.time))}>查看该时刻太阳直射点（非爆发位置）</button> {Date.parse(selected.time)>=Date.UTC(2010,0,1)&&<button onClick={()=>{useSolarStore.getState().close();openSolarEvent(Date.parse(selected.time)+(selected.kind==='CME'?3*3600000:0),selected.id);}}>在太阳系中查看（日球层空间天气）</button>}</section>}
      </>}
      {tab==='cycle'&&<><div className="solar-toolbar"><label>起始年 <input type="number" min="1749" max={toYear} value={fromYear} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))setFromYear(e.target.valueAsNumber);}}/></label><label>结束年 <input type="number" min={fromYear} max={currentYear} value={toYear} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))setToYear(e.target.valueAsNumber);}}/></label><button onClick={()=>{setFromYear(1749);setToYear(currentYear);}}>全部历史</button><button onClick={()=>csv(cycleRows,'solar-cycle')}>导出月序列 CSV</button></div><div className="solar-grid"><div className="solar-card"><Chart rows={cycleRows} field="ssn" label="月黑子数" unit="" source={source}/></div><div className="solar-card"><Chart rows={cycleRows} field="f107" label="月 F10.7 射电通量" unit="sfu" source={source}/></div></div></>}
    </>}
    {tab==='daylight'&&<><p className="solar-note">点位 {point.lat.toFixed(3)}°, {point.lon.toFixed(3)}° · 日长为天文计算（太阳上缘/标准折射角近似），不等于气象实测日照时数；不含建筑与地形遮挡。</p><div className="solar-kpis"><div>当前太阳高度（历算）<strong>{fmt(solarElevation(point.lat,point.lon,now))}°</strong></div><div>今日天文日长<strong>{fmt(daylightHours(point.lat,sun.lat))} 小时</strong></div><div>当前太阳直射点<strong>{fmt(sun.lat)}°, {fmt(sun.lon)}°</strong></div></div><div className="solar-grid"><div className="solar-card"><Chart rows={localDays} field="value" label={`${year} 年天文日长`} unit="小时" source="GGIP 现有太阳历算 · 标准折射近似，非实测"/><button onClick={()=>csv(localDays,`daylight-${year}`)}>导出天文日长</button></div>{data&&<div className="solar-card"><Chart rows={data.rows ?? []} field="value" label="地表水平面日总辐照（历史）" unit={data.unit ?? 'kWh/m²/day'} source={source}/><button onClick={()=>csv(data.rows ?? [],`irradiance-${year}`)}>导出辐照 CSV</button></div>}</div></>}
    <p className="solar-note">太阳风、CME、耀斑、地磁暴是不同物理量/事件；未对地球经纬度强行落点，也未根据事件同步发生自动推断因果。历史直射点定位不改变场景当前光照时间。可拖动窗口边缘扩大，图表复用气象/分析模块的交互框架，支持悬停、刷选、数据表和导出。</p>
  </div>;
}
export default function SolarWorkspace(){const open=useSolarStore(s=>s.open);if(!open)return null;return <FloatingPanel title="太阳与空间天气 · 观测 / 历史 / 日照分析" ariaLabel="太阳与空间天气工作区" geom={geom} minW={390} minH={400} onClose={()=>useSolarStore.getState().close()}>{()=> <SolarContent/>}</FloatingPanel>;}
