import httpx
from app.api.v1 import map as map_api


async def test_cloud_proxy_validates_format_and_caches(monkeypatch):
    map_api._cache.pop("global-cloud-image", None)
    real_client = httpx.AsyncClient
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(200, content=b"\xff\xd8\xfftest-cloud")

    monkeypatch.setattr(map_api.httpx, "AsyncClient", lambda **kw: real_client(**kw, transport=httpx.MockTransport(handler)))
    first = await map_api.global_cloud_image()
    second = await map_api.global_cloud_image()
    assert first.body == second.body == b"\xff\xd8\xfftest-cloud"
    assert len(calls) == 1
    assert first.media_type == "image/jpeg"
    map_api._cache.pop("global-cloud-image", None)


async def test_cloud_proxy_does_not_serve_html_as_a_cloud_map(monkeypatch):
    map_api._cache.pop("global-cloud-image", None)
    real_client = httpx.AsyncClient
    monkeypatch.setattr(map_api.httpx, "AsyncClient", lambda **kw: real_client(**kw, transport=httpx.MockTransport(lambda req: httpx.Response(200, content=b"<html>error</html>"))))
    assert (await map_api.global_cloud_image()).status_code == 502
    assert "global-cloud-image" not in map_api._cache
