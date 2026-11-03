import pytest
from app.services.thematic import metadata, parse_rows

COUNTRIES = {'CHN': {'code': 'CHN', 'name': 'China'}, 'USA': {'code': 'USA', 'name': 'US'}}


def test_single_year_keeps_zero_and_missing_excludes_aggregates():
    payload = [{'pages': 1}, [
        {'countryiso3code': 'CHN', 'date': '2024', 'value': 0},
        {'countryiso3code': 'USA', 'date': '2023', 'value': 5},
        {'countryiso3code': 'WLD', 'date': '2024', 'value': 50}]]
    rows = parse_rows(payload, COUNTRIES, '2024')
    assert rows[0]['value'] == 0
    assert rows[0]['status'] == 'ok'
    assert rows[1]['value'] is None
    assert rows[1]['period'] == '2024'
    assert len(rows) == 2


@pytest.mark.parametrize('value', [True, float('inf'), '5'])
def test_reject_invalid_observations(value):
    with pytest.raises(ValueError):
        parse_rows([{'pages': 1}, [{'countryiso3code': 'CHN', 'date': '2024', 'value': value}]], COUNTRIES, '2024')


def test_reject_incomplete_page():
    with pytest.raises(ValueError):
        parse_rows([{'pages': 2}, []], COUNTRIES, '2024')


def test_allowlist_reuses_existing_providers():
    assert metadata('economy', 'gdp')['wdi'] == 'NY.GDP.MKTP.CD'
    assert metadata('production', 'cereal_yield')['source_code'] == 'AG.YLD.CREL.KG'
    with pytest.raises(ValueError):
        metadata('economy', 'births')


def test_transport_domain_resolves_road_and_rail_indicators():
    assert metadata('transport', 'road_length')['wdi'] == 'IS.ROD.TOTL.KM'
    assert metadata('transport', 'road_freight')['wdi'] == 'IS.ROD.GOOD.MT.K6'
    assert metadata('transport', 'rail_length')['wdi'] == 'IS.RRS.TOTL.KM'
    # transport 指标不能被 economy domain 跨域引用
    with pytest.raises(ValueError):
        metadata('economy', 'road_length')
