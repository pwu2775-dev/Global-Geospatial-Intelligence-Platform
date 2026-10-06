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
  { title: "人道 / 冲突 / 情报", items: ["ACLED", "ReliefWeb", "WHO", "GDELT", "DeepStateMap", "台湾国防部通报 (Median Monitor)", "OONI", "NVD", "OFAC 制裁清单"] },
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
          基于全球开放数据源的地理空间态势感知与可视化平台。聚合数十个公开数据源，
          在一张可交互的全球地图（支持球面投影，类 Google Earth 操作）上实时呈现航空、
          海事、气象海洋、灾害、经济、开源情报（OSINT）、网络情报（RECON）与广播电视等
          多域信息，并提供战术标绘（军标、路径、选区）与测量分析工具。后端以 FastAPI 提供带缓存的数据代理与空间查询，前端以 MapLibre GL JS
          渲染动态图层；另有与之互斥的 Cesium 三维工作区（实验性原型、仍很粗糙，交互与画面都有明显缺陷；侧栏「视图模式」进入，
          仅接入底图、地形、三维建筑、航空器与航天器，其余图层仅二维可用）。核心功能无需任何第三方账号即可运行，部分高级图层需免费 API 密钥
          （见左侧「密钥」面板）。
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
            以上为分类概览，完整信源清单与实时可用性见左侧「状态」标签页；各信源版权与
            使用条款归其各自所有者。地图数据 © OpenStreetMap 贡献者。本项目不产生官方
            权威数据，所有推演/估算类功能均在对应面板内标注方法与局限。
          </div>
        </div>
    </FadeModal>
  );
}
