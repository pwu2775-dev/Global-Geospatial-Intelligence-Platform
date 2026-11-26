/**
 * 海事页 · Argo 海洋剖面浮标：全球活跃浮标的最新位置 + 单浮标温/盐随深度剖面。
 *
 * 与 NDBC 浮标（现场气象海洋实测）不同，这里是 **Argo 计划的实测剖面**。诚实口径：
 *   · 浮标**只在上浮阶段**回传剖面（约每 10 天一次），数据**有延迟**，**不是实时船位**；
 *   · 返回坐标是剖面（上浮）时刻位置的**近似**；海盆由坐标粗略归类，仅为近似；
 *   · `temp`/`psal`/`pres` 缺失一律跳过，**绝不补 0**（0 是合法测量值）。
 * 上游失败是"暂不可用"，**不显示"0 个浮标"**。
 */

import { useEffect, useState } from "react";
import { textOf, useCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ARGO_OCEAN_KEY, P6B_MARITIME_TEXT } from "../../i18n/catalogs/p6bMaritime";
import {
  fetchArgoFloats, fetchArgoProfiles,
  type ArgoFloatsResponse, type ArgoProfilesResponse, type ArgoProfilePoint,
} from "../../api/naturalObservations";
import { useMapStore } from "../../store/mapStore";

const OCEAN_OPTIONS = ["Atlantic", "Indian", "Pacific", "Arctic", "Southern"] as const;
type Tr = (id: string, values?: Record<string, string | number>) => string;

const at = (id: string) => textOf(currentLanguage(), P6B_MARITIME_TEXT[id], "p6bMaritime", id);

function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

function ProfileChart({ points, field, color, label, unit, tr }: {
  points: ArgoProfilePoint[];
  field: "temp" | "psal";
  color: string;
  label: string;
  unit: string;
  tr: Tr;
}) {
  const W = 150, H = 84, PAD = 6;
  const vals: { x: number; y: number }[] = [];
  let minV = Infinity, maxV = -Infinity, minP = Infinity, maxP = -Infinity;
  for (const p of points) {
    const v = p[field];
    const d = p.pres;
    if (v === null || d === null || !Number.isFinite(v) || !Number.isFinite(d)) continue;
    vals.push({ x: v, y: d });
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    if (d < minP) minP = d;
    if (d > maxP) maxP = d;
  }
  const spanV = maxV - minV || 1;
  const spanP = maxP - minP || 1;
  const sx = (v: number) => PAD + ((v - minV) / spanV) * (W - 2 * PAD);
  const sy = (d: number) => PAD + ((d - minP) / spanP) * (H - 2 * PAD);

  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 2 }}>{label}</div>
      {vals.length === 0 ? (
        <div style={{ fontSize: 9, color: "var(--text-3)" }}>{tr("argo.noPoints")}</div>
      ) : (
        <>
          <svg width={W} height={H} role="img" aria-label={tr("argo.profileAria", { label })}
            style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", display: "block" }}>
            <polyline
              fill="none" stroke={color} strokeWidth={1}
              points={vals.map((pt) => `${sx(pt.x).toFixed(1)},${sy(pt.y).toFixed(1)}`).join(" ")}
            />
            {vals.map((pt, i) => (
              <circle key={i} cx={sx(pt.x).toFixed(1)} cy={sy(pt.y).toFixed(1)} r={1.4} fill={color} />
            ))}
          </svg>
          <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 2, fontFamily: "var(--font-mono)" }}>
            {tr("argo.depthRange", { min: fmt(minV), max: fmt(maxV), unit, pmin: fmt(minP, 0), pmax: fmt(maxP, 0) })}
          </div>
        </>
      )}
    </div>
  );
}

export default function ArgoView() {
  const t = useCatalog(P6B_MARITIME_TEXT, "p6bMaritime");
  const [data, setData] = useState<ArgoFloatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [ocean, setOcean] = useState<string>("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Record<string, ArgoProfilesResponse>>({});
  const [profileError, setProfileError] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setExpanded(null);
    fetchArgoFloats(ocean ? { ocean } : {})
      .then((d) => { if (alive) { setData(d); setLoading(false); } })
      .catch((e: unknown) => {
        if (!alive) return;
        setData(null);
        setError(errText(e, at("argo.fetchFailed")));
        setLoading(false);
      });
    return () => { alive = false; };
  }, [ocean]);

  const loadProfiles = (wmo: string) => {
    if (profiles[wmo]) return;
    setProfileError((prev) => ({ ...prev, [wmo]: "" }));
    fetchArgoProfiles(wmo)
      .then((d) => setProfiles((prev) => ({ ...prev, [wmo]: d })))
      .catch((e: unknown) => setProfileError((prev) => ({ ...prev, [wmo]: errText(e, at("argo.profileUnavailable")) })));
  };

  const toggle = (wmo: string, lat: number | null, lon: number | null) => {
    const isOpen = expanded === wmo;
    setExpanded(isOpen ? null : wmo);
    if (!isOpen) {
      if (lat !== null && lon !== null) useMapStore.getState().flyTo(lat, lon, 5);
      loadProfiles(wmo);
    }
  };

  return (
    <div style={{ fontSize: 12 }}>
      <div className="section-label" style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", marginBottom: 6 }}>
        {t("argo.title")}
      </div>

      <label style={{ display: "block", fontSize: 10.5, color: "var(--text-3)", marginBottom: 6 }}>
        {t("argo.oceanFilter")}
        <select
          aria-label={t("argo.oceanFilter")}
          value={ocean}
          onChange={(e) => setOcean(e.target.value)}
          style={{ display: "block", width: "100%", marginTop: 3, fontSize: 10.5, padding: "3px 5px" }}
        >
          <option value="">{t("argo.all")}</option>
          {OCEAN_OPTIONS.map((v) => <option key={v} value={v}>{t(P6B_ARGO_OCEAN_KEY[v])}</option>)}
        </select>
      </label>

      {data?.note && (
        <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginBottom: 6 }}>
          {data.note}
        </div>
      )}

      {loading && !data && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{t("argo.loading")}</div>}
      {error && <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{error}</div>}

      {data && !error && (
        <>
          <div style={{ fontSize: 10.5, color: "var(--text-2)", marginBottom: 5 }}>
            {t("argo.activeFloats")} <strong>{data.count.toLocaleString("zh-CN")}</strong>
          </div>
          <div style={{ maxHeight: 340, overflowY: "auto", border: "1px solid var(--border-2)" }}>
            {data.floats.map((f) => {
              const locatable = f.lat !== null && f.lon !== null;
              const isOpen = expanded === f.wmo;
              const prof = profiles[f.wmo];
              return (
                <div key={f.wmo}>
                  <button
                    type="button" aria-expanded={isOpen}
                    onClick={() => toggle(f.wmo, f.lat, f.lon)}
                    style={{
                      display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
                      padding: "5px 7px", font: "inherit", fontSize: 10.5,
                      background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
                      cursor: "pointer", color: "var(--text-2)",
                    }}
                  >
                    <span style={{ width: 12, flexShrink: 0, color: "var(--text-3)" }}>{isOpen ? "▾" : "▸"}</span>
                    <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", fontFamily: "var(--font-mono)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      WMO {f.wmo}
                    </span>
                    <span style={{ flexShrink: 0, color: "var(--text-3)" }}>
                      {f.ocean ?? "—"} · {f.last_date ?? "—"} · {f.institution ?? "—"}
                    </span>
                    <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)" }}>
                      {locatable ? `(${fmt(f.lat)}, ${fmt(f.lon)})` : t("argo.noCoordinates")}
                    </span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: "6px 8px 8px", background: "var(--bg-2, #10161f)", borderBottom: "1px solid var(--border-2)" }}>
                      {profileError[f.wmo] && <div style={{ fontSize: 10, color: "var(--critical)" }}>{profileError[f.wmo]}</div>}
                      {!prof && !profileError[f.wmo] && <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("argo.loadingProfile")}</div>}
                      {prof && (
                        <>
                          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>{t("argo.recentProfiles", { count: prof.count })}</div>
                          {prof.profiles.map((p) => (
                            <div key={p.dateTime} style={{ padding: "4px 0", borderTop: "1px solid var(--border-2)" }}>
                              <div style={{ fontSize: 9.5, color: "var(--text-1)", fontFamily: "var(--font-mono)" }}>
                                {p.dateTime} · ({fmt(p.lat)}, {fmt(p.lon)})
                              </div>
                              <div style={{ display: "flex", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
                                <ProfileChart points={p.points} field="temp" color="var(--high, #ff9d4d)" label={t("argo.tempProfile")} unit="°C" tr={t} />
                                <ProfileChart points={p.points} field="psal" color="var(--info, #4db8ff)" label={t("argo.psalProfile")} unit="PSU" tr={t} />
                              </div>
                            </div>
                          ))}
                        </>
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
        {data?.attribution || t("argo.attribution")}
      </div>
    </div>
  );
}
