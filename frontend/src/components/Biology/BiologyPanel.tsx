/**
 * 「生物」侧栏主面板：GBIF 分类联想 → 分类详情 → 分类树（逐级下钻）。
 *
 * 诚实口径（页头原样告知用户）：
 *   · 这是开放观测/分类的**聚合库**，分类来自 **GBIF backbone**，**不是官方权威名录**；
 *   · 它**不代表某物种的完整分布**，也**不能**当作「某地没有该物种」的证据；
 *   · 俗名（vernacular）来自多方来源，可能不权威。
 *   · 缺失即缺失：`null` 显示 `—`，**绝不写 0**（`0` 是合法 key/值，照常显示）。
 *   · 上游失败显示错误，绝不渲染「0 条」冒充「没有该物种 / 未匹配」。
 *
 * 出现记录：面板内直接检索该分类的 GBIF 观测（复用 naturalObservations 的 fetchGbifSearch，
 * count=-1 显示「未精确计数」、无坐标显示「无坐标」、失败显示错误——不冒充「0 条」）；
 * 完整的按国家/时间/区域筛选仍在分析面板「生物多样性观测」。
 */

import { useEffect, useRef, useState } from "react";
import { Leaf } from "lucide-react";
import {
  fetchBioSuggest, fetchBioTaxonDetail, fetchBioChildren,
  type BioSuggestion, type BioTaxon, type BioTaxonDetailResponse, type BioChildrenResponse,
} from "../../api/bio";
import { fetchGbifSearch, type GbifSearchResponse } from "../../api/naturalObservations";

/** 俗名最多展示条数（其余折叠成一句计数）。 */
const MAX_VERNACULAR = 8;
/** 出现记录最多展示条数（提示完整列表见分析面板）。 */
const MAX_OCC_SHOWN = 20;

interface TrailNode {
  key: number;
  label: string;
}

type KeyedSuggestion = BioSuggestion & { key: number };

/** 分类 key 可能为 null；0 是合法值，不能用真假判断。 */
function isKeyed(s: BioSuggestion): s is KeyedSuggestion {
  return typeof s.key === "number" && Number.isFinite(s.key);
}

/** 缺失（null/undefined/空串）→ `—`；数字 0 原样显示。 */
function text(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === "" ? "—" : String(v);
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

function nodeLabel(s: KeyedSuggestion): string {
  return s.scientificName || s.canonicalName || String(s.key);
}

/** 分类链固定七级：缺失显示 `—`，不省略、不补 0。 */
const CHAIN_FIELDS = ["kingdom", "phylum", "class", "order", "family", "genus", "species"] as const;
type ChainField = (typeof CHAIN_FIELDS)[number];

function chainOf(taxon: BioTaxon): [ChainField, string][] {
  return CHAIN_FIELDS.map((field) => [field, text(taxon[field])]);
}

const btnBase = {
  font: "inherit",
  cursor: "pointer",
  border: "1px solid var(--border-2)",
  background: "var(--bg-2)",
  color: "var(--text-2)",
} as const;

export default function BiologyPanel() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<BioSuggestion[] | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  /** 学名联想零命中后走了 GBIF 全文检索回退（可按俗名匹配）。 */
  const [suggestFallback, setSuggestFallback] = useState(false);

  const [trail, setTrail] = useState<TrailNode[]>([]);
  const [detail, setDetail] = useState<BioTaxonDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [childrenData, setChildrenData] = useState<BioChildrenResponse | null>(null);
  const [childrenLoading, setChildrenLoading] = useState(false);
  const [childrenError, setChildrenError] = useState<string | null>(null);

  const [occurrences, setOccurrences] = useState<GbifSearchResponse | null>(null);
  const [occLoading, setOccLoading] = useState(false);
  const [occError, setOccError] = useState<string | null>(null);

  const currentKey = trail.length ? trail[trail.length - 1].key : null;
  const keyRef = useRef<number | null>(null);

  // 选中分类（或下钻到子分类）后拉详情；同时清掉上一级的子树。
  useEffect(() => {
    keyRef.current = currentKey;
    setChildrenData(null);
    setChildrenError(null);
    setChildrenLoading(false);
    setOccurrences(null);
    setOccError(null);
    setOccLoading(false);
    if (currentKey === null) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    let alive = true;
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    fetchBioTaxonDetail(currentKey)
      .then((d) => { if (alive) setDetail(d); })
      .catch((e: unknown) => {
        if (alive) setDetailError(errText(e, "GBIF 分类详情不可用"));
      })
      .finally(() => { if (alive) setDetailLoading(false); });
    return () => { alive = false; };
  }, [currentKey]);

  const runSuggest = () => {
    const q = query.trim();
    if (!q) {
      setSuggestError("请输入关键词");
      setSuggestions(null);
      return;
    }
    setSuggestError(null);
    setSuggestions(null);
    setSuggestFallback(false);
    setSuggestLoading(true);
    fetchBioSuggest(q)
      .then((res) => {
        setSuggestions(res?.suggestions ?? []);
        setSuggestFallback(res?.fallback === true);
      })
      .catch((e: unknown) => {
        setSuggestions(null);
        setSuggestError(errText(e, "GBIF 分类联想不可用"));
      })
      .finally(() => setSuggestLoading(false));
  };

  const pick = (s: BioSuggestion) => {
    if (!isKeyed(s)) return;
    setTrail([{ key: s.key, label: nodeLabel(s) }]);
  };

  const openChild = (c: BioSuggestion) => {
    if (!isKeyed(c)) return;
    setTrail((prev) => [...prev, { key: c.key, label: nodeLabel(c) }]);
  };

  const goUp = () => setTrail((prev) => prev.slice(0, Math.max(0, prev.length - 1)));
  const jumpTo = (index: number) => setTrail((prev) => prev.slice(0, index + 1));
  const clearSelection = () => setTrail([]);

  const loadChildren = () => {
    if (currentKey === null) return;
    const key = currentKey;
    setChildrenLoading(true);
    setChildrenError(null);
    setChildrenData(null);
    fetchBioChildren(key)
      .then((d) => {
        if (keyRef.current !== key) return;
        setChildrenData(d);
      })
      .catch((e: unknown) => {
        if (keyRef.current !== key) return;
        setChildrenData(null);
        setChildrenError(errText(e, "GBIF 分类子树不可用"));
      })
      .finally(() => {
        if (keyRef.current === key) setChildrenLoading(false);
      });
  };

  const runOccurrences = () => {
    if (currentKey === null) return;
    const key = currentKey;
    setOccLoading(true);
    setOccError(null);
    setOccurrences(null);
    fetchGbifSearch({ taxon_key: key, limit: 50 })
      .then((d) => {
        if (keyRef.current !== key) return;
        setOccurrences(d);
      })
      .catch((e: unknown) => {
        if (keyRef.current !== key) return;
        setOccurrences(null);
        setOccError(errText(e, "GBIF 出现记录不可用"));
      })
      .finally(() => {
        if (keyRef.current === key) setOccLoading(false);
      });
  };

  const usableSuggestions = suggestions ? suggestions.filter(isKeyed) : [];
  const skippedSuggestions = (suggestions?.length ?? 0) - usableSuggestions.length;

  const taxon = detail?.taxon ?? null;
  const chain = taxon ? chainOf(taxon) : [];
  const statusText = taxon ? text(taxon.status ?? taxon.taxonomicStatus) : "—";
  const higherValues = taxon?.higherClassificationMap
    ? Object.values(taxon.higherClassificationMap).filter((v) => typeof v === "string" && v.trim() !== "")
    : [];
  const vernaculars = (detail?.vernaculars ?? []).filter((v) => v.name);
  const shownVernaculars = vernaculars.slice(0, MAX_VERNACULAR);
  const usableChildren = (childrenData?.children ?? []).filter(isKeyed);
  const skippedChildren = (childrenData?.children.length ?? 0) - usableChildren.length;

  return (
    <div style={{ color: "var(--text-1)" }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Leaf size={12} strokeWidth={1.8} />生物多样性（GBIF）
      </div>
      <div style={{ fontSize: 9.5, lineHeight: 1.65, color: "var(--text-3)", marginTop: 4 }}>
        开放观测/分类聚合库，分类来自 GBIF backbone，非权威名录；不代表某物种完整分布，也不代表「某地没有该物种」；俗名来自多方来源，可能不权威。
      </div>

      {/* ── 分类联想搜索 ─────────────────────────────────────────────── */}
      <div className="section-label" style={{ marginTop: 12 }}>分类联想</div>
      <form
        onSubmit={(e) => { e.preventDefault(); runSuggest(); }}
        style={{ display: "flex", gap: 4 }}
      >
        <input
          aria-label="物种关键词"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="学名/俗名，如 Panthera tigris"
          style={{
            flex: 1, minWidth: 0, fontSize: 10.5, padding: "4px 6px",
            background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        />
        <button
          type="submit"
          disabled={suggestLoading}
          style={{ ...btnBase, fontSize: 10, padding: "4px 9px" }}
        >
          {suggestLoading ? "联想中…" : "联想"}
        </button>
      </form>

      {suggestError && (
        <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>
          {suggestError}
        </div>
      )}

      {suggestFallback && suggestions !== null && suggestions.length > 0 && !suggestError && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4, lineHeight: 1.6 }}>
          学名联想无命中：以下候选来自 GBIF 俗名/全文检索回退（前缀匹配，顺序不代表常用度）。
        </div>
      )}

      {suggestions !== null && !suggestError && (
        suggestions.length === 0 ? (
          <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>未匹配到分类</div>
        ) : usableSuggestions.length === 0 ? (
          <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 6 }}>
            返回的候选分类缺少 key，无法展开详情
          </div>
        ) : (
          <div style={{ marginTop: 6 }}>
            <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
              候选分类（{usableSuggestions.length}）
            </div>
            <div style={{ maxHeight: 240, overflowY: "auto", border: "1px solid var(--border-2)" }}>
              {usableSuggestions.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => pick(s)}
                  aria-pressed={currentKey === s.key}
                  style={{
                    display: "block", width: "100%", textAlign: "left", padding: "5px 7px",
                    font: "inherit", fontSize: 10.5, cursor: "pointer", border: 0,
                    borderBottom: "1px solid var(--border-2)",
                    background: currentKey === s.key ? "var(--accent-dim)" : "transparent",
                    color: "var(--text-1)",
                  }}
                >
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {text(s.scientificName || s.canonicalName)}
                  </div>
                  <div style={{ fontSize: 9, color: "var(--text-3)" }}>
                    {text(s.rank)} · {text(s.status ?? s.taxonomicStatus)}
                    {s.vernacularName ? ` · ${s.vernacularName}` : ""}
                  </div>
                </button>
              ))}
            </div>
            {skippedSuggestions > 0 && (
              <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
                {skippedSuggestions} 条候选缺少分类 key，无法展开
              </div>
            )}
          </div>
        )
      )}

      {/* ── 分类详情（含面包屑）──────────────────────────────────────── */}
      {trail.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="section-label">分类详情</div>

          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
            {trail.length > 1 && (
              <button
                type="button"
                onClick={goUp}
                style={{ ...btnBase, fontSize: 9.5, padding: "1px 5px" }}
              >
                ← 返回上级
              </button>
            )}
            {trail.map((n, i) => (
              <span key={n.key} style={{ display: "inline-flex", alignItems: "center", gap: 4, minWidth: 0 }}>
                {i > 0 && <span style={{ color: "var(--text-3)", fontSize: 9.5 }}>/</span>}
                <button
                  type="button"
                  onClick={() => jumpTo(i)}
                  disabled={i === trail.length - 1}
                  aria-current={i === trail.length - 1 ? "true" : undefined}
                  style={{
                    maxWidth: 150, padding: 0, border: 0, background: "transparent",
                    font: "inherit", fontSize: 9.5, whiteSpace: "nowrap",
                    overflow: "hidden", textOverflow: "ellipsis",
                    color: i === trail.length - 1 ? "var(--text-1)" : "var(--accent-hi)",
                    cursor: i === trail.length - 1 ? "default" : "pointer",
                  }}
                >
                  {n.label}
                </button>
              </span>
            ))}
          </div>

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 9px" }}>
            {detailLoading && (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>正在加载分类详情…</div>
            )}
            {detailError && (
              <div role="alert" style={{ fontSize: 10.5, color: "var(--critical)" }}>{detailError}</div>
            )}

            {detail && taxon && (
              <>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text-1)", lineHeight: 1.4 }}>
                      {text(taxon.scientificName || taxon.canonicalName)}
                    </div>
                    <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 2 }}>
                      规范名 {text(taxon.canonicalName)} · 阶元 {text(taxon.rank)} · 状态 {statusText}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearSelection}
                    aria-label="关闭分类详情"
                    style={{ ...btnBase, fontSize: 10, lineHeight: 1, padding: "1px 5px", flexShrink: 0 }}
                  >
                    ×
                  </button>
                </div>

                <div style={{
                  display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 4,
                  marginTop: 7, fontSize: 10, lineHeight: 1.8, color: "var(--text-2)",
                }}>
                  {chain.map(([label, value], i) => (
                    <span key={label} style={{ display: "inline-flex", alignItems: "baseline", gap: 3 }}>
                      <span style={{ color: "var(--text-3)" }}>{label}</span>
                      <span style={{ color: value === "—" ? "var(--text-3)" : "var(--text-1)" }}>{value}</span>
                      {i < chain.length - 1 && <span style={{ color: "var(--text-3)" }}>→</span>}
                    </span>
                  ))}
                </div>

                <div style={{
                  marginTop: 6, fontSize: 9.5, lineHeight: 1.7,
                  color: "var(--text-2)", overflowWrap: "anywhere",
                }}>
                  <div>作者：{text(taxon.authorship)}</div>
                  <div>发表：{text(taxon.publishedIn)}</div>
                  <div>下级分类数：{text(taxon.numDescendants)}</div>
                  {taxon.nameType && <div>名称类型：{text(taxon.nameType)}</div>}
                </div>

                {higherValues.length > 0 && (
                  <div style={{ marginTop: 6, fontSize: 9, color: "var(--text-3)", lineHeight: 1.6 }}>
                    backbone 上级分类：{higherValues.join(" · ")}
                  </div>
                )}

                <div style={{ marginTop: 7 }}>
                  <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
                    俗名（来自多方来源，可能不权威）
                  </div>
                  {shownVernaculars.length > 0 ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {shownVernaculars.map((v, i) => (
                        <span
                          key={`${v.name ?? ""}|${v.language ?? ""}|${i}`}
                          style={{
                            fontSize: 9.5, color: "var(--text-2)",
                            border: "1px solid var(--border-2)", background: "var(--bg-1)",
                            padding: "1px 5px", lineHeight: 1.5,
                          }}
                        >
                          {v.name}{v.language ? `（${v.language}）` : ""}{v.preferred ? " · 首选" : ""}
                        </span>
                      ))}
                      {vernaculars.length > shownVernaculars.length && (
                        <span style={{ fontSize: 9, color: "var(--text-3)" }}>
                          还有 {vernaculars.length - shownVernaculars.length} 条
                        </span>
                      )}
                    </div>
                  ) : (
                    <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>未获取到俗名记录</div>
                  )}
                </div>

                <div style={{ marginTop: 9 }}>
                  <button
                    type="button"
                    onClick={runOccurrences}
                    disabled={occLoading}
                    style={{
                      ...btnBase, fontSize: 10, padding: "3px 8px",
                      borderColor: "var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)",
                    }}
                  >
                    {occLoading ? "查询中…" : "查询出现记录"}
                  </button>
                  <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
                    该分类下的 GBIF 观测聚合记录（前 {MAX_OCC_SHOWN} 条）。记录多寡反映采样强度，不代表该物种的完整分布或「某地没有该物种」；完整筛选见分析面板 / 生物多样性观测。
                  </div>

                  {occError && (
                    <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>
                      {occError}
                    </div>
                  )}

                  {occurrences && !occError && (
                    <div style={{ marginTop: 5, fontSize: 9.5, color: "var(--text-2)" }}>
                      <div>
                        匹配记录：
                        {occurrences.count === -1 || occurrences.count == null
                          ? "未精确计数（GBIF）"
                          : occurrences.count.toLocaleString()}
                        {occurrences.endOfRecords ? " · 已到末页" : ""}
                      </div>
                      {occurrences.results.length === 0 ? (
                        <div style={{ color: "var(--text-3)", marginTop: 2 }}>
                          上游确认该查询下暂无观测记录
                        </div>
                      ) : (
                        <div style={{ marginTop: 3, border: "1px solid var(--border-2)" }}>
                          {occurrences.results.slice(0, MAX_OCC_SHOWN).map((r, i) => (
                            <div
                              key={r.key ?? `occ-${i}`}
                              style={{
                                display: "flex", gap: 6, flexWrap: "wrap",
                                padding: "3px 6px", borderBottom: "1px solid var(--border-2)",
                              }}
                            >
                              <span style={{ color: "var(--text-1)" }}>{text(r.scientificName)}</span>
                              <span style={{ color: "var(--text-3)" }}>{text(r.country)}</span>
                              <span style={{ color: "var(--text-3)" }}>{text(r.eventDate)}</span>
                              <span style={{ color: "var(--text-3)" }}>
                                {r.lat != null && r.lon != null
                                  ? `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}`
                                  : "无坐标"}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      {occurrences.results.length > MAX_OCC_SHOWN && (
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
                          仅显示前 {MAX_OCC_SHOWN} 条，完整列表与筛选见分析面板 / 生物多样性观测
                        </div>
                      )}
                      {occurrences.attribution && (
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>{occurrences.attribution}</div>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ marginTop: 9 }}>
                  <button
                    type="button"
                    onClick={loadChildren}
                    disabled={childrenLoading}
                    style={{ ...btnBase, fontSize: 10, padding: "3px 8px" }}
                  >
                    {childrenLoading ? "加载中…" : "查看下级分类"}
                  </button>

                  {childrenError && (
                    <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>
                      {childrenError}
                    </div>
                  )}

                  {childrenData && !childrenError && (
                    usableChildren.length > 0 ? (
                      <div style={{ marginTop: 6 }}>
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
                          下级分类（{usableChildren.length}）
                        </div>
                        <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border-2)" }}>
                          {usableChildren.map((c) => (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => openChild(c)}
                              style={{
                                display: "block", width: "100%", textAlign: "left", padding: "5px 7px",
                                font: "inherit", fontSize: 10.5, cursor: "pointer", border: 0,
                                borderBottom: "1px solid var(--border-2)",
                                background: "transparent", color: "var(--text-1)",
                              }}
                            >
                              <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {text(c.scientificName || c.canonicalName)}
                              </div>
                              <div style={{ fontSize: 9, color: "var(--text-3)" }}>
                                {text(c.rank)} · {text(c.status ?? c.taxonomicStatus)}
                              </div>
                            </button>
                          ))}
                        </div>
                        {skippedChildren > 0 && (
                          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4 }}>
                            {skippedChildren} 条下级分类缺少 key，无法下钻
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 5 }}>
                        未获取到下级分类
                        {skippedChildren > 0 ? `（${skippedChildren} 条缺少 key）` : ""}
                      </div>
                    )
                  )}
                </div>

                {detail.attribution && (
                  <div style={{ marginTop: 8, fontSize: 9, color: "var(--text-3)", lineHeight: 1.6 }}>
                    {detail.attribution}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
