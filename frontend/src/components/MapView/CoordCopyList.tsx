/**
 * 坐标多格式复制列表——右键菜单"查看并复制经纬度"、位置检查器"复制坐标"共用。
 * 十进制度 / 度分秒 / MGRS / UTM 逐行展示，各自独立复制+短暂"已复制"反馈。
 */

import { useEffect, useState } from "react";
import { allCoordFormats } from "../../utils/coordinateFormat";

const rowStyle: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "space-between",
  gap: 8, padding: "4px 0", fontSize: 11,
};
const btnStyle: React.CSSProperties = {
  flexShrink: 0, fontSize: 9, padding: "2px 7px", cursor: "pointer",
  fontFamily: "var(--font-mono)", color: "var(--text-2)",
  background: "var(--bg-2)", border: "1px solid var(--border-2)",
};

export default function CoordCopyList({ lat, lon }: { lat: number; lon: number }) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!copiedKey) return;
    const t = setTimeout(() => setCopiedKey(null), 1500);
    return () => clearTimeout(t);
  }, [copiedKey]);

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div>
      {allCoordFormats(lat, lon).map((f) => (
        <div key={f.key} style={rowStyle}>
          <span style={{ color: "var(--text-dim)", fontSize: 10, flexShrink: 0, width: 52 }}>{f.label}</span>
          <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.value}>
            {f.value}
          </span>
          <button type="button" style={btnStyle} onClick={() => copy(f.key, f.value)}>
            {copiedKey === f.key ? "已复制" : "复制"}
          </button>
        </div>
      ))}
    </div>
  );
}
