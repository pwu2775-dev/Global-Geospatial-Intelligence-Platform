/**
 * 弹窗 HTML 安全工具。
 *
 * 背景：地图弹窗大量使用 maplibregl.Popup.setHTML() 拼接字符串，而其中相当一部分
 * 字段来自**世界可写**的第三方数据源：
 *   · OSM / Overpass / OpenInfraMap  — 任何人都可编辑 tag 的键与值
 *   · GDELT 新闻标题、ReliefWeb、WHO 通报、NWS 预警正文
 *   · Radio-Browser 电台名、ADS-B 呼号
 * 直接内插会形成存储型 XSS。所有进入 setHTML 的外部字段必须经此处理。
 *
 * 用法：
 *   esc(v)        文本节点 / 属性值内插
 *   safeUrl(v)    href、src 等 URL 位置（仅放行 http/https，其余降级为 "#"）
 *   row(k, v)     直接产出一行已转义的 "标签 / 值"
 */

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * 转义 HTML 元字符。null/undefined 渲染为占位符 "—"（与各面板既有的空值风格一致）。
 * 同时适用于文本内容与被引号包裹的属性值。
 */
export function esc(s: unknown, fallback = "—"): string {
  if (s === null || s === undefined) return fallback;
  return String(s).replace(/[&<>"']/g, (c) => HTML_ENTITIES[c]);
}

/** 语义别名：用于属性值位置，提醒阅读者此处必须带引号。 */
export const attr = esc;

/**
 * 净化 URL：只放行 http(s) 与协议相对地址，阻断 javascript:/data:/vbscript: 等
 * 可执行伪协议，再做 HTML 转义。无效值返回 "#"。
 */
export function safeUrl(u: unknown): string {
  if (u === null || u === undefined) return "#";
  const raw = String(u).trim();
  if (!raw) return "#";
  // 剔除控制字符与空白：拦截 "java&#9;script:" 一类的分片绕过
  const normalized = Array.from(raw)
    .filter((ch) => { const c = ch.charCodeAt(0); return c > 0x20 && c !== 0x7f; })
    .join("");
  if (!/^(https?:\/\/|\/\/)/i.test(normalized)) return "#";
  return esc(normalized, "#");
}

/**
 * 生成一行 "标签 / 值" 弹窗行（.ggip-popup-inner .row 样式）。
 * 标签与值均自动转义，避免调用处漏转。
 */
export function row(label: unknown, value: unknown): string {
  return `<div class="row"><span class="label">${esc(label, "")}</span>` +
         `<span class="val">${esc(value)}</span></div>`;
}
