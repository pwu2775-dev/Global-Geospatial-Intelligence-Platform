from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Query
from app.services import solar
from app.api.v1._errors import upstream_error

router=APIRouter(prefix='/solar',tags=['space'])

def valid_year(year,minimum):
    if not minimum<=year<=datetime.now(timezone.utc).year:
        from fastapi import HTTPException
        raise HTTPException(422,f'年份须为 {minimum} 至当前年份')

async def serve(call):
    try:return await call
    except Exception:
        return upstream_error({'error':'太阳数据源当前不可用，请稍后重试；未将缺失显示为零'})

@router.get('/realtime')
async def realtime():return await serve(solar.realtime())

@router.get('/events')
async def events(year:int=Query(...),kind:Literal['CME','FLR','HSS','GST','IPS','SEP']='CME'):
    valid_year(year,2010)
    return await serve(solar.events(year,kind))

@router.get('/history')
async def history(year:int=Query(...),threshold:int=Query(600,ge=400,le=1000)):
    valid_year(year,1963)
    return await serve(solar.history(year,threshold))

@router.get('/cycle')
async def cycle():return await serve(solar.cycle())

@router.get('/irradiance')
async def irradiance(year:int=Query(...),lat:float=Query(...,ge=-90,le=90),lon:float=Query(...,ge=-180,le=180)):
    valid_year(year,1984)
    return await serve(solar.irradiance(year,lat,lon))
