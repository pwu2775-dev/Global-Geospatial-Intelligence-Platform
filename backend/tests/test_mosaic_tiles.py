import httpx
import pytest
from app.services import mosaic_tiles as tiles

@pytest.fixture(autouse=True)
def clear_cache():
    tiles._cache.clear()
    yield
    tiles._cache.clear()

def install(monkeypatch, handler):
    original = httpx.AsyncClient
    monkeypatch.setattr(tiles.httpx, 'AsyncClient', lambda **kw: original(transport=httpx.MockTransport(handler), **kw))

async def test_missing_tile_status_survives_upstream_without_cors(monkeypatch):
    def handler(request):
        assert str(request.url).startswith('https://server.arcgisonline.com/')
        assert request.url.params['blankTile'] == 'false'
        return httpx.Response(404, text='not found')
    install(monkeypatch, handler)
    assert (await tiles.export_tile('esri',19,354713,186541,None)).status_code == 404

async def test_valid_image_is_cached_and_returned(monkeypatch):
    calls=[]
    def handler(request):
        calls.append(request)
        return httpx.Response(200, content=b'image', headers={'Content-Type':'image/jpeg'})
    install(monkeypatch,handler)
    first=await tiles.export_tile('esri',17,88700,46600,None)
    second=await tiles.export_tile('esri',17,88700,46600,None)
    assert first.body == second.body == b'image'
    assert first.status_code == 200 and len(calls) == 1

async def test_forbidden_release_is_not_disguised_as_missing(monkeypatch):
    install(monkeypatch,lambda r:httpx.Response(403))
    result=await tiles.export_tile('wayback',19,354713,186541,26334)
    assert result.status_code == 403
    assert b'403' in result.body

@pytest.mark.parametrize('source,z,x,y,release', [('other',1,0,0,None),('esri',20,0,0,None),('esri',1,2,0,None),('wayback',1,0,0,None)])
async def test_only_fixed_sources_and_valid_coordinates_are_accepted(source,z,x,y,release):
    assert (await tiles.export_tile(source,z,x,y,release)).status_code == 400

async def test_non_image_and_large_responses_rejected(monkeypatch):
    install(monkeypatch,lambda r:httpx.Response(200,text='blocked'))
    assert (await tiles.export_tile('esri',1,0,0,None)).status_code == 502

async def test_oversized_tile_rejected(monkeypatch):
    install(monkeypatch,lambda r:httpx.Response(200,content=b'x'*(2*1024*1024+1),headers={'Content-Type':'image/jpeg'}))
    assert (await tiles.export_tile('esri',1,0,0,None)).status_code == 502
