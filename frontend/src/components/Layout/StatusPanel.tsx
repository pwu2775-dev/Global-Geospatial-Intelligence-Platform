/** "状态"入口：外部服务实时状态——扁平列表 / 拓扑图 / 性能（图层负载）三个子页面。 */

import { useState } from "react";
import StatusServiceList from "./StatusServiceList";
import StatusTopology from "./StatusTopology";
import { PerfPanel } from "./LayerPerf";
import { useCatalog } from "../../i18n/catalog";
import { STATUS_TABS } from "../../i18n/catalogs/visibleChrome";

type SubTab = "list" | "topology" | "perf";

const SUB_TAB_IDS: SubTab[] = ["list", "topology", "perf"];

export default function StatusPanel() {
  const [sub, setSub] = useState<SubTab>("list");
  const label = useCatalog(STATUS_TABS, "statusTabs");

  return (
    <div>
      <div style={{ display: "flex", gap: 1, marginBottom: 12 }}>
        {SUB_TAB_IDS.map((id) => {
          const active = sub === id;
          return (
            <button
              key={id}
              onClick={() => setSub(id)}
              style={{
                flex: 1, minWidth: 0, padding: "6px 2px", fontSize: 11, cursor: "pointer",
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : "var(--text-2)",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
                fontWeight: active ? 700 : 400, lineHeight: 1.25, whiteSpace: "normal",
              }}
            >
              {label(id)}
            </button>
          );
        })}
      </div>

      {sub === "list" ? <StatusServiceList /> : sub === "topology" ? <StatusTopology /> : <PerfPanel />}
    </div>
  );
}
