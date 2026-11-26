/** 侧栏面板内的分段子标签（航空 / 海事页共用）。 */

interface Props<T extends string> {
  tabs: readonly [T, string][];
  value: T;
  onChange: (v: T) => void;
}

export default function SubTabs<T extends string>({ tabs, value, onChange }: Props<T>) {
  return (
    <div role="tablist" style={{ display: "flex", flexWrap: "wrap", gap: 0, marginBottom: 12, border: "1px solid var(--border-2)" }}>
      {tabs.map(([id, label]) => {
        const on = id === value;
        return (
          <button
            key={id} role="tab" aria-selected={on} onClick={() => onChange(id)}
            style={{
              flex: "1 1 48px", minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere",
              padding: "6px 2px", fontSize: 11, cursor: "pointer", border: "none",
              borderRight: "1px solid var(--border-2)",
              background: on ? "var(--accent-dim)" : "transparent",
              color: on ? "var(--accent-hi)" : "var(--text-2)", fontWeight: on ? 700 : 400,
            }}
          >{label}</button>
        );
      })}
    </div>
  );
}
