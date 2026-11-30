import type React from "react";
import type { ReactNode } from "react";
import { safeUrl } from "../../utils/html";

const INLINE = /(`[^`]+`)|(\[[^\]]+\]\([^\s]+\))|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)/g;
const LINK = /^\[([^\]]+)\]\(([^\s]+)\)$/;

function hrefOf(raw: string): string | null {
  const match = LINK.exec(raw);
  if (!match) return null;
  const safe = safeUrl(match[2]);
  return safe && safe !== "#" ? safe : null;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  INLINE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("`")) {
      nodes.push(<code key={index++} style={{ fontFamily: "var(--font-mono)", fontSize: 10, background: "var(--bg-1)", border: "1px solid var(--border-2)", padding: "0 3px" }}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("[")) {
      const linkMatch = LINK.exec(token);
      const label = linkMatch?.[1] ?? token;
      const href = hrefOf(token);
      nodes.push(href
        ? <a key={index++} href={href} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)", textDecoration: "underline" }}>{label}</a>
        : <span key={index++}>{label}</span>);
    } else if (token.startsWith("**")) {
      nodes.push(<strong key={index++}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em key={index++}>{token.slice(1, -1)}</em>);
    }
    last = INLINE.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

type Block =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "heading"; level: number; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "code"; lines: string[] }
  | { kind: "table"; header: string[]; align: Align[]; rows: string[][] };

type Align = "left" | "center" | "right" | undefined;

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** 按 | 切分表格行（去掉首尾的 |；\| 是转义的竖线，不作分隔）。 */
function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "\\" && trimmed[i + 1] === "|") { current += "|"; i += 1; continue; }
    if (ch === "|") { cells.push(current.trim()); current = ""; continue; }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function alignOf(cell: string): Align {
  const c = cell.trim();
  if (c.startsWith(":") && c.endsWith(":")) return "center";
  if (c.endsWith(":")) return "right";
  if (c.startsWith(":")) return "left";
  return undefined;
}

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (list) {
      blocks.push({ kind: "list", ordered: list.ordered, items: list.items });
      list = null;
    }
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", lines: paragraph });
      paragraph = [];
    }
  };

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = /^\s*```/.exec(line);
    if (fence) {
      flush();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "code", lines: codeLines });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    // GFM 表格：表头行后紧跟分隔行（| --- | :---: |），随后连续的 | 行都是数据行
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      flush();
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map(alignOf);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        const cells = splitRow(lines[i]);
        rows.push(header.map((_, c) => cells[c] ?? ""));
        i += 1;
      }
      i -= 1;
      blocks.push({ kind: "table", header, align, rows });
      continue;
    }
    const heading = /^\s*(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || ordered) {
      if (paragraph.length) {
        blocks.push({ kind: "paragraph", lines: paragraph });
        paragraph = [];
      }
      const isOrdered = Boolean(ordered);
      if (!list || list.ordered !== isOrdered) {
        if (list) blocks.push({ kind: "list", ordered: list.ordered, items: list.items });
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push((bullet ?? ordered)![1]);
      continue;
    }
    if (list) {
      blocks.push({ kind: "list", ordered: list.ordered, items: list.items });
      list = null;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

export default function ChatMarkdown({ text }: { text: string }) {
  const blocks = parseBlocks(text);
  return (
    <div style={{ fontSize: 10.5, lineHeight: 1.65, color: "var(--text-2)", overflowWrap: "anywhere" }}>
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          const Tag = `h${block.level}` as "h1" | "h2" | "h3";
          return <Tag key={index} style={{ margin: "4px 0 2px", fontSize: block.level === 1 ? 12 : block.level === 2 ? 11.5 : 11, color: "var(--text-1)", fontWeight: 700 }}>{renderInline(block.text)}</Tag>;
        }
        if (block.kind === "code") {
          return <pre key={index} style={{ margin: "4px 0", padding: "6px 7px", whiteSpace: "pre-wrap", fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-2)", background: "var(--bg-1)", border: "1px solid var(--border-2)" }}>{block.lines.join("\n")}</pre>;
        }
        if (block.kind === "table") {
          const cell = (align: Align, head: boolean): React.CSSProperties => ({
            padding: "3px 7px", border: "1px solid var(--border-2)", textAlign: align ?? "left", verticalAlign: "top",
            whiteSpace: "nowrap", ...(head ? { background: "var(--bg-2)", color: "var(--text-1)", fontWeight: 700 } : {}),
          });
          return (
            // 宽表格只在自己的容器里横向滚动，不把整个对话区撑出横向滚动条
            <div key={index} style={{ margin: "5px 0", maxWidth: "100%", overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontSize: 10, lineHeight: 1.5, overflowWrap: "normal" }}>
                <thead><tr>{block.header.map((h, c) => <th key={c} style={cell(block.align[c], true)}>{renderInline(h)}</th>)}</tr></thead>
                <tbody>{block.rows.map((row, r) => (
                  <tr key={r}>{row.map((v, c) => <td key={c} style={cell(block.align[c], false)}>{renderInline(v)}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          );
        }
        if (block.kind === "list") {
          const items = block.items.map((item, i) => <li key={i} style={{ marginBottom: 2 }}>{renderInline(item)}</li>);
          return block.ordered
            ? <ol key={index} style={{ margin: "4px 0", paddingLeft: 18 }}>{items}</ol>
            : <ul key={index} style={{ margin: "4px 0", paddingLeft: 18 }}>{items}</ul>;
        }
        return (
          <p key={index} style={{ margin: index === 0 ? 0 : "4px 0 0", whiteSpace: "pre-wrap" }}>
            {block.lines.map((line, i) => <span key={i}>{i > 0 ? <br /> : null}{renderInline(line)}</span>)}
          </p>
        );
      })}
    </div>
  );
}
