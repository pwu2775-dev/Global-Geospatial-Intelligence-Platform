/**
 * 「生物」侧栏 Tab 的子页签容器：分类 GBIF / 海洋 OBIS / 公民科学 iNaturalist。
 *
 * 三个数据源能力独立、口径各自随页头交代（GBIF 分类聚合 / OBIS 海洋调查偏差 /
 * iNat 社区共识分级）。子面板**首次访问才挂载、之后常驻按 display 切换**——
 * 切回来不丢 GBIF 面板的搜索与下钻状态，也不重复发起请求（各面板只在显式
 * 检索时拉数据，没有自动轮询）。
 */

import { useState } from "react";
import BiologyPanel from "./BiologyPanel";
import ObisSubPanel from "./ObisSubPanel";
import InatSubPanel from "./InatSubPanel";

export type BioSubTab = "gbif" | "obis" | "inat";

const TABS: { id: BioSubTab; label: string }[] = [
  { id: "gbif", label: "分类 · GBIF" },
  { id: "obis", label: "海洋 · OBIS" },
  { id: "inat", label: "公民科学 · iNat" },
];

export default function BioTabs() {
  const [tab, setTab] = useState<BioSubTab>("gbif");
  const [mounted, setMounted] = useState<ReadonlySet<BioSubTab>>(() => new Set(["gbif"]));

  const open = (id: BioSubTab) => {
    setTab(id);
    setMounted((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  };

  return (
    <div>
      <div role="tablist" aria-label="生物数据源" style={{ display: "flex", gap: 4, marginTop: 10 }}>
        {TABS.map((t) => {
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

      {/* 常驻挂载：display 切换，保状态 */}
      <div style={{ display: tab === "gbif" ? "block" : "none" }}><BiologyPanel /></div>
      {mounted.has("obis") && (
        <div style={{ display: tab === "obis" ? "block" : "none" }}><ObisSubPanel /></div>
      )}
      {mounted.has("inat") && (
        <div style={{ display: tab === "inat" ? "block" : "none" }}><InatSubPanel /></div>
      )}
    </div>
  );
}
