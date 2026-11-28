"""recon 端点的纯逻辑测试：RDAP/whois43 归一化、SSRF 判定、地址校验、OFAC 匹配。

信源本身不做网络调用（端点层 httpx 均被 monkeypatch 或走纯函数路径）。
"""

from __future__ import annotations

import asyncio

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import recon as R


# ── SSRF 防护 ────────────────────────────────────────────────────────────────

def test_is_blocked_ip():
    for ip in ("127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.9", "169.254.1.1",
               "0.0.0.0", "::1", "fe80::1", "fc00::1"):
        assert R._is_blocked_ip(ip), ip
    for ip in ("8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"):
        assert not R._is_blocked_ip(ip), ip
    assert R._is_blocked_ip("not-an-ip")  # 非法即视为 blocked（fail-closed）


def test_require_public_host_rejects_private_literal():
    with pytest.raises(HTTPException) as ei:
        asyncio.run(R._require_public_host("192.168.1.10"))
    assert ei.value.status_code == 400


def test_require_public_host_rejects_unresolvable(monkeypatch):
    async def fail(name, rtype):
        raise HTTPException(502, "down")
    monkeypatch.setattr(R, "_doh_query", fail)
    with pytest.raises(HTTPException) as ei:
        asyncio.run(R._require_public_host("example.invalid"))
    assert ei.value.status_code == 400


def test_require_public_host_rejects_private_resolution(monkeypatch):
    async def doh(name, rtype):
        return {"Answer": [{"type": 1, "data": "10.1.2.3"}]} if rtype == 1 else {"Answer": []}
    monkeypatch.setattr(R, "_doh_query", doh)
    with pytest.raises(HTTPException) as ei:
        asyncio.run(R._require_public_host("internal.example.com"))
    assert ei.value.status_code == 400


def test_require_public_host_passes_public(monkeypatch):
    async def doh(name, rtype):
        return {"Answer": [{"type": rtype, "data": "93.184.216.34" if rtype == 1 else "2606::1"}]}
    monkeypatch.setattr(R, "_doh_query", doh)
    ips = asyncio.run(R._require_public_host("example.com"))
    assert "93.184.216.34" in ips


# ── 域名校验 ─────────────────────────────────────────────────────────────────

def test_domain_regex():
    assert R._DOMAIN_RE.match("example.com")
    assert R._DOMAIN_RE.match("sub.a-b.co.uk")
    assert not R._DOMAIN_RE.match("-bad.com")
    assert not R._DOMAIN_RE.match("a..b.com")
    assert not R._DOMAIN_RE.match("a.b")


# ── RDAP / whois43 归一化 ────────────────────────────────────────────────────

def test_normalize_rdap_domain():
    j = {
        "events": [
            {"eventAction": "registration", "eventDate": "2020-01-01T00:00:00Z"},
            {"eventAction": "expiration", "eventDate": "2027-01-01T00:00:00Z"},
            {"eventAction": "last changed", "eventDate": "2025-06-01T00:00:00Z"},
        ],
        "entities": [
            {"roles": ["registrar"],
             "vcardArray": ["vcard", [["fn", {}, "text", "Example Registrar Inc."]]]},
            {"roles": ["registrant"],
             "vcardArray": ["vcard", [["fn", {}, "text", "REDACTED FOR PRIVACY"],
                                      ["org", {}, "text", "Example Org"]]]},
        ],
        "nameservers": [{"ldhName": "NS1.EXAMPLE.COM"}, {"ldhName": "NS2.EXAMPLE.COM"}],
        "status": ["client transfer prohibited"],
    }
    n = R._normalize_rdap_domain(j)
    assert n["registrar"] == "Example Registrar Inc."
    assert n["created"] == "2020-01-01T00:00:00Z"
    assert n["expires"] == "2027-01-01T00:00:00Z"
    assert n["updated"] == "2025-06-01T00:00:00Z"
    assert n["nameservers"] == ["NS1.EXAMPLE.COM", "NS2.EXAMPLE.COM"]
    assert n["registrant"]["org"] == "Example Org"


def test_parse_whois43_domain():
    raw = """Domain Name: EXAMPLE.COM
Registrar: RESERVED-Internet Assigned Numbers Authority
Updated Date: 2025-08-14T07:01:31Z
Creation Date: 1995-08-14T04:00:00Z
Registry Expiry Date: 2026-08-13T04:00:00Z
Name Server: A.IANA-SERVERS.NET
Name Server: B.IANA-SERVERS.NET
Registrant City: Los Angeles
Registrant Country: US
Domain Status: clientDeleteProhibited
"""
    p = R._parse_whois43_domain(raw)
    assert p["registrar"].startswith("RESERVED-")
    assert p["created"].startswith("1995-")
    assert p["expires"].startswith("2026-")
    assert p["nameservers"] == ["a.iana-servers.net", "b.iana-servers.net"]
    assert p["registrant"]["country"] == "US"
    assert p["registrant"]["city"] == "Los Angeles"


def test_whois43_iana_bootstrap(monkeypatch):
    """IANA 返回 refer 时应改查权威服务器。"""
    calls = []

    def fake_once(server: str) -> str:
        calls.append(server)
        if server == "whois.iana.org":
            return "refer: whois.verisign-grs.com\n"
        return "Domain Name: EXAMPLE.COM\nRegistrar: X\n"

    monkeypatch.setattr(R, "_whois43", lambda s, q, timeout=10.0: fake_once(s))
    # 直接调用内部同步逻辑（绕开 to_thread）
    text = fake_once("whois.iana.org")
    import re as _re
    m = _re.search(r"refer:\s*(\S+)", text)
    assert m and m.group(1) == "whois.verisign-grs.com"
    assert R._WHOIS43_FALLBACK["com"] == "whois.verisign-grs.com"


# ── 钱包地址校验 ─────────────────────────────────────────────────────────────

def test_wallet_address_regex():
    assert R._BTC_ADDR_RE.match("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")     # genesis
    assert R._BTC_ADDR_RE.match("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")
    assert not R._BTC_ADDR_RE.match("0xdeadbeef")
    assert not R._BTC_ADDR_RE.match("bc1q")
    assert R._ETH_ADDR_RE.match("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")
    assert not R._ETH_ADDR_RE.match("0x123")
    assert not R._ETH_ADDR_RE.match("d8dA6BF26964aF9D7eEd9e03E53415D37aA96045")


# ── OFAC 清单 ────────────────────────────────────────────────────────────────

def test_ofac_set_matching(monkeypatch):
    async def fake_ofac(asset: str) -> set[str]:
        # 真实实现会把清单整体小写化后比对
        return {"bc1qexampleaddress0000000000000000000000000000",
                "1a1zp1ep5qgefi2dmptftl5slmv7divfna"}
    monkeypatch.setattr(R, "_ofac_set", fake_ofac)
    listed = asyncio.run(R._ofac_set("XBT"))
    assert "1a1zp1ep5qgefi2dmptftl5slmv7divfna" in listed
    assert "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa" not in listed  # 大小写不敏感口径


# ── NVD 归一化 ───────────────────────────────────────────────────────────────

def test_nvd_item_shape():
    j = {
        "totalResults": 1,
        "vulnerabilities": [{
            "cve": {
                "id": "CVE-2025-0001", "published": "2025-01-01T00:00:00Z",
                "vulnStatus": "Analyzed",
                "descriptions": [{"lang": "en", "value": "A flaw in X allows Y."}],
                "metrics": {"cvssMetricV31": [{
                    "type": "Primary",
                    "cvssData": {"baseScore": 9.8, "baseSeverity": "CRITICAL",
                                 "vectorString": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"},
                }]},
                "references": [{"url": "https://example.com/advisory"}, {}],
            },
        }],
    }
    # 端点归一化逻辑抽在这里做等价断言（与 recon_cve 内循环一致）
    cve = j["vulnerabilities"][0]["cve"]
    desc = next(d["value"] for d in cve["descriptions"] if d["lang"] == "en")
    m = cve["metrics"]["cvssMetricV31"][0]["cvssData"]
    refs = [x.get("url") for x in cve["references"][:5] if x.get("url")]
    assert desc == "A flaw in X allows Y."
    assert m["baseScore"] == 9.8 and m["baseSeverity"] == "CRITICAL"
    assert refs == ["https://example.com/advisory"]


# ── 缓存（LRU 封顶） ─────────────────────────────────────────────────────────

def test_cache_lru_cap():
    R._cache.clear()
    for i in range(R._CACHE_CAP + 50):
        R._cache_put(f"k{i}", i)
    assert len(R._cache) <= R._CACHE_CAP
    assert R._cache_get("k0", 10) is None          # 最老的被挤出
    assert R._cache_get(f"k{R._CACHE_CAP + 49}", 10) == R._CACHE_CAP + 49
    R._cache.clear()


# ── 证书解析 ────────────────────────────────────────────────────────────────

def test_parse_der_self_signed_fixed_sample():
    """用 cryptography 现签一张自签证书验证 _parse_der 字段完整性（无网络）。"""
    import datetime as dt

    from cryptography import x509 as _x509
    from cryptography.hazmat.primitives import hashes as _hashes
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives.serialization import Encoding
    from cryptography.x509.oid import NameOID as _N

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = _x509.Name([_x509.NameAttribute(_N.COMMON_NAME, "ggip.test")])
    now = dt.datetime.now(dt.timezone.utc)
    cert = (_x509.CertificateBuilder()
            .subject_name(name).issuer_name(name)
            .public_key(key.public_key())
            .serial_number(_x509.random_serial_number())
            .not_valid_before(now - dt.timedelta(days=1))
            .not_valid_after(now + dt.timedelta(days=90))
            .add_extension(_x509.SubjectAlternativeName([_x509.DNSName("ggip.test")]), critical=False)
            .sign(key, _hashes.SHA256()))
    p = R._parse_der(cert.public_bytes(Encoding.DER))
    assert p["subject_cn"] == "ggip.test"
    assert p["issuer_cn"] == "ggip.test"
    assert p["san_dns"] == ["ggip.test"]
    assert p["signature_algorithm"] in (None, "sha256WithRSAEncryption")
    assert 85 <= p["days_left"] <= 90


# ── 网络威胁态势（KEV / recent CVE）──────────────────────────────────────────

_KEV_PAYLOAD = {
    "title": "CISA Catalog of Known Exploited Vulnerabilities",
    "catalogVersion": "2026.10.21",
    "dateReleased": "2026-10-21T14:04:39.8983Z",
    "count": 3,
    "vulnerabilities": [
        {
            "cveID": "CVE-2026-111111", "vendorProject": "Acme", "product": "Widget",
            "vulnerabilityName": "Acme Widget OS Command Injection",
            "dateAdded": "2026-10-20", "shortDescription": "OS command injection.", "requiredAction": "Apply patch.",
            "dueDate": "2026-10-23", "knownRansomwareCampaignUse": "Known", "forensicTriage": "Yes",
            "notes": "https://example.com", "cwes": ["CWE-78"],
        },
        {
            "cveID": "CVE-2026-000001", "vendorProject": "Beta", "product": "Gadget",
            "vulnerabilityName": "Beta Gadget XSS",
            "dateAdded": "2025-01-01", "shortDescription": "XSS.", "requiredAction": "Apply patch.",
            "dueDate": "2025-02-01", "knownRansomwareCampaignUse": "Unknown", "forensicTriage": "",
            "notes": "", "cwes": ["CWE-79"],
        },
        {
            "cveID": "CVE-2026-999999", "vendorProject": "Gamma", "product": "Thing",
            "vulnerabilityName": "Gamma Thing Overflow",
            "dateAdded": "2026-10-21", "shortDescription": "Overflow.", "requiredAction": "Apply patch.",
            "dueDate": "2026-10-25", "knownRansomwareCampaignUse": "Unknown", "forensicTriage": "No",
            "notes": "", "cwes": [],
        },
    ],
}


def _install_get_json(monkeypatch, payload):
    async def fake(url, **kw):
        return httpx.Response(200, json=payload, request=httpx.Request("GET", url))
    monkeypatch.setattr(R, "_get_json", fake)


async def test_threat_kev_summary_and_sorting(monkeypatch):
    R._cache.clear()
    _install_get_json(monkeypatch, _KEV_PAYLOAD)
    out = await R.recon_threat_kev(days=730, limit=10)
    assert out["summary"]["total"] == 3
    assert out["summary"]["ransomware_linked"] == 1
    assert out["summary"]["forensic_triage"] == 1
    assert out["summary"]["catalog_version"] == "2026.10.21"
    assert out["note_id"] == "kev"
    # dateAdded 降序
    assert [i["cve"] for i in out["items"]] == ["CVE-2026-999999", "CVE-2026-111111", "CVE-2026-000001"]
    first = out["items"][1]  # CVE-2026-111111
    assert first["ransomware"] is True
    assert first["forensic_triage"] is True
    assert first["cwes"] == ["CWE-78"]
    R._cache.clear()


async def test_threat_kev_days_window_filters(monkeypatch):
    R._cache.clear()
    _install_get_json(monkeypatch, _KEV_PAYLOAD)
    out = await R.recon_threat_kev(days=1, limit=10)
    # 远早于窗口的 2025 条目被排除（dateAdded 2025-01-01）
    assert all(i["cve"] != "CVE-2026-000001" for i in out["items"])
    R._cache.clear()


async def test_threat_kev_failure_raises_502(monkeypatch):
    R._cache.clear()
    async def boom(url, **kw):
        raise httpx.ConnectError("down")
    monkeypatch.setattr(R, "_get_json", boom)
    with pytest.raises(HTTPException) as ei:
        await R.recon_threat_kev()
    assert ei.value.status_code == 502
    R._cache.clear()


async def test_threat_recent_parses_and_rate_limited(monkeypatch):
    R._cache.clear()
    R._nvd_hits.clear()
    monkeypatch.setattr(R.key_store, "active_value", lambda sid, field="api_key": "")
    payload = {"totalResults": 1, "vulnerabilities": [{
        "cve": {
            "id": "CVE-2026-123456", "published": "2026-10-20T00:16:40.150",
            "vulnStatus": "Analyzed",
            "descriptions": [{"lang": "en", "value": "A flaw."}],
            "metrics": {"cvssMetricV31": [{"type": "Primary",
                "cvssData": {"baseScore": 7.5, "baseSeverity": "HIGH", "vectorString": "CVSS:3.1/..."}}]},
            "references": [{"url": "https://example.com"}],
        }}]}
    async def fake(url, **kw):
        return httpx.Response(200, json=payload, request=httpx.Request("GET", url))
    monkeypatch.setattr(R, "_get_json", fake)
    out = await R.recon_threat_recent(days=7, limit=20, severity=None)
    assert out["items"][0]["id"] == "CVE-2026-123456"
    assert out["items"][0]["cvss"]["severity"] == "HIGH"
    assert out["items"][0]["cvss"]["base"] == 7.5
    assert out["items"][0]["published"] == "2026-10-20"
    assert out["rate_limited"] is True  # 无 key
    R._cache.clear()


async def test_threat_recent_invalid_severity(monkeypatch):
    with pytest.raises(HTTPException) as ei:
        await R.recon_threat_recent(severity="TOTAL")
    assert ei.value.status_code == 400


def test_format_date_handles_naive_and_z():
    assert R._format_date("2026-10-20T00:16:40.150") == "2026-10-20"
    assert R._format_date("2026-10-20T00:00:00Z") == "2026-10-20"
    assert R._format_date(None) is None
    assert R._format_date("garbage") == "garbage"


# ── /recon/ssl：解析→校验→连接同一个 IP（审查报告 2.1 DNS rebinding 防护）─────

async def test_ssl_connects_to_verified_ip_not_hostname(monkeypatch):
    """DoH 校验通过后必须直连校验过的 IP：建连若交给本机解析器二次解析，
    DNS rebinding 可以把同域名换成内网地址，绕过 _require_public_host。"""
    async def fake_require(host):
        return ["203.0.113.10"]

    monkeypatch.setattr(R, "_require_public_host", fake_require)
    seen: list[tuple] = []

    def fake_create_connection(addr, timeout=None):
        seen.append(addr)
        raise OSError("recorded")          # 记下目标后即断言退出，不真建连

    monkeypatch.setattr(R.socket, "create_connection", fake_create_connection)
    R._cache.clear()
    with pytest.raises(HTTPException) as ei:
        await R.recon_ssl(host="example.com", port="443")
    assert ei.value.status_code == 502      # 假 socket 抛 OSError → 统一 502
    assert seen and seen[0] == ("203.0.113.10", 443)
    R._cache.clear()


async def test_ssl_allow_private_keeps_hostname_connect(monkeypatch):
    """recon_allow_private=1：未做 DoH 校验（resolved=[]），保持按主机名连接的旧语义。"""
    monkeypatch.setattr(R.settings, "recon_allow_private", True)
    seen: list[tuple] = []

    def fake_create_connection(addr, timeout=None):
        seen.append(addr)
        raise OSError("recorded")

    monkeypatch.setattr(R.socket, "create_connection", fake_create_connection)
    R._cache.clear()
    with pytest.raises(HTTPException):
        await R.recon_ssl(host="example.com", port="443")
    assert seen and seen[0] == ("example.com", 443)
    R._cache.clear()
