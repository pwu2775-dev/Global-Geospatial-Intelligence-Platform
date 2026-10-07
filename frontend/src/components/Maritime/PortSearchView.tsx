/** 港口检索：PortWatch(IMF) 全球 2000+ 港口（与"分析"面板的港口通行同一数据），按名称/国家检索，显示当前在港船舶数。 */

import { useMemo, useState } from "react";
import { loadPorts } from "../../api/maritime";
import { useAsync } from "../../hooks/useAsync";
import { searchPorts, type PortRow } from "../../utils/maritimeStats";
import { useMapStore } from "../../store/mapStore";

const mono = { fontFamily: "var(--font-mono)" } as const;

export default function PortSearchView() {
  const { data, error, loading } = useAsync(loadPorts);
  const [q, setQ] = useState("");
  const flyTo = useMapStore((s) => s.flyTo);
  const activeLayerIds = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const hits = useMemo(() => (data ? searchPorts(data, q, 50) : []), [data, q]);

  const open = (p: PortRow) => {
    if (!activeLayerIds.has("transport-ports")) toggleLayer("transport-ports");
    flyTo(p.lat, p.lon, 11);
  };

  if (loading) return <div style={{ fontSize: 11, color: "var(--text-3)" }}>加载全球港口数据…（首次约 1 分钟，之后缓存 12 小时）</div>;
  if (error || !data) return <div style={{ fontSize: 11, color: "var(--critical)" }}>港口数据暂不可用：{error ?? "无数据"}</div>;

  return (
    <div style={{ fontSize: 12 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="港口名 / 国家（英文），如 Shanghai、Singapore、Panama…"
        style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", marginBottom: 6, fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)", border: "1px solid var(--border-2)", outline: "none" }} />
      <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 4 }}>
        {q.trim() ? `匹配 ${hits.length}${hits.length === 50 ? "+（显示前 50）" : ""}` : `共 ${data.length.toLocaleString()} 个港口 · 当前在港船舶最多的 50 个`}
      </div>
      {hits.length === 0 && <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 2px" }}>未找到「{q}」。数据为英文名称。</div>}
      {hits.map((p) => (
        <div key={p.id} onClick={() => open(p)} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 2px", cursor: "pointer", borderBottom: "1px solid var(--border-2)" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>{p.country}{p.portClass ? ` · ${p.portClass}` : ""}</div>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0, ...mono }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-hi)" }}>{p.vessels.toLocaleString()} 艘</div>
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>集装箱 {p.container.toLocaleString()}</div>
          </div>
        </div>
      ))}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        数据：PortWatch（IMF），日级更新的卫星 AIS 估算；在港船舶数含锚泊等待，不区分作业状态。点击结果飞到港口并打开"港口在港船舶"图层。
      </div>
    </div>
  );
}
