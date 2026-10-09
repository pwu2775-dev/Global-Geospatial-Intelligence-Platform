/**
 * UN/LOCODE 全球贸易地点代码检索（港口 / 机场 / 铁路场站 / 公路场站 / 内陆枢纽 /
 * 边境口岸 / 邮局 / 管道）——默认是普通区块，挂在海事页「港口」标签内、港口检索之后。
 *
 * 口径上必须说清三件事，否则结果会被误读：
 *   · 这份表里只有约 80% 的条目带坐标，机场类更低（约三分之一）；没有坐标的条目
 *     点不动也落不了图，界面逐行标出「无坐标」，绝不回退成 0,0。
 *   · 三个条件全空时后端直接返回空集合并带 `note`，前端连请求都不发，先给引导语。
 *   · 上游下载失败是「暂不可用」，与「没有匹配的代码」是两回事，不能混为一谈。
 */

import { useEffect, useRef, useState } from "react";
import {
  searchLocode, type LocodeCoverage, type LocodeEntry, type LocodeFunctionFacet,
} from "../../api/locode";
import { useMapStore } from "../../store/mapStore";

/** 功能中文名兜底：响应里的 `functions` 自带 label，这里只防个别功能键缺 facet。 */
const FUNCTION_ZH: Record<string, string> = {
  port: "港口", rail: "铁路场站", road: "公路场站", airport: "机场", post: "邮局",
  inland: "多式联运/内陆清关", pipeline: "管道", border: "边境口岸", unknown: "功能未标明",
};

const PAGE = 50;

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

export default function LocodeSearch() {
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [fn, setFn] = useState("");
  const [country, setCountry] = useState("");

  const [entries, setEntries] = useState<LocodeEntry[]>([]);
  const [functions, setFunctions] = useState<LocodeFunctionFacet[]>([]);
  const [coverage, setCoverage] = useState<LocodeCoverage | null>(null);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<"local" | "upstream" | "">("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [more, setMore] = useState(false);
  // 条件每次变化自增；「显示更多」回来时若序号已变就丢弃，避免把旧条件的结果接上去
  const seq = useRef(0);

  // 250ms 去抖：连续敲键只发最后一次
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 250);
    return () => clearTimeout(t);
  }, [qInput]);

  const active = Boolean(q || fn || country);

  useEffect(() => {
    if (!active) {
      // 三条件全空：不发请求，回到引导态
      seq.current++;
      setState("idle");
      setEntries([]);
      setTotal(0);
      setNote("");
      return;
    }
    const mine = ++seq.current;
    const ctl = new AbortController();
    setState("loading");
    searchLocode({ q, function: fn, country, limit: PAGE, offset: 0 }, ctl.signal)
      .then((r) => {
        if (mine !== seq.current) return;
        setEntries(r.entries);
        setFunctions(r.functions);
        setCoverage(r.coverage);
        setTotal(r.total);
        setSource(r.source);
        setNote(r.note ?? "");
        setState("ok");
      })
      .catch((e: any) => {
        if (mine === seq.current && e?.code !== "ERR_CANCELED") setState("error");
      });
    return () => ctl.abort();
  }, [active, q, fn, country]);

  const labelOf = (id: string) => functions.find((f) => f.id === id)?.label ?? FUNCTION_ZH[id] ?? id;

  const loadMore = () => {
    const mine = seq.current;
    setMore(true);
    searchLocode({ q, function: fn, country, limit: PAGE, offset: entries.length })
      .then((r) => { if (mine === seq.current) setEntries((prev) => [...prev, ...r.entries]); })
      .catch(() => { /* 失败就停在当前这页，不谎报已加载 */ })
      .finally(() => { if (mine === seq.current) setMore(false); });
  };

  const canMore = state === "ok" && entries.length > 0 && entries.length < total;
  const totalCoord = coverage ? coverage.with_coords + coverage.without_coords : 0;
  const coverageText = coverage && totalCoord > 0
    ? `数据：UNECE UN/LOCODE · 本表约 ${Math.round((coverage.with_coords / totalCoord) * 10)} 成条目带坐标`
      + `（${coverage.with_coords.toLocaleString()} / ${totalCoord.toLocaleString()}），`
      + "机场类仅约三分之一带坐标，无坐标的条目不能落图"
    : "";

  return (
    <div style={{ fontSize: 12, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
      <div className="section-label" style={{ marginBottom: 6 }}>UN/LOCODE 全球贸易地点代码</div>

      <input
        value={qInput} onChange={(e) => setQInput(e.target.value)}
        placeholder="代码 / 名称 / IATA（如 HKHKG、Shanghai、PVG）"
        aria-label="LOCODE 关键词"
        style={{ ...ctlStyle, width: "100%", padding: "6px 8px", marginBottom: 6 }}
      />

      <div style={{ display: "flex", gap: 6, marginBottom: 5 }}>
        <select
          value={fn} onChange={(e) => setFn(e.target.value)}
          aria-label="功能" style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">全部功能</option>
          {functions.map((f) => (
            <option key={f.id} value={f.id}>{f.label} ({f.count.toLocaleString()})</option>
          ))}
        </select>
        <input
          value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())}
          maxLength={2} placeholder="国家码" aria-label="国家代码"
          style={{ ...ctlStyle, width: 84, flexShrink: 0 }}
        />
      </div>

      {state === "idle" && (
        <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>
          输入关键词、选择功能或填写国家代码开始检索
        </div>
      )}
      {state === "error" && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
          UN/LOCODE 暂不可用：可能是上游下载失败或网络受限；这不表示没有匹配的代码。
        </div>
      )}
      {state === "loading" && (
        <div style={{ fontSize: 10, color: "var(--text-3)" }}>检索中…</div>
      )}

      {state === "ok" && entries.length === 0 && (
        note
          ? <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7 }}>{note}</div>
          : <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.7 }}>没有匹配的代码</div>
      )}

      {state === "ok" && entries.length > 0 && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>
          共 {total.toLocaleString()} 条，已显示 {entries.length.toLocaleString()} 条
        </div>
      )}

      {entries.map((e) => {
        const locatable = e.lat !== null && e.lon !== null;
        return (
          <button
            key={e.code} type="button" disabled={!locatable}
            onClick={locatable ? () => useMapStore.getState().flyTo(e.lat as number, e.lon as number, 7) : undefined}
            title={locatable ? "在地图上定位" : "上游未给该条目坐标，无法定位"}
            style={{
              display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
              padding: "6px 2px", font: "inherit", fontSize: 11,
              background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
              cursor: locatable ? "pointer" : "default",
            }}
          >
            <span style={{ width: 52, flexShrink: 0, fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--accent-hi)" }}>{e.code}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {e.name || e.name_ascii || e.location}
              </span>
              <span style={{ display: "block", fontSize: 9, color: "var(--text-3)" }}>
                {e.functions.length ? e.functions.map(labelOf).join(" · ") : "功能未标明"}
                {e.iata ? ` · IATA ${e.iata}` : ""}
              </span>
            </span>
            <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-2)" }}>{e.country}</span>
            {!locatable && <span style={{ flexShrink: 0, fontSize: 9, color: "var(--text-3)" }}>无坐标</span>}
          </button>
        );
      })}

      {canMore && (
        <button
          onClick={loadMore} disabled={more}
          style={{
            marginTop: 6, width: "100%", padding: "6px 4px", font: "inherit", fontSize: 10.5,
            cursor: more ? "default" : "pointer", background: "transparent",
            color: "var(--text-2)", border: "1px solid var(--border-2)",
          }}
        >
          {more ? "加载中…" : `显示更多（还有 ${(total - entries.length).toLocaleString()} 条）`}
        </button>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {coverageText && <div style={{ marginBottom: 3 }}>{coverageText}</div>}
        {note && state === "ok" && entries.length > 0 && <div style={{ marginBottom: 3 }}>{note}</div>}
        {source === "local" && <div>已从本地数据集读取</div>}
        {source === "upstream" && <div>来自上游（可在「本地数据」面板下载 UN/LOCODE 以加速）</div>}
      </div>
    </div>
  );
}
