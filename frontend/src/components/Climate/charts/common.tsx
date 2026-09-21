/**
 * 气候图表共用：作用域配色令牌（沿用城市热环境看板的 --ut-* 名称，以便复用其 ChartFrame/Tip）、
 * 数字格式化、来源/更新时间脚注。
 */

import type { ReactNode } from "react";

export const CLIMATE_THEME_CSS = `
.cl-root {
  --ut-surface: #161616; --ut-tipbg: #0c0c0c;
  --ut-ink: #ffffff; --ut-ink2: #c3c2b7; --ut-muted: #898781;
  --ut-grid: #2c2c2a; --ut-axis: #4a4a47; --ut-night: #202020;
  --ut-s1: #3987e5; --ut-s2: #d95926; --ut-s3: #199e70; --ut-s4: #c98500;
  --ut-band: rgba(137,135,129,0.28);
  color-scheme: dark;
}
:root[data-theme="light"] .cl-root {
  --ut-surface: #fcfcfb; --ut-tipbg: #ffffff;
  --ut-ink: #0b0b0b; --ut-ink2: #52514e; --ut-muted: #6b6a66;
  --ut-grid: #e1e0d9; --ut-axis: #c3c2b7; --ut-night: #eeede8;
  --ut-s1: #2a78d6; --ut-s2: #eb6834; --ut-s3: #1baf7a; --ut-s4: #eda100;
  --ut-band: rgba(107,106,102,0.22);
  color-scheme: light;
}
`;

/** 年份叠加图的固定分类色顺序（先加先得） */
export const YEAR_COLORS = ["var(--ut-s2)", "var(--ut-s1)", "var(--ut-s3)", "var(--ut-s4)", "#a67cf0", "#e0629b"];

/** 千分位 + 固定小数位；非有限值 → "—"。 */
export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const s = v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

export function fmtSigned(v: number | null | undefined, digits = 1): string {
  const s = fmtNum(v, digits);
  if (s === "—") return s;
  return v! > 0 && Number(s.replace(/,/g, "")) !== 0 ? `+${s}` : s;
}

/** 按量级自适应小数位（用于指标卡主数值）。 */
export function autoDigits(v: number): number {
  const a = Math.abs(v);
  return a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : 3;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "未知";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 图表脚注：来源名(可点)、数据更新时间，可附加说明。 */
export function SourceNote({ name, url, fetchedAt, extra }: { name: string; url?: string | null; fetchedAt: string | null | undefined; extra?: ReactNode }) {
  return (
    <>
      来源：{url ? <a href={/^https?:\/\//i.test(url) ? url : "#"} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>{name}</a> : name}
      {" · "}数据更新：{fmtDate(fetchedAt)}
      {extra ? <><br />{extra}</> : null}
    </>
  );
}

/** 状态提示条：加载中 / 失败原因 */
export function StatusLine({ kind, children }: { kind: "loading" | "error" | "empty"; children: ReactNode }) {
  const color = kind === "error" ? "var(--danger, #e66767)" : "var(--text-3)";
  return (
    <div role={kind === "error" ? "alert" : "status"} style={{
      fontSize: 11, lineHeight: 1.6, color, padding: "8px 10px",
      border: "1px solid var(--border-2, #2c2c2a)", background: "var(--surface-2, transparent)",
    }}>{children}</div>
  );
}
