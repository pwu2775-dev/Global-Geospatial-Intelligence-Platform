/**
 * 在线演示首次打开时的欢迎弹窗：说明这是演示展示站，并给出微软商店 / GitHub 链接。
 * 位于「使用声明」之前：关闭（淡出结束）后才轮到 FirstRunNotice。只在演示构建里渲染，
 * 调用方用 isDemo 常量守卫，普通构建会把本组件整个摇掉。
 */
import { useState } from "react";
import FadeModal from "../components/common/FadeModal";
import { useCatalog, type Trio } from "../i18n/catalog";
import { BADGE_CSS, DemoLinkBadges } from "./DemoShowcase";

export const DEMO_WELCOME_KEY = "ggip-demo-welcome";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

const TEXT: Record<string, Trio> = {
  title: r("欢迎来到 GGIP 在线演示", "Welcome to the GGIP online demo", "GGIP オンラインデモへようこそ"),
  body: r(
    "这是 GGIP（全球地理空间情报平台）的演示展示站：数据来自定时快照，只读，部分需要实时数据源、密钥或本地运行的功能不可用（图层里会标成灰色）。完整版开源，可安装到你自己的电脑上，使用全部功能。",
    "This is a showcase site for GGIP (Global Geospatial Intelligence Platform). Data comes from periodic snapshots and is read-only; features that need live sources, API keys or a local backend are unavailable (greyed out in the layer list). The full version is open source and runs on your own computer with every feature.",
    "これは GGIP（地理空間インテリジェンス・プラットフォーム）のデモ展示サイトです。データは定期スナップショットで読み取り専用です。リアルタイムのデータソース、API キー、ローカル実行が必要な機能は利用できません（レイヤー一覧ではグレー表示）。フルバージョンはオープンソースで、お使いの PC にインストールしてすべての機能を使えます。",
  ),
  cap: r("获取完整版", "Get the full version", "フルバージョンを入手"),
  start: r("开始体验", "Start exploring", "体験を始める"),
};

function seen(): boolean {
  try { return localStorage.getItem(DEMO_WELCOME_KEY) === "1"; } catch { return false; }
}

export function demoWelcomePending(): boolean {
  return !seen();
}

export default function DemoWelcome({ onDone }: { onDone: () => void }) {
  const t = useCatalog(TEXT, "demoWelcome");
  const [open, setOpen] = useState(() => !seen());

  const close = () => {
    try { localStorage.setItem(DEMO_WELCOME_KEY, "1"); } catch { /* 隐私模式：本次关闭即可 */ }
    setOpen(false);
  };

  return (
    <FadeModal open={open} onClose={close} onExited={onDone} maxWidth={560}>
      <div role="dialog" aria-labelledby="ggip-demo-welcome-title" style={{ padding: "22px 24px 20px" }}>
        <style>{BADGE_CSS}</style>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16, paddingBottom: 14, borderBottom: "1px solid var(--border-2, var(--border))" }}>
          <img src="/ggip-favicon.svg" alt="" width={46} height={46} style={{ display: "block", flex: "none" }} />
          <div style={{ display: "grid", gap: 3 }}>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 26, fontWeight: 700, letterSpacing: "0.12em", color: "var(--text-1)", lineHeight: 1 }}>GGIP</span>
            <span style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--text-3)", textTransform: "uppercase" }}>Global Geospatial Intelligence Platform</span>
          </div>
        </div>
        <div id="ggip-demo-welcome-title" style={{ fontSize: 16, fontWeight: 700, color: "var(--text-1)", marginBottom: 10 }}>
          {t("title")}
        </div>
        <p style={{ margin: "0 0 16px", fontSize: 12, lineHeight: 1.8, color: "var(--text-2)", overflowWrap: "anywhere" }}>{t("body")}</p>
        <div style={{ fontSize: 11, color: "var(--text-3)", marginBottom: 8 }}>{t("cap")}</div>
        <div className="ggipd-links"><DemoLinkBadges withReleases={false} /></div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
          <button onClick={close} style={{
            padding: "7px 22px", fontSize: 12, cursor: "pointer", borderRadius: 3,
            border: "1px solid var(--accent)", background: "var(--bg-active)", color: "var(--accent-hi)",
          }}>
            {t("start")}
          </button>
        </div>
      </div>
    </FadeModal>
  );
}
