# RECON 网络情报工具箱 — 设计规格

> 日期：2026-08-30。对应 roadmap P0 第 2 项；本轮新增硬性要求：**结果必须与地图可视化结合**。
> 方案探索后选定（见文末"备选方案"）；端口扫描本轮不做，理由见"明确不做"。

## 目标

把 OSIRIS 借鉴的六项被动情报工具（DNS / WHOIS / SSL / IP 情报 / CVE / 加密钱包+OFAC 比对）
落成一个「网络情报」侧栏页，且其中一切**可地理定位的查询结果都以 pin 形式落到地图图层
`osint-recon` 上**，可点击、可从结果行一键 flyTo。全部免密钥信源，被动查询，无主动扫描。

## 信源与可达性（2026-08-30 本机实测）

| 能力 | 主信源 | 兜底 | 实测 |
|---|---|---|---|
| DNS | dns.google/resolve（DoH JSON） | cloudflare-dns.com/dns-query（需 accept: application/dns-json） | 200 |
| IP 情报 | ipwho.is（https，geo+ASN+ISP） | ip-api.com（**仅 http**）、RIPEstat geoloc | 200/200/200 |
| WHOIS | RDAP rdap.org（302 跟随） | 原生 whois 43 端口（IANA bootstrap 找权威服务器） | 302/0.5s 通 |
| SSL 证书 | 本机直连 TCP 443 + cryptography 解析 | —（链式证书 get_verified_chain 尽力） | 0.1s 通 |
| CVE | NVD API 2.0 keywordSearch（免密钥 5 次/30s） | — | 200 |
| BTC 钱包 | blockstream.info/api | — | 200 |
| ETH 钱包 | eth.blockscout.com/api/v2 | — | 200 |
| OFAC 加密地址 | jsDelivr gh/0xB10C/ofac-sanctioned-digital-currency-addresses@lists/sanctioned_addresses_{XBT,ETH}.txt | fastly.jsdelivr 镜像 | 200 |

**网络坑（重要）**：本机系统解析器处于代理 fake-ip 模式（A 记录返回 198.18.0.0/15），
**本地 dnspython 解析结果不能用于地图定位**——DNS 必须走 DoH 取真实记录。TCP 443/43
经代理隧道正常（证书为真实证书）。

## 架构

### 后端 `backend/app/api/v1/recon.py`（新路由 `/recon`）

- `GET /recon/dns?name=&type=A|AAAA|MX|NS|TXT|CNAME|SOA` — DoH 双镜像（记住可用镜像），
  返回 answers（type/ttl/data）+ `resolver_note`（DoH 公共解析器视角，CDN 就近性可能与本机不同）。
- `GET /recon/ipintel?ip=` — ipwho.is → ip-api 兜底；归一化 {city/region/country/lat/lon/asn/org/isp/timezone}；
  `precision: "city(估算)"`。私有/保留地址 400。
- `GET /recon/whois?query=` — 域名或 IP：RDAP 为主（registrar/日期/NS/status/registrant 字段），
  失败回落原生 whois 43（IANA bootstrap；正则提取 Registrant Country/City/Org、Registry Expiry）。
  附带 `registrant_country`（cca2）→ 复用 humanitarian 的 mledoze 国名词典直接给出质心
  `registrant_centroid {lat, lon}`，供前端打国家级 pin。
- `GET /recon/ssl?host=&port=443|8443` — 端口白名单；asyncio.to_thread 里建连；
  先默认验证上下文，证书验证失败再用不验证上下文取证书并回传 `verify_error`；
  cryptography 解析 leaf（subject/issuer/SAN/有效期/签名算法/days_left）+ 链（尽力）+ warnings
  （已过期/15 天内到期/自签名/主机名不匹配）。
- `GET /recon/cve?keyword=&results=20&severity=` — NVD 2.0；无密钥滑动窗 5 次/30s（超出 429，
  提示可免费申请 NVD_API_KEY，config.py 新增可选 `nvd_api_key`，配了带 header 且不限）；
  归一化 {id/published/cvss(v31 base+severity)/英文描述/引用[:5]}。
- `GET /recon/wallet/btc?address=` — blockstream address+txs（近 25 笔，算每笔对地址的净额）；
  `GET /recon/wallet/eth?address=` — blockscout address + last 10 txs（wei→ETH）。
  两者都自动比对 OFAC 加密地址清单（XBT/ETH 两表，24h 缓存），命中返回
  `ofac: {"listed": true, "asset": "XBT"}`。
- 公共件：LRU 上限 300 的内存缓存（各端点 TTL：dns 5min / ipintel 1h / whois 6h / ssl 10min /
  cve 1h / wallet 10min / ofac 24h）；带重试 `_get_json`；`_require_public_host` SSRF 防护
  （IP 字面量与 DoH 解析结果过 `ipaddress` 私有/保留检查，`GGIP_RECON_ALLOW_PRIVATE=1`
  显式放开——对应 roadmap"端口类工具仅限自有资产"的合规口径）。

### 前端

- `api/recon.ts` — 类型化客户端（whois/ssl/cve 用 25s 超时）。
- `store/reconStore.ts` — 六工具各自的 query/result/loading/error 状态（切标签页不丢）+
  **pin 模型** `ReconPin { id, kind: "ip"|"whois"|"host", label, lon, lat, precision: "city"|"country", lines[] }`；
  `addPins` 按 id 去重，并在首个 pin 入库时自动激活 `osint-recon` 图层（setActiveLayers）。
- `components/Recon/ReconPanel.tsx` — 与 SanctionsPanel 同设计语言的六分区；
  结果行带「定位」按钮（addPin + flyTo：city 级 z11，country 级 z5）；
  DNS 区块另有「解析并定位全部 A/AAAA」（≤8 个 IP 逐个 ipintel，服务端缓存去重）。
  明示口径：IP 定位为城市级估算；WHOIS 注册地≠实际运营地；CVE/钱包无地理属性。
- `components/MapView/ReconLayers.tsx` — 安全模式图层（source `osint-recon-src`，命中 -src 后缀
  约定自动映射逻辑层 id）：circle 按 kind 着色（ip 青 #4dd0ff / whois 紫 #b48cff / host 绿 #37e0a0），
  country 精度用空心环；symbol 标注 z2 起；点击 sharedPopup（esc()，含精度与来源声明）；
  数据写入只发生在 pins 变化的 effect（遵守 reconcileScheduler "数据写不过调度器"约束）。
- 接线：Sidebar 新 Tab `recon`（Radar 图标）；MapWorkspace 挂载；map.py 元数据
  `osint-recon`（geojson，默认关）；LayerPanel LAYER_ZH（osint- 前缀自然落 OSINT/网络情报组）；
  layerRegistry `/recon/*` 端点映射到 `osint-recon`（查询失败标红到图层开关）；
  LegendBar「网络情报」区块补图例条目。

## 错误处理

- 上游失败 502 + 中文 detail（沿用 _errors 语义）；参数非法 400（含私有地址、假 IP、超长域名）。
- NVD 限流 429；DoH/whois/RDAP 全失败 502。前端 axios 拦截器把 /recon/* 失败标到 osint-recon 开关。
- 钱包地址校验失败 400（BTC base58/bech32 字符集+长度粗校验；ETH 0x+40hex）。

## 测试

- 后端 `test_recon.py`：纯函数单测——私有 IP 判定、域名/钱包地址校验、RDAP 归一化（夹具）、
  whois43 正则提取、证书 days_left、OFAC 匹配、NVD 归一化；端点级用 monkeypatch httpx。
- 前端：`utils/reconPins.ts`（DNS/IP/WHOIS 结果 → pin 的纯函数，去重与精度标注）配 vitest。

## 明确不做（本轮）

- **端口扫描**：主动探测类，即使"仅自有资产"也需要成熟的用途声明与确认流；本轮只做被动
  查询，`GGIP_RECON_ALLOW_PRIVATE` 的口子先为 SSL 自有资产检查预留。后续如做，单独设计。
- 钱包交易图谱、钱包地址→实体聚类、TLS 指纹（JA3）等延伸能力。
- ReconPanel 结果持久化（刷新即清，与 pin 语义一致）。

## 备选方案（已评估）

1. **独立 RECON 页 + 部分结果上图**（选定）——与制裁面板同语言，地图集成走 store→图层管线。
2. 全部结果自动上图（拒绝：CVE/钱包无地理属性，硬凑会编造数据；pin 只来自真实坐标）。
3. 只做面板不做地图层（拒绝：违背本轮用户硬性要求）。
