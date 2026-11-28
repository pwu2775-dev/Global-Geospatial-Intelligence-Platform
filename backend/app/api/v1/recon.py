"""RECON 网络情报工具箱（DNS / WHOIS / SSL / IP 情报 / CVE / 加密钱包+OFAC 比对）。

全部为**被动查询**，无端口扫描；所有可地理定位的结果（IP 情报、DNS A/AAAA、
WHOIS 注册地）由前端打到 `osint-recon` 地图图层。设计规格见
docs/superpowers/specs/2026-08-30-recon-toolbox-design.md。

信源（均免密钥，2026-08-30 本网络实测可达）：
- DNS：Google DoH（dns.google/resolve）→ Cloudflare DoH 兜底。**不走本地解析器**：
  本机代理常处 fake-ip 模式（A 记录返回 198.18.0.0/15），本地结果不能用于定位。
- IP 情报：ipwho.is（https）→ ip-api.com（免费层仅 http）兜底；城市级估算口径。
- WHOIS：RDAP（rdap.org，跟随重定向）→ 原生 whois 43 端口（IANA bootstrap）兜底；
  注册国经 mledoze/countries 词典映射到质心坐标（注册地≠实际运营地，前端明示）。
- SSL：本机直连 TCP 443/8443（经代理隧道为真实证书），cryptography 解析。
- CVE：NVD API 2.0 keywordSearch；免密钥限流 5 次/30s（配置 nvd_api_key 后解除）。
- 钱包：BTC blockstream.info / ETH blockscout；自动比对 OFAC 制裁加密地址清单
  （0xB10C lists 分支，24h 缓存）。

安全：`_require_public_host` 对用户提供的连接目标做 SSRF 防护（IP 字面量与 DoH
解析结果逐个过 ipaddress 私有/保留检查，默认拒绝；recon_allow_private 显式放开，
对应 roadmap「仅限自有资产」口径）。SSL 端口白名单 443/8443。
"""

from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
import ssl as ssl_mod
import time
from collections import OrderedDict, deque
from datetime import datetime, timedelta, timezone

import httpx
from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding
from fastapi import APIRouter, HTTPException, Query

from app.config import settings
from app.services import local_data
from app.services.key_store import key_store, request_with_rotation

router = APIRouter(prefix="/recon", tags=["recon"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}

# ── 内存缓存（LRU，封顶防无界增长——roadmap 技术债口径） ────────────────────────
_CACHE_CAP = 400
_cache: OrderedDict[str, tuple[float, object]] = OrderedDict()


def _cache_get(key: str, ttl: float) -> object | None:
    hit = _cache.get(key)
    if not hit:
        return None
    ts, val = hit
    if time.time() - ts > ttl:
        return None
    _cache.move_to_end(key)
    return val


def _cache_put(key: str, val: object) -> None:
    _cache[key] = (time.time(), val)
    _cache.move_to_end(key)
    while len(_cache) > _CACHE_CAP:
        _cache.popitem(last=False)


def _json_body(r: httpx.Response, source: str) -> object:
    """解析上游 JSON 正文。200 但正文非 JSON（HTML 错误页 / WAF 拦截页 / 截断）时
    JSONDecodeError（ValueError 子类）若没人接会裸 500——统一在此转 502（审查报告 2.5）。"""
    try:
        return r.json()
    except ValueError as e:
        raise HTTPException(502, f"{source} 响应不是 JSON") from e


async def _get_json(
    url: str,
    *,
    params: dict | None = None,
    headers: dict | None = None,
    timeout: float = 15.0,
    retries: int = 2,
) -> httpx.Response:
    """带重试的 JSON GET（5xx/网络错误重试，4xx 不重试）。"""
    last_exc: Exception | None = None
    async with httpx.AsyncClient(
        timeout=timeout, headers={**_UA, **(headers or {})}, follow_redirects=True
    ) as c:
        for attempt in range(retries + 1):
            try:
                r = await c.get(url, params=params)
                if r.status_code >= 500 and attempt < retries:
                    await asyncio.sleep(0.8 * (attempt + 1))
                    continue
                return r
            except httpx.HTTPError as e:
                last_exc = e
                if attempt < retries:
                    await asyncio.sleep(0.8 * (attempt + 1))
        raise last_exc if last_exc else RuntimeError("request failed")


# ── SSRF 防护 ────────────────────────────────────────────────────────────────

def _is_blocked_ip(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return True
    return a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_unspecified


_DNS_TYPE_NUM = {"A": 1, "NS": 2, "CNAME": 5, "SOA": 6, "TXT": 16, "AAAA": 28}
_DNS_TYPE_NAME = {v: k for k, v in _DNS_TYPE_NUM.items()}
_DOH_URLS = ["https://dns.google/resolve", "https://cloudflare-dns.com/dns-query"]


async def _doh_query(name: str, rtype: int) -> dict:
    """DoH JSON 查询（Google 主、Cloudflare 兜底，记住可用镜像）。"""
    params = {"name": name, "type": str(rtype)}
    for url in _DOH_URLS:
        try:
            r = await _get_json(
                url, params=params,
                headers={"accept": "application/dns-json"}, timeout=10,
            )
            if r.status_code == 200:
                j = r.json()
                if isinstance(j, dict) and "Status" in j:
                    _DOH_URLS.remove(url)
                    _DOH_URLS.insert(0, url)
                    return j
        except (httpx.HTTPError, ValueError):
            continue
    raise HTTPException(502, "DoH 解析器均不可达（dns.google / cloudflare-dns.com）")

_DOMAIN_RE = re.compile(
    r"^(?=.{1,253}\.?$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$",
    re.IGNORECASE,
)

_WHOIS43_FALLBACK = {
    "com": "whois.verisign-grs.com", "net": "whois.verisign-grs.com",
    "org": "whois.publicinterestregistry.net", "io": "whois.nic.io",
    "ai": "whois.nic.ai", "cn": "whois.cnnic.cn", "jp": "whois.jprs.jp",
    "dev": "whois.nic.google", "app": "whois.nic.google", "gg": "whois.nic.gg",
}


async def _require_public_host(host: str) -> list[str]:
    """解析用户提供的连接目标并拒绝私有/保留地址（SSRF 防护）。"""
    if settings.recon_allow_private:
        return []
    try:
        ipaddress.ip_address(host)
        if _is_blocked_ip(host):
            raise HTTPException(400, "目标是私有/保留地址，已拒绝（排查自有资产可在 .env 设 RECON_ALLOW_PRIVATE=1）")
        return [host]
    except ValueError:
        pass
    resolved: list[str] = []
    for rtype in (1, 28):
        try:
            j = await _doh_query(host, rtype)
        except HTTPException:
            continue
        for ans in j.get("Answer") or []:
            if ans.get("type") == rtype and ans.get("data"):
                resolved.append(str(ans["data"]))
    if not resolved:
        raise HTTPException(400, "无法将目标解析为公网地址")
    blocked = [ip for ip in resolved if _is_blocked_ip(ip)]
    if blocked:
        raise HTTPException(400, "目标解析到私有/保留地址，已拒绝（排查自有资产可在 .env 设 RECON_ALLOW_PRIVATE=1）")
    return resolved


# ── 国名词典（cca2 → 质心），与 humanitarian.py 同源（mledoze/countries） ─────

_COUNTRIES_URLS = [
    "https://cdn.jsdelivr.net/gh/mledoze/countries@master/countries.json",
    "https://fastly.jsdelivr.net/gh/mledoze/countries@master/countries.json",
]


async def _country_by_code(cca2: str | None) -> dict | None:
    if not cca2 or len(cca2) != 2:
        return None
    key = "recon:countries"
    idx = _cache_get(key, 86400)
    if idx is None:
        # 已下载到本地就直接读盘（「本地数据」面板的 countries-meta），省掉每次重启后的重下
        data = await local_data.read_local_json("countries-meta")
        if not isinstance(data, list):
            data = None
            async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as c:
                for url in _COUNTRIES_URLS:
                    try:
                        r = await c.get(url)
                        if r.status_code == 200:
                            data = r.json()
                            break
                    except (httpx.HTTPError, ValueError):
                        continue
        if not isinstance(data, list):
            return None
        idx = {}
        for co in data:
            ll = co.get("latlng") or []
            if co.get("cca2") and len(ll) == 2:
                idx[str(co["cca2"]).upper()] = {
                    "country_name": (co.get("name") or {}).get("common") or co["cca2"],
                    "lat": float(ll[0]), "lon": float(ll[1]),
                }
        if not idx:
            return None
        _cache_put(key, idx)
    hit = idx.get(cca2.upper())  # type: ignore[union-attr]
    return dict(hit, code=cca2.upper()) if hit else None


# ── DNS ──────────────────────────────────────────────────────────────────────

@router.get("/dns")
async def recon_dns(
    name: str = Query(..., min_length=1, max_length=253),
    rtype: str = Query("A", alias="type"),
) -> dict:
    qtype = rtype.strip().upper()
    if qtype not in _DNS_TYPE_NUM:
        raise HTTPException(400, f"type 须为 {'/'.join(_DNS_TYPE_NUM)} 之一")
    host = name.strip().rstrip(".")
    if not _DOMAIN_RE.match(host):
        raise HTTPException(400, "域名格式无效")
    key = f"dns:{host}:{qtype}"
    hit = _cache_get(key, 300)
    if hit is not None:
        return hit  # type: ignore[return-value]
    j = await _doh_query(host, _DNS_TYPE_NUM[qtype])
    answers = [
        {"type": _DNS_TYPE_NAME.get(a.get("type"), str(a.get("type"))),
         "ttl": a.get("ttl"), "data": a.get("data")}
        for a in (j.get("Answer") or [])
    ]
    result = {
        "name": host, "qtype": qtype, "answers": answers,
        "source": "DoH(" + ("dns.google" if "dns.google" in _DOH_URLS[0] else "cloudflare") + ")",
        "resolver_note": "DoH 公共解析器视角（CDN 就近性可能与本机看到的不同）",
    }
    _cache_put(key, result)
    return result


# ── IP 情报 ──────────────────────────────────────────────────────────────────

async def _ipintel(ip: str) -> dict | None:
    """ipwho.is → ip-api.com 兜底；失败返回 None（不抛）。"""
    key = f"ipintel:{ip}"
    hit = _cache_get(key, 3600)
    if hit is not None:
        return hit  # type: ignore[return-value]
    try:
        r = await _get_json(f"https://ipwho.is/{ip}", timeout=10)
        if r.status_code == 200:
            j = r.json()
            if j.get("success") and j.get("latitude") is not None:
                conn = j.get("connection") or {}
                out = {
                    "ip": ip,
                    "lat": float(j["latitude"]), "lon": float(j["longitude"]),
                    "city": j.get("city"), "region": j.get("region"),
                    "country": j.get("country"), "country_code": j.get("country_code"),
                    "asn": conn.get("asn"), "org": conn.get("org"), "isp": conn.get("isp"),
                    "timezone": (j.get("timezone") or {}).get("id"),
                    "source": "ipwho.is", "precision": "city(估算)",
                }
                _cache_put(key, out)
                return out
    except (httpx.HTTPError, ValueError):
        pass
    try:
        r = await _get_json(
            f"http://ip-api.com/json/{ip}",
            params={"fields": "status,message,lat,lon,city,regionName,country,countryCode,isp,org,as,timezone"},
            timeout=10,
        )
        if r.status_code == 200:
            j = r.json()
            if j.get("status") == "success":
                asn = None
                org = j.get("org") or j.get("isp")
                as_str = j.get("as") or ""
                if as_str.startswith("AS"):
                    parts = as_str.split(" ", 1)
                    try:
                        asn = int(parts[0][2:])
                    except ValueError:
                        asn = None
                    org = org or (parts[1] if len(parts) > 1 else None)
                out = {
                    "ip": ip, "lat": j.get("lat"), "lon": j.get("lon"),
                    "city": j.get("city"), "region": j.get("regionName"),
                    "country": j.get("country"), "country_code": j.get("countryCode"),
                    "asn": asn, "org": org, "isp": j.get("isp"),
                    "timezone": j.get("timezone"),
                    "source": "ip-api.com", "precision": "city(估算)",
                }
                _cache_put(key, out)
                return out
    except (httpx.HTTPError, ValueError):
        pass
    return None


@router.get("/ipintel")
async def recon_ipintel(ip: str = Query(..., min_length=3, max_length=45)) -> dict:
    target = ip.strip()
    try:
        ipaddress.ip_address(target)
    except ValueError:
        raise HTTPException(400, "IP 地址格式无效") from None
    if _is_blocked_ip(target):
        raise HTTPException(400, "私有/保留地址无公网情报可查")
    out = await _ipintel(target)
    if not out:
        raise HTTPException(502, "IP 情报信源均不可达（ipwho.is / ip-api.com）")
    return out


# ── WHOIS / RDAP ─────────────────────────────────────────────────────────────

_RDAP_BASE = "https://rdap.org"


def _vcard_text(entity: dict, prop: str) -> str | None:
    arr = entity.get("vcardArray")
    if not isinstance(arr, list) or len(arr) < 2:
        return None
    for item in arr[1]:
        if isinstance(item, list) and item and item[0] == prop:
            val = item[3]
            return str(val).strip() if val else None
    return None


def _normalize_rdap_domain(j: dict) -> dict:
    registrar = None
    registrant: dict = {}
    for ent in j.get("entities") or []:
        roles = ent.get("roles") or []
        if "registrar" in roles and not registrar:
            registrar = _vcard_text(ent, "fn")
        if "registrant" in roles:
            registrant["org"] = _vcard_text(ent, "org") or _vcard_text(ent, "fn")
    events = {e.get("eventAction"): e.get("eventDate") for e in j.get("events") or []}
    return {
        "registrar": registrar,
        "created": events.get("registration"),
        "expires": events.get("expiration"),
        "updated": events.get("last changed") or events.get("last update of RDAP database"),
        "nameservers": [ns.get("ldhName") for ns in j.get("nameservers") or [] if ns.get("ldhName")],
        "status": j.get("status") or [],
        "registrant": registrant or None,
    }


def _whois43(server: str, query: str, timeout: float = 10.0) -> str:
    """同步阻塞的 43 端口 WHOIS 原文（在 to_thread 里调用）。"""

    def _once(srv: str) -> str:
        with socket.create_connection((srv, 43), timeout=timeout) as s:
            s.sendall(f"{query}\r\n".encode())
            chunks = []
            total = 0
            while total < 65536:
                part = s.recv(4096)
                if not part:
                    break
                chunks.append(part)
                total += len(part)
        return b"".join(chunks).decode("utf-8", errors="replace")

    text = _once(server)
    # IANA bootstrap：TLD 查询返回 refer → 权威服务器再查一次
    if server == "whois.iana.org":
        m = re.search(r"refer:\s*(\S+)", text)
        if m:
            return _once(m.group(1))
    return text


def _parse_whois43_domain(text: str) -> dict:
    def grab(*keys: str) -> str | None:
        for k in keys:
            m = re.search(rf"^{re.escape(k)}\s*:\s*(.+)$", text, re.IGNORECASE | re.MULTILINE)
            if m:
                return m.group(1).strip()
        return None

    return {
        "registrar": grab("Registrar"),
        "created": grab("Creation Date"),
        "expires": grab("Registry Expiry Date", "Expiry Date", "Expiration Date"),
        "updated": grab("Updated Date"),
        "nameservers": [v.strip().lower() for v in re.findall(r"Name Server:\s*(\S+)", text, re.IGNORECASE)][:6],
        "registrant": {
            "org": grab("Registrant Organization"),
            "city": grab("Registrant City"),
            "country": grab("Registrant Country", "Registrant Country Code"),
        },
    }


@router.get("/whois")
async def recon_whois(query: str = Query(..., min_length=3, max_length=253)) -> dict:
    q = query.strip().rstrip(".").lower()
    is_ip = False
    try:
        ipaddress.ip_address(q)
        is_ip = True
    except ValueError:
        if not _DOMAIN_RE.match(q):
            raise HTTPException(400, "须为合法域名或 IP") from None

    key = f"whois:{q}"
    hit = _cache_get(key, 21600)
    if hit is not None:
        return hit  # type: ignore[return-value]

    result: dict
    if is_ip:
        try:
            r = await _get_json(f"{_RDAP_BASE}/ip/{q}", timeout=15)
            if r.status_code != 200:
                raise HTTPException(502, f"RDAP 查询失败（{r.status_code}）")
            j = _json_body(r, "RDAP")
            country = j.get("country")
            cent = await _country_by_code(country)
            result = {
                "query": q, "kind": "ip", "source": "rdap",
                "network_name": j.get("name"), "country": country,
                "range": [j.get("startAddress"), j.get("endAddress")],
                "registrar": None, "created": None, "expires": None,
                "updated": None, "nameservers": [], "status": [],
                "registrant": None,
                "registrant_centroid": cent,
            }
        except (httpx.HTTPError, ValueError) as e:
            raise HTTPException(502, f"RDAP 不可达或响应异常：{e!r}"[:120]) from e
    else:
        result = {"query": q, "kind": "domain", "source": None}
        rdap_ok = False
        try:
            r = await _get_json(f"{_RDAP_BASE}/domain/{q}", timeout=15)
            if r.status_code == 200:
                norm = _normalize_rdap_domain(r.json())
                result.update(norm)
                result["source"] = "rdap"
                rdap_ok = True
        except (httpx.HTTPError, ValueError):
            pass    # RDAP 失败/正文非 JSON（ValueError）都落到 whois43 兜底
        if not rdap_ok:
            # 原生 whois 43 兜底（IANA bootstrap → 权威服务器）
            tld = q.rsplit(".", 1)[-1]
            server = _WHOIS43_FALLBACK.get(tld, "whois.iana.org")
            try:
                text = await asyncio.to_thread(_whois43, server, q)
                parsed = _parse_whois43_domain(text)
                result.update(parsed)
                result["source"] = f"whois43({server})"
                result["status"] = re.findall(r"Domain Status:\s*(\S+)", text, re.IGNORECASE)[:4]
            except (OSError, httpx.HTTPError) as e:
                raise HTTPException(502, f"RDAP 与 WHOIS 均不可达：{e!r}"[:120]) from e
        reg = result.get("registrant") or {}
        cc = reg.get("country")
        cent = await _country_by_code(cc) if cc and len(cc) == 2 else None
        result["registrant_centroid"] = cent
        # 诚实口径：RDAP 的注册人字段大量被注册局脱敏
        if rdap_ok and not reg:
            result["registrant_note"] = "RDAP 注册人字段通常被注册局脱敏，仅注册商/日期/NS 可靠"

    _cache_put(key, result)
    return result


# ── SSL 证书 ─────────────────────────────────────────────────────────────────

_SSL_ALLOWED_PORTS = {"443", "8443"}
_HOST_RE = re.compile(r"^(?=.{1,253}\.?$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$",
                      re.IGNORECASE)


def _der_bytes(item: bytes | object) -> bytes:
    """get_(un)verified_chain 在不同 CPython 版本返回 DER bytes 或 Certificate 对象。"""
    if isinstance(item, (bytes, bytearray)):
        return bytes(item)
    pub = getattr(item, "public_bytes", None)
    if callable(pub):
        try:
            return pub(encoding=Encoding.DER)
        except Exception:  # noqa: BLE001 — 尽力取链，失败不影响 leaf
            return b""
    return b""


def _parse_der(der: bytes) -> dict:
    cert = x509.load_der_x509_certificate(der)

    def name_part(name: x509.Name, oid) -> str | None:
        attrs = name.get_attributes_for_oid(oid)
        return attrs[0].value if attrs else None

    try:
        nb = cert.not_valid_before_utc
        na = cert.not_valid_after_utc
    except AttributeError:  # cryptography < 42
        nb, na = cert.not_valid_before, cert.not_valid_after
    sans: list[str] = []
    try:
        ext = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName)
        sans = [str(v) for v in ext.value.get_values_for_type(x509.DNSName)]
    except x509.ExtensionNotFound:
        pass
    return {
        "subject_cn": name_part(cert.subject, x509.NameOID.COMMON_NAME),
        "subject_org": name_part(cert.subject, x509.NameOID.ORGANIZATION_NAME),
        "issuer_cn": name_part(cert.issuer, x509.NameOID.COMMON_NAME),
        "issuer_org": name_part(cert.issuer, x509.NameOID.ORGANIZATION_NAME),
        "not_before": nb.isoformat(),
        "not_after": na.isoformat(),
        "days_left": int((na - datetime.now(timezone.utc)).total_seconds() // 86400),
        "san_dns": sans[:30],
        # cryptography 版本差异：signature_algorithm_name 在部分版本缺失
        "signature_algorithm": getattr(cert, "signature_algorithm_name", None),
        "serial": format(cert.serial_number, "x"),
    }


def _fetch_cert_chain(host: str, port: int, ip: str | None = None) -> dict:
    """同步建连取证书链（在线程里跑）。先标准验证；失败则不验证重取并记录原因。

    `ip` 是 DoH 校验通过的公网地址——必须直连它而不是 `host`：建连若交给本机
    解析器重新解析，DNS rebinding/分视图可以把同一域名换成内网地址，绕过
    `_require_public_host` 的校验（审查报告 2.1）。SNI 与证书主机名校验仍用
    `server_hostname=host`，不变。`ip=None`（recon_allow_private=1 时未做校验）
    保持按主机名连接的旧行为。
    """
    target = (ip, port) if ip else (host, port)
    out: dict = {}
    verify_error: str | None = None
    chain_ders: list[bytes] = []
    try:
        ctx = ssl_mod.create_default_context()
        with socket.create_connection(target, timeout=10) as raw:
            with ctx.wrap_socket(raw, server_hostname=host) as s:
                leaf = s.getpeercert(binary_form=True)
                try:
                    chain_ders = [_der_bytes(x) for x in (s.get_verified_chain() or [])]
                except (AttributeError, OSError):
                    chain_ders = []
    except ssl_mod.SSLCertVerificationError as e:
        verify_error = str(e.verify_message or e)
        ctx = ssl_mod.SSLContext(ssl_mod.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname = False
        ctx.verify_mode = ssl_mod.CERT_NONE
        with socket.create_connection(target, timeout=10) as raw:
            with ctx.wrap_socket(raw, server_hostname=host) as s:
                leaf = s.getpeercert(binary_form=True)
                try:
                    chain_ders = [_der_bytes(x) for x in (s.get_unverified_chain() or [])]
                except (AttributeError, OSError):
                    chain_ders = []
    except OSError as e:
        raise HTTPException(502, f"无法建立 TLS 连接：{e!r}"[:120]) from e

    out["leaf"] = _parse_der(leaf)
    out["chain"] = [_parse_der(d) for d in chain_ders[:5] if d] if chain_ders else []
    out["verify_error"] = verify_error
    warnings: list[str] = []
    lf = out["leaf"]
    if lf["days_left"] < 0:
        warnings.append(f"证书已过期 {abs(lf['days_left'])} 天")
    elif lf["days_left"] <= 15:
        warnings.append(f"证书将在 {lf['days_left']} 天内过期")
    if lf["subject_cn"] == lf["issuer_cn"] and (lf["subject_org"] or "") == (lf["issuer_org"] or ""):
        warnings.append("疑似自签名证书（subject=issuer）")
    if verify_error and "hostname mismatch" in verify_error.lower():
        warnings.append("主机名与证书不匹配")
    out["warnings"] = warnings
    return out


@router.get("/ssl")
async def recon_ssl(
    host: str = Query(..., min_length=3, max_length=253),
    port: str = Query("443"),
) -> dict:
    h = host.strip().rstrip(".")
    if not (_DOMAIN_RE.match(h) or re.match(r"^(\d{1,3}\.){3}\d{1,3}$", h)):
        raise HTTPException(400, "主机名格式无效")
    if port not in _SSL_ALLOWED_PORTS:
        raise HTTPException(400, "端口仅允许 443 / 8443")
    key = f"ssl:{h}:{port}"
    hit = _cache_get(key, 600)
    if hit is not None:
        return hit  # type: ignore[return-value]

    resolved = await _require_public_host(h)
    # 解析→校验→连接同一个 IP（DNS rebinding 防护）；allow_private 时 resolved 为空，按主机名连
    ip = resolved[0] if resolved else None
    data = await asyncio.to_thread(_fetch_cert_chain, h, int(port), ip)
    # 附地理：取首个解析 IP 的城市级情报（尽力而为）
    geo = await _ipintel(resolved[0]) if resolved else None
    data["host"] = h
    data["port"] = int(port)
    data["geo"] = geo
    _cache_put(key, data)
    return data


# ── CVE（NVD API 2.0） ───────────────────────────────────────────────────────

_NVD_URL = "https://services.nvd.nist.gov/rest/json/cves/2.0"
_nvd_hits: deque[float] = deque()


@router.get("/cve")
async def recon_cve(
    keyword: str = Query(..., min_length=3, max_length=120),
    results: int = Query(20, ge=1, le=50),
    severity: str | None = Query(None),
) -> dict:
    kw = keyword.strip()
    sev = (severity or "").strip().upper()
    if sev and sev not in {"LOW", "MEDIUM", "HIGH", "CRITICAL"}:
        raise HTTPException(400, "severity 须为 LOW/MEDIUM/HIGH/CRITICAL")
    key = f"cve:{kw}:{results}:{sev}"
    hit = _cache_get(key, 3600)
    if hit is not None:
        return hit  # type: ignore[return-value]

    nvd_key = key_store.active_value("nvd")
    if not nvd_key:
        now = time.monotonic()
        while _nvd_hits and now - _nvd_hits[0] > 30:
            _nvd_hits.popleft()
        if len(_nvd_hits) >= 5:
            raise HTTPException(429, "NVD 免密钥限流（5 次/30 秒），请稍后再试；"
                                      "可在 .env 配 NVD_API_KEY 或在「密钥」面板手动填写解除")
        _nvd_hits.append(now)

    params: dict = {"keywordSearch": kw, "resultsPerPage": results}
    if sev:
        params["cvssV3Severity"] = sev

    async def _call(api_key: str) -> httpx.Response:
        return await _get_json(_NVD_URL, params=params, headers={"apiKey": api_key}, timeout=20)

    try:
        if nvd_key:
            r = await request_with_rotation("nvd", _call)
        else:
            r = await _get_json(_NVD_URL, params=params, headers={}, timeout=20)
    except httpx.HTTPError as e:
        raise HTTPException(502, f"NVD 不可达：{e!r}"[:120]) from e
    if r is None or r.status_code == 403:
        raise HTTPException(429, "NVD 拒绝访问（限流），请稍后再试或配置 NVD_API_KEY")
    if r.status_code != 200:
        raise HTTPException(502, f"NVD 返回 {r.status_code}")
    j = _json_body(r, "NVD")
    items = []
    for v in j.get("vulnerabilities") or []:
        cve = v.get("cve") or {}
        desc = ""
        for d in cve.get("descriptions") or []:
            if d.get("lang") == "en":
                desc = d.get("value") or ""
                break
        score = sev_name = vector = None
        for metric in ("cvssMetricV31", "cvssMetricV30"):
            ms = (cve.get("metrics") or {}).get(metric) or []
            if ms:
                m = next((x for x in ms if x.get("type") == "Primary"), ms[0])
                cd = m.get("cvssData") or {}
                score = cd.get("baseScore")
                sev_name = cd.get("baseSeverity")
                vector = cd.get("vectorString")
                break
        items.append({
            "id": cve.get("id"),
            "published": cve.get("published"),
            "status": cve.get("vulnStatus"),
            "description": desc,
            "cvss": {"base": score, "severity": sev_name, "vector": vector},
            "references": [x.get("url") for x in (cve.get("references") or [])[:5] if x.get("url")],
        })
    result = {"keyword": kw, "total": j.get("totalResults", len(items)), "items": items,
              "rate_limited": not nvd_key}
    _cache_put(key, result)
    return result


# ── 网络威胁态势 OSINT（CISA KEV 已知被利用漏洞 + NVD 最近 CVE） ────────────────
# 与上面的关键字检索 CVE（主动搜）互补：这里是「被动浏览最新/官方认定正被攻击利用的漏洞」。
# 诚实口径：KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞，不是全部漏洞；dueDate 是
# 联邦机构修复截止而非通用 deadline；NVD 免密钥限流同 keywordSearch。

_KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
_KEV_TTL = 6 * 3600.0   # KEV 目录日更，缓存 6 小时


def _format_date(s: str | None) -> str | None:
    """把可能缺时区的日期补成可读短格式；解析失败原样返回。"""
    if not s:
        return None
    t = str(s).strip()
    # NVD published 形如 2026-10-15T00:16:40.150（无偏移，视作 UTC）
    try:
        dt = datetime.fromisoformat(t.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.strftime("%Y-%m-%d")
    except ValueError:
        return t[:10]


@router.get("/threat/kev")
async def recon_threat_kev(
    days: int = Query(14, ge=1, le=730, description="只看最近 N 天内加入的条目"),
    limit: int = Query(50, ge=1, le=200),
) -> dict:
    """CISA 已知被利用漏洞（KEV）目录：官方认定正被实际攻击利用的漏洞清单。

    返回：概览统计（总数、勒索关联数、法证分类数、近 N 天新增）+ 按 dateAdded 降序的
    条目列表。诚实口径见模块 docstring。
    """
    key = "threat:kev"
    hit = _cache_get(key, _KEV_TTL)
    if hit is not None:
        data = hit  # type: ignore[assignment]
    else:
        try:
            r = await _get_json(_KEV_URL, timeout=30)
            if r.status_code != 200:
                raise HTTPException(502, f"CISA KEV 返回 {r.status_code}")
            data = _json_body(r, "CISA KEV")
        except httpx.HTTPError as e:
            raise HTTPException(502, f"CISA KEV 不可达：{e!r}"[:120]) from e
        _cache_put(key, data)

    vulns = data.get("vulnerabilities") or []
    now_ts = time.time()
    cutoff = now_ts - days * 86400
    recent: list[dict] = []
    for v in vulns:
        if not isinstance(v, dict) or not v.get("cveID"):
            continue
        added = v.get("dateAdded") or ""
        in_window = False
        try:
            added_ts = datetime.fromisoformat(str(added)).replace(tzinfo=timezone.utc).timestamp()
            in_window = added_ts >= cutoff
        except ValueError:
            in_window = True  # 解析失败不筛掉，仍需展示
        if in_window:
            due = v.get("dueDate")
            due_overdue = None
            try:
                due_dt = datetime.fromisoformat(str(due)).replace(tzinfo=timezone.utc)
                due_overdue = due_dt.timestamp() < now_ts
            except (ValueError, TypeError):
                due_overdue = None
            recent.append({
                "cve": v.get("cveID"),
                "product": v.get("product"),
                "vendor": v.get("vendorProject"),
                "name": v.get("vulnerabilityName"),
                "date_added": added,
                "due_date": due,
                "due_overdue": due_overdue,
                "ransomware": v.get("knownRansomwareCampaignUse") == "Known",
                "forensic_triage": v.get("forensicTriage") == "Yes",
                "cwes": v.get("cwes") or [],
                "description": v.get("shortDescription"),
                "action": v.get("requiredAction"),
                "notes": v.get("notes"),
            })
    # dateAdded 降序（字符串 ISO 日期可字典序比较，含时区后缀则退化到字符串序仍基本正确）
    recent.sort(key=lambda x: x["date_added"] or "", reverse=True)
    items = recent[:limit]
    summary = {
        "total": data.get("count") or len(vulns),
        "ransomware_linked": sum(1 for v in vulns if v.get("knownRansomwareCampaignUse") == "Known"),
        "forensic_triage": sum(1 for v in vulns if v.get("forensicTriage") == "Yes"),
        "recent_count": len(recent),
        "catalog_version": data.get("catalogVersion"),
        "released": data.get("dateReleased"),
    }
    return {
        "summary": summary,
        "items": items,
        "days": days,
        "source": "CISA Known Exploited Vulnerabilities (KEV)",
        "note": "KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞，不代表全部漏洞；"
                "dueDate 是联邦机构修复截止，非通用 deadline；勒索标记为 Known 的条目与已知勒索活动关联。",
        "note_id": "kev",
    }


@router.get("/threat/recent")
async def recon_threat_recent(
    days: int = Query(7, ge=1, le=30, description="回溯最近 N 天发布的 CVE"),
    limit: int = Query(20, ge=1, le=50),
    severity: str | None = Query(None),
) -> dict:
    """NVD 最近 N 天新发布的 CVE（按发布日期窗口，非关键字）。免密钥限流同 /recon/cve。"""
    sev = (severity or "").strip().upper()
    if sev and sev not in {"LOW", "MEDIUM", "HIGH", "CRITICAL"}:
        raise HTTPException(400, "severity 须为 LOW/MEDIUM/HIGH/CRITICAL")

    now = datetime.now(timezone.utc)
    end = now.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    start = (now - timedelta(days=days)).isoformat(timespec="milliseconds").replace("+00:00", "Z")

    nvd_key = key_store.active_value("nvd")
    if not nvd_key:
        now_m = time.monotonic()
        while _nvd_hits and now_m - _nvd_hits[0] > 30:
            _nvd_hits.popleft()
        if len(_nvd_hits) >= 5:
            raise HTTPException(429, "NVD 免密钥限流（5 次/30 秒），请稍后再试；"
                                      "可在 .env 配 NVD_API_KEY 或在「密钥」面板手动填写解除")
        _nvd_hits.append(now_m)

    params: dict = {"pubStartDate": start, "pubEndDate": end, "resultsPerPage": limit}
    if sev:
        params["cvssV3Severity"] = sev

    async def _call(api_key: str) -> httpx.Response:
        return await _get_json(_NVD_URL, params=params, headers={"apiKey": api_key}, timeout=20)

    try:
        if nvd_key:
            r = await request_with_rotation("nvd", _call)
        else:
            r = await _get_json(_NVD_URL, params=params, headers={}, timeout=20)
    except httpx.HTTPError as e:
        raise HTTPException(502, f"NVD 不可达：{e!r}"[:120]) from e
    if r is None or r.status_code == 403:
        raise HTTPException(429, "NVD 拒绝访问（限流），请稍后再试或配置 NVD_API_KEY")
    if r.status_code != 200:
        raise HTTPException(502, f"NVD 返回 {r.status_code}")

    j = _json_body(r, "NVD")
    items = []
    for v in j.get("vulnerabilities") or []:
        cve = v.get("cve") or {}
        desc = ""
        for d in cve.get("descriptions") or []:
            if d.get("lang") == "en":
                desc = d.get("value") or ""
                break
        score = sev_name = vector = None
        for metric in ("cvssMetricV31", "cvssMetricV30"):
            ms = (cve.get("metrics") or {}).get(metric) or []
            if ms:
                m = next((x for x in ms if x.get("type") == "Primary"), ms[0])
                cd = m.get("cvssData") or {}
                score = cd.get("baseScore")
                sev_name = cd.get("baseSeverity")
                vector = cd.get("vectorString")
                break
        items.append({
            "id": cve.get("id"),
            "published": _format_date(cve.get("published")),
            "status": cve.get("vulnStatus"),
            "description": desc,
            "cvss": {"base": score, "severity": sev_name, "vector": vector},
            "references": [x.get("url") for x in (cve.get("references") or [])[:5] if x.get("url")],
        })
    return {
        "days": days,
        "start": start, "end": end,
        "total": j.get("totalResults", len(items)),
        "items": items,
        "rate_limited": not nvd_key,
        "source": "NVD API 2.0",
        "note": "最近 N 天新发布的 CVE；NVD 免密钥限流 5 次/30 秒，配置 NVD_API_KEY 后解除。"
                "发布时间为 NVD 收录时间，非漏洞公开时间。",
    }


# ── 加密钱包 + OFAC 制裁地址比对 ─────────────────────────────────────────────

_OFAC_BASES = [
    "https://cdn.jsdelivr.net/gh/0xB10C/ofac-sanctioned-digital-currency-addresses@lists",
    "https://fastly.jsdelivr.net/gh/0xB10C/ofac-sanctioned-digital-currency-addresses@lists",
]
_BTC_ADDR_RE = re.compile(r"^(bc1[a-z0-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$")
_ETH_ADDR_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")


async def _ofac_set(asset: str) -> set[str]:
    """OFAC 制裁地址清单（XBT/ETH），24h 缓存；不可达时返回空集并尽力不阻塞。"""
    key = f"ofac:{asset}"
    hit = _cache_get(key, 86400)
    if hit is not None:
        return hit  # type: ignore[return-value]
    out: set[str] = set()
    for base in _OFAC_BASES:
        try:
            r = await _get_json(f"{base}/sanctioned_addresses_{asset}.txt", timeout=15, retries=1)
            if r.status_code == 200:
                out = {ln.strip().lower() for ln in r.text.splitlines() if ln.strip()}
                break
        except httpx.HTTPError:
            continue
    if out:
        _cache_put(key, out)
    return out


@router.get("/wallet/btc")
async def recon_wallet_btc(address: str = Query(..., min_length=14, max_length=90)) -> dict:
    a = address.strip()
    if not _BTC_ADDR_RE.match(a):
        raise HTTPException(400, "BTC 地址格式无效（base58 P2PKH/P2SH 或 bech32）")
    key = f"btc:{a}"
    hit = _cache_get(key, 600)
    if hit is not None:
        return hit  # type: ignore[return-value]
    base = "https://blockstream.info/api"
    try:
        r = await _get_json(f"{base}/address/{a}", timeout=15)
        if r.status_code != 200:
            raise HTTPException(502, f"blockstream.info 返回 {r.status_code}")
        j = _json_body(r, "blockstream.info")
    except httpx.HTTPError as e:
        raise HTTPException(502, f"blockstream.info 不可达：{e!r}"[:120]) from e
    chain = j.get("chain_stats") or {}
    mem = j.get("mempool_stats") or {}
    funded = int(chain.get("funded_txo_sum", 0))
    spent = int(chain.get("spent_txo_sum", 0))
    txs: list[dict] = []
    try:
        r2 = await _get_json(f"{base}/address/{a}/txs", timeout=15)
        if r2.status_code == 200:
            for t in (r2.json() or [])[:25]:
                recv = sum(int(o.get("value", 0)) for o in t.get("vout", [])
                           if o.get("scriptpubkey_address") == a)
                sent = sum(int(v.get("prevout", {}).get("value", 0)) for v in t.get("vin", [])
                           if (v.get("prevout") or {}).get("scriptpubkey_address") == a)
                st = t.get("status") or {}
                txs.append({
                    "txid": t.get("txid"),
                    "time": st.get("block_time"),
                    "confirmed": st.get("confirmed", False),
                    "recv_btc": round(recv / 1e8, 8),
                    "sent_btc": round(sent / 1e8, 8),
                    "net_btc": round((recv - sent) / 1e8, 8),
                })
    except (httpx.HTTPError, ValueError):
        pass
    listed = a.lower() in await _ofac_set("XBT")
    result = {
        "address": a,
        "received_btc": round(funded / 1e8, 8),
        "sent_btc": round(spent / 1e8, 8),
        "balance_btc": round((funded - spent) / 1e8, 8),
        "tx_count": chain.get("tx_count", 0),
        "mempool_tx_count": mem.get("tx_count", 0),
        "recent_txs": txs,
        "ofac": {"listed": listed, "asset": "XBT",
                 "source": "OFAC SDN (0xB10C 自动提取清单)"},
    }
    _cache_put(key, result)
    return result


@router.get("/wallet/eth")
async def recon_wallet_eth(address: str = Query(..., min_length=42, max_length=42)) -> dict:
    a = address.strip().lower()
    if not _ETH_ADDR_RE.match(address.strip()):
        raise HTTPException(400, "ETH 地址格式无效（0x + 40 位十六进制）")
    key = f"eth:{a}"
    hit = _cache_get(key, 600)
    if hit is not None:
        return hit  # type: ignore[return-value]
    base = "https://eth.blockscout.com/api/v2"
    try:
        r = await _get_json(f"{base}/addresses/{a}", timeout=15)
        if r.status_code != 200:
            raise HTTPException(502, f"blockscout 返回 {r.status_code}")
        j = _json_body(r, "blockscout")
    except httpx.HTTPError as e:
        raise HTTPException(502, f"blockscout 不可达：{e!r}"[:120]) from e
    wei = j.get("coin_balance") or "0"
    try:
        balance = round(int(wei) / 1e18, 6)
    except ValueError:
        balance = None
    txs: list[dict] = []
    try:
        # 不带 filter 参数（实测 filter=to|from 会被 blockscout 拒绝）——
        # 该端点默认即返回与地址相关的交易
        r2 = await _get_json(f"{base}/addresses/{a}/transactions", timeout=15)
        if r2.status_code == 200:
            for t in (r2.json().get("items") or [])[:10]:
                try:
                    val = round(int(t.get("value") or 0) / 1e18, 6)
                except ValueError:
                    val = None
                txs.append({
                    "hash": t.get("hash"), "value_eth": val,
                    "time": t.get("timestamp"),
                    "from": (t.get("from") or {}).get("hash"),
                    "to": (t.get("to") or {}).get("hash"),
                    "status": t.get("result"),
                })
    except (httpx.HTTPError, ValueError):
        pass
    listed = a in await _ofac_set("ETH")
    result = {
        "address": a,
        "balance_eth": balance,
        "tx_count": j.get("transactions_count"),
        "token_transfers_count": j.get("token_transfers_count"),
        "is_contract": j.get("is_contract"),
        "recent_txs": txs,
        "ofac": {"listed": listed, "asset": "ETH",
                 "source": "OFAC SDN (0xB10C 自动提取清单)"},
    }
    _cache_put(key, result)
    return result
