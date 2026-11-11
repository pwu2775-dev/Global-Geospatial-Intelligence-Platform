/**
 * 太阳系工作区入口：侧栏「视图模式」与航天面板共用同一个按钮。
 * 两处曾经各自硬编码一套标签与内联样式（"太阳系 Cesium（验证版）" /
 * "太阳系三维工作区（验证版）"），文案和视觉都不一致。
 */
import { useEngineStore } from "../../store/engineStore";

const LABEL = "太阳系探索（验证版）";
const TITLE = "切换到太阳系三维工作区（验证版；DE440 星历 + JPL Horizons，需本地星历文件）";

export default function EnterSolarSystemButton({ variant = "sidebar" }: { variant?: "sidebar" | "panel" }) {
  const style: React.CSSProperties = variant === "panel"
    ? { display: "block", width: "100%", padding: "9px 8px", marginBottom: 10, border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--accent-hi)", cursor: "pointer", textAlign: "left", fontSize: 12 }
    : { marginTop: 6, width: "100%", padding: "7px 8px", cursor: "pointer", fontSize: 11, border: "1px dashed var(--accent)", background: "transparent", color: "var(--accent-hi)", letterSpacing: "0.02em" };
  return <button onClick={() => useEngineStore.getState().setEngine("solar-system")} title={TITLE} style={style}>{LABEL}</button>;
}
