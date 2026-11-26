/**
 * 「生物」侧栏 Tab 的子页签容器：概览 / 分类 GBIF / 海洋 OBIS / 公民科学 iNaturalist。
 *
 * 默认落在「概览」——一个仪表盘式首屏（数据源入口卡 + 热门分类 + 地图联动引导），
 * 对齐气候面板「概览/趋势/大气/台风」的做法：先让用户看到板块能做什么，而不是空搜索框。
 *
 * 三个数据源能力独立、口径各自随页头交代（GBIF 分类聚合 / OBIS 海洋调查偏差 /
 * iNat 社区共识分级）。子面板**首次访问才挂载、之后常驻按 display 切换**——
 * 切回来不丢 GBIF 面板的搜索与下钻状态，也不重复发起请求（各面板只在显式
 * 检索时拉数据，没有自动轮询）。GBIF 面板为常驻挂载（保草稿），概览无状态不常驻。
 */

import { useState } from "react";
import BioOverview from "./BioOverview";
import BiologyPanel from "./BiologyPanel";
import ObisSubPanel from "./ObisSubPanel";
import InatSubPanel from "./InatSubPanel";
import { useCatalog } from "../../i18n/catalog";
import { BIOLOGY_TABS_TEXT } from "../../i18n/catalogs/biologyPanelUi";

export type BioSubTab = "overview" | "gbif" | "obis" | "inat";

export default function BioTabs() {
  const txTabs = useCatalog(BIOLOGY_TABS_TEXT, "biologyPanel");
  const [tab, setTab] = useState<BioSubTab>("overview");
  const [mounted, setMounted] = useState<ReadonlySet<BioSubTab>>(() => new Set(["overview"]));

  const open = (id: BioSubTab) => {
    setTab(id);
    setMounted((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  };

  const tabs: { id: BioSubTab; label: string }[] = [
    { id: "overview", label: txTabs("tabOverview") },
    { id: "gbif", label: txTabs("tabGbif") },
    { id: "obis", label: txTabs("tabObis") },
    { id: "inat", label: txTabs("tabInat") },
  ];

  return (
    <div>
      <div role="tablist" aria-label={txTabs("tablistAria")} style={{ display: "flex", gap: 4, marginTop: 10, flexWrap: "wrap" }}>
        {tabs.map((t) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => open(t.id)}
              style={{
                font: "inherit", fontSize: 10, padding: "3px 8px",
                border: `1px solid ${on ? "var(--accent)" : "var(--border-2)"}`,
                background: on ? "var(--accent-dim)" : "var(--bg-2)",
                color: on ? "var(--text-1)" : "var(--text-2)",
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 概览：无状态，随显随隐，不进常驻挂载 */}
      <div style={{ display: tab === "overview" ? "block" : "none" }}>
        <BioOverview onOpenTab={open} />
      </div>

      {/* GBIF / OBIS / iNat：首次访问才挂载，之后常驻（display 切换）保草稿 */}
      {mounted.has("gbif") && (
        <div style={{ display: tab === "gbif" ? "block" : "none" }}><BiologyPanel /></div>
      )}
      {mounted.has("obis") && (
        <div style={{ display: tab === "obis" ? "block" : "none" }}><ObisSubPanel /></div>
      )}
      {mounted.has("inat") && (
        <div style={{ display: tab === "inat" ? "block" : "none" }}><InatSubPanel /></div>
      )}
    </div>
  );
}