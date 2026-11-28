from app.services.solar import parse_omni, normalize_events, parse_realtime, parse_cycle, parse_irradiance

def test_omni_fill_values_and_consecutive_fast_streams():
    lines=[]
    for hour in [0,1,2,4]:
        row=['999']*57; row[0:3]=['2024','1',str(hour)]
        row[24]='700';row[23]='5';row[16]='-12';row[38]='57';row[40]='-100'
        lines.append(' '.join(row))
    result=parse_omni('\n'.join(lines),2024,600)
    assert result['days'][0]['speed'] == 700
    assert result['days'][0]['kp'] == 5.7
    assert len(result['episodes']) == 1
    assert result['episodes'][0]['hours'] == 3
    assert result['valid_speed_hours'] == 4

def test_cme_uses_one_most_accurate_analysis_and_preserves_nulls():
    result=normalize_events([{'activityID':'2024-01-01T00:00-CME-001','startTime':'2024-01-01T00:00Z', 'cmeAnalyses':[{'speed':100},{'isMostAccurate':True,'speed':900,'longitude':None}], 'linkedEvents':[{'activityID':'link'}]}],'CME',2024)
    assert result['events'][0]['speed'] == 900
    assert result['events'][0]['solar_longitude'] is None
    assert result['events'][0]['linked'] == ['link']
    assert result['count'] == 1

def test_realtime_excludes_inactive_spacecraft_and_keeps_null():
    rows=[{'time_tag':'2024-01-01T00:00:00','source':'ACE','active':False,'proton_speed':999},{'time_tag':'2024-01-01T00:00:00','source':'DSCOVR','active':True,'proton_speed':400,'proton_density':None}]
    result=parse_realtime(rows,'wind')
    assert len(result)==1 and result[0]['speed']==400
    assert result[0]['density'] is None

def test_cycle_missing_not_zero_and_power_fill():
    assert parse_cycle([{'time-tag':'2024-01','ssn':-1,'f10.7':100}])[0]['ssn'] is None
    result=parse_irradiance({'properties':{'parameter':{'ALLSKY_SFC_SW_DWN':{'20240101':-999,'20240102':3}}},'parameters':{'ALLSKY_SFC_SW_DWN':{'units':'kW-hr/m^2/day'}}})
    assert result['rows'][0]['value'] is None and result['rows'][1]['value']==3

def test_official_omniweb_selected_column_response():
    r=parse_omni('<pre>Selected parameters:\nYEAR DOY HR 1 2 3 4 5\n2024 122 0 -7.9 13.6 411. 37 -19\n</pre>',2024,600)
    assert r['days'][0]['period']=='2024-05-01'
    assert r['days'][0]['speed']==411
    assert r['days'][0]['bz']==-7.9
    assert r['days'][0]['kp']==3.7

async def test_event_year_is_split_into_bounded_months(monkeypatch):
    from app.services import solar
    solar._cache.clear();calls=[]
    async def fake(url,params):
        calls.append(params);return []
    monkeypatch.setattr(solar,'fetch',fake)
    r=await solar.events(2024,'CME')
    assert len(calls)==12 and r['count']==0
    assert all(p['startDate'][:7]==p['endDate'][:7] for p in calls)
    solar._cache.clear()

async def test_solar_api_validation_and_upstream_errors(monkeypatch):
    import httpx
    from fastapi import FastAPI
    from app.api.v1.space import router
    from app.services import solar
    app=FastAPI();app.include_router(router)
    async def fail():raise ValueError('source unavailable')
    monkeypatch.setattr(solar,'realtime',fail)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
        assert (await client.get('/space/solar/realtime')).status_code==502
        assert (await client.get('/space/solar/history',params={'year':1900})).status_code==422
        assert (await client.get('/space/solar/events',params={'year':2024,'kind':'bad'})).status_code==422
        assert (await client.get('/space/solar/irradiance',params={'year':2024,'lat':100,'lon':114})).status_code==422


# ── 2.37：并发上限信号量按事件循环懒创建 ─────────────────────────────────────


def test_solar_slots_is_a_lazy_factory_not_module_semaphore():
    """模块级 asyncio.Semaphore 会绑定首个使用它的循环（--reload/pytest 多循环会炸）；
    2.37 修复后 _slots 是按循环懒创建的工厂函数。"""
    import asyncio as _asyncio
    from app.services import solar as solar_mod

    assert callable(solar_mod._slots) and not isinstance(solar_mod._slots, _asyncio.Semaphore)


async def test_solar_slots_isolated_per_event_loop():
    from app.services import solar

    import asyncio as _asyncio

    import concurrent.futures

    s1 = solar._slots()

    def other_loop_slots():
        loop = _asyncio.new_event_loop()
        try:
            return loop.run_until_complete(_slots_in_other_loop())
        finally:
            loop.close()

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as ex:
        s2 = ex.submit(other_loop_slots).result()
    assert s1 is not s2          # 各循环各一把，互不绑定
    async with s1:               # 原循环里仍可正常 acquire
        pass


async def _slots_in_other_loop():
    from app.services import solar
    return solar._slots()
