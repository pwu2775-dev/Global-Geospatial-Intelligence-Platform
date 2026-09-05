"""状态面板信源探针清单：_services() 里几个曾经"探针本身写错、把好用的源误报成down"的坑。

每条断言对应一次实测发现的真实 bug（不是猜的）：
- GDACS 旧版 geteventlist/MAP 不带 eventtype 参数直接 400，探针得跟生产代码一样换成 SEARCH。
- NWS 探针带了生产代码里没有的 &limit=1，NWS 服务端不认这个参数，直接 400。
- OSRM 探针用 0,0;0,0 这种退化坐标，OSRM 本身就拒绝，跟服务可用性无关。
- GSI 探针测的 z0/0/0 瓦片在服务器上压根不存在（该图层从 z2 起才有数据）。
- FRED/ReliefWeb 都需要密钥/appname 才能探测，没配置时不该拿假值硬探测（会被当滥用请求拒绝），
  该反映"未配置"而不是"down"；配置了则探针必须真的带上这个密钥，不然恒定因缺密钥而 400。
"""

from __future__ import annotations

from app.api.v1 import status as status_mod


def _find(svc, name):
    return next(s for s in svc if s[0] == name)


def test_gdacs_probe_uses_search_not_deprecated_map():
    svc = status_mod._services()
    url = _find(svc, "GDACS 灾害/台风")[2]
    assert "geteventlist/SEARCH" in url
    assert "geteventlist/MAP" not in url


def test_nws_probe_has_no_unsupported_limit_param():
    svc = status_mod._services()
    url = _find(svc, "NWS 气象预警")[2]
    assert "limit" not in url


def test_osrm_probe_uses_distinct_real_coordinates_not_null_island():
    svc = status_mod._services()
    url = _find(svc, "OSRM 路由")[2]
    assert "0,0;0,0" not in url


def test_gsi_probe_uses_a_zoom_level_that_actually_has_tiles():
    svc = status_mod._services()
    url = _find(svc, "日本国土地理院底图")[2]
    assert "/pale/0/0/0.png" not in url


def test_fred_probe_omitted_when_no_key_configured(monkeypatch):
    monkeypatch.setattr(status_mod.settings, "fred_api_key", "", raising=False)
    svc = status_mod._services()
    assert not any(s[0] == "FRED 经济数据" for s in svc)


def test_fred_probe_carries_real_key_when_configured(monkeypatch):
    monkeypatch.setattr(status_mod.settings, "fred_api_key", "test-fred-key", raising=False)
    svc = status_mod._services()
    url = _find(svc, "FRED 经济数据")[2]
    assert "api_key=test-fred-key" in url


def test_reliefweb_probe_omitted_when_no_appname_configured(monkeypatch):
    monkeypatch.setattr(status_mod.settings, "reliefweb_appname", "", raising=False)
    svc = status_mod._services()
    assert not any(s[0] == "ReliefWeb 灾害目录" for s in svc)


def test_reliefweb_probe_carries_real_appname_when_configured(monkeypatch):
    monkeypatch.setattr(status_mod.settings, "reliefweb_appname", "approved-app", raising=False)
    svc = status_mod._services()
    url = _find(svc, "ReliefWeb 灾害目录")[2]
    assert "appname=approved-app" in url


def test_liveatc_probe_tests_a_real_mount_not_the_bare_root():
    svc = status_mod._services()
    url = _find(svc, "LiveATC 音频流")[2]
    assert url != "https://d.liveatc.net/"
    assert "_twr" in url or "_atis" in url or "_gnd" in url or "_app" in url
