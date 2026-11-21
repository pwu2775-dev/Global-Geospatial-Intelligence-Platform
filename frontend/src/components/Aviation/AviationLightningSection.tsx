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
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useMapStore } from "../../store/mapStore";
import { IMPACT_ZH, fmtAge } from "../../utils/lightning";

interface Impact {
  ident: string; iata: string | null; name: string; city: string | null; country: string | null;
  lat: number; lon: number; count: number; nearest_km: number; last_age_s: number; level: keyof typeof IMPACT_ZH;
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
        ? `雷击影响接口返回 ${e.response.status}。这不表示机场周边没有雷击。`
        : "雷击影响接口不可达。这不表示机场周边没有雷击。"));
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

  return (
    <div style={{ marginTop: 14 }} data-testid="aviation-lightning">
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Zap size={12} strokeWidth={1.8} />雷击对机场的影响
      </div>

      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>半径</span>
        {[15, 30, 50].map((r) => (
          <button key={r} type="button" style={chip(radius === r)} aria-pressed={radius === r} onClick={() => setRadius(r)}>{r} km</button>
        ))}
        <span style={{ fontSize: 9, color: "var(--text-3)", marginLeft: 6 }}>近</span>
        {[5, 15, 30].map((m) => (
          <button key={m} type="button" style={chip(minutes === m)} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} 分钟</button>
        ))}
        <button type="button" style={{ ...chip(layerOn), marginLeft: "auto" }} aria-pressed={layerOn} onClick={() => toggleLayer("weather-lightning")}>
          {layerOn ? "地图闪电：已开" : "地图显示闪电"}
        </button>
      </div>

      {error && <div role="alert" style={{ fontSize: 10, color: "var(--critical)" }}>{error}</div>}
      {!data && !error && <div style={{ fontSize: 10, color: "var(--text-3)" }}>正在接收闪电并比对机场…</div>}

      {data && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", borderRight: 0, marginBottom: 6 }}>
            {(["overhead", "near", "vicinity"] as const).map((k) => (
              <div key={k} style={{ padding: "6px 4px", textAlign: "center", borderRight: "1px solid var(--border-2)" }} title={IMPACT_ZH[k].hint}>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: counts[k] ? IMPACT_ZH[k].color : "var(--text-3)" }}>{counts[k]}</div>
                <div style={{ fontSize: 9, color: "var(--text-3)" }}>{IMPACT_ZH[k].label}</div>
              </div>
            ))}
          </div>

          {shown.length === 0 ? (
            <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6 }}>
              {data.status.connected || data.strikes_in_window > 0
                ? `近 ${minutes} 分钟、${radius} km 内没有机场出现闪电（已比对 ${data.checked.toLocaleString()} 座；窗口内全球共收到 ${data.strikes_in_window.toLocaleString()} 次闪电）。`
                : "闪电数据源尚未连接，暂无法判断。"}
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
                  {[a.city, a.country].filter(Boolean).join(" · ")} · 最近 {a.nearest_km} km · {a.count} 次 · {fmtAge(a.last_age_s)}
                </div>
              </div>
              <span style={{ fontSize: 9, color: IMPACT_ZH[a.level].color, flexShrink: 0 }}>{IMPACT_ZH[a.level].label}</span>
            </div>
          ))}
          {data.total > shown.length && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>另有 {data.total - shown.length} 座未列出（按距离升序只显示前 {shown.length} 座）</div>
          )}

          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.7 }}>
            {data.note}
            {spanMin != null && spanMin < minutes && <> 后端约 {spanMin} 分钟前才开始接收，所选窗口不完整。</>}
            <br />只比对有定期航班或大型机场；分级：8 km 内「机场上空」、8–25 km「临近」、其余「周边」。{data.attribution}
          </div>
        </>
      )}
    </div>
  );
}
