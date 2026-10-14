import pytest
from app.services.nasdaq import parse_csv


def test_changes_use_previous_valid_close():
    p = parse_csv("observation_date,NASDAQCOM\n2026-10-09,100\n2026-10-12,.\n2026-10-13,105\n")
    assert p['change'] == 5
    assert p['change_pct'] == 5
    assert p['previous_date'] == '2026-10-09'
    assert p['history'][1]['value'] is None


@pytest.mark.parametrize('raw', ['nan', '-1', '0', 'inf'])
def test_invalid_value(raw):
    with pytest.raises(ValueError):
        parse_csv('observation_date,NASDAQCOM\n2026-10-13,' + raw)


def test_duplicate():
    with pytest.raises(ValueError):
        parse_csv('observation_date,NASDAQCOM\n2026-10-13,100\n2026-10-13,101')
