/**
 * 生物面板子页「海洋 · OBIS」：海洋物种出现记录检索 + WoRMS 学名状态辅助。
 *
 * 诚实口径（页头原样告知用户）：
 *   · 海洋**采样偏差**极强（考察航线/近岸/贡献大国水域），记录多≠物种多，常到内陆/深海近空白；
 *   · `count` 是 OBIS 精确总数（与 GBIF -1 不同），缺失显示 `—`；
 *   · OBIS 附加的环境字段（sst 等，负值哨兵）后端已剔除；`flags` 质量提示原样展示；
 *   · 缺失即缺失（`—`），无坐标显示「无坐标」，绝不写 0；上游失败显示错误不冒充「0 条」。
 *
 * WoRMS 辅助：每条记录的 `aphia_id` 可展开「WoRMS 状态」——accepted 显接受名；
 * unaccepted 显异名原因 + 现行有效学名（valid_name）；不存在的 AphiaID 如实提示。
 */

import { useCallback, useRef, useState } from "react";
import {
  fetchObisOccurrences,
  type ObisOccurrence, type ObisOccurrenceResponse,
} from "../../api/obis";
import { fetchWormsAphia, type WormsRecord } from "../../api/worms";

const MAX_ROWS = 20;

/** 缺失（null/undefined/空串）→ `—`；0 照常显示。 */
function text(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === "" ? "—" : String(v);
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

interface WormsPeek {
  aphiaId: number;
  state: "loading" | "done" | "error";
  record: WormsRecord | null;
  error: string | null;
}

export default function ObisSubPanel() {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<ObisOccurrenceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** 展开的 WoRMS 状态卡（按出现记录的 aphia_id，一次只展开一条）。 */
  const [worms, setWorms] = useState<WormsPeek | null>(null);
  const queryRef = useRef(""); queryRef.current = query;

  const runSearch = useCallback((offset: number) => {
    const name = queryRef.current.trim();
    if (!name) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setData(null);
    setWorms(null);
    fetchObisOccurrences({ scientificname: name, limit: MAX_ROWS, offset })
      .then((d) => { if (alive) setData(d); })
      .catch((e: unknown) => {
        if (alive) setError(errText(e, "OBIS 出现记录不可用"));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const toggleWorms = (row: ObisOccurrence) => {
    const aphiaId = row.aphia_id;
    if (typeof aphiaId !== "number") return;
    if (worms?.aphiaId === aphiaId) { setWorms(null); return; }
    setWorms({ aphiaId, state: "loading", record: null, error: null });
    fetchWormsAphia(aphiaId)
      .then((d) => {
        setWorms((prev) => (prev?.aphiaId === aphiaId
          ? { aphiaId, state: "done", record: d.record, error: null }
          : prev));
      })
      .catch((e: unknown) => {
        setWorms((prev) => (prev?.aphiaId === aphiaId
          ? { aphiaId, state: "error", record: null, error: errText(e, "WoRMS 记录不可用") }
          : prev));
      });
  };

  const rows = data?.results ?? [];
  const count = data?.count ?? null;
  const countText = count == null ? "—" : count.toLocaleString();
  const limit = data?.limit ?? MAX_ROWS;
  const offset = data?.offset ?? 0;
  const hasPrevPage = offset > 0;
  const hasNextPage = count != null && count >= 0 && offset + limit < count;

  return (
    <div>
      {/* ── 页头口径 ── */}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.7, marginTop: 10 }}>
        OBIS（ Ocean Biodiversity Information System）是海洋观测记录的开放聚合库（WoRMS 学名后端），
        免密钥。海洋采样偏差极强：考察航线、近岸与贡献大国水域记录多，内陆与深海近空白——
        记录多≠物种多，不代表完整分布。缺失显示 <span style={{ color: "var(--text-2)" }}>—</span>。
      </div>

      {/* ── 检索 ── */}
      <div className="section-label" style={{ marginTop: 10 }}>出现记录检索</div>
      <form
        onSubmit={(e) => { e.preventDefault(); runSearch(0); }}
        style={{ display: "flex", gap: 4 }}
      >
        <input
          aria-label="海洋物种学名"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="WoRMS 学名，如 Thunnus"
          style={{
            flex: 1, minWidth: 0, fontSize: 10.5, padding: "4px 6px",
            background: "var(--bg-2)", color: "var(--text-1)",
            border: "1px solid var(--border-2)", outline: "none",
          }}
        />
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
          <div style={{ fontSize: 10, color: "var(--text-2)" }}>
            匹配记录：{countText}
            <span style={{ color: "var(--text-3)", fontSize: 9 }}> · 本次取 {offset}–{offset + rows.length}</span>
          </div>

          {rows.length === 0 ? (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
              上游确认该检索零命中（学名可能不在海洋名录内；WoRMS 为海洋类群，不含陆生全域）。
            </div>
          ) : (
            <div style={{ marginTop: 3, border: "1px solid var(--border-2)" }}>
              {rows.map((r, i) => {
                const hasCoord = r.lat != null && r.lon != null;
                return (
                  <div key={r.id ?? `obis-${i}`} style={{ borderBottom: "1px solid var(--border-2)", padding: "3px 6px" }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 10 }}>
                      <span style={{ color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {text(r.scientific_name)}
                      </span>
                      <span style={{ color: "var(--text-3)", fontSize: 9 }}>
                        {text(r.year)} · {text(r.water_body)}
                        {r.locality ? ` · ${r.locality}` : ""}
                      </span>
                      <span style={{ flex: 1 }} />
                      <button
                        type="button"
                        disabled={r.aphia_id == null}
                        title={r.aphia_id == null ? "该记录缺少 AphiaID，无法验证" : "展开 WoRMS 学名状态（接受名/异名）"}
                        onClick={() => toggleWorms(r)}
                        style={{
                          border: "1px solid var(--border-2)", background: "var(--bg-2)",
                          color: "var(--text-2)", font: "inherit", fontSize: 9,
                          padding: "1px 6px", cursor: r.aphia_id == null ? "default" : "pointer",
                          opacity: r.aphia_id == null ? 0.5 : 1,
                        }}
                      >
                        WoRMS
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>
                      <span>{hasCoord ? `${r.lat?.toFixed(4)}, ${r.lon?.toFixed(4)}` : "无坐标"}</span>
                      <span>{text(r.basis_of_record)}</span>
                      <span>{text(r.institution_code)}</span>
                      {r.flags && r.flags.length > 0 && (
                        <span title="OBIS 质量提示（原样保留，负值等异常不修正）">{r.flags.join(" · ")}</span>
                      )}
                    </div>

                    {/* WoRMS 展开块：接受名 / 异名 + 现行有效学名 */}
                    {worms?.aphiaId === r.aphia_id && worms.aphiaId != null && (
                      <div style={{ marginTop: 4, padding: "4px 6px", background: "var(--bg-2)", border: "1px solid var(--border-2)" }}>
                        {worms.state === "loading" && (
                          <div role="status" style={{ fontSize: 9.5, color: "var(--text-3)" }}>WoRMS 查询中…</div>
                        )}
                        {worms.state === "error" && (
                          <div role="alert" style={{ fontSize: 9.5, color: "var(--critical)" }}>{worms.error}</div>
                        )}
                        {worms.state === "done" && worms.record === null && (
                          <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>
                            WoRMS 无 AphiaID {r.aphia_id} 的记录（可能已合并或下架）。
                          </div>
                        )}
                        {worms.state === "done" && worms.record !== null && <WormsStatusView record={worms.record} />}
                      </div>
                    )}
                  </div>
                );
              })}

              <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
                <button
                  type="button"
                  disabled={!hasPrevPage || loading}
                  onClick={() => { setWorms(null); runSearch(Math.max(0, offset - limit)); }}
                  style={{
                    fontSize: 9.5, padding: "2px 8px", font: "inherit",
                    border: "1px solid var(--border-2)", background: "var(--bg-2)",
                    color: "var(--text-2)", cursor: hasPrevPage ? "pointer" : "default",
                    opacity: hasPrevPage ? 1 : 0.5,
                  }}
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={!hasNextPage || loading}
                  onClick={() => { setWorms(null); runSearch(offset + limit); }}
                  style={{
                    fontSize: 9.5, padding: "2px 8px", font: "inherit",
                    border: "1px solid var(--border-2)", background: "var(--bg-2)",
                    color: "var(--text-2)", cursor: hasNextPage ? "pointer" : "default",
                    opacity: hasNextPage ? 1 : 0.5,
                  }}
                >
                  下一页
                </button>
              </div>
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

/** WoRMS 状态卡明细：接受名 / 异名（含现行有效学名）+ 生境位标记。 */
function WormsStatusView({ record }: { record: WormsRecord }) {
  const envBits: string[] = [];
  if (record.is_marine === 1) envBits.push("海洋");
  if (record.is_brackish === 1) envBits.push("咸淡水");
  if (record.is_freshwater === 1) envBits.push("淡水");
  if (record.is_terrestrial === 1) envBits.push("陆生");
  if (record.is_extinct === 1) envBits.push("已灭绝");
  const accepted = record.status === "accepted";
  return (
    <div style={{ fontSize: 9.5, lineHeight: 1.7 }}>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <span
          style={{
            border: `1px solid ${accepted ? "var(--live)" : "var(--amber)"}`,
            color: accepted ? "var(--live)" : "var(--amber)",
            padding: "0 4px", fontWeight: 600, lineHeight: 1.7,
          }}
          title="WoRMS status：WoRMS 的分类学接受状态，不是物种受威胁等级"
        >
          {accepted ? "接受名" : "未接受（异名）"}
        </span>
        <span style={{ color: "var(--text-1)" }}>{text(record.scientific_name)}</span>
        <span style={{ color: "var(--text-3)" }}>{text(record.authority)} · {text(record.rank)}</span>
        {envBits.length > 0 && <span style={{ color: "var(--text-3)" }}>{envBits.join(" / ")}</span>}
      </div>
      {!accepted && record.unaccept_reason && (
        <div style={{ color: "var(--text-3)", marginTop: 1 }}>异名原因：{record.unaccept_reason}</div>
      )}
      {!accepted && record.valid_name && (
        <div style={{ marginTop: 1 }}>
          现行有效学名：
          <span style={{ color: "var(--text-1)" }}>{record.valid_name}</span>
          {record.valid_authority && <span style={{ color: "var(--text-3)" }}> {record.valid_authority}</span>}
          {typeof record.valid_aphia_id === "number" && (
            <span style={{ color: "var(--text-3)" }}>(AphiaID {record.valid_aphia_id})</span>
          )}
        </div>
      )}
      {record.url && (
        <div style={{ marginTop: 1 }}>
          <a href={record.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent-hi)" }}>
            WoRMS 页面
          </a>
          <span style={{ color: "var(--text-3)" }}> · 名录几无变化，缓存 1 天</span>
        </div>
      )}
    </div>
  );
}
