/**
 * 「生物」侧栏主面板：GBIF 分类联想 → 分类详情 → 分类树（逐级下钻），
 * 详情卡内含 IUCN 红色名录等级徽章、物种图片（许可随条目）、出现记录检索
 * 与「分布统计」分面（国家 Top10 / 年份 / 月份）。
 *
 * 诚实口径（页头原样告知用户）：
 *   · 这是开放观测/分类的**聚合库**，分类来自 **GBIF backbone**，**不是官方权威名录**；
 *   · 它**不代表某物种的完整分布**，也**不能**当作「某地没有该物种」的证据；
 *   · 俗名（vernacular）来自多方来源，可能不权威；
 *   · IUCN 等级经 GBIF 中转官方红名录，**多数类群未被评估**（缺失≠无危）；
 *   · 物种图片版权/许可出自各发布方，未标注许可时会如实提示；
 *   · 缺失即缺失：`null` 显示 `—`，**绝不写 0**（`0` 是合法 key/值，照常显示）。
 *   · 上游失败显示错误，绝不渲染「0 条」冒充「没有该物种 / 未匹配」。
 *
 * 出现记录：面板内直接检索该分类的 GBIF 观测（复用 naturalObservations 的 fetchGbifSearch，
 * count=-1 显示「未精确计数」、无坐标显示「无坐标」、失败显示错误——不冒充「0 条」）；
 * 有坐标的记录点击 flyTo 地图定位，无坐标不飞。选中的分类写入 bioStore，
 * 供「GBIF 观测密度」瓦片图层参数化（图层独立于本面板开关）。
 * 完整的按国家/时间/区域筛选仍在分析面板「生物多样性观测」。
 */

import { useEffect, useRef, useState } from "react";
import { Leaf } from "lucide-react";
import {
  fetchBioSuggest, fetchBioTaxonDetail, fetchBioChildren,
  fetchBioRedlist, fetchBioTaxonMedia, fetchBioFacets,
  type BioFacetKind, type BioFacetResponse, type BioMediaResponse, type BioRedlistResponse,
  type BioSuggestion, type BioTaxon, type BioTaxonDetailResponse, type BioChildrenResponse,
} from "../../api/bio";
import { fetchGbifSearch, type GbifSearchResponse } from "../../api/naturalObservations";
import { useBioStore } from "../../store/bioStore";
import { useMapStore } from "../../store/mapStore";

/** 俗名最多展示条数（其余折叠成一句计数）。 */
const MAX_VERNACULAR = 8;
/** 出现记录最多展示条数（提示完整列表见分析面板）。 */
const MAX_OCC_SHOWN = 20;
/** 物种缩略图最多展示张数（其余折叠为计数）。 */
const MAX_MEDIA_SHOWN = 2;
/** 分面桶最多展示条数（国家/年份取 Top10）。 */
const MAX_FACET_SHOWN = 10;

/**
 * 首屏快捷入口：GBIF 稳定 usage key（2026-10 经 /species/match 实测），
 * 一键打开详情卡——IUCN 徽章 / 物种图片 / 分布统计都在详情卡内，不必先联想搜索。
 */
const BIOTAXON_PRESETS: { key: number; scientific: string; label: string }[] = [
  { key: 5219416, scientific: "Panthera tigris", label: "虎" },
  { key: 2433399, scientific: "Ailuropoda melanoleuca", label: "大熊猫" },
  { key: 2440735, scientific: "Balaenoptera musculus", label: "蓝鲸" },
  { key: 2420694, scientific: "Carcharodon carcharias", label: "大白鲨" },
  { key: 2373932, scientific: "Thunnus", label: "金枪鱼属" },
  { key: 2442225, scientific: "Chelonia mydas", label: "绿海龟" },
];

/** IUCN 受威胁等级徽章样式（经 GBIF 中转的官方红名录分类）。 */
const IUCN_BADGE: Record<string, { label: string; color: string }> = {
  LEAST_CONCERN: { label: "无危（LC）", color: "var(--live)" },
  NEAR_THREATENED: { label: "近危（NT）", color: "var(--live)" },
  VULNERABLE: { label: "易危（VU）", color: "var(--amber)" },
  ENDANGERED: { label: "濒危（EN）", color: "var(--amber)" },
  CRITICALLY_ENDANGERED: { label: "极危（CR）", color: "var(--critical)" },
  EXTINCT_IN_THE_WILD: { label: "野外灭绝（EW）", color: "var(--critical)" },
  EXTINCT: { label: "已灭绝（EX）", color: "var(--critical)" },
  DATA_DEFICIENT: { label: "数据不足（DD）", color: "var(--text-3)" },
  NOT_EVALUATED: { label: "未评估（NE）", color: "var(--text-3)" },
};

/** 月份分面 1..12 → 「1月」；缺失 → 未知。 */
const MONTH_ZH: Record<string, string> = {
  "1": "1月", "2": "2月", "3": "3月", "4": "4月", "5": "5月", "6": "6月",
  "7": "7月", "8": "8月", "9": "9月", "10": "10月", "11": "11月", "12": "12月",
};

const FACET_KINDS: { kind: BioFacetKind; label: string }[] = [
  { kind: "country", label: "国家 Top10" },
  { kind: "year", label: "按年份" },
  { kind: "month", label: "按月份" },
];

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

  const [redlist, setRedlist] = useState<BioRedlistResponse | null>(null);
  const [redlistError, setRedlistError] = useState<string | null>(null);
  const [media, setMedia] = useState<BioMediaResponse | null>(null);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  /** 加载失败的缩略图下标（onError 隐藏图并回显文字，不冒充有效图）。 */
  const [brokenMedia, setBrokenMedia] = useState<ReadonlySet<number>>(new Set());

  const [facetKind, setFacetKind] = useState<BioFacetKind | null>(null);
  const [facetData, setFacetData] = useState<BioFacetResponse | null>(null);
  const [facetLoading, setFacetLoading] = useState(false);
  const [facetError, setFacetError] = useState<string | null>(null);

  const currentKey = trail.length ? trail[trail.length - 1].key : null;
  const keyRef = useRef<number | null>(null);
  const trailRef = useRef(trail); trailRef.current = trail;

  // 选中分类（或下钻到子分类）后拉详情、IUCN 评级与物种图片；同时清掉上一级的缓存。
  useEffect(() => {
    keyRef.current = currentKey;
    setChildrenData(null);
    setChildrenError(null);
    setChildrenLoading(false);
    setOccurrences(null);
    setOccError(null);
    setOccLoading(false);
    setRedlist(null);
    setRedlistError(null);
    setMedia(null);
    setMediaError(null);
    setMediaLoading(false);
    setBrokenMedia(new Set());
    setFacetKind(null);
    setFacetData(null);
    setFacetError(null);
    setFacetLoading(false);
    // 供 GBIF 密度瓦片图层参数化（图层可独立于本面板开关）
    const label = trailRef.current[trailRef.current.length - 1]?.label;
    useBioStore.getState().setSelectedTaxon(currentKey === null || label === undefined
      ? null : { key: currentKey, label });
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

    // IUCN 红色名录等级（204 → 无评级，是正常空，不是错误）
    fetchBioRedlist(currentKey)
      .then((d) => { if (alive && keyRef.current === currentKey) setRedlist(d); })
      .catch((e: unknown) => {
        if (alive && keyRef.current === currentKey) setRedlistError(errText(e, "GBIF 红色名录等级不可用"));
      });

    // 物种图片（无图片是正常空，不是错误）
    setMediaLoading(true);
    fetchBioTaxonMedia(currentKey)
      .then((d) => {
        if (alive && keyRef.current === currentKey) setMedia(d);
      })
      .catch((e: unknown) => {
        if (alive && keyRef.current === currentKey) setMediaError(errText(e, "GBIF 物种图片不可用"));
      })
      .finally(() => {
        if (alive && keyRef.current === currentKey) setMediaLoading(false);
      });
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

  // 右键「附近物种」弹窗点「查看详情」：一次性选入该分类（清 pending，交给现有详情链路）
  const pendingSelection = useBioStore((s) => s.pendingSelection);
  useEffect(() => {
    if (!pendingSelection) return;
    setTrail([{ key: pendingSelection.key, label: pendingSelection.label }]);
    useBioStore.getState().setPendingSelection(null);
  }, [pendingSelection]);

  const runFacet = (kind: BioFacetKind) => {
    if (currentKey === null) return;
    const key = currentKey;
    setFacetKind(kind);
    setFacetLoading(true);
    setFacetError(null);
    setFacetData(null);
    fetchBioFacets(key, kind, MAX_FACET_SHOWN)
      .then((d) => {
        if (keyRef.current !== key) return;
        setFacetData(d);
      })
      .catch((e: unknown) => {
        if (keyRef.current !== key) return;
        setFacetData(null);
        setFacetError(errText(e, "GBIF 分面统计不可用"));
      })
      .finally(() => {
        if (keyRef.current === key) setFacetLoading(false);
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

  const redlistBadge = redlist?.code != null && redlist.category != null
    ? IUCN_BADGE[redlist.category]
    : undefined;
  const shownMedia = (media?.media ?? []).slice(0, MAX_MEDIA_SHOWN);
  const facetRows = facetData?.counts ?? [];
  const facetMax = facetRows.reduce(
    (m, r) => Math.max(m, typeof r.count === "number" && Number.isFinite(r.count) ? r.count : 0), 0);
  const facetSample = facetData?.sample_count ?? null;
  const facetSampleText = facetSample == null || facetSample === -1
    ? "分母样本未精确计数（GBIF）"
    : `${facetSample.toLocaleString()} 条记录参与统计`;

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

      {/* 快捷入口：预置实测稳定的 GBIF usage key，一键打开分类详情（不用先联想） */}
      {currentKey === null && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>热门分类快捷入口</div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {BIOTAXON_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                title={`GBIF usage key ${p.key}（${p.scientific}）`}
                onClick={() => {
                  setQuery(p.scientific);
                  setTrail([{ key: p.key, label: p.scientific }]);
                }}
                style={{ ...btnBase, fontSize: 9.5, padding: "2px 7px" }}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 3, lineHeight: 1.5 }}>
            点击直接打开分类详情：IUCN 徽章 / 物种图片 / 分布统计都在详情卡内。
          </div>
        </div>
      )}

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
                    {redlist && (
                      <div style={{ marginTop: 3, fontSize: 9.5, lineHeight: 1.7 }}>
                        {redlistBadge ? (
                          <span
                            title="IUCN 红色名录受威胁等级（经 GBIF 中转官方红名录）"
                            style={{
                              display: "inline-block", border: `1px solid ${redlistBadge.color}`,
                              color: redlistBadge.color, padding: "0 5px", fontWeight: 600, lineHeight: 1.7,
                            }}
                          >
                            IUCN {redlistBadge.label}
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-3)" }}>
                            IUCN 评级：未收录（多数类群未被评估，缺失≠无危）
                          </span>
                        )}
                      </div>
                    )}
                    {redlistError && (
                      <div role="alert" style={{ marginTop: 3, fontSize: 9.5, color: "var(--critical)" }}>
                        {redlistError}
                      </div>
                    )}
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

                {/* 物种图片（B）：许可/署名随条目展示，缺失如实标注 */}
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
                    物种图片（版权与许可出自各发布方）
                  </div>
                  {mediaError && (
                    <div role="alert" style={{ fontSize: 10, color: "var(--critical)" }}>{mediaError}</div>
                  )}
                  {!mediaError && mediaLoading && (
                    <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>正在加载物种图片…</div>
                  )}
                  {!mediaError && !mediaLoading && shownMedia.length > 0 && (
                    <>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {shownMedia.map((m, i) => (
                          <div key={m.identifier ?? i} style={{ maxWidth: 150 }}>
                            <img
                              src={m.identifier ?? undefined}
                              alt={m.title ?? "物种图片"}
                              loading="lazy"
                              onError={() => setBrokenMedia((prev) => new Set(prev).add(i))}
                              style={{
                                width: 150, height: 100, objectFit: "cover",
                                border: "1px solid var(--border-2)", background: "var(--bg-1)",
                                display: brokenMedia.has(i) ? "none" : "block",
                              }}
                            />
                            {brokenMedia.has(i) && (
                              <div style={{
                                width: 150, height: 100, border: "1px solid var(--border-2)",
                                display: "flex", alignItems: "center", justifyContent: "center",
                                fontSize: 9.5, color: "var(--text-3)",
                              }}>
                                图片加载失败
                              </div>
                            )}
                            <div style={{
                              fontSize: 8.5, color: "var(--text-3)", marginTop: 2,
                              lineHeight: 1.5, overflowWrap: "anywhere",
                            }}>
                              {m.license ? `许可：${m.license}` : "许可：发布方未标注"}
                              {m.creator ? ` · ${m.creator}` : ""}
                              {m.references ? (
                                <>
                                  {" · "}
                                  <a href={m.references} target="_blank" rel="noreferrer" style={{ color: "var(--accent-hi)" }}>来源页</a>
                                </>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                      {(media?.media.length ?? 0) > shownMedia.length && (
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
                          还有 {(media?.media.length ?? 0) - shownMedia.length} 张图片未展示
                        </div>
                      )}
                    </>
                  )}
                  {!mediaError && !mediaLoading && shownMedia.length === 0 && (
                    <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>上游确认该分类暂无图片记录</div>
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
                          {occurrences.results.slice(0, MAX_OCC_SHOWN).map((r, i) => {
                            const hasCoord = r.lat != null && r.lon != null;
                            const row = (
                              <>
                                <span style={{ color: "var(--text-1)" }}>{text(r.scientificName)}</span>
                                <span style={{ color: "var(--text-3)" }}>{text(r.country)}</span>
                                <span style={{ color: "var(--text-3)" }}>{text(r.eventDate)}</span>
                                <span style={{ color: "var(--text-3)" }}>
                                  {hasCoord
                                    ? `${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}`
                                    : "无坐标"}
                                </span>
                              </>
                            );
                            // 有坐标 → 点击 flyTo 地图定位（0,0 是合法坐标照常飞）；无坐标 → 不飞
                            return hasCoord ? (
                              <div
                                key={r.key ?? `occ-${i}`}
                                role="button"
                                tabIndex={0}
                                title="点击在地图定位该记录"
                                onClick={() => {
                                  const lat = r.lat as number;
                                  const lon = r.lon as number;
                                  useMapStore.getState().flyTo(lat, lon, 10);
                                }}
                                style={{
                                  display: "flex", gap: 6, flexWrap: "wrap",
                                  padding: "3px 6px", borderBottom: "1px solid var(--border-2)",
                                  cursor: "pointer",
                                }}
                              >
                                {row}
                              </div>
                            ) : (
                              <div
                                key={r.key ?? `occ-${i}`}
                                style={{
                                  display: "flex", gap: 6, flexWrap: "wrap",
                                  padding: "3px 6px", borderBottom: "1px solid var(--border-2)",
                                }}
                              >
                                {row}
                              </div>
                            );
                          })}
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

                {/* 分布统计（C）：出现记录分面——反映采样强度而非物种数量 */}
                <div style={{ marginTop: 9 }}>
                  <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>分布统计（出现记录分面）</div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {FACET_KINDS.map((f) => (
                      <button
                        key={f.kind}
                        type="button"
                        onClick={() => runFacet(f.kind)}
                        disabled={facetLoading}
                        style={{
                          ...btnBase, fontSize: 9.5, padding: "2px 7px",
                          ...(facetKind === f.kind ? {
                            borderColor: "var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)",
                          } : null),
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {facetError && (
                    <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 4 }}>
                      {facetError}
                    </div>
                  )}

                  {facetData && !facetError && (
                    facetRows.length === 0 ? (
                      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>
                        上游确认该维度下暂无记录分面
                      </div>
                    ) : (
                      <div style={{ marginTop: 4 }}>
                        {facetRows.slice(0, MAX_FACET_SHOWN).map((r, i) => {
                          const count = typeof r.count === "number" && Number.isFinite(r.count) ? r.count : null;
                          const pct = count != null && facetMax > 0
                            ? Math.max(2, Math.round((count / facetMax) * 100)) : 2;
                          const label = facetKind === "month" && r.name != null && MONTH_ZH[r.name]
                            ? MONTH_ZH[r.name]
                            : (r.name ?? "未知");
                          return (
                            <div
                              key={`${r.name ?? "none"}-${i}`}
                              style={{ display: "flex", alignItems: "center", gap: 5, padding: "1.5px 0", fontSize: 9.5 }}
                            >
                              <span style={{
                                width: 46, color: "var(--text-2)", flexShrink: 0,
                                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                              }}>{label}</span>
                              <span style={{ flex: 1, minWidth: 40, background: "var(--bg-1)", border: "1px solid var(--border-2)" }}>
                                <span style={{ display: "block", width: `${pct}%`, minWidth: 2, background: "var(--accent-dim)", height: 8 }} />
                              </span>
                              <span style={{ width: 74, textAlign: "right", color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>
                                {count == null ? "—" : count.toLocaleString()}
                              </span>
                            </div>
                          );
                        })}
                        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4, lineHeight: 1.6 }}>
                          {facetSampleText}。分面反映采样强度（哪国记录多、哪月观测密受数据覆盖与调查习惯影响），不代表物种个体数量或真实分布。
                        </div>
                      </div>
                    )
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
