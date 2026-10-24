/**
 * "关于"弹窗：侧栏图标条最下方、"首页"按钮上方的入口。展示项目图标、简介与
 * 主要数据信源分类清单。信源清单按 backend/app/api/v1/status.py 的真实分类
 * 与登记表整理（而非凭印象编），完整探测结果仍以「状态」标签页的实时列表为准。
 */

import { X } from "lucide-react";
import FadeModal from "../common/FadeModal";

const SOURCE_GROUPS: { title: string; items: string[] }[] = [
  { title: "地图与地理基础", items: ["MapTiler", "Esri", "CARTO", "NASA GIBS", "EOX Sentinel-2", "Esri Wayback 历史影像", "OpenStreetMap / Overpass", "Natural Earth", "Nominatim", "天地图", "Bing Maps", "Mapterhorn / AWS 地形", "PROJ EGM96（三维高程基准）", "CesiumJS"] },
  { title: "航空", items: ["OpenSky Network", "adsb.lol", "airplanes.live", "VATSIM", "LiveATC", "adsbdb"] },
  { title: "海事", items: ["AISStream.io", "IMF PortWatch", "海图航标 (seamarks)"] },
  { title: "气象与灾害", items: ["Open-Meteo", "RainViewer", "NWS", "GOES / Himawari 静止卫星 (NASA GIBS)", "GDACS", "ArcGIS Active Hurricanes", "NASA EONET", "NASA FIRMS", "USGS 地震", "Smithsonian 火山"] },
  { title: "人道 / 冲突 / 情报", items: ["ACLED", "ReliefWeb", "WHO", "GDELT", "DeepStateMap", "台湾国防部通报 (Median Monitor)", "OONI", "NVD", "CISA KEV", "abuse.ch", "OFAC 制裁清单"] },
  { title: "新闻 RSS（宏观实时情报流）", items: ["UN News", "半岛电视台", "Hacker News", "GDELT 主题筛选"] },
  { title: "交通与能源", items: ["Digitraffic", "CityBikes", "OSRM 路由", "OSIRIS / OpenInfraMap 电网"] },
  { title: "经济", items: ["FRED", "EIA", "美国财政部", "World Bank", "UN Comtrade"] },
  { title: "航天与广电", items: ["CelesTrak", "The Space Devs", "Radio-Browser", "iptv-org", "Shoutcast"] },
];

export default function AboutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <FadeModal open={open} onClose={onClose} maxWidth={560}>
      <div style={{
        display: "flex", alignItems: "flex-start", gap: 14, padding: "20px 22px 16px",
        borderBottom: "1px solid var(--border)",
      }}>
        <img src="/ggip-favicon.svg" alt="GGIP" width={48} height={48} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-1)", letterSpacing: "0.04em" }}>
            GGIP · 全球地理情报平台
          </div>
          <div style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 3, letterSpacing: "0.03em" }}>
            Global Geospatial Intelligence Platform
          </div>
        </div>
        <button onClick={onClose} title="关闭" style={{
          flexShrink: 0, border: "none", background: "transparent", color: "var(--text-3)", cursor: "pointer",
          padding: 4, display: "flex",
        }}>
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>

      <div style={{ padding: "16px 22px" }}>
        <div style={{ fontSize: 11.5, lineHeight: 1.85, color: "var(--text-2)", marginBottom: 18 }}>
          <p style={{ margin: "0 0 10px" }}>
            GGIP 将来自世界各地的公开数据汇集到一张可交互的地图中，让你从地理位置出发，
            探索航空与海运动态、天气与海洋变化、灾害事件、基础设施、经济与开源情报。
            从全球概览到一个地点的细节，可以按需组合图层、查看时间变化，
            并使用测量、标绘与空间分析工具开展研究。
          </p>
          <p style={{ margin: 0 }}>
            平面地图与三维地球提供不同的观察视角：浏览卫星影像与历史底图，
            探索地形和城市建筑，追踪飞机、船舶与在轨航天器。
            你也可以关注城市的当地时间与天气、收听广播，
            或连接自己的 ADS-B / AIS 接收机，将本地观测融入地图。
          </p>
          <p style={{ margin: "10px 0 0" }}>
            宏观工作台的「实时」子页把跨领域脉搏集中到一屏：全球/指定范围的在线航班与船舶、
            近实时灾害与断网，以及金融市场、能源与漏洞威胁等日级指标，并附一条按时间倒序的
            <strong>实时情报流</strong>（新闻 / 科技 / 灾害 / 健康 / 自然 / 地震 / 断网 / 漏洞）。
            其中新闻条目为<strong>机器筛选、未经人工核实</strong>，各项计数也不代表严重程度或风险等级。
          </p>
        </div>

        <div className="section-label" style={{ marginBottom: 8 }}>主要数据信源</div>
        {SOURCE_GROUPS.map((g) => (
            <div key={g.title} style={{ marginBottom: 9 }}>
              <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 3 }}>{g.title}</div>
              <div style={{ fontSize: 10.5, color: "var(--text-1)", lineHeight: 1.7 }}>
                {g.items.join(" · ")}
              </div>
            </div>
          ))}

          <div style={{
            fontSize: 9.5, lineHeight: 1.7, color: "var(--text-3)",
            marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-2)",
          }}>
            感谢开放数据提供方与社区的持续贡献。完整信源及连接状态可在「状态」面板查看，
            数据来源与分析方法随各项功能展示。地图数据 © OpenStreetMap 贡献者；
            其他数据与影像署名见对应图层。
          </div>
        </div>
    </FadeModal>
  );
}
