/**
 * 航空 → 气象：空间天气卡。NOAA 当前与过去 24 小时的 R/S/G 等级，以及对航空的典型影响
 * （NOAA 等级说明与 ICAO 空间天气咨询的关注点：日面 HF 通信、极区 HF 与辐射、GNSS）。
 * 可一键打开地球侧的短波吸收、极光边界图层，或去太阳系工作区看来源。
 */

import { useEffect } from "react";
import { Sun } from "lucide-react";
import { useMapStore } from "../../store/mapStore";
import { useSpaceWeatherStore } from "../../store/spaceWeatherStore";
import { openSolarEvent } from "../../store/solarLinkStore";
import { SCALE_ZH } from "../../utils/spaceWeatherEffects";
import { HF_LAYER_ID, KP_LAYER_ID } from "../MapView/SpaceWeatherImpactLayer";

const EFFECT: Record<"R" | "S" | "G", string[]> = {
  R: ["无明显影响", "日面一侧 HF 通信短暂轻微降级", "日面一侧 HF 通信中断可达数十分钟", "日面 HF 大范围中断约 1 小时", "日面 HF 中断数小时", "整个日面 HF 中断数小时"],
  S: ["无明显影响", "极区 HF 轻微受影响", "极区 HF 降级，极地航线乘员辐射剂量升高", "极区 HF 中断，极地航线辐射风险，通常改航", "极区通信长时间中断，极地航线辐射显著", "极区 HF 完全中断，极地航线辐射风险高"],
  G: ["无明显影响", "高纬 HF 轻微波动", "高纬 HF 衰减，GNSS 偶有误差", "HF 间歇，GNSS 定位降级", "HF 与 GNSS 大范围受扰", "HF 数日中断，GNSS 严重降级"],
};
const COLOR = ["var(--text-3)", "#ffd23f", "#ff9f1c", "#f06b3c", "#e0362c", "#b10026"];

export default function SpaceWeatherCard() {
  const scales = useSpaceWeatherStore((s) => s.scales);
  const err = useSpaceWeatherStore((s) => s.scalesError);
  const load = useSpaceWeatherStore((s) => s.loadScales);
  const active = useMapStore((s) => s.activeLayerIds);
  const toggleLayer = useMapStore((s) => s.toggleLayer);

  useEffect(() => {
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 300_000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div style={{ marginTop: 14 }} data-testid="space-weather-card">
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Sun size={12} strokeWidth={1.8} />空间天气（对航空的影响）</div>
      {err && <div role="alert" style={{ fontSize: 10, color: "var(--critical)" }}>{err}；这不表示当前没有空间天气事件。</div>}
      {!scales && !err && <div style={{ fontSize: 10, color: "var(--text-3)" }}>正在读取 NOAA 空间天气等级…</div>}
      {scales && (["R", "S", "G"] as const).map((k) => {
        const cur = Number(scales.current[k] ?? 0) || 0;
        const past = Number(scales.past24h[k] ?? 0) || 0;
        return (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 8, padding: "5px 0", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 700, color: COLOR[cur] }}>{SCALE_ZH[k][cur]}</div>
            <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
              {EFFECT[k][cur]}
              <div style={{ fontSize: 9, color: "var(--text-3)" }}>过去 24 小时最高：{SCALE_ZH[k][past]}</div>
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {([[HF_LAYER_ID, "短波吸收图层"], [KP_LAYER_ID, "极光边界图层"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={active.has(id)} onClick={() => toggleLayer(id)} style={{
            fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3,
            border: `1px solid ${active.has(id) ? "var(--live)" : "var(--border)"}`,
            background: active.has(id) ? "rgba(68,255,136,0.14)" : "transparent", color: active.has(id) ? "var(--live)" : "var(--text-2)",
          }}>{label}</button>
        ))}
        <button type="button" onClick={() => openSolarEvent(Date.now() - 2 * 86_400_000)} style={{
          fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3, border: "1px solid #c084fc", background: "transparent", color: "#c084fc", marginLeft: "auto",
        }}>在太阳系中查看来源</button>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
        等级与影响说明依据 NOAA SWPC Space Weather Scales（{scales?.stamp?.replace("T", " ") ?? "—"} UTC），是典型影响，不是针对具体航班的判定。
        「在太阳系中查看来源」会打开近两天的日冕物质抛射与耀斑。
      </div>
    </div>
  );
}
