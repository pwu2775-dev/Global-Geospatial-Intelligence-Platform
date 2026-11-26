/**
 * 海事页 · 芬兰 AIS：Digitraffic/Fintraffic 芬兰经济区实时船位（官方**实测**，约每分钟更新）。
 *
 * 与 AISStream（全球、无实测时限）互补——这里只是芬兰水域，**不是全球**，页脚必须写明。
 * 上游失败时后端把 `available: false` 放顶层、`error` 放 `meta.error`：此时必须显示该错误，
 * 绝不能渲染成「0 艘船」（那是「没有船」的意思，与「取不到数」完全不同）。
 */

import { useCallback, useEffect, useState } from "react";
import { textOf, useCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_MARITIME_TEXT } from "../../i18n/catalogs/p6bMaritime";
import { fetchFinlandAis, type FinlandAisResponse } from "../../api/marineEnergy";
import { useMapStore } from "../../store/mapStore";

const MAX_ROWS = 200;

const at = (id: string) => textOf(currentLanguage(), P6B_MARITIME_TEXT[id], "p6bMaritime", id);

function fmt(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

export default function FinnishAisView() {
  const t = useCatalog(P6B_MARITIME_TEXT, "p6bMaritime");
  const [data, setData] = useState<FinlandAisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchFinlandAis()
      .then((d) => setData(d))
      .catch((e: unknown) => {
        const err = e as { response?: { data?: { meta?: { error?: string }; error?: string } }; message?: string };
        setError(err?.response?.data?.meta?.error || err?.response?.data?.error || err?.message || at("fa.requestFailed"));
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // 失败有两种形态：请求 reject（error 已置）或 200 但顶层 available=false
  const unavailable = data ? (data.available === false || data.meta?.available === false) : false;
  const shownError = error || (unavailable ? (data?.meta?.error || t("fa.unavailable")) : null);
  const ok = data !== null && !shownError;

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 10.5, color: "var(--text-2)" }}>
          {ok
            ? <>{t("fa.activePrefix")}<strong>{(data!.meta?.count ?? data!.features.length).toLocaleString("zh-CN")}</strong>{t("fa.activeSuffix", { time: data!.dataUpdatedTime ?? "—" })}</>
            : t("fa.title")}
        </span>
        <button
          type="button" onClick={load} disabled={loading}
          style={{
            flexShrink: 0, padding: "3px 10px", font: "inherit", fontSize: 10.5,
            cursor: loading ? "default" : "pointer", background: "transparent",
            color: "var(--text-2)", border: "1px solid var(--border-2)",
          }}
        >
          {loading ? t("fa.refreshing") : t("fa.refresh")}
        </button>
      </div>

      {/* 失败态：只给错误，绝不出现「0 艘」 */}
      {shownError && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>{shownError}</div>
      )}

      {loading && !data && !shownError && (
        <div style={{ fontSize: 11, color: "var(--text-3)" }}>{t("fa.loading")}</div>
      )}

      {ok && (
        <>
          <div style={{ maxHeight: 340, overflowY: "auto", border: "1px solid var(--border-2)" }}>
            {data!.features.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--text-3)", padding: "8px 6px" }}>{t("fa.empty")}</div>
            )}
            {data!.features.slice(0, MAX_ROWS).map((f, i) => {
              const locatable = Array.isArray(f.coordinates) && f.coordinates.length >= 2;
              return (
                <button
                  key={`${f.mmsi ?? "?"}-${i}`}
                  type="button" disabled={!locatable}
                  title={locatable ? t("fa.locate") : t("fa.noPosition")}
                  onClick={locatable ? () => useMapStore.getState().flyTo(f.coordinates[1], f.coordinates[0], 8) : undefined}
                  style={{
                    display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
                    padding: "5px 7px", font: "inherit", fontSize: 10.5,
                    background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
                    cursor: locatable ? "pointer" : "default", color: "var(--text-2)",
                  }}
                >
                  <span style={{ width: 78, flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--accent-hi)" }}>{f.mmsi ?? "—"}</span>
                  <span style={{ width: 64, flexShrink: 0, color: "var(--text-3)" }}>{f.navStatName}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>{t("fa.speed", { v: fmt(f.sog) })}</span>
                  <span style={{ flexShrink: 0 }}>{t("fa.course", { v: fmt(f.cog) })}</span>
                </button>
              );
            })}
          </div>
          {data!.features.length > MAX_ROWS && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
              {t("fa.limited", { max: MAX_ROWS, total: data!.features.length.toLocaleString("zh-CN") })}
            </div>
          )}
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {t("fa.note")}
        {data?.meta?.note ? ` ${data.meta.note}` : ""}
      </div>
    </div>
  );
}
