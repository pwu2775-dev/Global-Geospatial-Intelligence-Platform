/**
 * 右键地图「查询附近物种（GBIF · 50 km）」的结果弹窗：
 *   · 消费 bioStore.nearbyRequest（一次性请求，消费前不清空，取到 lat/lon 后取）。
 *   · 复用 /gbif/search?lat&lon&radius_km（GBIF 出现记录，免密钥聚合库）。
 *   · 每行「查看详情」：先按学名调 /gbif/species/{name} 拿 taxonKey，命中后写入
 *     bioStore.pendingSelection 并请求打开侧栏「生物」Tab；匹配失败（如俗名/别名）
 *     如实提示，不硬跳。
 *
 * 诚实口径：记录多寡反映采样强度，不代表该点周边物种的完整清单；
 * count=-1 显示「未精确计数」；无坐标行照常展示（不飞图）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Bird, X } from "lucide-react";
import { useBioStore } from "../../store/bioStore";
import { useUIStore } from "../../store/uiStore";
import { fetchGbifSearch, fetchGbifSpecies, type GbifSearchResponse } from "../../api/naturalObservations";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_POPUPS } from "../../i18n/catalogs/p6aMapPopups";

const MAX_ROWS = 15;

/** 缺失（null/undefined/空串）→ `—`；0 照常显示。 */
function text(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === "" ? "—" : String(v);
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

export default function BioNearbyPopup() {
  const request = useBioStore((s) => s.nearbyRequest);
  const [data, setData] = useState<GbifSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 学名→taxonKey 匹配中的行 key / 匹配失败的提示文案。 */
  const [matching, setMatching] = useState<string | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);
  const reqRef = useRef(request); reqRef.current = request;
  const aliveRef = useRef(true);
  const tx = useCatalog(P6A_MAP_POPUPS, "p6aMapPopups");

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    if (!request) return;
    let alive = true;
    setData(null);
    setError(null);
    setMatchError(null);
    setMatching(null);
    setLoading(true);
    fetchGbifSearch({ lat: request.lat, lon: request.lon, radius_km: request.radius_km, limit: 50 })
      .then((d) => { if (alive && reqRef.current === request) setData(d); })
      .catch((e: unknown) => {
        if (alive && reqRef.current === request) setError(errText(e, tx("bioGbifUnavailable")));
      })
      .finally(() => { if (alive && reqRef.current === request) setLoading(false); });
    return () => { alive = false; };
  }, [request]);

  const close = useCallback(() => {
    useBioStore.getState().clearNearbyRequest();
    setData(null);
    setError(null);
    setMatchError(null);
    setMatching(null);
  }, []);

  const openDetail = useCallback((scientificName: string | null) => {
    if (!scientificName) return;
    setMatching(scientificName);
    setMatchError(null);
    fetchGbifSpecies(scientificName)
      .then((m) => {
        if (!aliveRef.current) return;
        setMatching(null);
        const key = m.taxonKey ?? null;
        if (typeof key === "number" && Number.isFinite(key)) {
          useBioStore.getState().setPendingSelection({ key, label: scientificName });
          useUIStore.setState({ sidebarTab: "bio" });
          close();
        } else {
          setMatchError(tx("bioGbifNoMatch", { name: scientificName }));
        }
      })
      .catch((e: unknown) => {
        if (!aliveRef.current) return;
        setMatching(null);
        setMatchError(errText(e, tx("bioGbifTaxonomyUnavailable")));
      });
  }, [close, tx]);

  if (!request) return null;

  const count = data?.count ?? null;
  const countText = count === -1 ? tx("bioCountApprox") : count == null ? "—" : count.toLocaleString();

  return (
    <div
      aria-label={tx("bioAriaNearby")}
      style={{
        position: "fixed", top: 12, right: 12, width: 320, maxWidth: "calc(calc(100 * var(--zvw)) - 24px)",
        zIndex: 55, border: "1px solid var(--border-2)", background: "var(--bg-1)",
        padding: "8px 10px", boxShadow: "0 6px 24px rgba(0,0,0,0.4)",
        maxHeight: "calc(calc(100 * var(--zvh)) - 24px)", overflowY: "auto", color: "var(--text-1)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Bird size={13} strokeWidth={1.8} aria-hidden="true" />
        <span style={{ fontSize: 11, fontWeight: 700, flex: 1 }}>
          {tx("bioTitle", { km: request.radius_km })}
        </span>
        <button
          type="button"
          aria-label={tx("bioClose")}
          onClick={close}
          style={{ border: 0, background: "transparent", color: "var(--text-3)", cursor: "pointer", padding: 2, font: "inherit", lineHeight: 1 }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
        {tx("bioQueryHint", { lat: request.lat.toFixed(4), lon: request.lon.toFixed(4), km: request.radius_km })}
        {tx("bioSamplingNote")}
      </div>

      {error && <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>{error}</div>}
      {!error && loading && (
        <div role="status" style={{ fontSize: 10, color: "var(--text-3)", marginTop: 5 }}>{tx("bioLoading")}</div>
      )}
      {!error && data && (
        <div style={{ marginTop: 5, fontSize: 10 }}>
          <div style={{ color: "var(--text-2)" }}>
            {tx("bioMatchCount", { n: countText })}
            {data.endOfRecords ? tx("bioEndOfRecords") : ""}
          </div>
          {data.results.length === 0 ? (
            <div style={{ color: "var(--text-3)", marginTop: 2, fontSize: 9.5 }}>
              {tx("bioNoObservations")}
            </div>
          ) : (
            <div style={{ marginTop: 3, border: "1px solid var(--border-2)" }}>
              {data.results.slice(0, MAX_ROWS).map((r, i) => (
                <div
                  key={r.key ?? `nearby-${i}`}
                  style={{
                    display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap",
                    padding: "3px 6px", borderBottom: "1px solid var(--border-2)",
                  }}
                >
                  <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {text(r.scientificName)}
                  </span>
                  <span style={{ color: "var(--text-3)", fontSize: 9 }}>{text(r.country)} · {text(r.eventDate)}</span>
                  <span style={{ flex: 1 }} />
                  <button
                    type="button"
                    disabled={!r.scientificName || matching === r.scientificName}
                    onClick={() => openDetail(r.scientificName)}
                    title={tx("bioDetailHint")}
                    style={{
                      border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)",
                      font: "inherit", fontSize: 9, padding: "1px 6px", cursor: "pointer", flexShrink: 0,
                    }}
                  >
                    {matching === r.scientificName ? tx("bioMatching") : tx("bioViewDetail")}
                  </button>
                </div>
              ))}
              {data.results.length > MAX_ROWS && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
                  {tx("bioOnlyFirst", { n: MAX_ROWS })}
                </div>
              )}
            </div>
          )}
          {matchError && (
            <div role="alert" style={{ fontSize: 9.5, color: "var(--critical)", marginTop: 4 }}>{matchError}</div>
          )}
          {data.attribution && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>{data.attribution}</div>
          )}
        </div>
      )}
    </div>
  );
}
