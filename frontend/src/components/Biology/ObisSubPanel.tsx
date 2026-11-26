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
 *
 * 文案：三语走 i18n/catalogs/biologyPanelUi（BIOLOGY_OBIS_TEXT，复用
 * BIOLOGY_PANEL_TEXT 的 matchedCount / noCoords）+ useCatalog 渲染期取文案；
 * 数字走 Intl，AphiaID 是标识符按原样拼接（不做千分位），学名保留拉丁名。
 */

import { useCallback, useState } from "react";
import {
  fetchObisOccurrences,
  type ObisOccurrence, type ObisOccurrenceResponse,
} from "../../api/obis";
import { fetchWormsAphia, type WormsRecord } from "../../api/worms";
import { useCatalog } from "../../i18n/catalog";
import { formatNumber, useLanguage } from "../../i18n";
import { BIOLOGY_OBIS_TEXT, BIOLOGY_PANEL_TEXT } from "../../i18n/catalogs/biologyPanelUi";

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
  const tx = useCatalog(BIOLOGY_OBIS_TEXT, "biologyPanel");
  const txCommon = useCatalog(BIOLOGY_PANEL_TEXT, "biologyPanel");
  const language = useLanguage();

  const [query, setQuery] = useState("");
  const [data, setData] = useState<ObisOccurrenceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** 展开的 WoRMS 状态卡（按出现记录的 aphia_id，一次只展开一条）。 */
  const [worms, setWorms] = useState<WormsPeek | null>(null);

  const runSearch = useCallback((name: string, offset: number) => {
    const q = name.trim();
    if (!q) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setData(null);
    setWorms(null);
    fetchObisOccurrences({ scientificname: q, limit: MAX_ROWS, offset })
      .then((d) => { if (alive) setData(d); })
      .catch((e: unknown) => {
        if (alive) setError(errText(e, tx("errOccUnavailable")));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [tx]);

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
          ? { aphiaId, state: "error", record: null, error: errText(e, tx("errWormsUnavailable")) }
          : prev));
      });
  };

  const rows = data?.results ?? [];
  const count = data?.count ?? null;
  const countText = count == null ? "—" : formatNumber(count, language);
  const limit = data?.limit ?? MAX_ROWS;
  const offset = data?.offset ?? 0;
  const hasPrevPage = offset > 0;
  const hasNextPage = count != null && count >= 0 && offset + limit < count;

  return (
    <div>
      {/* ── 页头口径 ── */}
      <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.7, marginTop: 10 }}>
        {tx("headerDisclaimer")}
      </div>

      {/* ── 检索 ── */}
      <div className="section-label" style={{ marginTop: 10 }}>{tx("sectionSearch")}</div>
      <form
        onSubmit={(e) => { e.preventDefault(); runSearch(query, 0); }}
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
            {txCommon("matchedCount", { v: countText })}
            <span style={{ color: "var(--text-3)", fontSize: 9 }}>
              {" "}{tx("windowHint", {
                from: formatNumber(offset, language),
                to: formatNumber(offset + rows.length, language),
              })}
            </span>
          </div>

          {rows.length === 0 ? (
            <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 3, lineHeight: 1.6 }}>
              {tx("noMatch")}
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
                        title={r.aphia_id == null ? tx("aphiaMissingTitle") : tx("wormsExpandTitle")}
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
                      <span>{hasCoord ? `${r.lat?.toFixed(4)}, ${r.lon?.toFixed(4)}` : txCommon("noCoords")}</span>
                      <span>{text(r.basis_of_record)}</span>
                      <span>{text(r.institution_code)}</span>
                      {r.flags && r.flags.length > 0 && (
                        <span title={tx("flagsTitle")}>{r.flags.join(" · ")}</span>
                      )}
                    </div>

                    {/* WoRMS 展开块：接受名 / 异名 + 现行有效学名 */}
                    {worms?.aphiaId === r.aphia_id && worms.aphiaId != null && (
                      <div style={{ marginTop: 4, padding: "4px 6px", background: "var(--bg-2)", border: "1px solid var(--border-2)" }}>
                        {worms.state === "loading" && (
                          <div role="status" style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("wormsLoading")}</div>
                        )}
                        {worms.state === "error" && (
                          <div role="alert" style={{ fontSize: 9.5, color: "var(--critical)" }}>{worms.error}</div>
                        )}
                        {worms.state === "done" && worms.record === null && (
                          <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>
                            {tx("wormsNotFound", { id: String(r.aphia_id) })}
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
                  onClick={() => { setWorms(null); runSearch(query, Math.max(0, offset - limit)); }}
                  style={{
                    fontSize: 9.5, padding: "2px 8px", font: "inherit",
                    border: "1px solid var(--border-2)", background: "var(--bg-2)",
                    color: "var(--text-2)", cursor: hasPrevPage ? "pointer" : "default",
                    opacity: hasPrevPage ? 1 : 0.5,
                  }}
                >
                  {tx("prevPage")}
                </button>
                <button
                  type="button"
                  disabled={!hasNextPage || loading}
                  onClick={() => { setWorms(null); runSearch(query, offset + limit); }}
                  style={{
                    fontSize: 9.5, padding: "2px 8px", font: "inherit",
                    border: "1px solid var(--border-2)", background: "var(--bg-2)",
                    color: "var(--text-2)", cursor: hasNextPage ? "pointer" : "default",
                    opacity: hasNextPage ? 1 : 0.5,
                  }}
                >
                  {tx("nextPage")}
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
  const tx = useCatalog(BIOLOGY_OBIS_TEXT, "biologyPanel");

  const envKeys: string[] = [];
  if (record.is_marine === 1) envKeys.push("envMarine");
  if (record.is_brackish === 1) envKeys.push("envBrackish");
  if (record.is_freshwater === 1) envKeys.push("envFreshwater");
  if (record.is_terrestrial === 1) envKeys.push("envTerrestrial");
  if (record.is_extinct === 1) envKeys.push("envExtinct");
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
          title={tx("statusTitle")}
        >
          {accepted ? tx("accepted") : tx("unaccepted")}
        </span>
        <span style={{ color: "var(--text-1)" }}>{text(record.scientific_name)}</span>
        <span style={{ color: "var(--text-3)" }}>{text(record.authority)} · {text(record.rank)}</span>
        {envKeys.length > 0 && (
          <span style={{ color: "var(--text-3)" }}>{envKeys.map((k) => tx(k)).join(" / ")}</span>
        )}
      </div>
      {!accepted && record.unaccept_reason && (
        <div style={{ color: "var(--text-3)", marginTop: 1 }}>{tx("unacceptReason", { v: record.unaccept_reason })}</div>
      )}
      {!accepted && record.valid_name && (
        <div style={{ marginTop: 1 }}>
          {tx("validNameLabel")}
          <span style={{ color: "var(--text-1)" }}>{record.valid_name}</span>
          {record.valid_authority && <span style={{ color: "var(--text-3)" }}> {record.valid_authority}</span>}
          {typeof record.valid_aphia_id === "number" && (
            <span style={{ color: "var(--text-3)" }}>{tx("aphiaIdLabel", { id: String(record.valid_aphia_id) })}</span>
          )}
        </div>
      )}
      {record.url && (
        <div style={{ marginTop: 1 }}>
          <a href={record.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent-hi)" }}>
            {tx("wormsPage")}
          </a>
          <span style={{ color: "var(--text-3)" }}> {tx("wormsCacheNote")}</span>
        </div>
      )}
    </div>
  );
}
