/**
 * 演示模式的 React 组件：「演示版不提供此功能」统一卡片、顶栏标识、useDemoMeta。
 * 这些组件只在被显式渲染时才工作；非演示构建下 isDemo 为 false，调用方不会渲染它们。
 * 组件本身不 import runtime.ts（它由 main.tsx 动态加载）。
 */

import { useEffect, useState, type ReactNode } from "react";
import { useCatalog } from "../i18n/catalog";
import { DEMO_TEXT } from "../i18n/catalogs/demo";
import { useI18n } from "../i18n";
import { demoMeta, isDemo } from "./index";
import type { DemoFeature } from "./policy";

export const RELEASES_URL = "https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform/releases";

/** _meta.json；演示运行时加载完才有值，非演示构建恒为 null。 */
export function useDemoMeta(): { generatedAt: string | null } {
  const [at, setAt] = useState<string | null>(demoMeta.current?.generatedAt ?? null);
  useEffect(() => {
    if (!isDemo) return;
    let alive = true;
    const poll = window.setInterval(() => {
      const v = demoMeta.current?.generatedAt ?? null;
      if (v) { if (alive) setAt(v); window.clearInterval(poll); }
    }, 200);
    return () => { alive = false; window.clearInterval(poll); };
  }, []);
  return { generatedAt: at };
}

/** 快照时间 → 本地时间字符串（如「14:05」）。 */
export function localSnapshotTime(iso: string | null, language: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(language === "zh-CN" ? "zh-CN" : language === "ja" ? "ja-JP" : "en-US", { hour12: false });
}

/** 统一卡片：演示版不提供此功能。feature 用于选一句针对性的说明。 */
export function DemoGate({ feature, compact }: { feature: DemoFeature; compact?: boolean }) {
  const t = useCatalog(DEMO_TEXT, "demo");
  return (
    <div role="note" data-testid="demo-gate" style={{
      display: "flex", flexDirection: "column", gap: compact ? 4 : 8,
      padding: compact ? "8px 10px" : "14px 16px",
      border: "1px solid var(--border)", background: "var(--bg-2)", color: "var(--text-2)",
      fontSize: 11, lineHeight: 1.7, overflowWrap: "anywhere",
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)" }}>{t("cardTitle")}</div>
      <div>{t(`feat.${feature}`)}</div>
      <div style={{ color: "var(--text-3)" }}>{t("cardBody")}</div>
      <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)", fontSize: 11 }}>{t("download")}</a>
    </div>
  );
}

/** 顶栏标识：在线演示 · 数据快照于 {本地时间} + 下载完整版（悬停说明）。 */
export function DemoBadge() {
  const { language } = useI18n();
  const t = useCatalog(DEMO_TEXT, "demo");
  const { generatedAt } = useDemoMeta();
  const time = localSnapshotTime(generatedAt, language);
  return (
    <div className="ggip-demo-badge" data-testid="demo-badge" title={t("hoverTitle")}
      style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-3)", whiteSpace: "nowrap", letterSpacing: "0.04em" }}>
      <span style={{ display: "inline-block", width: 5, height: 5, background: "var(--accent)", opacity: 0.8 }} />
      <span style={{ color: "var(--text-2)" }}>{t("badge")}</span>
      <span style={{ color: "var(--text-faint)" }}>·</span>
      <span style={{ fontFamily: "var(--font-mono)" }}>{time ? t("snapshotAt", { time }) : t("metaUnavailable")}</span>
      <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)", textDecoration: "none" }}>{t("download")}</a>
    </div>
  );
}

/** 演示模式下把 children 替换成统一卡片；非演示原样渲染。 */
export function DemoOr({ feature, children, compact }: { feature: DemoFeature; children: ReactNode; compact?: boolean }) {
  if (isDemo) return <DemoGate feature={feature} compact={compact} />;
  return <>{children}</>;
}

/**
 * 受限页签顶部的细提示条：一行说明 + 下载完整版链接。
 * 非演示构建下渲染 null（调用方以 isDemo 条件导入，本组件不会被摇进普通产物）。
 */
/** 灰色小标签：该功能在演示版的快照里没有数据。 */
export function DemoNoDataTag() {
  const t = useCatalog(DEMO_TEXT, "demo");
  return (
    <span title={t("layerNoDataHover")} style={{
      fontSize: 8, fontWeight: 700, letterSpacing: "0.03em", lineHeight: 1.5, marginLeft: 6,
      color: "var(--text-3, #7a8594)", border: "1px solid var(--border-2, #2a3441)", padding: "0 4px", flexShrink: 0,
    }}>{t("layerNoData")}</span>
  );
}

/** 太阳系工作区顶部的演示说明条（位置固定在快照时刻、哪些功能需要完整版）。 */
export function DemoSolarNote() {
  const t = useCatalog(DEMO_TEXT, "demo");
  return (
    <div role="note" data-testid="demo-solar-note" style={{
      position: "absolute", left: "50%", transform: "translateX(-50%)", top: 84, zIndex: 6, maxWidth: 560,
      padding: "5px 10px", border: "1px solid var(--border, #2a3441)", borderLeft: "2px solid var(--accent, #3fb68b)",
      background: "rgba(8,12,18,0.82)", color: "var(--text-2, #aab4c0)", fontSize: 10, lineHeight: 1.6,
      pointerEvents: "none", textAlign: "left",
    }}>{t("solarNote")}</div>
  );
}

export function DemoNotice() {
  const t = useCatalog(DEMO_TEXT, "demo");
  return (
    <div role="note" data-testid="demo-notice" style={{
      display: "flex", alignItems: "flex-start", gap: 6, flexWrap: "wrap",
      padding: "5px 8px", marginBottom: 10,
      border: "1px solid var(--border)", borderLeft: "2px solid var(--accent)",
      background: "var(--bg-2)", color: "var(--text-2)",
      fontSize: 10, lineHeight: 1.6, overflowWrap: "anywhere",
    }}>
      <span style={{ flex: 1, minWidth: 0 }}>{t("noticeText")}</span>
      <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)", fontSize: 10, flexShrink: 0 }}>{t("download")}</a>
    </div>
  );
}
