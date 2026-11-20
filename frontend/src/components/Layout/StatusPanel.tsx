/** "状态"入口：外部服务实时状态——扁平列表 / 拓扑图 / 性能（图层负载）三个子页面。 */

import { useState } from "react";
import StatusServiceList from "./StatusServiceList";
import StatusTopology from "./StatusTopology";
import { PerfPanel } from "./LayerPerf";

type SubTab = "list" | "topology" | "perf";

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: "list", label: "信源列表" },
  { id: "topology", label: "状态拓扑" },
  { id: "perf", label: "性能" },
];

export default function StatusPanel() {
  const [sub, setSub] = useState<SubTab>("list");

  return (
    <div>
      <div style={{ display: "flex", gap: 1, marginBottom: 12 }}>
        {SUB_TABS.map((t) => {
          const active = sub === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSub(t.id)}
              style={{
                flex: 1, padding: "6px 0", fontSize: 11, cursor: "pointer",
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : "var(--text-2)",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
                fontWeight: active ? 700 : 400,
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {sub === "list" ? <StatusServiceList /> : sub === "topology" ? <StatusTopology /> : <PerfPanel />}
    </div>
  );
}
