/**
 * 航空 → 气象：空间天气卡。NOAA 当前与过去 24 小时的 R/S/G 等级，以及对航空的典型影响
 * （NOAA 等级说明与 ICAO 空间天气咨询的关注点：日面 HF 通信、极区 HF 与辐射、GNSS）。
 * 可一键打开地球侧的短波吸收、极光边界图层，或去太阳系工作区看来源。
 */

import { useEffect } from "react";
import { Sun } from "lucide-react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_AVIATION_TEXT } from "../../i18n/catalogs/p6bAviation";
import { useMapStore } from "../../store/mapStore";
import { useSpaceWeatherStore } from "../../store/spaceWeatherStore";
import { openSolarEvent } from "../../store/solarLinkStore";
import { HF_LAYER_ID, KP_LAYER_ID } from "../MapView/SpaceWeatherImpactLayer";

const COLOR = ["var(--text-3)", "#ffd23f", "#ff9f1c", "#f06b3c", "#e0362c", "#b10026"];

export default function SpaceWeatherCard() {
  const t = useCatalog(P6B_AVIATION_TEXT, "p6bAviation");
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
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><Sun size={12} strokeWidth={1.8} />{t("sw.title")}</div>
      {err && <div role="alert" style={{ fontSize: 10, color: "var(--critical)" }}>{err}{t("sw.errSuffix")}</div>}
      {!scales && !err && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("sw.loading")}</div>}
      {scales && (["R", "S", "G"] as const).map((k) => {
        const cur = Number(scales.current[k] ?? 0) || 0;
        const past = Number(scales.past24h[k] ?? 0) || 0;
        return (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 8, padding: "5px 0", borderBottom: "1px solid var(--border-2)" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 700, color: COLOR[cur] }}>{t(`sw.scale.${k}.${cur}`)}</div>
            <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.5 }}>
              {t(`sw.effect.${k}.${cur}`)}
              <div style={{ fontSize: 9, color: "var(--text-3)" }}>{t("sw.past24h", { level: t(`sw.scale.${k}.${past}`) })}</div>
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {([["sw.hfLayer", HF_LAYER_ID], ["sw.auroraLayer", KP_LAYER_ID]] as const).map(([labelId, id]) => (
          <button key={id} type="button" aria-pressed={active.has(id)} onClick={() => toggleLayer(id)} style={{
            fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3,
            border: `1px solid ${active.has(id) ? "var(--live)" : "var(--border)"}`,
            background: active.has(id) ? "rgba(68,255,136,0.14)" : "transparent", color: active.has(id) ? "var(--live)" : "var(--text-2)",
          }}>{t(labelId)}</button>
        ))}
        <button type="button" onClick={() => openSolarEvent(Date.now() - 2 * 86_400_000)} style={{
          fontSize: 10, padding: "2px 8px", cursor: "pointer", borderRadius: 3, border: "1px solid #c084fc", background: "transparent", color: "#c084fc", marginLeft: "auto",
        }}>{t("sw.viewSource")}</button>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
        {t("sw.footnote", { stamp: scales?.stamp?.replace("T", " ") ?? "—" })}
        {t("sw.footnote2")}
      </div>
    </div>
  );
}
