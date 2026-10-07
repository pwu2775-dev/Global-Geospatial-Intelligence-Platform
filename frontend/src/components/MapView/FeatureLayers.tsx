/**
 * 杀手级数据图层（GeoJSON 点/线，按需加载）：
 *  - 海底光缆（TeleGeography）
 *  - 火山（Smithsonian GVP）
 *  - 数据中心（云区域）
 *  - 核电站
 * 稳定订阅 + 幂等协调，互不干扰；点击弹窗。
 */

import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { esc, safeUrl } from "../../utils/html";
import { STATIC_LAYERS, STATIC_POPUP_NOTE } from "../../utils/layerFreshness";
import { showSharedPopup, getSharedPopupElement } from "../../utils/sharedPopup";
import { useCameraViewerStore } from "../../store/cameraViewerStore";
import { cameraIdFor } from "../../utils/cameraFilter";
import { useReconcile } from "../../hooks/useReconcile";
import { styleReady } from "../../utils/styleReady";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

interface FeatureDef {
  id: string;
  endpoint: string;
  kind: "line" | "circle" | "heatmap";
  paint: Record<string, unknown>;
  /** 第二个参数是点击处的 [lon, lat]（来自要素几何或鼠标位置）——只有需要坐标的
   *  少数模板（如监控画面要按坐标派生相机键）才用得上，既有模板只用 p。 */
  popup: (p: any, at?: [number, number]) => string;
  cursor?: boolean;
  /**
   * 弹窗写入后立即调用，用于在弹窗内容里挂交互元素（少数图层需要，如监控画面的
   * 「放大/下载」按钮）。沿用 sharedPopup 的既有约定：调用方在内容写入后取弹窗
   * 容器，自己 querySelector 刚写入的元素并挂监听器，不侵入其字符串内容契约。
   */
  popupAfterRender?: (el: HTMLElement, p: any, at: [number, number]) => void;
}

/** 与公共 utils/html 的 row() 不同：空值整行省略（而非渲染占位符）。值一律转义。 */
function row(label: string, val: unknown): string {
  return val == null || val === "" ? "" :
    `<div class="row"><span class="label">${esc(label, "")}</span><span class="val">${esc(val)}</span></div>`;
}

/** 弹窗内的按钮样式。弹窗内容是 HTML 字符串，只能用内联 style。 */
const POPUP_BTN = "padding:3px 8px;font-size:10px;cursor:pointer;background:transparent;color:var(--text-2);border:1px solid var(--border-2);text-decoration:none";
const POPUP_BTN_PRIMARY = "padding:3px 8px;font-size:10px;cursor:pointer;background:var(--accent-dim);color:var(--accent-hi);border:1px solid var(--border-2)";

/** Launch Library 2 的 net（预计发射时刻，ISO 8601）本地化展示；解析失败原样回显。 */
function fmtLaunchNet(net: unknown): string {
  if (net == null) return "";
  const d = new Date(String(net));
  return Number.isNaN(d.getTime()) ? String(net) : d.toLocaleString("zh-CN", { hour12: false });
}

export const DEFS: FeatureDef[] = [
  // ── 能源 ──
  {
    id: "energy-wind", endpoint: "/osint/power-wind", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#6cc0ff", "circle-opacity": 0.5, "circle-stroke-color": "#bfe6ff", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("装机", p.mw ? p.mw.toLocaleString() + " MW" : "")}${row("类型", "风力发电")}</div>`,
  },
  {
    id: "energy-solar", endpoint: "/osint/power-solar", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#ffd040", "circle-opacity": 0.55, "circle-stroke-color": "#fff0a0", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("装机", p.mw ? p.mw.toLocaleString() + " MW" : "")}${row("类型", "太阳能")}</div>`,
  },
  {
    id: "energy-thermal", endpoint: "/osint/power-thermal", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#d08050", "circle-opacity": 0.55, "circle-stroke-color": "#f0b890", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("燃料", p.type)}${row("装机", p.mw ? p.mw.toLocaleString() + " MW" : "")}</div>`,
  },
  // ── 科研设施 ──
  {
    id: "research-polar", endpoint: "/osint/polar-stations", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#80e0ff", "circle-opacity": 0.6, "circle-stroke-color": "#d0f4ff", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("区域", p.region)}${row("类型", "极地科考站")}</div>`,
  },
  {
    id: "research-radio", endpoint: "/osint/radio-telescopes", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#b080ff", "circle-opacity": 0.55, "circle-stroke-color": "#ddc0ff", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", p.type)}${row("设施", "射电望远镜")}</div>`,
  },
  {
    id: "research-observatory", endpoint: "/osint/observatories", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#ffa0e0", "circle-opacity": 0.55, "circle-stroke-color": "#ffd0f0", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("海拔", p.alt)}${row("设施", "光学天文台")}</div>`,
  },
  // ── 战略设施 ──
  {
    id: "strategic-oil", endpoint: "/osint/oil-fields", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#c0a060", "circle-opacity": 0.55, "circle-stroke-color": "#e8d8a0", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", "油田")}</div>`,
  },
  {
    id: "strategic-offshore", endpoint: "/osint/offshore-platforms", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#60c0a0", "circle-opacity": 0.55, "circle-stroke-color": "#b0f0d8", "circle-stroke-width": 1.2 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", p.type)}${row("设施", "海上平台")}</div>`,
  },
  {
    id: "strategic-special", endpoint: "/osint/special-facilities", kind: "circle",
    paint: { "circle-radius": 5, "circle-color": "#ff80a0", "circle-opacity": 0.55, "circle-stroke-color": "#ffc0d0", "circle-stroke-width": 1.3 }, cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("国家", p.country)}${row("类型", p.type)}</div>`,
  },
  {
    id: "strategic-cables", endpoint: "/osint/cables", kind: "line",
    paint: {
      "line-color": ["coalesce", ["get", "color"], "#4ad0e6"],
      "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.5, 6, 1.2],
      "line-opacity": 0.55,
    },
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name ?? "海底光缆")}</div>${row("ID", p.id)}${row("类型", "Submarine Cable")}</div>`,
  },
  {
    id: "osint-volcanoes", endpoint: "/osint/volcanoes", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2.2, 6, 4.5],
      "circle-color": "#e0533a", "circle-opacity": 0.7,
      "circle-stroke-color": "#ffc24d", "circle-stroke-width": 0.6,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.Volcano_Name ?? "火山")}</div>${row("类型", p.Primary_Volcano_Type)}${row("国家", p.Country)}${row("末次喷发", p.Last_Eruption_Year)}${row("海拔", p.Elevation ? p.Elevation + " m" : "")}</div>`,
  },
  // ── 事故记录（Wikidata 知名事故，非官方数据库；圆点大小按遇难人数）──
  ...(["aviation", "maritime"] as const).map((kind): FeatureDef => ({
    id: kind === "aviation" ? "osint-air-accidents" : "osint-marine-casualties",
    endpoint: `/osint/accidents/${kind}`, kind: "circle", cursor: true,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "deaths"], 0], 0, 4, 20, 5.5, 100, 8, 500, 13],
      "circle-color": kind === "aviation" ? "#ff8a5c" : "#4fc3d9",
      "circle-opacity": 0.6,
      "circle-stroke-color": kind === "aviation" ? "#ffd2bf" : "#bdeef7", "circle-stroke-width": 1.1,
    },
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("日期", p.date)}${row("遇难人数", p.deaths != null ? `${p.deaths.toLocaleString()} 人` : "未记载")}${row("类型", kind === "aviation" ? "航空事故" : "海难")}${p.url ? `<div class="row"><span class="label">来源</span><span class="val"><a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer">Wikidata ${esc(p.qid)}</a></span></div>` : ""}</div>`,
  })),
  // ── 批次三：环境 / 赛博 / 全球新闻 ──
  {
    id: "space-aurora", endpoint: "/osint/aurora", kind: "heatmap",
    paint: {
      "heatmap-weight": ["interpolate", ["linear"], ["get", "prob"], 0, 0, 100, 1],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 2.4],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 0, 6, 4, 20, 8, 44],
      "heatmap-opacity": 0.6,
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
        0, "rgba(0,0,0,0)", 0.2, "rgba(36,180,99,0.35)", 0.5, "rgba(46,220,120,0.65)",
        0.8, "rgba(140,255,170,0.9)", 1, "rgba(210,255,225,1)"],
    },
    popup: () => "",
  },
  {
    id: "osint-airquality", endpoint: "/osint/air-quality", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 9],
      "circle-color": ["step", ["to-number", ["coalesce", ["get", "us_aqi"], 0]],
        "#009966", 51, "#ffde33", 101, "#ff9933", 151, "#cc0033", 201, "#660099", 301, "#7e0023"],
      "circle-opacity": 0.8, "circle-stroke-color": "#10161e", "circle-stroke-width": 1,
    },
    cursor: true,
    popup: (p) => {
      const a = Number(p.us_aqi) || 0;
      const band = a <= 50 ? "优" : a <= 100 ? "良" : a <= 150 ? "轻度污染" : a <= 200 ? "中度污染" : a <= 300 ? "重度污染" : "严重污染";
      return `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("PM2.5", p.pm2_5 != null ? p.pm2_5 + " µg/m³" : "")}${row("US AQI", p.us_aqi)}${row("等级", band)}</div>`;
    },
  },
  {
    id: "osint-cyber", endpoint: "/osint/cyber-threats", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 4, 6, 7],
      "circle-color": "#ff3b3b", "circle-opacity": 0.75,
      "circle-stroke-color": "#ff9a9a", "circle-stroke-width": 1,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">C2 服务器</div>${row("IP", p.ip)}${row("恶意家族", p.malware)}${row("端口", p.port)}${row("归属", p.as_name)}${row("国家", p.country)}${row("最近在线", p.last_online)}</div>`,
  },
  {
    id: "osint-gdelt", endpoint: "/osint/gdelt", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3.5, 6, 6],
      "circle-color": "#4ad0e6", "circle-opacity": 0.7,
      "circle-stroke-color": "#bdf0fa", "circle-stroke-width": 0.8,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">全球新闻热点</div><div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc(p.name, "")}</div>${p.url ? `<div style="font-size:9px;margin-top:4px"><a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-hi)">阅读原文 ↗</a></div>` : ""}<div style="font-size:9px;color:var(--text-3);margin-top:4px">GDELT</div></div>`,
  },
  // ── 批次四：CCTV / 互联网中断 / Telegram ──
  {
    // 监控画面：交通局静态快照(kind="snapshot") + 经核实的公开直播摄像头
    // (kind="live"，YouTube 嵌入)合并为一个图层，靠颜色/弹窗内容区分。
    id: "osint-cctv", endpoint: "/osint/cctv", kind: "circle",
    paint: {
      // zoom 插值必须在最外层（一个表达式只允许一个 zoom 插值）；此前 case 两支各放一个
      // interpolate，addLayer 抛错被吞，整层从未显示且每秒重试约 25 次。各级半径与原设计一致。
      "circle-radius": ["interpolate", ["linear"], ["zoom"],
        3, ["case", ["==", ["get", "kind"], "live"], 4, 2.5],
        4, ["case", ["==", ["get", "kind"], "live"], 4.43, 2.5],
        10, ["case", ["==", ["get", "kind"], "live"], 7, 5]],
      "circle-color": ["case", ["==", ["get", "kind"], "live"], "#ff5a3c", "#30d0c0"],
      "circle-opacity": 0.8,
      "circle-stroke-color": ["case", ["==", ["get", "kind"], "live"], "#ffcbb0", "#0a1a1a"],
      "circle-stroke-width": ["case", ["==", ["get", "kind"], "live"], 1.2, 0.6],
    },
    cursor: true,
    popup: (p, at) => {
      const isLive = p.kind === "live";
      const lon = at ? at[0] : 0;
      const lat = at ? at[1] : 0;
      const liveBadge = '<span style="display:inline-flex;align-items:center;gap:3px;font-size:8px;font-weight:700;' +
        'letter-spacing:.04em;color:#ff5a3c;margin-right:5px"><span style="width:5px;height:5px;border-radius:50%;' +
        'background:#ff5a3c;display:inline-block"></span>LIVE</span>';
      const media = isLive && p.video_id
        ? `<iframe src="https://www.youtube.com/embed/${esc(p.video_id)}?autoplay=1&mute=1&modestbranding=1" title="${esc(p.name ?? "直播画面")}" style="width:100%;height:146px;margin:4px 0;border:1px solid var(--border)" allow="autoplay; encrypted-media" allowfullscreen loading="lazy"></iframe>`
        : p.feed_url
        ? `<img src="${safeUrl(p.feed_url)}" referrerpolicy="no-referrer" style="width:100%;max-height:150px;object-fit:cover;margin:4px 0;border:1px solid var(--border)"/>`
        : "";
      // 快照的「放大/下载/历史」入口。此前这里只有一张小图，用户无从放大、下载或看历史。
      // 下载走服务端代理：跨域直链加 download 会被浏览器忽略，多数快照 CDN 也不发 CORS 头。
      const camKey = isLive
        ? ""
        : cameraIdFor("snapshot", String(p.source ?? ""), String(p.name || "未命名摄像头"), lon, lat);
      const actions = isLive
        ? `<button data-cctv-open="1" style="${POPUP_BTN_PRIMARY}">窗口化播放</button>`
        : (p.feed_url ? `<button data-cctv-open="1" style="${POPUP_BTN_PRIMARY}">放大 / 历史</button>`
           + `<a href="${API}/osint/cctv/snapshot?cam=${encodeURIComponent(camKey)}&url=${encodeURIComponent(String(p.feed_url))}&download=1"`
           + ` download style="${POPUP_BTN}">下载</a>` : "");
      return `<div class="ggip-popup-inner"><div class="popup-title">${isLive ? liveBadge : ""}${esc(p.name ?? "摄像头")}</div>${media}${row("城市", p.city)}${row("来源", p.source)}${actions ? `<div style="display:flex;gap:5px;margin-top:6px;flex-wrap:wrap">${actions}</div>` : ""}${isLive ? '<div style="font-size:9px;color:var(--text-3);margin-top:4px">直播画面归属原始信源(YouTube 官方嵌入)·非本平台运营</div>' : '<div style="font-size:9px;color:var(--text-3);margin-top:4px">放大窗口内可下载与查看历史影像</div>'}</div>`;
    },
    popupAfterRender: (el, p, at) => {
      const button = el.querySelector<HTMLElement>("[data-cctv-open]");
      if (!button) return;
      button.addEventListener("click", () => {
        const kind = p.kind === "live" ? "live" : "snapshot";
        const name = typeof p.name === "string" && p.name ? p.name : "未命名摄像头";
        const source = typeof p.source === "string" ? p.source : "";
        useCameraViewerStore.getState().open({
          // 与 cameraFilter 派生规则一致：同一台相机在弹窗与面板里必须是同一个键
          cam: cameraIdFor(kind, source, name, at[0], at[1]),
          kind, name, source,
          city: typeof p.city === "string" ? p.city : "",
          lat: at[1], lon: at[0],
          feed_url: typeof p.feed_url === "string" ? p.feed_url : null,
          video_id: typeof p.video_id === "string" ? p.video_id : undefined,
        });
      });
    },
  },
  {
    id: "osint-outages", endpoint: "/osint/internet-outages", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5, 6, 10],
      "circle-color": "#ff6a3a", "circle-opacity": 0.6,
      "circle-stroke-color": "#ffd0b0", "circle-stroke-width": 1,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">互联网中断</div>${row("国家/地区", p.country)}${row("评分", p.score)}${row("探测源", p.datasource)}${row("时长", p.duration ? Math.round(p.duration / 3600) + " 小时" : "")}</div>`,
  },
  {
    id: "osint-telegram", endpoint: "/osint/telegram", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 4, 6, 7],
      "circle-color": ["interpolate", ["linear"], ["to-number", ["coalesce", ["get", "risk"], 1]],
        1, "#4ad0e6", 5, "#e0a020", 10, "#e23b3b"],
      "circle-opacity": 0.85, "circle-stroke-color": "#10161e", "circle-stroke-width": 0.8,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">Telegram · ${esc(p.channel ?? "")}</div><div style="font-size:11px;color:var(--text-2);line-height:1.5;margin:4px 0">${esc((p.text ?? "").slice(0, 240), "")}</div>${row("风险评分", p.risk)}${p.link ? `<div style="font-size:9px;margin-top:4px"><a href="${safeUrl(p.link)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-hi)">查看原帖 ↗</a></div>` : ""}</div>`,
  },
  {
    id: "strategic-datacenters", endpoint: "/osint/datacenters", kind: "circle",
    paint: {
      "circle-radius": 4.5,
      "circle-color": ["match", ["get", "provider"],
        "AWS", "#ff9900", "Azure", "#0089d6", "GCP", "#34a853",
        "Oracle", "#f80000", "Alibaba", "#ff6a00", "Tencent", "#1296db", "Huawei", "#cf0a2c",
        "#cccccc"],
      "circle-opacity": 0.85, "circle-stroke-color": "#ffffff", "circle-stroke-width": 0.7,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">${esc(p.name)}</div>${row("云服务商", p.provider)}${row("类型", "数据中心区域")}</div>`,
  },
  {
    id: "space-launch", endpoint: "/osint/launch-sites", kind: "circle",
    paint: {
      "circle-radius": 5,
      "circle-color": "#00d0ff", "circle-opacity": 0.5,
      "circle-stroke-color": "#aef0ff", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">▲ ${esc(p.name)}</div>${row("国家/地区", p.country)}${row("运营方", p.operator)}${row("类型", "航天发射场")}</div>`,
  },
  {
    // 与 space-launch（静态发射场设施清单）互补：这里是未来数周的具体发射事件
    // 时间线（Launch Library 2），不是发射台本身的位置资料。
    id: "space-launch-events", endpoint: "/space/launches", kind: "circle",
    paint: {
      "circle-radius": 6,
      "circle-color": "#ff9500", "circle-opacity": 0.6,
      "circle-stroke-color": "#ffd9a0", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">▲ ${esc(p.name)}</div>${row("发射窗口", fmtLaunchNet(p.net))}${row("状态", p.status)}${row("运载火箭", p.rocket)}${row("运营方", p.provider)}${row("任务", p.mission_name)}${row("发射台", p.pad_name)}${row("地点", p.location)}<div style="margin-top:5px;font-size:9px;opacity:.55">来源 Launch Library 2 (The Space Devs)</div></div>`,
  },
  {
    id: "mil-nuclear", endpoint: "/osint/nuclear-military", kind: "circle",
    paint: {
      "circle-radius": 5,
      "circle-color": "#c060ff", "circle-opacity": 0.5,
      "circle-stroke-color": "#e0b0ff", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">☢ ${esc(p.name)}</div>${row("国家/地区", p.country)}${row("设施类型", p.type)}</div>`,
  },
  {
    id: "mil-bases", endpoint: "/osint/military-bases", kind: "circle",
    paint: {
      "circle-radius": 5,
      "circle-color": "#d04030", "circle-opacity": 0.5,
      "circle-stroke-color": "#ff7a5a", "circle-stroke-width": 1.4,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">⬢ ${esc(p.name)}</div>${row("国家/地区", p.country)}${row("类型", "军事基地")}</div>`,
  },
  {
    id: "strategic-nuclear", endpoint: "/osint/nuclear", kind: "circle",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["get", "capacity_mw"], 1000, 4, 8000, 11],
      "circle-color": "#ffe600", "circle-opacity": 0.55,
      "circle-stroke-color": "#ffe600", "circle-stroke-width": 1.2,
    },
    cursor: true,
    popup: (p) => `<div class="ggip-popup-inner"><div class="popup-title">☢ ${esc(p.name)}</div>${row("国家", p.country)}${row("装机容量", p.capacity_mw ? p.capacity_mw.toLocaleString() + " MW" : "")}</div>`,
  },
];

const sId = (id: string) => `${id}-fsrc`;
const lId = (id: string) => `${id}-flyr`;

/** 本文件批量渲染的全部图层 id（供 foregroundClickLayers 判断"该点是否已命中更具体的要素"）。
 * 热力图(kind:"heatmap")无点击弹窗，不纳入。 */
export const ALL_FEATURE_LAYER_IDS = DEFS.filter((d) => d.kind !== "heatmap").map((d) => lId(d.id));

function firstSymbolId(map: maplibregl.Map): string | undefined {
  try { for (const l of map.getStyle().layers ?? []) if (l.type === "symbol") return l.id; }
  catch { /* */ }
  return undefined;
}

export default function FeatureLayers() {
  const map = useMap();
  const activeIds = useMapStore((s) => s.activeLayerIds);
  const idsRef = useRef(activeIds); idsRef.current = activeIds;

  // URL 数据源：MapLibre 在 Worker 中下载+解析，大数据(海缆/火山)不卡主线程；幂等无死循环。
  const reconcile = useCallback(() => {
    if (!map || !styleReady(map)) return;
    for (const def of DEFS) {
      const on = idsRef.current.has(def.id);
      const has = !!map.getLayer(lId(def.id));
      if (on && !has) {
        try {
          if (!map.getSource(sId(def.id)))
            map.addSource(sId(def.id), { type: "geojson", data: `${API}${def.endpoint}` });
          map.addLayer({ id: lId(def.id), type: def.kind, source: sId(def.id), paint: def.paint } as any,
            def.kind === "circle" ? undefined : firstSymbolId(map));
        } catch { /* */ }
      } else if (!on && has) {
        if (map.getLayer(lId(def.id))) map.removeLayer(lId(def.id));
        if (map.getSource(sId(def.id))) map.removeSource(sId(def.id));
      }
    }
  }, [map]);

  useReconcile(map, reconcile);

  useEffect(() => {
    if (!map) return;

    // 点击弹窗 + 悬停指针
    const handlers: Array<[string, (e: maplibregl.MapLayerMouseEvent) => void]> = [];
    for (const def of DEFS) {
      if (def.kind === "heatmap") continue;   // 热力图无点击弹窗
      const onClick = (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0]; if (!f) return;
        const geom = f.geometry;
        const at = geom.type === "Point" ? (geom.coordinates as [number, number]) : e.lngLat;
        let html = def.popup(f.properties, at as [number, number]);
        // 静态资料图层（硬编码设施清单）：在弹窗末尾统一附加提示，
        // 所有模板均以外层容器的 </div> 收尾，插在其前即落在内边距范围内。
        if (STATIC_LAYERS.has(def.id) && html.endsWith("</div>")) {
          html = html.slice(0, -"</div>".length) + STATIC_POPUP_NOTE + "</div>";
        }
        showSharedPopup(map, at as any, html, `feature:${def.id}`, { offset: 8, maxWidth: "260px" });
        if (def.popupAfterRender) {
          const el = getSharedPopupElement();
          if (el) def.popupAfterRender(el, f.properties, at as [number, number]);
        }
      };
      map.on("click", lId(def.id), onClick);
      handlers.push([lId(def.id), onClick]);
    }

    return () => {
      for (const [id, h] of handlers) map.off("click", id, h);
      for (const def of DEFS) {
        try {
          if (map.getLayer(lId(def.id))) map.removeLayer(lId(def.id));
          if (map.getSource(sId(def.id))) map.removeSource(sId(def.id));
        } catch { /* */ }
      }
    };
  }, [map, reconcile]);

  useEffect(() => { reconcile(); }, [activeIds, reconcile]);

  return null;
}
