/**
 * 航空页「气象」子页：雷击对机场的影响。
 * 数据：后端 /aviation/lightning-impact —— 近 N 分钟内、半径 R km 内出现闪电的机场（有定期航班或大型机场），
 * 闪电来自 Blitzortung 志愿者网（与气候页「雷电」、地图闪电图层同源）。
 *
 * 口径：距离分级是运行提示（雷暴逼近时地面作业与进离场通常受限），不是任何机场/空管的官方停场判据；
 * 志愿者网覆盖不均，没有闪电 ≠ 没有雷暴（海洋、非洲、南亚偏稀）。
 */

import { useCallback, useEffect, useState } from "react";
import { Zap } from "lucide-react";
import { useCatalog } from "../../i18n/catalog";
import { P6B_AVIATION_TEXT, P6B_IMPACT_KEY } from "../../i18n/catalogs/p6bAviation";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useMapStore } from "../../store/mapStore";
import { IMPACT_ZH } from "../../utils/lightning";

interface Impact {
  ident: string; iata: string | null; name: string; city: string | null; country: string | null;
  lat: number; lon: number; count: number; nearest_km: number; last_age_s: number; level: keyof typeof P6B_IMPACT_KEY;
}
interface Resp {
  airports: Impact[]; total: number; radius_km: number; minutes: number; checked: number;
  strikes_in_window: number; note: string; attribution: string;
  status: { connected: boolean; listening_since: number | null; error: string | null };
}

const POLL_MS = 20000;
const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "rgba(68,255,136,0.14)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 7px", cursor: "pointer", borderRadius: 3,
});

export default function AviationLightningSection() {
  const t = useCatalog(P6B_AVIATION_TEXT, "p6bAviation");
  const [radius, setRadius] = useState(30);
  const [minutes, setMinutes] = useState(15);
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const layerOn = useMapStore((s) => s.activeLayerIds.has("weather-lightning"));
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const flyTo = useMapStore((s) => s.flyTo);

  const load = useCallback(() => {
    apiClient.get("/aviation/lightning-impact", { params: { radius_km: radius, minutes } })
      .then((r) => { setData(r.data); setError(null); })
      .catch((e: any) => setError(e?.response?.status
        ? t("lt.errStatus", { status: e.response.status })
        : t("lt.errUnreachable")));
  }, [radius, minutes]);

  // 参数变化立即重取；周期轮询只负责保鲜（usePolling 的回调走 ref，不会因参数变化自行重跑）
  useEffect(() => { load(); }, [load]);
  usePolling(load, POLL_MS, { immediate: false });

  const go = (a: Impact) => {
    if (!layerOn) toggleLayer("weather-lightning");
    flyTo(a.lat, a.lon, 9);
  };
  const counts = { overhead: 0, near: 0, vicinity: 0 } as Record<string, number>;
  for (const a of data?.airports ?? []) counts[a.level] = (counts[a.level] ?? 0) + 1;
  const shown = (data?.airports ?? []).slice(0, 25);
  const spanMin = data?.status.listening_since ? Math.floor((Date.now() - data.status.listening_since) / 60_000) : null;
  const ageText = (ageS: number | null | undefined) => {
    if (ageS == null) return "—";
    if (ageS < 90) return t("lt.ageSec", { n: Math.round(ageS) });
    if (ageS < 5400) return t("lt.ageMin", { n: Math.round(ageS / 60) });
    return t("lt.ageHour", { v: (ageS / 3600).toFixed(1) });
  };

  return (
    <div style={{ marginTop: 14 }} data-testid="aviation-lightning">
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Zap size={12} strokeWidth={1.8} />{t("lt.title")}
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>{t("lt.radius")}</span>
        {[15, 30, 50].map((r) => (
          <button key={r} type="button" style={chip(radius === r)} aria-pressed={radius === r} onClick={() => setRadius(r)}>{r} km</button>
        ))}
        <span style={{ fontSize: 9, color: "var(--text-3)", marginLeft: 6 }}>{t("lt.recent")}</span>
        {[5, 15, 30].map((m) => (
          <button key={m} type="button" style={chip(minutes === m)} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{t("lt.minutes", { m })}</button>
        ))}
        <button type="button" style={{ ...chip(layerOn), marginLeft: "auto" }} aria-pressed={layerOn} onClick={() => toggleLayer("weather-lightning")}>
          {layerOn ? t("lt.layerOn") : t("lt.layerOff")}
        </button>
      </div>

      {error && <div role="alert" style={{ fontSize: 10, color: "var(--critical)" }}>{error}</div>}
      {!data && !error && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("lt.loading")}</div>}

      {data && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", borderRight: 0, marginBottom: 6 }}>
            {(["overhead", "near", "vicinity"] as const).map((k) => (
              <div key={k} style={{ padding: "6px 4px", textAlign: "center", borderRight: "1px solid var(--border-2)" }} title={t(P6B_IMPACT_KEY[k].hint)}>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: counts[k] ? IMPACT_ZH[k].color : "var(--text-3)" }}>{counts[k]}</div>
                <div style={{ fontSize: 9, color: "var(--text-3)" }}>{t(P6B_IMPACT_KEY[k].label)}</div>
              </div>
            ))}
          </div>

          {shown.length === 0 ? (
            <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
              {data.status.connected || data.strikes_in_window > 0
                ? t("lt.emptyConnected", {
                  minutes, radius,
                  checked: data.checked.toLocaleString(),
                  strikes: data.strikes_in_window.toLocaleString(),
                })
                : t("lt.emptyDisconnected")}
            </div>
          ) : shown.map((a) => (
            <div key={a.ident} role="button" tabIndex={0} onClick={() => go(a)} onKeyDown={(e) => { if (e.key === "Enter") go(a); }}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0", borderBottom: "1px solid var(--border-2)", cursor: "pointer" }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: IMPACT_ZH[a.level].color, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <b style={{ fontFamily: "var(--font-mono)" }}>{a.iata && a.iata !== a.ident ? `${a.ident}/${a.iata}` : a.ident}</b> {a.name}
                </div>
                <div style={{ fontSize: 9, color: "var(--text-3)" }}>
                  {[a.city, a.country].filter(Boolean).join(" · ")} · {t("lt.rowMeta", { km: a.nearest_km, count: a.count, age: ageText(a.last_age_s) })}
                </div>
              </div>
              <span style={{ fontSize: 9, color: IMPACT_ZH[a.level].color, flexShrink: 0 }}>{t(P6B_IMPACT_KEY[a.level].label)}</span>
            </div>
          ))}
          {data.total > shown.length && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>{t("lt.more", { n: data.total - shown.length, shown: shown.length })}</div>
          )}

          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.7 }}>
            {data.note}
            {spanMin != null && spanMin < minutes && <>{t("lt.span", { n: spanMin })}</>}
            <br />{t("lt.footnote")}{data.attribution}
          </div>
        </>
      )}
    </div>
  );
}
