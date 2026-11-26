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
import { useI18n } from "../../i18n/createI18n";
import { useCatalog } from "../../i18n/catalog";
import { MARITIME_UI, BUOY_TYPE_KEY } from "../../i18n/catalogs/maritimeUi";

const TYPE_KEYS = ["buoy", "fixed", "dart", "oilrig", "tao", "usv", "other"] as const;

const FIELD_ORDER = ["WDIR", "WSPD", "GST", "WVHT", "DPD", "APD", "MWD",
  "PRES", "PTDY", "ATMP", "WTMP", "DEWP", "VIS", "TIDE"];
const FIELD_KEY: Record<string, string> = {
  WDIR: "fieldWDIR", WSPD: "fieldWSPD", GST: "fieldGST", WVHT: "fieldWVHT",
  DPD: "fieldDPD", APD: "fieldAPD", MWD: "fieldMWD", PRES: "fieldPRES",
  PTDY: "fieldPTDY", ATMP: "fieldATMP", WTMP: "fieldWTMP", DEWP: "fieldDEWP",
  VIS: "fieldVIS", TIDE: "fieldTIDE",
};
const FIELD_UNITS: Record<string, string> = {
  WDIR: "degT", WSPD: "m/s", GST: "m/s", WVHT: "m", DPD: "s", APD: "s", MWD: "degT",
  PRES: "hPa", PTDY: "hPa", ATMP: "degC", WTMP: "degC", DEWP: "degC", VIS: "nmi", TIDE: "ft",
};

function fmt(v: number | null | undefined, locale: string, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString(locale, { maximumFractionDigits: digits });
}

export default function BuoysView() {
  const { language } = useI18n();
  const t = useCatalog(MARITIME_UI, "maritime");
  const locale = language === "en" ? "en" : language === "ja" ? "ja-JP" : "zh-CN";
  const nf = new Intl.NumberFormat(locale);
  const TYPE_KEY_BY_ID: Record<string, string> = {
    buoy: "typeBuoy", fixed: "typeFixed", dart: "typeDart",
    oilrig: "typeOilrig", tao: "typeTao", usv: "typeUsv", other: "typeOther",
  };
  const typeLabelOf = (k: string) => t(TYPE_KEY_BY_ID[k] ?? "typeOther");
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
        setError(err?.response?.data?.error || err?.message || t("requestFailed"));
        setLoading(false);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typesKey]);

  const toggleType = (k: string) =>
    setTypes((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const typeLabel = types.length === 0
    ? t("allTypes")
    : types.map(typeLabelOf).join("/");

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 10.5, color: "var(--text-2)" }}>
          {data && !error
            ? <>{t("stationCountUpdated", { count: nf.format(data.count), time: data.updated ?? "—" })}</>
            : t("ndbcHeader")}
        </span>
      </div>

      <div style={{ position: "relative", marginBottom: 6 }}>
        <button
          type="button" aria-label={t("typeFilter")} onClick={() => setOpen((o) => !o)}
          style={{
            width: "100%", textAlign: "left", padding: "5px 7px", font: "inherit", fontSize: 10.5,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)", cursor: "pointer",
          }}
        >
          {t("stationType", { label: typeLabel })} {open ? "▲" : "▼"}
        </button>
        {open && (
          <div style={{
            display: "flex", flexWrap: "wrap", gap: 8, padding: "7px 8px", marginTop: 3,
            background: "var(--bg-2, #10161f)", border: "1px solid var(--border-2)",
          }}>
            {TYPE_KEYS.map((k) => (
              <label key={k} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, color: "var(--text-2)", cursor: "pointer" }}>
                <input type="checkbox" checked={types.includes(k)} onChange={() => toggleType(k)} /> {typeLabelOf(k)}
              </label>
            ))}
          </div>
        )}
      </div>

      {loading && !data && <div style={{ fontSize: 11, color: "var(--text-3)" }}>{t("loadingNdbc")}</div>}
      {error && <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{error}</div>}

      {data && !error && (
        <>
          <div style={{ maxHeight: 360, overflowY: "auto", border: "1px solid var(--border-2)" }}>
            {data.points.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 6px" }}>{t("noMatchingStations")}</div>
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
                    <span style={{ flexShrink: 0, color: "var(--text-3)" }}>{BUOY_TYPE_KEY[p.type_zh] ? t(BUOY_TYPE_KEY[p.type_zh]) : p.type_zh}</span>
                    <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-2)" }}>
                      {locatable ? `(${fmt(p.lat, locale)}, ${fmt(p.lon, locale)})` : t("noCoords")}
                    </span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: "6px 8px 8px", background: "var(--bg-2, #10161f)", borderBottom: "1px solid var(--border-2)" }}>
                      {obs ? (
                        <>
                          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>{t("obsTime", { time: obs.obs_time })}</div>
                          {FIELD_ORDER.map((k) => {
                            const v = obs.fields[k];
                            const unit = FIELD_UNITS[k];
                            return (
                              <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
                                <span style={{ color: "var(--text-3)" }}>{FIELD_KEY[k] ? t(FIELD_KEY[k]) : k}</span>
                                <span style={{ color: "var(--text-1)" }}>
                                  {v === null || v === undefined ? "—" : `${fmt(v, locale)}${unit ? ` ${unit}` : ""}`}
                                </span>
                              </div>
                            );
                          })}
                        </>
                      ) : (
                        <div style={{ fontSize: 10, color: "var(--text-3)" }}>{t("noObservation")}</div>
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
        {t("ndbcFootnote")}
        {data?.meta?.note ? ` ${data.meta.note}` : ""}
      </div>
    </div>
  );
}
