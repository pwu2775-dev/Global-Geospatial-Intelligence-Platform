/**
 * 新闻面板顶部的「AI 简报」卡片（T5）。
 *
 * - 只在用户点击「生成」时请求后端（会消耗用户自己的模型额度），不自动生成、不轮询。
 * - 正文是后端返回的 Markdown（段落 / "- " 列表 / **粗体**）与要点末尾的 [n] 引用。
 *   这里手工渲染成 React 节点（绝不使用 dangerouslySetInnerHTML），[n] 渲染成跳原文
 *   的上标链接；编号不存在时原样显示。
 * - country 变化时清空上一次结果并忽略在途的旧响应，避免不同范围的简报混在一起。
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import apiClient from "../../api/client";
import { safeUrl } from "../../utils/html";
import { useCatalog } from "../../i18n/catalog";
import { formatRelative, useLanguage } from "../../i18n";
import { NEWS_AI_TEXT } from "../../i18n/catalogs/newsAi";
import { useUIStore } from "../../store/uiStore";
import { askAi, briefPrompt } from "../../utils/askAi";
import { AiIcon, AiThinking } from "../common/AiIndicators";
import { isDemo } from "../../demo";
import { DemoGate } from "../../demo/DemoUi";

export interface BriefSource {
  n: number;
  title: string;
  url: string | null;
  source_name: string | null;
  time: string | null;
  outlets: number;
}

export interface BriefResponse {
  kind: string;
  country: string | null;
  text: string;
  sources: BriefSource[];
  connection_name: string;
  model: string;
  lang: string;
  generated_at: number;
  cached?: boolean;
  note_id: string | null;
  truncated?: boolean;
}

interface BriefError {
  code: string;
  retryable?: boolean;
}

const ERROR_KEYS: Record<string, string> = {
  auth_failed: "errAuthFailed",
  rate_limited: "errRateLimited",
  upstream_error: "errUpstream",
  network: "errNetwork",
  timeout: "errTimeout",
  bad_request: "errBadRequest",
  model_not_found: "errModelNotFound",
  refusal: "errRefusal",
  bad_response: "errBadResponse",
};

const smallBtn: React.CSSProperties = {
  fontSize: 11, padding: "3px 8px", cursor: "pointer",
  border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent-hi)",
};

const ghostBtn: React.CSSProperties = {
  fontSize: 11, padding: "3px 8px", cursor: "pointer",
  border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
};

/** 单行内联渲染：**粗体** 与 [n] 上标链接。 */
function renderInline(line: string, sources: BriefSource[]): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[(\d+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    if (m[1] != null) {
      out.push(<strong key={`b${i++}`}>{m[1]}</strong>);
    } else {
      const n = Number(m[2]);
      const src = sources[n - 1];
      if (src && src.url) {
        out.push(
          <sup key={`r${i++}`}>
            <a
              href={safeUrl(src.url)}
              target="_blank"
              rel="noopener noreferrer"
              title={`${src.source_name ?? ""} · ${src.title}`}
              style={{ color: "var(--accent-hi)", textDecoration: "none" }}
            >[{n}]</a>
          </sup>,
        );
      } else {
        out.push(`[${n}]`);
      }
    }
    last = re.lastIndex;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

/** 把简报正文渲染成段落与列表（不使用 dangerouslySetInnerHTML）。 */
export function renderBriefMarkdown(text: string, sources: BriefSource[]): ReactNode[] {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  let k = 0;
  const flush = () => {
    if (!items.length) return;
    const saved = items;
    items = [];
    blocks.push(
      <ul key={`ul${k++}`} style={{ margin: "4px 0", paddingLeft: 18 }}>
        {saved.map((it, j) => <li key={j} style={{ margin: "2px 0", lineHeight: 1.6 }}>{renderInline(it, sources)}</li>)}
      </ul>,
    );
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    const trimmed = line.trim();
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      items.push(trimmed.slice(2));
      continue;
    }
    flush();
    if (!trimmed) continue;
    blocks.push(<p key={`p${k++}`} style={{ margin: "4px 0", lineHeight: 1.6 }}>{renderInline(line, sources)}</p>);
  }
  flush();
  return blocks;
}

export default function NewsAiBrief({ country }: { country: string | null }) {
  const tx = useCatalog(NEWS_AI_TEXT, "newsAi");
  const language = useLanguage();
  const [open, setOpen] = useState(true);
  const [sourcesOpen, setSourcesOpen] = useState(false);   // 来源常有二三十条，默认折叠，正文里的 [n] 已能直接跳原文
  const [data, setData] = useState<BriefResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [startedAt, setStartedAt] = useState<number | undefined>(undefined);
  const [error, setError] = useState<BriefError | null>(null);
  const seq = useRef(0);

  // 范围变化：作废在途请求并清空上一次的结果
  useEffect(() => {
    seq.current += 1;
    setData(null);
    setError(null);
    setLoading(false);
  }, [country]);

  // 演示版：AI 简报要模型密钥，不去请求 /agent/*，换成紧凑说明卡片
  if (isDemo) return <DemoGate feature="aiBrief" compact />;

  const generate = async (refresh = false) => {
    const mySeq = ++seq.current;
    setLoading(true);
    setStartedAt(Date.now());
    setError(null);
    const url = country ? "/agent/briefs/country" : "/agent/briefs/world";
    const body: Record<string, unknown> = { lang: language };
    if (country) body.country = country;
    if (refresh) body.refresh = true;
    try {
      const res = await apiClient.post<BriefResponse>(url, body, { timeout: 120_000 });
      if (mySeq !== seq.current) return;
      setData(res.data);
    } catch (e) {
      if (mySeq !== seq.current) return;
      const resp = (e as { response?: { data?: { error?: string; retryable?: boolean } } })?.response;
      const code = resp?.data?.error;
      setError(code ? { code, retryable: resp?.data?.retryable } : { code: "unknown" });
    } finally {
      if (mySeq === seq.current) setLoading(false);
    }
  };

  const goConfigure = () => {
    useUIStore.setState({ sidebarTab: "keys", keysAnchor: "ai-connections" });
  };

  const title = country ? tx("countryBriefTitle", { country }) : tx("briefTitle");

  let body: ReactNode;
  if (error) {
    const configure = error.code === "no_connection" || error.code === "auth_failed";
    const message = error.code === "no_connection"
      ? tx("errNoConnection")
      : tx(ERROR_KEYS[error.code] ?? "errGeneric");
    body = (
      <div role="alert" style={{ fontSize: 11, color: "var(--red, #ff5050)", lineHeight: 1.6 }}>
        <div>{message}</div>
        <div style={{ display: "flex", gap: 6, marginTop: 5, flexWrap: "wrap" }}>
          {configure && <button type="button" onClick={goConfigure} style={smallBtn}>{tx("goConfigure")}</button>}
          {!configure && <button type="button" onClick={() => void generate(false)} style={smallBtn}>{tx("retry")}</button>}
        </div>
      </div>
    );
  } else if (data && data.note_id === "briefNoNews") {
    body = (
      <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.6 }}>
        <div>{tx("noNews")}</div>
        <div style={{ marginTop: 6 }}>
          <button type="button" onClick={() => void generate(true)} disabled={loading} style={smallBtn}>
            {loading ? tx("generating") : tx("regenerate")}
          </button>
        </div>
      </div>
    );
  } else if (data) {
    body = (
      <>
        <div style={{ fontSize: 11.5, color: "var(--text-1)" }}>{renderBriefMarkdown(data.text, data.sources)}</div>
        {data.sources.length > 0 && (
          <div>
            <button type="button" onClick={() => setSourcesOpen(o => !o)} aria-expanded={sourcesOpen}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: 0, border: "none",
                background: "transparent", cursor: "pointer", color: "var(--text-2)", fontSize: 10.5 }}>
              {sourcesOpen ? <ChevronDown size={11} aria-hidden /> : <ChevronRight size={11} aria-hidden />}
              {tx("sourcesLabel")}
            </button>
            {sourcesOpen && (
              <ol style={{ margin: "4px 0 0", paddingLeft: 16, display: "flex", flexDirection: "column", gap: 3 }}>
                {data.sources.map(s => (
                  <li key={s.n} style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.5 }}>
                    <span style={{ color: "var(--text-2)", marginRight: 4 }}>{s.n}.</span>
                    <a href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>{s.title}</a>
                    {s.source_name && <span style={{ marginLeft: 4 }}>· {s.source_name}</span>}
                    {s.outlets > 1 && <span style={{ marginLeft: 4 }}>· {tx("outletsCount", { n: s.outlets })}</span>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
        <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.6 }}>
          <span>{data.connection_name} · {data.model}</span>
          <span> · {formatRelative(new Date(data.generated_at * 1000), { lang: language })}</span>
          {data.cached && <span> · {tx("cached")}</span>}
          {data.truncated && <span> · {tx("truncated")}</span>}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" onClick={() => void generate(true)} disabled={loading} style={smallBtn}>
            {loading ? tx("generating") : tx("regenerate")}
          </button>
          <button type="button" onClick={() => askAi(briefPrompt(data.text, language))} style={ghostBtn}>
            {tx("askDeep")}
          </button>
        </div>
      </>
    );
  } else if (loading) {
    body = (
      <div>
        <AiThinking label={tx("generating")} startedAt={startedAt} />
      </div>
    );
  } else {
    body = (
      <div style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.6 }}>
        <div>{tx("intro")}</div>
        <div style={{ marginTop: 6 }}>
          <button type="button" onClick={() => void generate(false)} style={smallBtn}>{tx("generate")}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="ggip-news-ai-brief" style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)" }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
          padding: "6px 8px", cursor: "pointer", background: "transparent", border: "none",
          color: "var(--text-1)", fontSize: 11.5, fontWeight: 700, textAlign: "left" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><AiIcon size={12} busy={loading} />{title}</span>
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
      </button>
      {open && <div style={{ padding: "0 8px 8px", display: "flex", flexDirection: "column", gap: 8 }}>{body}</div>}
    </div>
  );
}
