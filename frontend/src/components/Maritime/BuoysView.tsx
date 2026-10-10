/**
 * 海事页 · 浮标实测：NOAA NDBC 站点表 + 最新现场观测（约 10 分钟更新，免密钥）。
 *
 * 与气象海洋面板里的模式/再分析数据不同，这里是**现场实测**。两条底线：
 *   · `fields` 里的 `null`（上游 `MM`）显示 `—`，**绝不显示 0**——0 是合法实测值，与缺失不是一回事。
 *   · 无坐标的站点标「无坐标」且点击不飞（**不回落 (0,0)**）。
 * 观测有明确**时刻**（`obs_time`），不是"当前"。
 */

import { useEffect, useState } from "react";
import { fetchBuoys, type BuoysResponse } from "../../api/marineEnergy";
import { useMapStore } from "../../store/mapStore";

const TYPE_OPTIONS: [string, string][] = [
  ["buoy", "浮标"], ["fixed", "固定平台"], ["dart", "DART 海啸浮标"], ["oilrig", "石油平台"],
  ["tao", "锚系浮标"], ["usv", "无人船"], ["other", "其他"],
];

const FIELD_ORDER = ["WDIR", "WSPD", "GST", "WVHT", "DPD", "APD", "MWD",
  "PRES", "PTDY", "ATMP", "WTMP", "DEWP", "VIS", "TIDE"];
const FIELD_ZH: Record<string, string> = {
  WDIR: "风向", WSPD: "风速", GST: "阵风", WVHT: "波高", DPD: "主波周期", APD: "平均周期",
  MWD: "波向", PRES: "气压", PTDY: "气压倾向", ATMP: "气温", WTMP: "水温", DEWP: "露点",
  VIS: "能见度", TIDE: "潮位",
};
const FIELD_UNITS: Record<string, string> = {
  WDIR: "degT", WSPD: "m/s", GST: "m/s", WVHT: "m", DPD: "s", APD: "s", MWD: "degT",
  PRES: "hPa", PTDY: "hPa", ATMP: "degC", WTMP: "degC", DEWP: "degC", VIS: "nmi", TIDE: "ft",
};

function fmt(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

export default function BuoysView() {
  const [data, setData] = useState<BuoysResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [types, setTypes] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const typesKey = types.join(",");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchBuoys({ types: typesKey || undefined })
      .then((d) => { if (alive) { setData(d); setLoading(false); } })
      .catch((e: unknown) => {
        if (!alive) return;
        const err = e as { response?: { data?: { error?: string } }; message?: string };
        setError(err?.response?.data?.error || err?.message || "浮标实测请求失败");
        setLoading(false);
      });
    return () => { alive = false; };
  }, [typesKey]);

  const toggleType = (t: string) =>
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  const typeLabel = types.length === 0
    ? "全部"
    : TYPE_OPTIONS.filter(([k]) => types.includes(k)).map(([, l]) => l).join("/");

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 10.5, color: "var(--text-2)" }}>
          {data && !error
            ? <>站点 <strong>{data.count.toLocaleString("zh-CN")}</strong> · 更新 {data.updated ?? "—"}</>
            : "NOAA NDBC 浮标 / 固定站"}
        </span>
      </div>

      <div style={{ position: "relative", marginBottom: 6 }}>
        <button
          type="button" aria-label="站型筛选" onClick={() => setOpen((o) => !o)}
          style={{
            width: "100%", textAlign: "left", padding: "5px 7px", font: "inherit", fontSize: 10.5,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)", cursor: "pointer",
          }}
        >
          站型：{typeLabel} {open ? "▲" : "▼"}
        </button>
        {open && (
          <div style={{
            display: "flex", flexWrap: "wrap", gap: 8, padding: "7px 8px", marginTop: 3,
            background: "var(--bg-2, #10161f)", border: "1px solid var(--border-2)",
          }}>
            {TYPE_OPTIONS.map(([k, l]) => (
              <label key={k} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, color: "var(--text-2)", cursor: "pointer" }}>
                <input type="checkbox" checked={types.includes(k)} onChange={() => toggleType(k)} /> {l}
              </label>
            ))}
          </div>
        )}
      </div>

      {loading && !data && <div style={{ fontSize: 11, color: "var(--text-3)" }}>加载 NDBC 站点与观测…</div>}
      {error && <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{error}</div>}

      {data && !error && (
        <>
          <div style={{ maxHeight: 360, overflowY: "auto", border: "1px solid var(--border-2)" }}>
            {data.points.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 6px" }}>没有匹配的站点。</div>
            )}
            {data.points.map((p) => {
              const locatable = p.lat !== null && p.lon !== null;
              const obs = data.observations[p.id];
              const isOpen = expanded === p.id;
              return (
                <div key={p.id}>
                  <button
                    type="button" aria-expanded={isOpen}
                    onClick={() => {
                      setExpanded(isOpen ? null : p.id);
                      if (locatable) useMapStore.getState().flyTo(p.lat as number, p.lon as number, 6);
                    }}
                    style={{
                      display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
                      padding: "5px 7px", font: "inherit", fontSize: 10.5,
                      background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
                      cursor: "pointer", color: "var(--text-2)",
                    }}
                  >
                    <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                    <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {p.name || p.id}
                    </span>
                    <span style={{ flexShrink: 0, color: "var(--text-3)" }}>{p.type_zh}</span>
                    <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)" }}>
                      {locatable ? `(${fmt(p.lat)}, ${fmt(p.lon)})` : "无坐标"}
                    </span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: "6px 8px 8px", background: "var(--bg-2, #10161f)", borderBottom: "1px solid var(--border-2)" }}>
                      {obs ? (
                        <>
                          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>观测时刻：{obs.obs_time}</div>
                          {FIELD_ORDER.map((k) => {
                            const v = obs.fields[k];
                            const unit = FIELD_UNITS[k];
                            return (
                              <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
                                <span style={{ color: "var(--text-3)" }}>{FIELD_ZH[k] ?? k}</span>
                                <span style={{ color: "var(--text-1)" }}>
                                  {v === null || v === undefined ? "—" : `${fmt(v)}${unit ? ` ${unit}` : ""}`}
                                </span>
                              </div>
                            );
                          })}
                        </>
                      ) : (
                        <div style={{ fontSize: 10, color: "var(--text-3)" }}>该站暂无最新观测。</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        NOAA NDBC · 海上现场实测，约 10 分钟更新。
        {data?.meta?.note ? ` ${data.meta.note}` : ""}
      </div>
    </div>
  );
}
