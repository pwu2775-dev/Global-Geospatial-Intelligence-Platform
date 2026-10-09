/**
 * 「动态」侧栏面板——"变化增量"引擎（feedStore）的呈现层。只列出 ACLED /
 * ReliefWeb / WHO 三个信源相比上一轮的新增/升级/降级/消失事件，按时间倒序，
 * 而不是让用户去对应图层里对着整包刷新的列表肉眼找差异。
 *
 * 数据来源与比对逻辑见 components/MapView/HumanitarianLayers.tsx 与
 * utils/sweepDelta.ts；本组件纯展示 + 可选的按来源过滤 + 点击定位。
 */

import { useState } from "react";
import { ArrowUp, ArrowDown, Plus, X as XIcon, Bell } from "lucide-react";
import { useFeedStore, type FeedEvent, type FeedSourceKey } from "../../store/feedStore";
import { useMapStore } from "../../store/mapStore";
import { ageText } from "../../utils/entityFormat";

const SOURCE_ZH: Record<FeedSourceKey, string> = {
  "conflict-events": "ACLED 武装冲突",
  "osint-humanitarian": "ReliefWeb 灾害通报",
  "osint-outbreaks": "WHO 疾病暴发",
};

const KIND_META: Record<FeedEvent["kind"], { icon: typeof Plus; label: string; color: string }> = {
  added: { icon: Plus, label: "新增", color: "var(--info)" },
  upgraded: { icon: ArrowUp, label: "升级", color: "var(--critical)" },
  downgraded: { icon: ArrowDown, label: "降级", color: "var(--normal)" },
  removed: { icon: XIcon, label: "消失", color: "var(--text-3)" },
};

const FILTERS: { id: FeedSourceKey | "all"; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "conflict-events", label: "冲突" },
  { id: "osint-humanitarian", label: "灾害" },
  { id: "osint-outbreaks", label: "疫情" },
];

export default function ActivityPanel() {
  const events = useFeedStore((s) => s.events);
  const clearEvents = useFeedStore((s) => s.clearEvents);
  const flyTo = useMapStore((s) => s.flyTo);
  const [filter, setFilter] = useState<FeedSourceKey | "all">("all");

  const shown = filter === "all" ? events : events.filter((e) => e.source === filter);

  return (
    <div>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Bell size={12} strokeWidth={1.8} />变化增量
      </div>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.5, marginBottom: 8 }}>
        仅呈现 ACLED / ReliefWeb / WHO 三个信源相比上一轮抓取的新增/升级/降级/消失，
        需先在「图层」面板开启对应图层才会开始比对；首次开启只建立基线，不产生记录。
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 8, flexWrap: "wrap" }}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            style={{
              padding: "3px 8px", fontSize: 10, cursor: "pointer",
              border: `1px solid ${filter === f.id ? "var(--accent)" : "var(--border)"}`,
              background: filter === f.id ? "var(--accent-dim)" : "var(--bg-2)",
              color: filter === f.id ? "var(--accent-hi)" : "var(--text-2)",
            }}
          >
            {f.label}
          </button>
        ))}
        <button
          onClick={clearEvents}
          disabled={events.length === 0}
          style={{
            marginLeft: "auto", padding: "3px 8px", fontSize: 10,
            cursor: events.length === 0 ? "default" : "pointer",
            border: "1px solid var(--border)", background: "var(--bg-2)",
            color: "var(--text-3)", opacity: events.length === 0 ? 0.5 : 1,
          }}
        >
          清空
        </button>
      </div>

      {shown.length === 0 && (
        <div style={{ fontSize: 11, color: "var(--text-3)", padding: "12px 0" }}>
          暂无记录——变化会在下一轮轮询后开始出现。
        </div>
      )}

      {shown.map((e) => {
        const meta = KIND_META[e.kind];
        const Icon = meta.icon;
        const hasCoord = e.lat != null && e.lon != null;
        return (
          <div
            key={e.id}
            style={{
              border: "1px solid var(--border)", borderLeft: `2px solid ${meta.color}`,
              background: "var(--bg-2)", padding: "6px 9px", marginBottom: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: meta.color }}>
              <Icon size={11} strokeWidth={2} />
              <span style={{ fontWeight: 700 }}>{meta.label}</span>
              <span style={{ color: "var(--text-3)", marginLeft: "auto" }}>{ageText(e.at)}</span>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-1)", marginTop: 3, lineHeight: 1.4 }}>{e.label}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
              <span style={{ fontSize: 9.5, color: "var(--text-3)" }}>{SOURCE_ZH[e.source]}</span>
              {hasCoord && (
                <button
                  onClick={() => flyTo(e.lat as number, e.lon as number, 8)}
                  style={{
                    fontSize: 9.5, padding: "1px 6px", cursor: "pointer",
                    border: "1px solid var(--border-strong)", background: "transparent",
                    color: "var(--accent-hi)",
                  }}
                >
                  定位
                </button>
              )}
              {e.url && (
                <a href={e.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 9.5 }}>
                  原文
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
