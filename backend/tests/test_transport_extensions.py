"""Existing-source extensions: single-series filters, units, nulls and input boundaries."""
import pytest
from app.services import eurostat, unctad
from app.api.v1 import places, economy


def series():
    return {"time": ["2024", "2025"], "values": [0, None], "unit": "PAS", "unit_label": "Passenger", "labels": {}, "id": []}


async def test_airport_and_port_filters_do_not_sum_classifications(monkeypatch):
    calls = []

    async def fetch(code, filters):
        calls.append((code, filters))
        return {}

    monkeypatch.setattr(eurostat, "fetch", fetch)
    monkeypatch.setattr(eurostat, "parse_jsonstat", lambda value: series())
    result = await eurostat.airport_statistics("DE_EDDF", "freight", "M")
    assert calls[-1][0] == "avia_gooa"
    assert calls[-1][1]["tra_meas"] == "FRM_LD_NLD"
    assert calls[-1][1]["schedule"] == calls[-1][1]["tra_cov"] == "TOTAL"
    assert result["unit_label"] == "吨"
    result = await eurostat.port_statistics("NL_0NLRTM", "containers", 2026)
    assert calls[-1][0] == "mar_go_qm_c2026"
    assert all(calls[-1][1][k] == "TOTAL" for k in ("par_mar", "direct", "cargo", "loadstat"))
    assert result["unit_label"] == "TEU"
    assert result["values"] == [0, None]
    await eurostat.port_statistics("NL_0NLRTM", "vessels")
    assert calls[-1][1]["tonnage"] == calls[-1][1]["vessel"] == "TOTAL"
    with pytest.raises(ValueError):
        await eurostat.port_statistics("NL_0NLRTM", "containers", 2027)
    with pytest.raises(ValueError):
        await eurostat.airport_statistics("DE", "passengers")


async def test_unctad_integer_year_missing_year_and_distinct_tonnage(monkeypatch):
    calls = []

    async def fetch(report, filters):
        calls.append((report, filters))
        measure = "M2300"
        return {"value": [
            {"Economy": {"Code": "156", "Label": "China"}, "Year": 2023, measure: {"Value": 0}},
            {"Economy": {"Code": "156"}, "Year": 2025, measure: None},
        ]}

    monkeypatch.setattr(unctad, "fetch", fetch)
    result = await unctad.transport_statistics("156", "fleet", "dwt")
    assert result["time"] == ["2023", "2024", "2025"]
    assert result["values"] == [0, None, None]
    assert result["unit_label"] == "载重吨 DWT"
    assert "Year/Code" not in calls[0][1]["$select"]
    assert "ShipType/Code eq '0'" in calls[0][1]["$filter"]
    with pytest.raises(ValueError):
        await unctad.transport_statistics("156' or true", "fleet", "dwt")


async def test_unctad_duplicate_year_is_rejected(monkeypatch):
    async def fetch(*args, **kwargs):
        row = {"Economy": {"Code": "156"}, "Year": 2025, "M6900": {"Value": 1}}
        return {"value": [row, row]}

    monkeypatch.setattr(unctad, "fetch", fetch)
    with pytest.raises(RuntimeError, match="多条序列"):
        await unctad.transport_statistics("156")


def test_navaids_drop_invalid_coordinates_and_preserve_frequency_units():
    rows = places._parse_navaids("id,ident,name,type,latitude_deg,longitude_deg,frequency_khz,iso_country,associated_airport\n1,ABC,Beacon,VOR-DME,22,114,113000,CN,ZGSZ\n2,BAD,Bad,NDB,nan,114,300,CN,\n3,NULL,Missing,NDB,23,113,,CN,\n")
    assert len(rows) == 2
    assert rows[0]["frequency_khz"] == 113000
    assert rows[1]["frequency_khz"] is None


def test_eurostat_unfiltered_dimensions_are_not_silently_summed():
    with pytest.raises(RuntimeError, match="拒绝重复求和"):
        eurostat._single_transport_series({"id": ["cargo", "time"], "size": [2, 1]})


async def test_worldbank_transport_indicator_uses_latest_nonempty_year(monkeypatch):
    calls = []

    async def get(url, params):
        calls.append((url, params))
        return [{}, [{"value": 12, "country": {"value": "China"}, "countryiso3code": "CHN", "date": "2023"}]]

    monkeypatch.setattr(economy, "_cached", lambda *args: None)
    monkeypatch.setattr(economy, "_get_json", get)
    result = await economy.worldbank("IS.SHP.GOOD.TU")
    assert calls[0][1]["mrnev"] == 1
    assert result["unit"] == "TEU"
    assert result["values"][0]["year"] == "2023"
    assert "注册承运人" in result["note"]
