import httpx
import pytest
from fastapi import HTTPException
from app.api.v1 import photos

@pytest.fixture(autouse=True)
def reset():
    photos._json_cache.clear()
    photos._image_cache.clear()

def transport(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(photos.httpx, "AsyncClient", lambda **kw: real(**{**kw, "transport": httpx.MockTransport(handler)}))

def feature(title, lon=114.17, lat=22.32, **extra):
    return {"properties": {"imageTitle": title, **extra}, "geometry": {"coordinates": [lon, lat]}}

def test_file_names_cannot_turn_image_endpoint_into_arbitrary_url_fetch():
    for name in ["https://evil.test/x.jpg", "../x.jpg", "a\\x.jpg", "x.jpg\r\nBad:yes", "x.html"]:
        with pytest.raises(HTTPException):
            photos._filename(name)
    assert photos._filename("File:Hong Kong.jpg") == "Hong_Kong.jpg"

def test_normalization_deduplicates_and_rejects_foreign_image_hosts():
    raw = {"features": [feature("A.jpg"), feature("A.jpg"), feature("https://evil.test/B.jpg"), feature("https://data.osmand.net/wikimedia/images-1280/a/ab/C.jpg", author="<b>Alice</b>", license="CC-BY-SA-4.0")]}
    result = photos._normalize(raw, 22.32, 114.17, 5, 30, located=True)
    assert [x["title"] for x in result] == ["A.jpg", "C.jpg"]
    assert result[1]["author"] == "Alice"
    assert result[1]["license_url"] == "https://creativecommons.org/licenses/by-sa/4.0/"

def test_geo_photos_outside_radius_are_not_mislabeled_as_local():
    raw = {"features": [feature("Near.jpg"), feature("Far.jpg", lon=0, lat=0)]}
    assert len(photos._normalize(raw, 22.32, 114.17, 1, 30, located=True)) == 1

def test_date_line_bounds_split_into_valid_longitude_ranges():
    bounds = photos._bounds(0, 179.99, 20)
    assert len(bounds) == 2
    assert all(-180 <= west < east <= 180 for _, _, west, east in bounds)

@pytest.mark.asyncio
async def test_upstream_failure_is_not_cached_as_empty(monkeypatch):
    online = False
    def handler(req):
        return httpx.Response(200, json={"features": []}) if online else httpx.Response(503)
    transport(monkeypatch, handler)
    with pytest.raises(HTTPException):
        await photos._get_json("https://osmand.net/routing/search/get-wiki-images", {}, "test")
    assert "test" not in photos._json_cache
    online = True
    assert await photos._get_json("https://osmand.net/routing/search/get-wiki-images", {}, "test") == {"features": []}

@pytest.mark.asyncio
async def test_metadata_is_plain_text_and_original_media_url_is_validated(monkeypatch):
    def handler(req):
        return httpx.Response(200, json={"query": {"pages": {"1": {"imageinfo": [{"url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/A.jpg", "width": 1000, "height": 600, "extmetadata": {"Artist": {"value": '<a href="https://evil.test">Alice</a>'}, "LicenseShortName": {"value": "CC BY 4.0"}, "LicenseUrl": {"value": "https://creativecommons.org/licenses/by/4.0/"}, "ImageDescription": {"value": "<p>A skyline</p>"}}}]}}}})
    transport(monkeypatch, handler)
    result = await photos._info("A.jpg")
    assert result["author"] == "Alice"
    assert result["description"] == "A skyline"
    assert result["width"] == 1000

@pytest.mark.asyncio
async def test_image_proxy_rejects_non_image_responses(monkeypatch):
    transport(monkeypatch, lambda req: httpx.Response(200, text="not an image"))
    with pytest.raises(HTTPException):
        await photos._read_image("https://data.osmand.net/wikimedia/images-1280/a/ab/A.jpg", {})

@pytest.mark.asyncio
async def test_image_proxy_enforces_size_budget(monkeypatch):
    transport(monkeypatch, lambda req: httpx.Response(200, headers={"content-type": "image/jpeg", "content-length": str(photos.MAX_IMAGE_BYTES + 1)}, content=b"small"))
    with pytest.raises(HTTPException) as error:
        await photos._read_image("https://data.osmand.net/wikimedia/images-1280/a/ab/A.jpg", {})
    assert error.value.status_code == 413
