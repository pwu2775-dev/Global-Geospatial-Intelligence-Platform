from app.services.airport_runways import parse_runway
import httpx
import json
import pytest
from app.api.v1 import places


def test_preserves_geometry_zero_north_and_units():
    row = {"le_ident": "36", "he_ident": "18", "width_ft": "150", "length_ft": "10000",
           "le_latitude_deg": "0", "le_longitude_deg": "0", "he_latitude_deg": "0.02", "he_longitude_deg": "0",
           "le_heading_degT": "0", "he_heading_degT": "180", "le_elevation_ft": "120", "le_displaced_threshold_ft": "500"}
    result = parse_runway(row)
    assert result['geometry_available'] is True
    assert result['le_heading_degT'] == 0
    assert result['le_elevation_ft'] == 120
    assert result['le_displaced_threshold_ft'] == 500
    assert result['width_ft'] == 150


def test_missing_values_are_not_guessed_from_runway_numbers():
    result = parse_runway({'le_ident': '02', 'he_ident': '20', 'width_ft': '150', 'le_heading_degT': 'nan'})
    assert result['geometry_available'] is False
    assert result['le_heading_degT'] is None
    assert result['le_latitude_deg'] is None


def test_closed_flag_and_invalid_geometry_are_retained():
    result = parse_runway({'closed': '1', 'le_latitude_deg': '100', 'le_longitude_deg': 'inf'})
    assert result['closed'] is True
    assert result['le_latitude_deg'] is None


@pytest.mark.asyncio
async def test_legacy_disk_cache_does_not_invent_geometry(monkeypatch):
    class Offline:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def get(self, url): raise httpx.ConnectError('offline')
    monkeypatch.setattr(places.httpx, 'AsyncClient', Offline)
    monkeypatch.setattr(places, '_ap_cache', {'ts': 0, 'major': None, 'full': None, 'runways': None})
    fc = json.dumps({'type': 'FeatureCollection', 'features': []})
    legacy = {'major': fc, 'full': fc, 'runways': {'TEST': [{'le': '02', 'he': '20', 'length_ft': 6000}]}}
    monkeypatch.setattr(places, '_disk_load', lambda _: json.dumps(legacy).encode())
    result = await places.get_airport_runways('TEST')
    assert result['schema_version'] == 1
    assert result['runways'][0].get('le_heading_degT') is None
    assert result['runways'][0]['le'] == '02'
