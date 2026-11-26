/**
 * 多源天气实况校验卡片（右侧详情面板 · 天气）。
 *
 * 默认折叠、点开才请求：OpenWeatherMap One Call 只有每天 1000 次免费额度，
 * 不能每次点地图都打所有上游。源数量由后端返回，前端不做任何硬编码假设。
 * 缺密钥/失败的源如实显示状态，不显示 0 或伪造值。
 */

import { useEffect, useState } from "react";
import {
  fetchWeatherSourceComparison,
  type WeatherSourceComparison,
  type WeatherSourceReading,
} from "../../api/weatherSources";
import { textOf, useCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";

const STATUS_KEYS: Record<WeatherSourceReading["status"], string> = {
  ok: "sourceCompareOk",
  missing_key: "sourceCompareMissingKey",
  error: "sourceCompareError",
};

const STATUS_COLOR: Record<WeatherSourceReading["status"], string> = {
  ok: "#6fcf97",
  missing_key: "#d7a24a",
  error: "#d9736a",
};

function val(v: number | null, unit: string, digits = 1): string {
  return v == null ? "—" : `${v.toFixed(digits)} ${unit}`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const s = iso.length >= 16 ? iso.slice(0, 16).replace("T", " ") : iso;
  return s;
}

function SourceCard({ r }: { r: WeatherSourceReading }) {
  const tx = useCatalog(P6C_MISC, "p6cMisc");
  const ok = r.status === "ok";
  return (
    <div style={{
      border: "1px solid var(--border-2)", background: "var(--bg-2)",
      padding: "6px 8px", marginBottom: 5,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-1)" }}>{r.name}</span>
        <span style={{
          fontSize: 9, padding: "1px 5px", border: "1px solid currentColor",
          color: STATUS_COLOR[r.status], whiteSpace: "nowrap",
        }}>{tx(STATUS_KEYS[r.status])}</span>
      </div>

      {ok ? (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "3px 0" }}>
            <span style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--text)" }}>
              {r.temp_c != null ? `${r.temp_c.toFixed(1)}°` : "—"}
            </span>
            <span style={{ fontSize: 10, color: "var(--text-dim)" }}>{r.condition || "—"}</span>
          </div>
          <div style={{ fontSize: 10, color: "var(--text-2)", lineHeight: 1.6, fontFamily: "var(--font-mono)" }}>
            {tx("sourceCompareFeels", { feels: val(r.feels_like_c, "°C"), humidity: val(r.humidity_pct, "%", 0), wind: val(r.wind_speed_ms, "m/s") })}
            <br />
            {tx("sourceComparePressure", { pressure: val(r.pressure_hpa, "hPa", 0), precip: val(r.precip_mm, "mm"), observed: fmtTime(r.observed_at) })}
          </div>
        </>
      ) : (
        <div style={{ fontSize: 10, color: "var(--text-dim)", lineHeight: 1.55, marginTop: 4 }}>{r.note}</div>
      )}

      {r.status === "missing_key" && (
        <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 3 }}>
          {tx("sourceCompareKeyHint")}
        </div>
      )}
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.5 }}>
        {r.attribution}
        {r.elapsed_ms != null && ` · ${r.elapsed_ms} ms`}
      </div>
      {ok && Object.keys(r.capabilities || {}).length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.5 }}>
          {tx("sourceCompareCapabilities")}{Object.entries(r.capabilities).map(([k, v]) => `${k}=${v}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

export default function SourceCompare({ lat, lon }: { lat: number; lon: number }) {
  const tx = useCatalog(P6C_MISC, "p6cMisc");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<WeatherSourceComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => { setData(null); setError(null); }, [lat, lon]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchWeatherSourceComparison(lat, lon, controller.signal)
      .then((v) => { if (!controller.signal.aborted) setData(v); })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : textOf(currentLanguage(), P6C_MISC.sourceCompareFallbackError, "p6cMisc", "sourceCompareFallbackError"));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, lat, lon, nonce]);

  return (
    <div style={{ margin: "10px 0 6px", borderTop: "1px solid var(--border-2)", paddingTop: 7 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
          background: "transparent", border: "none", padding: "2px 0", cursor: "pointer",
          color: "var(--text-1)", fontSize: 11, fontWeight: 700, textAlign: "left",
        }}
      >
        <span>{tx("sourceCompareTitle")}{data ? tx("sourceCompareCount", { ok: data.ok_count, total: data.sources.length }) : ""}</span>
        <span style={{ color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>{open ? "−" : "+"}</span>
      </button>

      {open && (
        <div style={{ marginTop: 6 }}>
          {loading && <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{tx("sourceCompareLoading")}</div>}
          {error && <div style={{ fontSize: 10, color: "#d9736a" }}>{tx("sourceCompareErrorPrefix")}{error}</div>}
          {data && !loading && (
            <>
              <div style={{ fontSize: 10, color: "var(--text-dim)", marginBottom: 5, lineHeight: 1.5 }}>
                {tx("sourceCompareSummary", { ok: data.ok_count, total: data.sources.length })} {" "}
                <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
                  {data.temp_spread_c != null ? `${data.temp_spread_c.toFixed(1)} °C` : "—"}
                </span>
                {data.temp_spread_c == null && tx("sourceCompareSpreadNote")}
              </div>
              {data.sources.map((r) => <SourceCard key={r.id} r={r} />)}
              <div style={{ fontSize: 9, color: "var(--text-faint)", lineHeight: 1.55, marginTop: 4 }}>
                {data.notes.map((n) => <div key={n}>· {n}</div>)}
              </div>
              <button
                type="button"
                onClick={() => setNonce((v) => v + 1)}
                style={{
                  marginTop: 5, background: "transparent", border: "1px solid var(--border-2)",
                  color: "var(--text-dim)", fontSize: 10, padding: "3px 8px", cursor: "pointer",
                }}
              >
                {tx("sourceCompareRecheck", { n: Math.round(data.cache_ttl_s / 60) })}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
