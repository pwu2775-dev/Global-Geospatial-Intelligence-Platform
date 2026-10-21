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

const MAX_ROWS = 15;
const DEFAULT_RADIUS = 50;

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
        if (alive && reqRef.current === request) setError(errText(e, "GBIF 出现记录不可用"));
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
          setMatchError(`GBIF 未匹配到「${scientificName}」的分类（backbone 无此学名）`);
        }
      })
      .catch((e: unknown) => {
        if (!aliveRef.current) return;
        setMatching(null);
        setMatchError(errText(e, "GBIF 分类匹配不可用"));
      });
  }, [close]);

  if (!request) return null;

  const count = data?.count ?? null;
  const countText = count === -1 ? "未精确计数（GBIF）" : count == null ? "—" : count.toLocaleString();

  return (
    <div
      aria-label="附近物种（GBIF）"
      style={{
        position: "fixed", top: 12, right: 12, width: 320, maxWidth: "calc(100vw - 24px)",
        zIndex: 55, border: "1px solid var(--border-2)", background: "var(--bg-1)",
        padding: "8px 10px", boxShadow: "0 6px 24px rgba(0,0,0,0.4)",
        maxHeight: "calc(100vh - 24px)", overflowY: "auto", color: "var(--text-1)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Bird size={13} strokeWidth={1.8} aria-hidden="true" />
        <span style={{ fontSize: 11, fontWeight: 700, flex: 1 }}>
          附近物种 · GBIF · {request.radius_km} km
        </span>
        <button
          type="button"
          aria-label="关闭附近物种弹窗"
          onClick={close}
          style={{ border: 0, background: "transparent", color: "var(--text-3)", cursor: "pointer", padding: 2, font: "inherit", lineHeight: 1 }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
        查询点 {request.lat.toFixed(4)}, {request.lon.toFixed(4)} 半径 {request.radius_km} km 内的出现记录。
        记录多寡反映采样强度，不代表该点周边的完整物种清单。
      </div>

      {error && <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>{error}</div>}
      {!error && loading && (
        <div role="status" style={{ fontSize: 10, color: "var(--text-3)", marginTop: 5 }}>查询中…</div>
      )}
      {!error && data && (
        <div style={{ marginTop: 5, fontSize: 10 }}>
          <div style={{ color: "var(--text-2)" }}>
            匹配记录：{countText}
            {data.endOfRecords ? " · 已到末页" : ""}
          </div>
          {data.results.length === 0 ? (
            <div style={{ color: "var(--text-3)", marginTop: 2, fontSize: 9.5 }}>
              上游确认该查询下暂无观测记录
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
                    title="按学名匹配 GBIF backbone 后打开侧栏「生物」分类详情"
                    style={{
                      border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)",
                      font: "inherit", fontSize: 9, padding: "1px 6px", cursor: "pointer", flexShrink: 0,
                    }}
                  >
                    {matching === r.scientificName ? "匹配中…" : "查看详情"}
                  </button>
                </div>
              ))}
              {data.results.length > MAX_ROWS && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
                  仅显示前 {MAX_ROWS} 条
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
