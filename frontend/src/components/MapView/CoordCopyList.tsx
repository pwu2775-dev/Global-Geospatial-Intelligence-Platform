/**
 * 坐标多格式复制列表——右键菜单"查看并复制经纬度"、位置检查器"复制坐标"共用。
 * 十进制度 / 度分秒 / MGRS / UTM 逐行展示，各自独立复制+短暂"已复制"反馈。
 */

import { useEffect, useRef, useState } from "react";
import { allCoordFormats } from "../../utils/coordinateFormat";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { COORD_UI } from "../../i18n/catalogs/visibleChrome";

const rowStyle: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "space-between",
  gap: 8, padding: "3px 0", fontSize: 11,
};
const btnStyle: React.CSSProperties = {
  flexShrink: 0, fontSize: 9, padding: "2px 7px", cursor: "pointer",
  fontFamily: "var(--font-mono)", color: "var(--text-2)",
  background: "var(--bg-2)", border: "1px solid var(--border-2)",
  minWidth: 44, borderRadius: 0,
  transition: "background .15s, border-color .15s, color .15s",
};

export default function CoordCopyList({ lat, lon }: { lat: number; lon: number }) {
  const { language } = useI18n();
  const t = useCatalog(COORD_UI, "coord");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopiedKey(null);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    return () => { if (copiedTimer.current) clearTimeout(copiedTimer.current); };
  }, [lat, lon]);

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      setCopiedKey(key);
      copiedTimer.current = setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div>
      {allCoordFormats(lat, lon, language).map((f) => (
        <div key={f.key} style={rowStyle}>
          <span style={{ color: "var(--text-dim)", fontSize: 10, flexShrink: 0, minWidth: 0 }}>{f.label}</span>
          <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.value}>
            {f.value}
          </span>
          <button type="button" aria-label={t("copyAria", { label: f.label })} style={{
            ...btnStyle,
            ...(copiedKey === f.key ? {
              color: "var(--accent-hi)", background: "var(--accent-dim)",
              borderColor: "var(--accent-hi)", boxShadow: "inset 0 0 0 1px var(--accent-dim)",
            } : {}),
          }} onClick={() => copy(f.key, f.value)}>
            {copiedKey === f.key ? t("copied") : t("copy")}
          </button>
        </div>
      ))}
    </div>
  );
}
