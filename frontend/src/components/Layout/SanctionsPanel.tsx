/**
 * OFAC 制裁名单检索面板（OpenSanctions us_ofac_sdn 镜像，CC-BY）。
 * 按姓名/别名子串检索，可按实体类型过滤。非地图图层，纯检索工具。
 */

import { useState } from "react";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

interface Match {
  id: string; schema: string; name: string;
  aliases: string[]; countries: string[]; programs: string[];
}

const SCHEMAS: { id: string; name: string }[] = [
  { id: "", name: "全部" },
  { id: "Person", name: "个人" },
  { id: "Organization", name: "实体" },
  { id: "Company", name: "公司" },
  { id: "Vessel", name: "船舶" },
  { id: "Airplane", name: "航空器" },
];

const SCHEMA_ZH: Record<string, string> = {
  Person: "个人", Organization: "实体", Company: "公司", Vessel: "船舶",
  Airplane: "航空器", LegalEntity: "法律实体", Security: "证券",
};

export default function SanctionsPanel() {
  const [query, setQuery] = useState("");
  const [schema, setSchema] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [total, setTotal] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyName = async (id: string, name: string) => {
    try {
      await navigator.clipboard.writeText(name);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // 剪贴板不可用（非 HTTPS 或权限被拒）：降级为选中文本提示
      setCopiedId(null);
    }
  };

  const run = async () => {
    const q = query.trim();
    if (q.length < 2) { setError("查询至少需要 2 个字符"); return; }
    setLoading(true); setError(""); setMatches(null);
    try {
      const url = `${API}/osint/sanctions?query=${encodeURIComponent(q)}&schema=${encodeURIComponent(schema)}&limit=40`;
      const r = await fetch(url);
      const j = await r.json();
      if (j.error) { setError(j.error); setMatches([]); }
      else { setMatches(j.matches || []); setTotal(j.total || 0); }
    } catch {
      setError("检索失败，请稍后重试");
      setMatches([]);
    } finally { setLoading(false); }
  };

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        检索美国 OFAC 特别指定国民(SDN)制裁名单。数据来源 OpenSanctions(CC-BY)。
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder="姓名 / 别名 / 公司 / 船名"
          style={{
            flex: 1, padding: "7px 9px", background: "var(--bg-2)",
            border: "1px solid var(--border-strong)", color: "var(--text-1)",
            fontSize: 12, fontFamily: "var(--font-mono)",
          }}
        />
        <button onClick={run} style={{
          padding: "7px 12px", cursor: "pointer", border: "1px solid var(--accent)",
          background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700, fontSize: 12,
        }}>检索</button>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
        {SCHEMAS.map((s) => {
          const sel = schema === s.id;
          return (
            <button key={s.id} onClick={() => setSchema(s.id)} style={{
              fontSize: 10, padding: "2px 8px", cursor: "pointer",
              border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
              background: sel ? "var(--accent-dim)" : "transparent",
              color: sel ? "var(--accent-hi)" : "var(--text-3)",
            }}>{s.name}</button>
          );
        })}
      </div>

      {loading && <div style={{ color: "var(--text-3)", fontSize: 11 }}>检索中…</div>}
      {error && <div style={{ color: "var(--red)", fontSize: 11 }}>{error}</div>}

      {matches && !loading && (
        <>
          <div className="section-label" style={{ marginBottom: 6 }}>
            匹配 {total} 条{total >= 40 ? "(仅显前40)" : ""}
          </div>
          {matches.length === 0 && !error && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>未找到匹配项。</div>
          )}
          {matches.map((m) => (
            <div key={m.id} style={{
              border: "1px solid var(--border)", borderLeft: "2px solid var(--red)",
              background: "var(--bg-2)", padding: "7px 9px", marginBottom: 6,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-1)", lineHeight: 1.3 }}>{m.name}</span>
                <button
                  onClick={() => copyName(m.id, m.name)}
                  title="复制名称"
                  style={{
                    flexShrink: 0, fontSize: 9, padding: "1px 6px", cursor: "pointer",
                    border: "1px solid var(--border-2)", background: "transparent",
                    color: copiedId === m.id ? "var(--live)" : "var(--text-3)",
                  }}
                >{copiedId === m.id ? "已复制" : "复制"}</button>
              </div>
              <div style={{ fontSize: 9, color: "var(--red)", marginTop: 2, letterSpacing: "0.04em" }}>
                {SCHEMA_ZH[m.schema] ?? m.schema} · OFAC SDN
              </div>
              {m.countries.length > 0 && (
                <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 3 }}>国家：{m.countries.join(", ")}</div>
              )}
              {m.programs.length > 0 && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>项目：{m.programs.slice(0, 4).join(", ")}</div>
              )}
              {m.aliases.length > 0 && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>别名：{m.aliases.slice(0, 3).join("; ")}</div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
