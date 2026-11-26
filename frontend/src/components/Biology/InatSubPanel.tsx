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
 *
 * 文案：三语走 i18n/catalogs/biologyPanelUi（BIOLOGY_INAT_TEXT，复用
 * BIOLOGY_PANEL_TEXT 的缺失/图片失败文案）+ useCatalog 渲染期取文案，
 * 模块顶层只放语言无关的结构常量；数字与日期走 Intl；学名保留拉丁名。
 */

import { useCallback, useState } from "react";
import {
  fetchInatObservations,
  type InatObservation, type InatObservationResponse, type InatQualityGrade,
} from "../../api/inat";
import { useCatalog } from "../../i18n/catalog";
import { formatDateTime, formatNumber, useLanguage, type Language } from "../../i18n";
import { BIOLOGY_INAT_TEXT, BIOLOGY_PANEL_TEXT } from "../../i18n/catalogs/biologyPanelUi";

const MAX_ROWS = 20;

/** 缺失（null/undefined/空串）→ `—`；0 照常显示。 */
function text(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === "" ? "—" : String(v);
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

/**
 * 观测日期（iNat 给 `YYYY-MM-DD`）→ 本地日期文本。
 * 按年月日重建本地日期，避免 `new Date("2026-10-12")` 当 UTC 造成跨时区差一天。
 */
function dateText(v: string | null | undefined, lang: Language): string {
  if (!v) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
  if (!m) return v;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!Number.isFinite(d.getTime())) return v;
  return formatDateTime(d, lang, { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** quality_grade → 徽章文案 id（渲染期查表）与色（分级自证，非权威）。 */
function gradeBadge(grade: string | null): { id: string; color: string } {
  switch (grade) {
    case "research": return { id: "badgeResearch", color: "var(--live)" };
    case "needs_id": return { id: "badgeNeedsId", color: "var(--text-3)" };
    case "casual": return { id: "badgeCasual", color: "var(--amber)" };
    default: return { id: "badgeUnknown", color: "var(--text-3)" };
  }
}

/** 任一模糊化标记为真 → 提示坐标是公开版。 */
function coordObfuscated(r: InatObservation): boolean {
  return r.obscured
    || r.geoprivacy === "obscured" || r.geoprivacy === "private"
    || r.taxon_geoprivacy === "obscured" || r.taxon_geoprivacy === "private";
}

/** 分级筛选选项：value 为上游参数，id 为文案键。 */
const GRADE_OPTIONS: { value: InatQualityGrade; id: string }[] = [
  { value: "any", id: "gradeAny" },
  { value: "research", id: "gradeResearch" },
  { value: "needs_id", id: "gradeNeedsId" },
  { value: "casual", id: "gradeCasual" },
];

export default function InatSubPanel() {
  const tx = useCatalog(BIOLOGY_INAT_TEXT, "biologyPanel");
  const txCommon = useCatalog(BIOLOGY_PANEL_TEXT, "biologyPanel");
  const language = useLanguage();

  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState<InatQualityGrade>("any");
  /** 加载失败的缩略图下标（逐张隐藏并回显占位，不冒充有效图）。 */
  const [brokenPhotos, setBrokenPhotos] = useState<ReadonlySet<number>>(new Set());
  const [data, setData] = useState<InatObservationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** cc-by-nc → CC-BY-NC（显示用）；未选许可 → 未标注（保留所有权利）。 */
  const licenseLabel = (code: string | null): string => code ? code.toUpperCase() : tx("licenseMissing");

  const runSearch = useCallback((name: string, gradeValue: InatQualityGrade) => {
    const q = name.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    setData(null);
    setBrokenPhotos(new Set());
    fetchInatObservations({ taxon_name: q, quality_grade: gradeValue, limit: MAX_ROWS })
      .then((d) => setData(d))
      .catch((e: unknown) => setError(errText(e, tx("errSearchUnavailable"))))
      .finally(() => setLoading(false));
  }, [tx]);

  const rows = data?.results ?? [];
  const count = data?.count ?? null;

  return (
    <div>
      {/* ── 页头口径 ── */}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.7, marginTop: 10 }}>
        {tx("headerDisclaimer")}
      </div>

      {/* ── 检索 ── */}
      <div className="section-label" style={{ marginTop: 10 }}>{tx("sectionSearch")}</div>
      <form
        onSubmit={(e) => { e.preventDefault(); runSearch(query, grade); }}
        style={{ display: "flex", gap: 4 }}
      >
        <input
          aria-label={tx("inputAriaScientific")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tx("inputPlaceholder")}
          style={{
            flex: 1, minWidth: 0, fontSize: 10.5, padding: "4px 6px",
            background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        />
        <select
          aria-label={tx("selectAriaGrade")}
          value={grade}
          onChange={(e) => setGrade(e.target.value as InatQualityGrade)}
          style={{
            fontSize: 10, padding: "4px 2px", font: "inherit",
            background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        >
          {GRADE_OPTIONS.map((g) => (
            <option key={g.value} value={g.value}>{tx(g.id)}</option>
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
          {loading ? tx("btnSearching") : tx("btnSearch")}
        </button>
      </form>

      {error && (
        <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>{error}</div>
      )}

      {data && !error && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 10, color: "var(--text-2)" }}>
            {tx("matchedCount", { v: count == null ? "—" : formatNumber(count, language) })}
          </div>

          {rows.length === 0 ? (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
              {tx("noMatch")}
            </div>
          ) : (
            <div style={{ marginTop: 3, border: "1px solid var(--border-2)" }}>
              {rows.map((r, i) => {
                const badge = gradeBadge(r.quality_grade);
                const hasCoord = r.lat != null && r.lon != null;
                const fuzzy = coordObfuscated(r);
                const license = licenseLabel(r.license_code);
                return (
                  <div key={r.id ?? `inat-${i}`} style={{ borderBottom: "1px solid var(--border-2)", padding: "4px 6px" }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {r.photo_url && !brokenPhotos.has(i) && (
                        <img
                          src={r.photo_url}
                          alt={r.scientific_name ?? tx("photoAlt")}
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
                          title={txCommon("imageBroken")}
                          style={{
                            width: 42, height: 42, flexShrink: 0, display: "flex",
                            alignItems: "center", justifyContent: "center",
                            border: "1px solid var(--border-2)", fontSize: 8, color: "var(--text-3)",
                          }}
                        >
                          {tx("photoFailedShort")}
                        </div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", fontSize: 10 }}>
                          <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {text(r.scientific_name)}
                          </span>
                          <span
                            title={tx("badgeTitle")}
                            style={{
                              border: `1px solid ${badge.color}`, color: badge.color,
                              padding: "0 4px", fontSize: 9, lineHeight: 1.7, flexShrink: 0,
                            }}
                          >
                            {tx(badge.id)}
                          </span>
                          {r.captive && (
                            <span style={{ color: "var(--text-3)", fontSize: 9 }}>{tx("captive")}</span>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>
                          <span>{dateText(r.observed_on, language)}</span>
                          <span title={tx("contributorTitle", { license })}>
                            {tx("contributorLicense", { user: text(r.user_login), license })}
                          </span>
                          {r.identifications_count != null && r.identifications_count > 0 && (
                            <span>{tx("identifications", { n: formatNumber(r.identifications_count, language) })}</span>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>
                          <span>{tx("commonName", { v: r.common_name || text(r.place_guess) })}</span>
                          <span>{hasCoord ? `${r.lat?.toFixed(4)}, ${r.lon?.toFixed(4)}` : txCommon("noCoords")}</span>
                          {fuzzy && (
                            <span style={{ color: "var(--amber)" }}>
                              {tx("coordsFuzzy", {
                                reason: r.taxon_geoprivacy === "obscured" || r.taxon_geoprivacy === "private"
                                  ? tx("fuzzyReasonTaxon")
                                  : r.geoprivacy ? tx("fuzzyReasonObserver") : tx("fuzzyReasonPrecision"),
                              })}
                            </span>
                          )}
                        </div>
                        {r.photo_attribution && (
                          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 1, overflowWrap: "anywhere" }}>
                            {tx("photoAttribution", { v: r.photo_attribution })}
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
