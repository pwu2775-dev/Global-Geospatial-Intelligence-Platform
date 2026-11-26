/** 静止卫星云图设置面板（嵌在图层面板该图层下方）：卫星/产品/跨度、时间轴与播放、透明度、出处与延迟说明。 */

import { currentFrames, useGeoSatStore } from "../../store/geoSatStore";
import { SATELLITES, findProduct, findSat, fmtUtc } from "../../utils/geoSat";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "var(--live)" : "var(--border)"}`, background: on ? "rgba(68,255,136,0.14)" : "transparent",
  color: on ? "var(--live)" : "var(--text-2)", fontSize: 10, padding: "2px 7px", cursor: "pointer", borderRadius: 3,
});
const label: React.CSSProperties = { fontSize: 9, color: "var(--text-3)", marginBottom: 3, marginTop: 6 };

export default function GeoSatPanel() {
  const s = useGeoSatStore();
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");
  const frames = currentFrames(s);
  const sat = findSat(s.sat);
  const prod = findProduct(s.sat, s.product);
  const cur = frames[s.index];
  const local = cur ? new Date(cur).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const pct = frames.length ? Math.round((s.loadedCount / frames.length) * 100) : 0;

  return (
    <div style={{ marginTop: 6 }}>
      <div style={label}>{tx("geoSatLabelSatellite")}</div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {SATELLITES.map((x) => (
          <button key={x.id} style={chip(s.sat === x.id)} aria-pressed={s.sat === x.id} onClick={() => s.setSat(x.id)}>{x.label}</button>
        ))}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{sat.region}</div>

      <div style={label}>{tx("geoSatLabelProduct")}</div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {sat.products.map((p) => (
          <button key={p.id} title={p.hint} style={chip(s.product === p.id)} aria-pressed={s.product === p.id} onClick={() => s.setProduct(p.id)}>{p.label}</button>
        ))}
      </div>
      {prod && <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>{prod.hint}</div>}

      <div style={label}>{tx("geoSatLabelSpan")}</div>
      <div style={{ display: "flex", gap: 4 }}>
        {([1, 3, 6] as const).map((h) => (
          <button key={h} style={chip(s.spanH === h)} aria-pressed={s.spanH === h} onClick={() => s.setSpan(h)}>{tx("geoSatHours", { n: h })}</button>
        ))}
      </div>

      {frames.length > 0 ? (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 8 }}>
            <button style={chip(false)} aria-label={tx("geoSatPrevFrame")} onClick={() => s.step(-1)}>◀</button>
            <button style={chip(s.playing)} aria-label={s.playing ? tx("geoSatPauseAria") : tx("geoSatPlayAria")} aria-pressed={s.playing} onClick={() => s.setPlaying(!s.playing)}>{s.playing ? tx("geoSatPauseButton") : tx("geoSatPlayButton")}</button>
            <button style={chip(false)} aria-label={tx("geoSatNextFrame")} onClick={() => s.step(1)}>▶</button>
            <select aria-label={tx("geoSatSpeed")} value={s.speedMs} onChange={(e) => s.setSpeed(Number(e.target.value))}
              style={{ background: "var(--surface)", color: "var(--text-1)", border: "1px solid var(--border)", fontSize: 10, marginLeft: "auto" }}>
              <option value={1000}>0.5×</option><option value={500}>1×</option><option value={250}>2×</option><option value={120}>4×</option>
            </select>
          </div>
          <input type="range" aria-label={tx("geoSatTimeline")} min={0} max={frames.length - 1} step={1} value={s.index}
            onChange={(e) => { s.setPlaying(false); s.setIndex(Number(e.target.value)); }}
            style={{ width: "100%", accentColor: "var(--live)", height: 3, marginTop: 8 }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
            <span>{cur ? fmtUtc(cur) : ""}</span><span style={{ color: "var(--text-3)" }}>{tx("geoSatLocal", { time: local })}</span>
          </div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>
            {tx("geoSatFrameInfo", { i: s.index + 1, n: frames.length })}
            {s.playing
              ? tx("geoSatPreloaded", { pct }) + (pct < 100 ? tx("geoSatWaiting") : "")
              : tx("geoSatPausedHint")}
          </div>
        </>
      ) : (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 8 }}>{s.error ?? tx("geoSatLoadingLatest")}</div>
      )}
      {s.error && frames.length > 0 && <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 4 }}>{s.error}</div>}
      {s.stale && <div style={{ fontSize: 10, color: "var(--amber)", marginTop: 4 }}>{tx("geoSatStale")}</div>}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
        <span style={{ fontSize: 9, color: "var(--text-3)", width: 28 }}>{tx("geoSatOpacity")}</span>
        <input type="range" min={0.2} max={1} step={0.05} value={s.opacity} onChange={(e) => s.setOpacity(Number(e.target.value))}
          style={{ flex: 1, accentColor: "var(--live)", height: 3 }} />
        <span style={{ fontSize: 9, width: 26, textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-2)" }}>{Math.round(s.opacity * 100)}%</span>
      </div>

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {s.attribution || tx("geoSatAttribution")}
        {" "}{tx("geoSatDelayNote")}
      </div>
    </div>
  );
}
