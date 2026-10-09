# 本地 SDR ADS-B 与 AIS 接收机

本功能支持由用户的本地解码服务提供数据。SDR 的驱动、调谐和无线信号解码在接收电脑运行；GGIP 后端读取该电脑的 HTTP JSON，统一数据格式，再由 MapLibre 和 Cesium 显示。无需把 USB 设备直接交给浏览器。

当前是软件接口与模拟链路验收阶段，接收机尚未到货，真实天线、驱动、信号强度、接收范围和持续运行表现尚未实测。

## 面板入口

- MapLibre：**航空 → 本地 SDR**、**海事 → 本地 AIS**。
- Cesium：**三维图层与底图 → 本地 ADS-B / AIS 连接设置**。复用现有可拖动、可缩放浮窗。
- 图层清单中的 **本地 SDR ADS-B** 和 **本地 AIS 接收机**分别控制显示，默认关闭。保存接收机配置不会自动改变已有图层或底图。

填写接收机名称、HTTP JSON 地址、刷新间隔（2～60 秒），可选填写接收机坐标。配置默认停用；“测试连接”可在保存前检查接口，测试不会保存配置。保存并启用采集后，打开对应本地图层即可显示目标。编辑、启停、删除和定位均在面板完成。

“在线”表示数据接口可达，不等于已经收到无线信号；在线但零目标、无位置目标、过期快照与连接失败会分开显示。接收机坐标只供定位接收站，不会被用来冒充飞机或船舶坐标。

## Windows 接收端（示例主机 192.168.100.170）

将 `tools/local_receiver_bridge.py` 与 `tools/requirements-receivers.txt` 复制到接收电脑。使用 Python 3.10 或更新版本。桥接脚本不包含账号密码，不需要 SSH 凭据；本轮没有远程部署或修改这台 Windows 电脑。

### ADS-B

如果解码软件本身提供兼容 readsb / dump1090 的 `aircraft.json`，直接填写实际 URL，例如：

```text
http://192.168.100.170/tar1090/data/aircraft.json
http://192.168.100.170/data/aircraft.json
```

如果使用 Windows 解码软件的 **SBS / BaseStation 文本 TCP 输出**，在接收电脑运行桥接：

```powershell
python .\local_receiver_bridge.py --kind adsb --bind 192.168.100.170 --port 8080 --sbs-host 127.0.0.1 --sbs-port 30003
```

`30003` 是示例，必须与解码软件实际配置的 SBS 端口一致。Beast 二进制、原始 IQ 和 AVR 原始帧不能直接接入这个文本端口。桥接会在断线后自动重连，断开期间报告解码器连接未就绪。

GGIP 面板填写：

```text
http://192.168.100.170:8080/data/aircraft.json
```

飞机解析 ICAO / 非 ICAO 地址、呼号、经纬度、气压高度、可用的 GNSS 椭球高、地速、航向、升降率、应答机码及可用的 RSSI。英尺、节、英尺/分钟分别换算为米、米/秒、米/秒。没有提供的值保持未知，不生成虚假的零值或位置。

### AIS

现有 AIS 接收机或 SDR 解码软件需要输出 **NMEA AIVDM / AIVDO**，发送到接收电脑的 UDP 端口（以下示例为 10110）。先在接收电脑安装 AIS 可选依赖，再启动另一桥接实例：

```powershell
python -m venv .receiver-venv
.\.receiver-venv\Scripts\python.exe -m pip install -r .\requirements-receivers.txt
.\.receiver-venv\Scripts\python.exe .\local_receiver_bridge.py --kind ais --bind 192.168.100.170 --port 8081 --ais-bind 127.0.0.1 --ais-port 10110
```

此命令适用于 AIS 解码软件也在同一 Windows 电脑上运行、输出到 `127.0.0.1:10110`。若接收机通过网络发送 NMEA，将 `--ais-bind` 改成该电脑的局域网 IP，并配置设备的发送目的地址；串口设备需由其软件转发为 UDP NMEA。端口 8081 与 ADS-B 的 8080 分开，便于并行运行。

GGIP 面板填写：

```text
http://192.168.100.170:8081/data/ships.json
```

AIS 桥接使用 `pyais==2.20.0`；支持校验和检查、有序分片组装、分片超时及不同发送端/频道隔离。位置和静态资料分别更新时间，静态船名消息不会延长旧位置寿命。显示 MMSI、船名、位置、航速、航向、船首向、船型，以及可用的 IMO / 呼号 / 目的地 / 吃水。AIS 的 102.3 节、360° 航向、511 船首向等不可用编码显示为未知。

接收电脑需允许 GGIP 后端电脑访问所选 HTTP 端口。JSON 地址是从 **GGIP 后端**访问的，浏览器无须直接跨域访问接收机。同一台 RTL-SDR 的一个调谐通道不能同时覆盖 1090 MHz ADS-B 与 161/162 MHz AIS；并行接收需独立接收通道，软件框架可同时接入多台来源。

## 无硬件演示

在 GGIP 项目目录运行：

```powershell
backend\.venv\Scripts\python.exe tools\local_receiver_bridge.py --demo --bind 127.0.0.1 --port 18080
```

同一演示实例同时提供：

```text
http://127.0.0.1:18080/data/aircraft.json
http://127.0.0.1:18080/data/ships.json
http://127.0.0.1:18080/health
```

“127.0.0.1”指 GGIP 后端所在电脑。将两条 JSON 地址分别保存为临时演示接收机，启用采集、打开本地 ADS-B / AIS 图层，即可看到明确标记为 DEMO 的合成目标。演示不需要 AIS 依赖或硬件；结束后停用或删除演示配置。

## HTTP 接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/local-receivers/receivers` | 接收机配置列表 |
| POST | `/api/v1/local-receivers/receivers` | 添加配置 |
| PUT | `/api/v1/local-receivers/receivers/{id}` | 修改 / 启停配置 |
| DELETE | `/api/v1/local-receivers/receivers/{id}` | 删除配置 |
| POST | `/api/v1/local-receivers/probe` | 测试未保存的配置 |
| GET | `/api/v1/local-receivers/snapshot` | 合并目标与逐来源连接状态 |

配置示例：

```json
{"kind":"adsb","name":"Windows ADS-B","url":"http://192.168.100.170:8080/data/aircraft.json","enabled":false,"poll_seconds":2,"latitude":null,"longitude":null}
```

配置保存在 `backend/data/local_receivers.json`（已被 Git 忽略），最多 8 台。仅接受局域网 IP、回环 IP 或 localhost 的 HTTP/HTTPS 地址；不支持地址中的账号密码、公网地址、重定向及任意接口路径。每个响应最多 4 MiB、最多 20000 条记录，超时 4 秒。HTTPS 保留证书验证。

### 输入 JSON 协议

ADS-B 沿用 readsb / dump1090 的根 `now`（Unix 秒）、`aircraft` 数组和目标 `seen_pos`（相对于 `now` 的位置年龄）。兼容旧 dump1090 的 altitude / speed / vert_rate 字段。没有坐标或可确认的位置年龄的目标不绘制。

AIS 桥接的根 `now` 为 Unix 秒，目标数组为 `ships`：

```json
{"now":1791532800,"ships":[{"mmsi":999000001,"name":"示例船舶","lat":22.3,"lon":114.1,"sog":0,"cog":0,"heading":511,"ship_type":70,"seen":0,"seen_pos":0}]}
```

这里的时间只是协议示例；运行时必须填真实快照时间。`_ggip_demo: true` 会将数据显式标记为演示；桥接的 `_ggip_receiver_online: false` 会报告实际解码器未连接。

## 显示与边界

- 公共目标与本地目标按 ICAO / MMSI 去重，较新的位置优先。关闭本地层不会覆盖公共数据，关闭公共层也不会触发其网络取数来显示本地目标。
- ADS-B 位置超过 60 秒、AIS 位置超过 300 秒不再绘制。快照过期、连接失败、采集停用时移除该来源目标，缓存间隔不会延长位置寿命。
- MapLibre 平面/地球与 Cesium 复用现有飞机/船舶渲染和选中详情。Cesium 有 GNSS 椭球高时优先使用该值；普通气压高度沿用已有高程近似，不等同于经过气象校正的真实海拔。
- 本地临时航迹仅在当前浏览器选中期间延伸，没有写入公共航迹数据库，也未实现跨重启历史记录。
- 历史回放期间暂停本地实时目标，退出后恢复，避免把实时接收数据混入历史画面。
- 目前只提供软件框架，未替用户安装 SDR 驱动或 RF 解码器，未验证真实硬件与接收质量。

参考：[readsb JSON 格式](https://github.com/wiedehopf/readsb/blob/dev/README-json.md)、[dump1090 JSON 格式](https://github.com/flightaware/dump1090/blob/master/README-json.md)、[pyais](https://github.com/M0r13n/pyais)、[RTL-SDR ADS-B 指南](https://www.rtl-sdr.com/adsb-aircraft-radar-with-rtl-sdr/)。
