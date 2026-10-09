/**
 * 机场详情的「实测航空气象」块（NOAA/NWS AWC）。
 *
 * 与「近期到离港」不同，这里是**实测观测**：METAR 的观测时刻单独显示，不冒称此刻。
 * 三种"没有数据"的情形必须分开讲清楚，任何一种都不能被读成"天气良好"：
 *   · 上游取数失败 → 明说暂时不可用，并说明这不代表该机场没有观测；
 *   · 该机场不在 AWC 报站清单 → 明说无 METAR 报；
 *   · 上游没给飞行类别 → 只写"未给出"，不按能见度/云底自行推算，也不当成 VFR。
 * TAF 与 METAR 分别取数：TAF 拿不到只影响该行，不把整块标成失败。
 */

import { useEffect, useState } from "react";
import { fetchAirportTaf, fetchAirportWeather, type MetarStation } from "../../api/aviation";
import { categoryColor, categoryNameZh, normalizeCategory } from "../../utils/aviationWeather";

// 与 DetailPanel 内的通用行同款样式（该文件未导出这两个小组件，这里按同一样式复刻）
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "baseline",
      padding: "5px 0", borderBottom: "1px solid var(--border-subtle)", gap: 12,
    }}>
      <span style={{ fontSize: 10, color: "var(--text-muted)", flexShrink: 0 }}>{label}</span>
      <span style={{
        fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600,
        color: "var(--text)", textAlign: "right",
      }}>{value ?? "—"}</span>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="section-label" style={{ marginTop: 14, marginBottom: 6 }}>{children}</div>;
}

const MONO_BLOCK: React.CSSProperties = {
  fontFamily: "var(--font-mono)", fontSize: 10, lineHeight: 1.6, color: "var(--text-2)",
  background: "var(--bg-2)", border: "1px solid var(--border-subtle)",
  padding: "5px 6px", wordBreak: "break-word",
};

/** 观测时刻（上游给的是观测时间，不是请求时间）。解析失败原样回显。 */
export function fmtObserved(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(String(iso));
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("zh-CN", {
    hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

export default function AirportWeather({ icao }: { icao: string }) {
  const [wx, setWx] = useState<MetarStation | null>(null);
  const [taf, setTaf] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "none" | "error">("loading");

  useEffect(() => {
    setWx(null); setTaf(null); setState("loading");
    if (!icao) return;
    const ctl = new AbortController();
    fetchAirportWeather(icao, ctl.signal)
      .then((s) => {
        if (ctl.signal.aborted) return;
        setWx(s);
        setState(s ? "ok" : "none");
      })
      .catch(() => { if (!ctl.signal.aborted) setState("error"); });
    fetchAirportTaf(icao, ctl.signal)
      .then((t) => { if (!ctl.signal.aborted) setTaf(t); })
      .catch(() => { /* TAF 缺失只影响该行 */ });
    return () => ctl.abort();
  }, [icao]);

  const cat = normalizeCategory(wx?.flight_category);
  const color = categoryColor(wx?.flight_category);
  const observed = fmtObserved(wx?.observed_at);
  const clouds = (wx?.clouds ?? [])
    .filter((c) => c.cover || c.base_ft != null)
    .map((c) => `${c.cover ?? "?"}${c.base_ft != null ? ` ${c.base_ft} ft` : ""}`)
    .join(" · ");

  return (
    <>
      <SectionTitle>航空气象（实测）</SectionTitle>
      {state === "loading" && (
        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>查询实测航空气象…</div>
      )}
      {state === "error" && (
        <div style={{
          fontSize: 10, lineHeight: 1.6, color: "var(--elevated)",
          borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6,
        }}>
          航空气象暂时不可用：上游取数失败。这不表示该机场没有气象观测，请稍后重试。
        </div>
      )}
      {state === "none" && (
        <div style={{ fontSize: 11, color: "var(--text-faint)" }}>
          该机场无 METAR 报（不在 AWC 全球报站清单内）。
        </div>
      )}
      {state === "ok" && wx && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "4px 0 2px" }}>
            {cat ? (
              <>
                <span style={{
                  fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, color: "#0a0f0c",
                  background: color ?? "var(--text-faint)", padding: "1px 6px",
                }}>
                  {cat}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-2)" }}>{categoryNameZh(cat)}</span>
              </>
            ) : (
              // 上游没给类别就不猜：不按能见度/云底自行推算，也不当成 VFR
              <span style={{ fontSize: 10, color: "var(--text-faint)" }}>上游未给出飞行类别</span>
            )}
          </div>
          <Row label="观测时刻" value={observed} />
          <Row label="温度/露点" value={
            wx.temp_c != null || wx.dewp_c != null
              ? `${wx.temp_c ?? "—"}°C / ${wx.dewp_c ?? "—"}°C` : null
          } />
          <Row label="风向风速" value={
            wx.wind_dir != null || wx.wind_kt != null || wx.gust_kt != null
              ? `${wx.wind_dir != null ? `${wx.wind_dir}°` : "—"} ${wx.wind_kt != null ? `${wx.wind_kt} kt` : "—"}`
                + (wx.gust_kt != null ? `（阵风 ${wx.gust_kt} kt）` : "")
              : null
          } />
          <Row label="能见度" value={wx.visibility != null ? `${wx.visibility} 英里` : null} />
          <Row label="云层" value={clouds || null} />
          <Row label="海平面气压" value={wx.qnh_hpa != null ? `${wx.qnh_hpa} hPa` : null} />
          <Row label="天气现象" value={wx.wx || null} />
          {wx.raw && <div style={{ ...MONO_BLOCK, marginTop: 6 }}>{wx.raw}</div>}
        </>
      )}
      {taf && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 8 }}>TAF 预报（原文）</div>
          <div style={{ ...MONO_BLOCK, marginTop: 2 }}>{taf}</div>
        </>
      )}
      {state === "ok" && (
        <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 6, lineHeight: 1.5 }}>
          实测观测：NOAA/NWS Aviation Weather Center（公有领域）· 显示的是各站观测时刻，不是请求时刻；
          未给出类别的站不标注类别，也不由本平台推算。
        </div>
      )}
    </>
  );
}
