/**
 * 生物面板子页「公民科学 · iNaturalist」：社区复核的物种观测检索。
 *
 * 诚实口径（页头原样告知用户）：
 *   · 鉴定由社区复核，`quality_grade` 是 iNaturalist 的**社区共识分级**，不是官方
 *     权威结论：research 研究级 / needs_id 待鉴定 / casual 未达流通条件（含未鉴定、
 *     精度不足、圈养等）——必须逐条显示，不得把 casual 冒充可靠鉴定；
 *   · 受威胁物种坐标是 iNat 公开版（官方模糊化），obscured/geoprivacy/
 *     taxon_geoprivacy 任一标记即显「坐标已模糊」提示；
 *   · 许可来自贡献者自选：缺失为 null（保留所有权利），如实显示不冒充自由许可；
 *   · 公民科学覆盖有强人类活动偏差；缺失显示 `—`，无坐标显示「无坐标」，不写 0。
 */

import { useCallback, useRef, useState } from "react";
import {
  fetchInatObservations,
  type InatObservation, type InatObservationResponse, type InatQualityGrade,
} from "../../api/inat";

const MAX_ROWS = 20;

/** 缺失（null/undefined/空串）→ `—`；0 照常显示。 */
function text(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === "" ? "—": String(v);
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

/** quality_grade → 徽章文案与色（分级自证，非权威）。 */
function gradeBadge(grade: string | null): { label: string; color: string } {
  switch (grade) {
    case "research": return { label: "研究级", color: "var(--live)" };
    case "needs_id": return { label: "待鉴定", color: "var(--text-3)" };
    case "casual": return { label: "非研究级", color: "var(--amber)" };
    default: return { label: "未知分级", color: "var(--text-3)" };
  }
}

/** cc-by-nc → CC-BY-NC（显示用）；未选许可 → 未标注（保留所有权利）。 */
function licenseLabel(code: string | null): string {
  if (!code) return "未标注许可（保留所有权利）";
  return code.toUpperCase();
}

/** 任一模糊化标记为真 → 提示坐标是公开版。 */
function coordObfuscated(r: InatObservation): boolean {
  return r.obscured
    || r.geoprivacy === "obscured" || r.geoprivacy === "private"
    || r.taxon_geoprivacy === "obscured" || r.taxon_geoprivacy === "private";
}

const GRADE_OPTIONS: { value: InatQualityGrade; label: string }[] = [
  { value: "any", label: "全部分级" },
  { value: "research", label: "仅研究级" },
  { value: "needs_id", label: "仅待鉴定" },
  { value: "casual", label: "仅非研究级" },
];

export default function InatSubPanel() {
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState<InatQualityGrade>("any");
  /** 加载失败的缩略图下标（逐张隐藏并回显占位，不冒充有效图）。 */
  const [brokenPhotos, setBrokenPhotos] = useState<ReadonlySet<number>>(new Set());
  const [data, setData] = useState<InatObservationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryRef = useRef(""); queryRef.current = query;
  const gradeRef = useRef(grade); gradeRef.current = grade;

  const runSearch = useCallback(() => {
    const name = queryRef.current.trim();
    if (!name) return;
    setLoading(true);
    setError(null);
    setData(null);
    setBrokenPhotos(new Set());
    fetchInatObservations({ taxon_name: name, quality_grade: gradeRef.current, limit: MAX_ROWS })
      .then((d) => setData(d))
      .catch((e: unknown) => setError(errText(e, "iNaturalist 观测不可用")))
      .finally(() => setLoading(false));
  }, []);

  const rows = data?.results ?? [];
  const count = data?.count ?? null;

  return (
    <div>
      {/* ── 页头口径 ── */}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.7, marginTop: 10 }}>
        iNaturalist 是公民科学观测库（免密钥）：普通人拍照、社区复核鉴定。
        「研究级/待鉴定/非研究级」是 iNat 社区共识分级，**不是官方权威结论**，逐条随记录展示；
        受威胁物种返回的坐标是官方模糊化后的公开版（会标注「坐标已模糊」）；
        许可未选即「保留所有权利」，如实显示。覆盖有人类活动偏差，不代表完整分布。
      </div>

      {/* ── 检索 ── */}
      <div className="section-label" style={{ marginTop: 10 }}>观测检索</div>
      <form
        onSubmit={(e) => { e.preventDefault(); runSearch(); }}
        style={{ display: "flex", gap: 4 }}
      >
        <input
          aria-label="物种学名（iNaturalist）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="拉丁学名，如 Chelonia mydas"
          style={{
            flex: 1, minWidth: 0, fontSize: 10.5, padding: "4px 6px",
            background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        />
        <select
          aria-label="鉴定分级筛选"
          value={grade}
          onChange={(e) => setGrade(e.target.value as InatQualityGrade)}
          style={{
            fontSize: 10, padding: "4px 2px", font: "inherit",
            background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        >
          {GRADE_OPTIONS.map((g) => (
            <option key={g.value} value={g.value}>{g.label}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          style={{
            fontSize: 10, padding: "4px 9px", font: "inherit",
            border: "1px solid var(--border-2)", background: "var(--bg-2)",
            color: "var(--text-1)", cursor: "pointer",
          }}
        >
          {loading ? "检索中…" : "检索"}
        </button>
      </form>

      {error && (
        <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>{error}</div>
      )}

      {data && !error && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 10, color: "var(--text-2)" }}>匹配观测：{count == null ? "—" : count.toLocaleString()}</div>

          {rows.length === 0 ? (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
              上游确认该检索零命中（可能拼写不支持；iNat 覆盖人群偏差大，稀有种未必有观测）。
            </div>
          ) : (
            <div style={{ marginTop: 3, border: "1px solid var(--border-2)" }}>
              {rows.map((r, i) => {
                const badge = gradeBadge(r.quality_grade);
                const hasCoord = r.lat != null && r.lon != null;
                const fuzzy = coordObfuscated(r);
                return (
                  <div key={r.id ?? `inat-${i}`} style={{ borderBottom: "1px solid var(--border-2)", padding: "4px 6px" }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {r.photo_url && !brokenPhotos.has(i) && (
                        <img
                          src={r.photo_url}
                          alt={r.scientific_name ?? "观测照片"}
                          loading="lazy"
                          onError={() => setBrokenPhotos((prev) => new Set(prev).add(i))}
                          style={{
                            width: 42, height: 42, objectFit: "cover", flexShrink: 0,
                            border: "1px solid var(--border-2)", background: "var(--bg-1)",
                          }}
                        />
                      )}
                      {r.photo_url && brokenPhotos.has(i) && (
                        <div
                          title="图片加载失败"
                          style={{
                            width: 42, height: 42, flexShrink: 0, display: "flex",
                            alignItems: "center", justifyContent: "center",
                            border: "1px solid var(--border-2)", fontSize: 8, color: "var(--text-3)",
                          }}
                        >
                          失败
                        </div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", fontSize: 10 }}>
                          <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {text(r.scientific_name)}
                          </span>
                          <span
                            title="iNaturalist 社区共识分级，不是官方权威鉴定"
                            style={{
                              border: `1px solid ${badge.color}`, color: badge.color,
                              padding: "0 4px", fontSize: 9, lineHeight: 1.7, flexShrink: 0,
                            }}
                          >
                            {badge.label}
                          </span>
                          {r.captive && (
                            <span style={{ color: "var(--text-3)", fontSize: 9 }}>圈养/栽培</span>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>
                          <span>{text(r.observed_on)}</span>
                          <span title={`贡献者（许可：${licenseLabel(r.license_code)}）`}>
                            @{text(r.user_login)} · 许可：{licenseLabel(r.license_code)}
                          </span>
                          {r.identifications_count != null && r.identifications_count > 0 && (
                            <span>鉴定 {r.identifications_count} 次</span>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>
                          <span>
                            {r.common_name ? `常用名：${r.common_name}` : (r.place_guess ? text(r.place_guess) : "常用名：—")}
                          </span>
                          <span>{hasCoord ? `${r.lat?.toFixed(4)}, ${r.lon?.toFixed(4)}` : "无坐标"}</span>
                          {fuzzy && (
                            <span style={{ color: "var(--amber)" }}>
                              坐标已模糊（{r.taxon_geoprivacy === "obscured" || r.taxon_geoprivacy === "private" ? "物种保护策略" : r.geoprivacy ? "观察者隐私设置" : "位置精度策略"}，公开版坐标）
                            </span>
                          )}
                        </div>
                        {r.photo_attribution && (
                          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 1, overflowWrap: "anywhere" }}>
                            照片：{r.photo_attribution}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {data.attribution && (
            <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>{data.attribution}</div>
          )}
        </div>
      )}
    </div>
  );
}
