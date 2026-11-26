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
import { useCatalog } from '../../i18n/catalog';
import { useI18n } from '../../i18n/createI18n';
import { SOLAR_KIND_ID, SOLAR_WORKSPACE_TEXT } from '../../i18n/catalogs/solarWorkspaceUi';
import './solar.css';

type SeriesRow = { period?: string; time?: string; spacecraft?: string | null; [key: string]: number | string | null | undefined };
interface SolarEvent { id:string; time:string; peak:string|null; end:string|null; kind:string; class:string|null; speed:number|null; kp:number|null; note:string|null; url:string|null; instruments:string[]; linked:string[]; source_location:string|null; active_region:number|null; solar_latitude:number|null; solar_longitude:number|null; half_angle:number|null; analysis_method:string|null; analysis_most_accurate:boolean|null }
interface SolarData { source:string; source_url:string; fetched_at:string; note:string; year?:number; count?:number; events?:SolarEvent[]; monthly?:SeriesRow[]; rows?:SeriesRow[]; days?:SeriesRow[]; episodes?:{start:string;end:string;hours:number;peak_speed:number}[]; threshold?:number; valid_speed_hours?:number; expected_hours?:number; unit?:string; errors?:Record<string,string>; wind?:{rows:SeriesRow[];latest:SeriesRow}|null; mag?:{rows:SeriesRow[];latest:SeriesRow}|null }
const geom = makePanelGeom(1060,760,45);
const fmt = (value: unknown, digits=1, locale='zh-CN') => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(locale,{maximumFractionDigits:digits}) : '—';
function csv(rows: object[], label: string) {
  const u=URL.createObjectURL(new Blob([solarCsv(rows as Record<string,unknown>[])],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=u;a.download=`ggip-solar-${label}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function Chart({ rows, field, label, unit, source, select }: { rows:SeriesRow[];field:string;label:string;unit:string;source:string;select?:(period:string)=>void }) {
  return <MacroTrendChart key={label} times={rows.map(r=>String(r.period ?? r.time))} values={rows.map(r=>typeof r[field]==='number'?r[field] as number:null)} label={label} unit={unit} source={source} onSelectPeriod={select}/>;
}
function SolarContent() {
  const {tab,setTab}=useSolarStore();
  const tx=useCatalog(SOLAR_WORKSPACE_TEXT,'solarWorkspace');
  const {language}=useI18n();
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
      .catch(e=>{if(!c.signal.aborted)setError(e.response?.data?.error || tx('errorFallback'));})
      .finally(()=>{if(!c.signal.aborted)setLoading(false);});
    return()=>c.abort();
  },[tab,year,threshold,kind,point.lat,point.lon,nonce,minimumYear,tx]);
  useEffect(()=>{if(tab!=='realtime')return;const timer=setInterval(()=>{if(!document.hidden)setNonce(n=>n+1);},300000);return()=>clearInterval(timer);},[tab]);
  useEffect(()=>{if(!['daylight','realtime'].includes(tab))return;const update=()=>{if(!document.hidden)setClock(Date.now());};update();const timer=setInterval(update,30000);document.addEventListener('visibilitychange',update);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};},[tab]);
  const localDays=useMemo(()=>annualDaylight(year,point.lat),[year,point.lat]);
  const events=useMemo(()=> (data?.events ?? []).filter(e=>(!eventMonth || e.time.startsWith(eventMonth)) && (!query || JSON.stringify(e).toLowerCase().includes(query.toLowerCase())) && (kind!=='FLR'||!minClass||(minClass==='M'?/^[MX]/.test(e.class ?? ''):/^X/.test(e.class ?? ''))) && (kind!=='CME'||!minSpeed||(e.speed!=null&&e.speed>=minSpeed))),[data,query,eventMonth,kind,minClass,minSpeed]);
  const cycleRows=useMemo(()=>(data?.rows ?? []).filter(r=>Number(String(r.period).slice(0,4))>=fromYear && Number(String(r.period).slice(0,4))<=toYear),[data,fromYear,toYear]);
  const source=data?`${data.source} · UTC · ${tx('missingNoZero')}`:'';
  const now=clock,sun=subsolarInfo(now);
  const tabs: [SolarTab,string][] = [['realtime',tx('tabRealtime')],['history',tx('tabHistory')],['events',tx('tabEvents')],['cycle',tx('tabCycle')],['daylight',tx('tabDaylight')]];
  const kindLabel=(id:string)=>tx(SOLAR_KIND_ID[id] ?? id);
  const locatePoint=async(lat:number,lon:number,zoom:number)=>{
    if(flightActive()){setError(tx('errorFlight'));return;}
    if(viewer&&!viewer.isDestroyed()){
      const {Cartesian3}=await import('cesium');
      if(!viewer.isDestroyed())viewer.camera.flyTo({destination:Cartesian3.fromDegrees(lon,lat,zoom<=3?12000000:30000),orientation:{heading:0,pitch:-Math.PI/2,roll:0}});
    }else useMapStore.getState().flyTo(lat,lon,zoom);
  };
  const locateSun=(time:number)=>{if(flightActive()){setError(tx('errorFlightSun'));return;}if(!Number.isFinite(time)){setError(tx('errorNoTime'));return;}const p=subsolarInfo(time);void locatePoint(p.lat,p.lon,3);useMapStore.getState().setSearchMarker({lat:p.lat,lon:p.lon,label:tx('subsolarMarker')});};
  const years=(min:number)=>Array.from({length:currentYear-min+1},(_,i)=>currentYear-i);
  return <div className="solar-workspace cl-root"><style>{CLIMATE_THEME_CSS}</style>
    <div className="solar-toolbar solar-tabs">{tabs.map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}<button style={{marginLeft:'auto'}} onClick={()=>setNonce(n=>n+1)}>{tx('refresh')}</button></div>
    <div className="solar-toolbar">{['history','events','daylight'].includes(tab)&&<label>{tx('yearLabel')} <select aria-label={tx('yearAria')} value={year} onChange={e=>setYear(Number(e.target.value))}>{years(tab==='history'?1963:tab==='events'?2010:1984).map(y=><option key={y}>{y}</option>)}</select></label>}
      {tab==='history'&&<label>{tx('thresholdLabel')} <select aria-label={tx('thresholdAria')} value={threshold} onChange={e=>setThreshold(Number(e.target.value))}>{[400,500,600,700,800,900,1000].map(n=><option key={n} value={n}>{n} km/s</option>)}</select></label>}
      {tab==='events'&&<><label>{tx('kindLabel')} <select aria-label={tx('kindAria')} value={kind} onChange={e=>setKind(e.target.value)}>{Object.keys(SOLAR_KIND_ID).map(id=><option value={id} key={id}>{kindLabel(id)} · {id}</option>)}</select></label><input aria-label={tx('searchAria')} placeholder={tx('searchPlaceholder')} value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>{kind==='FLR'&&<label>{tx('flareFilterLabel')} <select aria-label={tx('flareFilterAria')} value={minClass} onChange={e=>{setMinClass(e.target.value);setPage(0);}}><option value="">{tx('flareAll')}</option><option value="M">{tx('flareMPlus')}</option><option value="X">{tx('flareX')}</option></select></label>}{kind==='CME'&&<label>{tx('minSpeedLabel')} <select aria-label={tx('minSpeedAria')} value={minSpeed} onChange={e=>{setMinSpeed(Number(e.target.value));setPage(0);}}>{[0,500,1000,1500,2000].map(n=><option key={n} value={n}>{n?`${n} km/s`:tx('speedAll')}</option>)}</select></label>}{eventMonth&&<button onClick={()=>setEventMonth('')}>{tx('clearMonth',{m:eventMonth})}</button>}</>}
      <button onClick={()=>locateSun(now)}>{tx('locateSubsolarNow')}</button>
    </div>
    {tab==='daylight'&&<div className="solar-toolbar"><label>{tx('latLabel')} <input aria-label={tx('latAria')} type="number" min="-90" max="90" value={Number.isFinite(lat)?lat:''} onChange={e=>setLat(e.target.valueAsNumber)}/></label><label>{tx('lonLabel')} <input aria-label={tx('lonAria')} type="number" min="-180" max="180" value={Number.isFinite(lon)?lon:''} onChange={e=>setLon(e.target.valueAsNumber)}/></label><button onClick={()=>{if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)setPoint({lat,lon});else setError(tx('errorLatLon'));}}>{tx('queryPoint')}</button><button onClick={()=>{const s=useMapStore.getState();setLat(s.latitude);setLon(s.longitude);setPoint({lat:s.latitude,lon:s.longitude});}}>{tx('useMapCenter')}</button><button onClick={()=>void locatePoint(point.lat,point.lon,7)}>{tx('locateSamplePoint')}</button></div>}
    {loading&&<p role="status">{tx('loadingMsg')}</p>}
    {error&&<div role="alert" className="solar-error">{error}</div>}
    {data&&<><p className="solar-note"><a href={data.source_url} target="_blank" rel="noreferrer">{data.source}</a> · {tx('fetchedAtLine',{t:data.fetched_at})}</p><p className="solar-note">{data.note}</p>
      {tab==='realtime'&&<>
        {data.wind?.latest.time&&now-Date.parse(String(data.wind.latest.time))>1800000&&<p role="status" className="solar-note">{tx('windLagWarn')}</p>}
        <div className="solar-kpis">{[[tx('kpiWindSpeed'),data.wind?.latest.speed,'km/s'],[tx('kpiDensity'),data.wind?.latest.density,'cm⁻³'],[tx('kpiBt'),data.mag?.latest.bt,'nT'],[tx('kpiBz'),data.mag?.latest.bz,'nT']].map(([label,value,unit])=><div key={String(label)}>{String(label)}<strong>{fmt(value,1,language)} {String(unit)}</strong></div>)}</div>
        <div className="solar-grid">{data.wind?<div className="solar-card"><p className="solar-note">{tx('spacecraftObs',{sc:String(data.wind.latest.spacecraft ?? '—'),t:String(data.wind.latest.time)})}</p><Chart rows={data.wind.rows} field="speed" label={tx('chartWindSpeed')} unit="km/s" source={source}/><Chart rows={data.wind.rows} field="density" label={tx('chartDensity')} unit="cm⁻³" source={source}/><button onClick={()=>csv(data.wind!.rows,'wind')}>{tx('exportObsCsv')}</button></div>:<p role="alert">{tx('windUnavailable')}</p>}{data.mag?<div className="solar-card"><p className="solar-note">{tx('spacecraftObs',{sc:String(data.mag.latest.spacecraft ?? '—'),t:String(data.mag.latest.time)})}</p><Chart rows={data.mag.rows} field="bz" label={tx('chartBz')} unit="nT" source={source}/><Chart rows={data.mag.rows} field="bt" label={tx('chartBt')} unit="nT" source={source}/></div>:<p role="alert">{tx('magUnavailable')}</p>}</div>
      </>}
      {tab==='history'&&<>
        <div className="solar-kpis"><div>{tx('kpiValidHours')}<strong>{fmt(data.valid_speed_hours,0,language)} / {fmt(data.expected_hours,0,language)} {tx('hoursUnit')}</strong></div><div>{tx('kpiEpisodes')}<strong>{fmt(data.episodes?.length ?? 0,0,language)}</strong></div></div>
        <div className="solar-toolbar"><button onClick={()=>csv(data.days ?? [],`omni-${year}`)}>{tx('exportDaysCsv')}</button><button onClick={()=>csv(data.episodes ?? [],`fast-stream-${year}`)}>{tx('exportEpisodesCsv')}</button></div>
        <div className="solar-grid">{[['speed',tx('chartDaySpeed'),'km/s'],['speed_max',tx('chartDaySpeedMax'),'km/s'],['bz',tx('chartDayBz'),'nT'],['kp',tx('chartDayKpMax'),''],['dst',tx('chartDayDstMin'),'nT'],['density',tx('chartDayDensity'),'cm⁻³']].map(([field,label,unit])=><div className="solar-card" key={field}><Chart rows={data.days ?? []} field={field} label={label} unit={unit} source={source}/></div>)}</div>
        <h3>{tx('episodesTitle')}</h3><div className="solar-tablescroll"><table className="solar-table"><thead><tr><th>{tx('thStart')}</th><th>{tx('thEndHour')}</th><th>{tx('thHours')}</th><th>{tx('thPeak')}</th></tr></thead><tbody>{(data.episodes ?? []).slice(0,100).map(e=><tr key={e.start}><td>{e.start}</td><td>{e.end}</td><td>{e.hours}</td><td>{fmt(e.peak_speed,1,language)}</td></tr>)}</tbody></table></div>
      </>}
      {tab==='events'&&<>
        <div className="solar-toolbar"><strong>{tx('eventsSummary',{year,kind:kindLabel(kind),total:data.count ?? 0,n:events.length})}</strong><button onClick={()=>csv(events,`${kind}-${year}`)}>{tx('exportEventsCsv')}</button></div>
        <Chart rows={data.monthly ?? []} field="value" label={tx('monthlyLabel',{kind:kindLabel(kind)})} unit={tx('monthlyUnit')} source={source} select={period=>{setEventMonth(period);setPage(0);}}/>
        <div className="solar-tablescroll"><table className="solar-table"><thead><tr><th>{tx('thTimeId')}</th><th>{tx('thClass')}</th><th>{tx('thSpeed')}</th><th>{tx('thKp')}</th></tr></thead><tbody>{events.slice(page*50,page*50+50).map(e=><tr key={e.id}><td><button aria-pressed={selected?.id===e.id} onClick={()=>setSelected(e)}>{e.time} · {e.id}</button></td><td>{e.class ?? '—'}</td><td>{fmt(e.speed,1,language)}</td><td>{fmt(e.kp,1,language)}</td></tr>)}</tbody></table>{!events.length&&<p>{tx('noEvents')}</p>}</div>
        <div className="solar-toolbar"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>{tx('prevPage')}</button><span>{page+1} / {Math.max(1,Math.ceil(events.length/50))}</span><button disabled={(page+1)*50>=events.length} onClick={()=>setPage(p=>p+1)}>{tx('nextPage')}</button></div>
        {selected&&<section className="solar-card solar-detail"><h3>{selected.id}</h3><dl><dt>{tx('dtStartPeakEnd')}</dt><dd>{selected.time} / {selected.peak ?? '—'} / {selected.end ?? '—'}</dd><dt>{tx('dtInstruments')}</dt><dd>{selected.instruments.join('、')||tx('notProvided')}</dd><dt>{tx('dtSurfaceRegion')}</dt><dd>{selected.source_location ?? tx('notProvided')} / {selected.active_region ?? '—'}</dd><dt>{tx('dtCmeDirection')}</dt><dd>{tx('dtLat')} {fmt(selected.solar_latitude,1,language)}° · {tx('dtLon')} {fmt(selected.solar_longitude,1,language)}° · {tx('dtHalfAngle')} {fmt(selected.half_angle,1,language)}° · {tx('dtMethod')} {selected.analysis_method ?? tx('notProvided')} · {tx('dtMostAccurate')} {selected.analysis_most_accurate==null?tx('notProvided'):selected.analysis_most_accurate?tx('yes'):tx('no')}</dd><dt>{tx('dtNote')}</dt><dd>{selected.note ?? tx('notProvided')}</dd><dt>{tx('dtLinked')}</dt><dd>{selected.linked.join('、')||tx('notProvided')}</dd></dl>{selected.url?.startsWith('https://ccmc.gsfc.nasa.gov/')&&<a href={selected.url} target="_blank" rel="noreferrer">{tx('nasaRecord')}</a>} <button onClick={()=>locateSun(Date.parse(selected.time))}>{tx('locateSubsolarEvent')}</button> {Date.parse(selected.time)>=Date.UTC(2010,0,1)&&<button onClick={()=>{useSolarStore.getState().close();openSolarEvent(Date.parse(selected.time)+(selected.kind==='CME'?3*3600000:0),selected.id);}}>{tx('viewInHelio')}</button>}</section>}
      </>}
      {tab==='cycle'&&<><div className="solar-toolbar"><label>{tx('fromYearLabel')} <input type="number" min="1749" max={toYear} value={fromYear} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))setFromYear(e.target.valueAsNumber);}}/></label><label>{tx('toYearLabel')} <input type="number" min={fromYear} max={currentYear} value={toYear} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))setToYear(e.target.valueAsNumber);}}/></label><button onClick={()=>{setFromYear(1749);setToYear(currentYear);}}>{tx('allHistory')}</button><button onClick={()=>csv(cycleRows,'solar-cycle')}>{tx('exportCycleCsv')}</button></div><div className="solar-grid"><div className="solar-card"><Chart rows={cycleRows} field="ssn" label={tx('chartSsn')} unit="" source={source}/></div><div className="solar-card"><Chart rows={cycleRows} field="f107" label={tx('chartF107')} unit="sfu" source={source}/></div></div></>}
    </>}
    {tab==='daylight'&&<><p className="solar-note">{tx('daylightNote',{lat:point.lat.toFixed(3),lon:point.lon.toFixed(3)})}</p><div className="solar-kpis"><div>{tx('kpiSunElevation')}<strong>{fmt(solarElevation(point.lat,point.lon,now),1,language)}°</strong></div><div>{tx('kpiDaylightToday')}<strong>{fmt(daylightHours(point.lat,sun.lat),1,language)} {tx('hoursUnit')}</strong></div><div>{tx('kpiSubsolar')}<strong>{fmt(sun.lat,1,language)}°, {fmt(sun.lon,1,language)}°</strong></div></div><div className="solar-grid"><div className="solar-card"><Chart rows={localDays} field="value" label={tx('chartDaylight',{year})} unit={tx('hoursUnit')} source={tx('daylightSource')}/><button onClick={()=>csv(localDays,`daylight-${year}`)}>{tx('exportDaylight')}</button></div>{data&&<div className="solar-card"><Chart rows={data.rows ?? []} field="value" label={tx('chartIrradiance')} unit={data.unit ?? 'kWh/m²/day'} source={source}/><button onClick={()=>csv(data.rows ?? [],`irradiance-${year}`)}>{tx('exportIrradiance')}</button></div>}</div></>}
    <p className="solar-note">{tx('footNote')}</p>
  </div>;
}
export default function SolarWorkspace(){
  const tx=useCatalog(SOLAR_WORKSPACE_TEXT,'solarWorkspace');
  const open=useSolarStore(s=>s.open);
  if(!open)return null;
  return <FloatingPanel title={tx('panelTitle')} ariaLabel={tx('panelAria')} geom={geom} minW={390} minH={400} onClose={()=>useSolarStore.getState().close()}>{()=> <SolarContent/>}</FloatingPanel>;}
