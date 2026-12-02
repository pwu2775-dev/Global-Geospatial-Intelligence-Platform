/**
 * OFAC 制裁名单检索面板（OpenSanctions us_ofac_sdn 镜像，CC-BY）。
 * 按姓名/别名子串检索，可按实体类型过滤。非地图图层，纯检索工具。
 */

import { useState } from "react";
import { formatNumber, useLanguage } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { SANCTIONS_TEXT } from "../../i18n/catalogs/sanctions";
import { regionName } from "../../i18n/regionNames";
import { isDemo } from "../../demo";
import { demoText } from "../../i18n/catalogs/demo";

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

interface Match {
  id: string; schema: string; name: string;
  aliases: string[]; countries: string[]; programs: string[];
}

const SCHEMAS = ["", "Person", "Organization", "Company", "Vessel", "Airplane"];

export default function SanctionsPanel() {
  const language = useLanguage();
  const t = useCatalog(SANCTIONS_TEXT, "sanctions");
  const schemaText = (id: string) => SANCTIONS_TEXT[`schema.${id || "all"}`] ? t(`schema.${id || "all"}`) : id;
  const [query, setQuery] = useState("");
  const [schema, setSchema] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ id: "shortQuery" | "failed"; detail?: string } | null>(null);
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
    if (q.length < 2) { setError({ id: "shortQuery" }); return; }
    setLoading(true); setError(null); setMatches(null);
    try {
      const url = `${API}/osint/sanctions?query=${encodeURIComponent(q)}&schema=${encodeURIComponent(schema)}&limit=40`;
      const r = await fetch(url);
      const j = await r.json();
      if (!r.ok || j.error) {
        // 演示模式一律 503：直接说明在线演示不提供此查询，不叫用户重试
        if (isDemo) setError({ id: "failed", detail: demoText("unavailableQuery") ?? "" });
        else setError({ id: "failed", detail: typeof j.error === "string" ? j.error : undefined });
        setMatches([]);
      }
      else { setMatches(j.matches || []); setTotal(j.total || 0); }
    } catch {
      if (isDemo) setError({ id: "failed", detail: demoText("unavailableQuery") ?? "" });
      else setError({ id: "failed" });
      setMatches([]);
    } finally { setLoading(false); }
  };

  return (
    <div style={{ fontSize: 12 }}>
      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.6, marginBottom: 10 }}>
        {t("intro")}
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(); }}
          placeholder={t("query")}
          aria-label={t("query")}
          style={{
            flex: 1, minWidth: 0, padding: "7px 9px", background: "var(--bg-2)",
            border: "1px solid var(--border-strong)", color: "var(--text-1)",
            fontSize: 12, fontFamily: "var(--font-mono)",
          }}
        />
        <button onClick={run} style={{
          padding: "7px 12px", cursor: "pointer", border: "1px solid var(--accent)",
          background: "var(--accent-dim)", color: "var(--accent-hi)", fontWeight: 700, fontSize: 12,
        }}>{t("search")}</button>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
        {SCHEMAS.map((id) => {
          const sel = schema === id;
          return (
            <button key={id} aria-pressed={sel} onClick={() => setSchema(id)} style={{
              fontSize: 10, padding: "2px 8px", cursor: "pointer",
              border: `1px solid ${sel ? "var(--accent)" : "var(--border-2)"}`,
              background: sel ? "var(--accent-dim)" : "transparent",
              color: sel ? "var(--accent-hi)" : "var(--text-3)",
            }}>{schemaText(id)}</button>
          );
        })}
      </div>

      {loading && <div role="status" style={{ color: "var(--text-3)", fontSize: 11 }}>{t("searching")}</div>}
      {error && <div role="alert" style={{ color: "var(--red)", fontSize: 11 }}>{(language === "zh-CN" && error.detail) || t(error.id)}</div>}

      {matches && !loading && (
        <>
          <div className="section-label" style={{ marginBottom: 6 }}>
            {t("matches", { count: formatNumber(total, language) })}{total >= 40 ? t("limit") : ""}
          </div>
          {matches.length === 0 && !error && (
            <div style={{ color: "var(--text-3)", fontSize: 11 }}>{t("empty")}</div>
          )}
          {matches.map((m) => (
            <div key={m.id} style={{
              border: "1px solid var(--border)", borderLeft: "2px solid var(--red)",
              background: "var(--bg-2)", padding: "7px 9px", marginBottom: 6,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere", fontSize: 12, fontWeight: 700, color: "var(--text-1)", lineHeight: 1.3 }}>{m.name}</span>
                <button
                  onClick={() => copyName(m.id, m.name)}
                  title={t("copyName")}
                  style={{
                    flexShrink: 0, fontSize: 9, padding: "1px 6px", cursor: "pointer",
                    border: "1px solid var(--border-2)", background: "transparent",
                    color: copiedId === m.id ? "var(--live)" : "var(--text-3)",
                  }}
                >{t(copiedId === m.id ? "copied" : "copy")}</button>
              </div>
              <div style={{ fontSize: 9, color: "var(--red)", marginTop: 2, letterSpacing: "0.04em" }}>
                {schemaText(m.schema)} · OFAC SDN
              </div>
              {m.countries.length > 0 && (
                <div style={{ fontSize: 10, color: "var(--text-2)", marginTop: 3 }}>{t("countries", { items: m.countries.map((code) => regionName(code, language, code)).join(", ") })}</div>
              )}
              {m.programs.length > 0 && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>{t("programs", { items: m.programs.slice(0, 4).join(", ") })}</div>
              )}
              {m.aliases.length > 0 && (
                <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 2 }}>{t("aliases", { items: m.aliases.slice(0, 3).join("; ") })}</div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
