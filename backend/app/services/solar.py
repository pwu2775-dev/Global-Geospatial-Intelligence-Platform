"""Solar observations and catalogs. Fixed public sources; no inferred eruption locations."""
from __future__ import annotations
import asyncio
import calendar
import weakref
from collections import OrderedDict, defaultdict
from datetime import datetime, timedelta, timezone
import math
import time
import httpx

DONKI = "https://ccmc.gsfc.nasa.gov/DONKI/WS/get"
OMNI = "https://omniweb.gsfc.nasa.gov/cgi/nx1.cgi"
SWPC = "https://services.swpc.noaa.gov"
POWER = "https://power.larc.nasa.gov/api/temporal/daily/point"
KINDS = {"CME", "FLR", "HSS", "GST", "IPS", "SEP"}
_cache: OrderedDict = OrderedDict()
_pending: dict = {}
# 并发上限信号量按事件循环懒创建：模块级 asyncio.Semaphore 会在第一次 acquire 时
# 绑定到那个循环，uvicorn --reload / pytest 多循环场景再 acquire 会炸
# （"is bound to a different event loop"，审查报告 2.37）
_slots_loops: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore]" = weakref.WeakKeyDictionary()


def _slots() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    sem = _slots_loops.get(loop)
    if sem is None:
        sem = asyncio.Semaphore(3)
        _slots_loops[loop] = sem
    return sem

def stamp():
    return datetime.now(timezone.utc).isoformat()

def number(value, fill=None):
    try:
        n = float(value)
        return n if math.isfinite(n) and n != fill else None
    except (ValueError, TypeError):
        return None

async def fetch(url, params=None, text=False, form=None):
    async with _slots():
        async with httpx.AsyncClient(timeout=45, follow_redirects=True) as c:
            async with c.stream("POST" if form else "GET", url, params=params, content=form, headers={"Content-Type":"application/x-www-form-urlencoded"} if form else None) as r:
                r.raise_for_status()
                buf=bytearray()
                async for chunk in r.aiter_bytes():
                    buf.extend(chunk)
                    if len(buf)>24*1024*1024: raise ValueError("上游响应超出安全大小")
    if text: return buf.decode('utf-8')
    import json
    return json.loads(buf)

async def cached(key, ttl, build):
    hit=_cache.get(key)
    if hit and time.monotonic()-hit[0]<ttl:
        _cache.move_to_end(key); return hit[1]
    if key not in _pending:
        async def run():
            try:
                result=await build()
                _cache[key]=(time.monotonic(),result)
                while len(_cache)>16: _cache.popitem(last=False)
                return result
            finally: _pending.pop(key,None)
        _pending[key]=asyncio.create_task(run())
    return await asyncio.shield(_pending[key])

def normalize_events(payload, kind, year):
    if not isinstance(payload,list): raise ValueError("DONKI 返回非事件目录")
    events={}
    for row in payload:
        if row.get('catalog') not in (None,'M2M_CATALOG','SWRC_CATALOG'): continue
        when=row.get('startTime') or row.get('beginTime') or row.get('eventTime')
        if not isinstance(when,str) or not when.startswith(str(year)): continue
        ident=next((row.get(k) for k in ('activityID','flrID','hssID','gstID','ipsID','sepID') if row.get(k)),None)
        if not ident: continue
        analyses=row.get('cmeAnalyses') or []
        a=next((a for a in analyses if a.get('isMostAccurate')), analyses[0] if analyses else {})
        kp=[number(k.get('kpIndex')) for k in (row.get('allKpIndex') or [])]
        kp=[k for k in kp if k is not None]
        events[ident]={'id':ident,'time':when,'peak':row.get('peakTime'),'end':row.get('endTime'),
            'kind':kind,'catalog':row.get('catalog'),'class':row.get('classType'),
            'speed':number(a.get('speed')),'half_angle':number(a.get('halfAngle')),
            'solar_latitude':number(a.get('latitude')),'solar_longitude':number(a.get('longitude')),
            'analysis_most_accurate':a.get('isMostAccurate'),'analysis_method':a.get('measurementTechnique'),
            'source_location':row.get('sourceLocation') or None,'active_region':row.get('activeRegionNum'),
            'kp':max(kp) if kp else None,'note':row.get('note') or a.get('note') or None,
            'instruments':[i.get('displayName') for i in row.get('instruments') or [] if i.get('displayName')],
            'linked':[e['activityID'] for e in row.get('linkedEvents') or [] if e.get('activityID')],
            'url':row.get('link')}
    ordered=sorted(events.values(),key=lambda e:e['time'],reverse=True)
    monthly=[{'period':f'{year}-{m:02d}','value':sum(e['time'].startswith(f'{year}-{m:02d}') for e in ordered)} for m in range(1,13)]
    now=datetime.now(timezone.utc)
    for r in monthly:
        if r['period']>now.strftime('%Y-%m'): r['value']=None
    return {'year':year,'kind':kind,'count':len(ordered),'events':ordered,'monthly':monthly,
        'source':'NASA CCMC DONKI · M2M_CATALOG','source_url':'https://ccmc.gsfc.nasa.gov/DONKI/',
        'fetched_at':stamp(),'note':'目录记录数，不代表完整太阳活动发生率。关联事件来自目录，不等于已证实因果；CME 方向为太阳坐标，不是地球坐标。'}

async def events(year,kind):
    async def build():
        today=datetime.now(timezone.utc).date()
        async def month(m):
            start=f'{year}-{m:02d}-01'
            end=min(f'{year}-{m:02d}-{calendar.monthrange(year,m)[1]:02d}',today.isoformat())
            return await fetch(f'{DONKI}/{kind}',{'startDate':start,'endDate':end,'catalog':'ALL'})
        # DONKI explicitly rejects intervals longer than 60 days. A calendar month is bounded.
        results=await asyncio.gather(*(month(m) for m in range(1,(today.month if year==today.year else 12)+1)))
        if any(not isinstance(r,list) for r in results): raise ValueError('DONKI 月目录格式无效')
        return normalize_events([event for rows in results for event in rows],kind,year)
    return await cached(('events',year,kind),10800,build)

def parse_omni(text,year,threshold):
    hours={}
    fields={'speed':(24,9999),'density':(23,999.9),'bz':(16,999.9),'kp':(38,99),'dst':(40,99999)}
    import re, html
    match=re.search(r'<pre>(.*?)</pre>',text,re.S|re.I)
    if match: text=html.unescape(match.group(1))
    for line in text.splitlines():
        cols=line.split()
        if len(cols)!=8 and len(cols)<41: continue
        try:
            y,d,h=map(int,cols[:3])
            if y!=year or not 1<=d<=365+calendar.isleap(year) or not 0<=h<=23: continue
            when=datetime(y,1,1,tzinfo=timezone.utc)+timedelta(days=d-1,hours=h)
        except (ValueError,OverflowError): continue
        selected={'bz':(3,999.9),'density':(4,999.9),'speed':(5,9999),'kp':(6,99),'dst':(7,99999)} if len(cols)==8 else fields
        vals={key:number(cols[i],fill) for key,(i,fill) in selected.items()}
        if vals['kp'] is not None: vals['kp']/=10
        hours[when]={'time':when.isoformat(),**vals}
    if not hours: raise ValueError("OMNI 年度文件无可解析记录")
    daily=defaultdict(list)
    for t,row in sorted(hours.items()): daily[t.date().isoformat()].append(row)
    days=[]
    for date,rows in daily.items():
        d={'period':date,'speed_hours':sum(r['speed'] is not None for r in rows)}
        for key in fields:
            vals=[r[key] for r in rows if r[key] is not None]
            d[key]=(max(vals) if key=='kp' else min(vals) if key=='dst' else sum(vals)/len(vals)) if vals else None
        d['speed_max']=max((r['speed'] for r in rows if r['speed'] is not None),default=None)
        days.append(d)
    episodes=[]; run=[]; prev=None
    def flush():
        if len(run)>=3: episodes.append({'start':run[0]['time'],'end':run[-1]['time'],'hours':len(run),'peak_speed':max(r['speed'] for r in run)})
    for t,row in sorted(hours.items()):
        if prev is not None and t-prev!=timedelta(hours=1): flush();run=[]
        if row['speed'] is not None and row['speed']>=threshold: run.append(row)
        else: flush();run=[]
        prev=t
    flush()
    return {'year':year,'days':days,'episodes':sorted(episodes,key=lambda e:e['peak_speed'],reverse=True),
        'threshold':threshold,'valid_speed_hours':sum(r['speed'] is not None for r in hours.values()),
        'expected_hours':(365+calendar.isleap(year))*24,'source':'NASA OMNI2 · 近地小时平均',
        'source_url':'https://omniweb.gsfc.nasa.gov/html/ow_data.html','fetched_at':stamp(),
        'note':'日曲线：速度/密度/Bz 为有效小时均值，Kp 为日最大、Dst 为日最小。高速区间为连续至少3个有效小时达到自定阈值，不是官方爆发事件；缺测会中断区间，所选年界可截断持续过程。OMNI 已校时至近地，部分指数为临时值；当前年份序列尚未完成。'}

async def history(year,threshold):
    async def build():
        end=min(f'{year}1231',datetime.now(timezone.utc).strftime('%Y%m%d'))
        form=f'activity=retrieve&res=hour&spacecraft=omni2&start_date={year}0101&end_date={end}&vars=16&vars=23&vars=24&vars=38&vars=40'
        text=await cached(('omni_raw',year),21600,lambda:fetch(OMNI,text=True,form=form))
        return parse_omni(text,year,threshold)
    return await cached(('history',year,threshold),21600,build)

def parse_realtime(payload,kind):
    if not isinstance(payload,list): raise ValueError("NOAA 返回非序列")
    rows={}
    for r in payload:
        if r.get('active') is not True or not r.get('time_tag'): continue
        if r.get('overall_quality') not in (None,0): continue
        vals={'speed':number(r.get('proton_speed')),'density':number(r.get('proton_density'))} if kind=='wind' else {'bt':number(r.get('bt')),'bz':number(r.get('bz_gsm'))}
        when=r['time_tag'].removesuffix('Z')+'Z'
        rows[when]={'time':when,'spacecraft':r.get('source'),**vals}
    ordered=sorted(rows.values(),key=lambda r:r['time'])
    if not ordered: raise ValueError("NOAA 当前无有效主用探测器数据")
    return ordered

async def realtime():
    async def build():
        async def get(kind,name):
            rows=parse_realtime(await fetch(f'{SWPC}/json/rtsw/{name}'),kind)
            sample=rows[::5]
            if sample[-1]!=rows[-1]:sample.append(rows[-1])
            return {'rows':sample,'latest':rows[-1]}
        results=await asyncio.gather(get('wind','rtsw_wind_1m.json'),get('mag','rtsw_mag_1m.json'),return_exceptions=True)
        out={'source':'NOAA SWPC · 主用探测器','source_url':'https://www.swpc.noaa.gov/products/real-time-solar-wind','fetched_at':stamp(),'errors':{},'note':'L1/近实时观测，与已传播至近地的 OMNI 历史序列口径不同；保留观测时间与探测器，曲线每5条抽取一点。'}
        for key,value in zip(('wind','mag'),results):
            out[key]=None if isinstance(value,Exception) else value
            if isinstance(value,Exception):out['errors'][key]='该上游数据暂不可用'
        if len(out['errors'])==2:raise ValueError('NOAA 太阳风和磁场均暂不可用')
        return out
    return await cached(('realtime',),300,build)

def parse_cycle(payload):
    if not isinstance(payload,list):raise ValueError('NOAA 周期响应无效')
    return [{'period':r['time-tag'],'ssn':number(r.get('ssn')) if number(r.get('ssn')) is not None and number(r.get('ssn'))>=0 else None,
        'f107':number(r.get('f10.7')) if number(r.get('f10.7')) is not None and number(r.get('f10.7'))>=0 else None} for r in payload if isinstance(r.get('time-tag'),str)]

async def cycle():
    async def build():
        rows=parse_cycle(await fetch(f'{SWPC}/json/solar-cycle/observed-solar-cycle-indices.json'))
        return {'rows':rows,'source':'NOAA SWPC · SILSO 黑子数 / F10.7','source_url':'https://www.swpc.noaa.gov/products/solar-cycle-progression','fetched_at':stamp(),'note':'历史月观测值，不含预测；黑子数和射电通量不是地面辐照强度。'}
    return await cached(('cycle',),86400,build)

def parse_irradiance(payload):
    vals=payload.get('properties',{}).get('parameter',{}).get('ALLSKY_SFC_SW_DWN')
    if not isinstance(vals,dict):raise ValueError('NASA POWER 缺少辐照序列')
    rows=[{'period':f'{d[:4]}-{d[4:6]}-{d[6:8]}','value':number(v,-999)} for d,v in sorted(vals.items())]
    return {'rows':rows,'unit':payload.get('parameters',{}).get('ALLSKY_SFC_SW_DWN',{}).get('units','kWh/m²/day')}

async def irradiance(year,lat,lon):
    lat,lon=round(lat,3),round(lon,3)
    async def build():
        end=min(f'{year}1231',datetime.now(timezone.utc).strftime('%Y%m%d'))
        parsed=parse_irradiance(await fetch(POWER,{'start':f'{year}0101','end':end,'latitude':lat,'longitude':lon,'community':'RE','parameters':'ALLSKY_SFC_SW_DWN','format':'JSON','time-standard':'UTC'}))
        return {**parsed,'lat':lat,'lon':lon,'year':year,'source':'NASA POWER · 全天空水平面日总辐照','source_url':'https://power.larc.nasa.gov/docs/services/api/temporal/daily/','fetched_at':stamp(),'note':'UTC 日总辐照，模型/再分析估算，非现场实测日照时数。与现有2001–2020气候态和 Global Solar Atlas 长期平均分开。'}
    return await cached(('irradiance',year,lat,lon),86400,build)
