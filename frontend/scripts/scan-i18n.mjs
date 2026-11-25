/**
 * i18n 硬编码字符串扫描器。
 *
 * 列出 frontend/src 源码中仍然「硬编码」的中文 / 英文用户可见字符串，
 * 用于逐步把 UI 文案迁到语言包（frontend/src/i18n/locales/）。它不要求为 0，
 * 每期迁移后应报告剩余数量下降。
 *
 * 判定口径（尽力而为，不追求精确）：
 *  - 扫描 .ts/.tsx 源码，跳过 *.test.ts(x)、*.spec.ts(x)、.d.ts 与 i18n 目录本身；
 *  - 跳过纯注释行、import/export 行、console.*、以 // 或 * 开头的行；
 *  - 中文：匹配 CJK 汉字的字符串字面量（'…' / "…" / `…` 内的内容）；
 *  - 英文：匹配含 2 个以上可读英文单词的字符串字面量（避免误报单个标识符）。
 *
 * 用法：node scripts/scan-i18n.mjs [--json]
 *   不加参数输出可读清单 + 汇总；--json 输出机器可读 JSON（供 CI / 报告）。
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "src");

const EXTS = new Set([".ts", ".tsx"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist"]);
const SKIP_SUFFIX = /\.(test|spec)\.tsx?$/;
const SKIP_NAMES = new Set(["vite-env.d.ts"]);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) { if (!SKIP_DIRS.has(name)) yield* walk(p); }
    else yield p;
  }
}

// 中文字符（含 CJK 扩展中的常用区）
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
// 英文：至少 2 个由空格分隔的单词，允许常见标点与数字
const EN_WORD = /[A-Za-z]{2,}(?:['’-][A-Za-z]{2,})?/g;
const EN_PHRASE = /[A-Za-z]{2,}[\s/&·-]+[A-Za-z]{2,}/;

function extractStrings(line) {
  const out = [];
  // 匹配三类引号字符串（含模板串）；不做转义深度解析，够扫硬编码用
  const re = /(['"`])((?:(?!\1).)*)\1/g;
  let m;
  while ((m = re.exec(line)) !== null) {
    const body = m[2];
    if (!body.trim()) continue;
    out.push(body);
  }
  return out;
}

/**
 * JSX 文本节点：`<div>中文</div>` 里的「中文」不是字符串字面量，但同样是硬编码文案。
 * 做法：去掉行内所有标签与花括号表达式，剩下的可见文字若含中文即计一处。
 * 返回 0 或 1（一行最多算一处），避免把一行拆成多个碎片抬高噪声。
 */
function jsxText(line) {
  // 只处理看起来像 JSX 的行（含 < 或纯文本行）
  const stripped = line
    .replace(/<[^<>]*>/g, " ")      // 去掉标签
    .replace(/\{[^{}]*\}/g, " ")    // 去掉表达式
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped) return 0;
  // 排除纯符号 / 纯英文标识符残留
  if (!CJK.test(stripped)) return 0;
  return 1;
}

function isCommentOrTrivia(line) {
  const t = line.trim();
  if (!t) return true;
  if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return true;
  // 注释 `// …` 前缀行（允许前导空白）
  if (t.startsWith("import ") || t.startsWith("export ") || t.startsWith("import(")) return true;
  if (/^console\.(log|warn|error|info|debug)\b/.test(t)) return true;
  // 纯声明 / 类型 / 注释分隔线
  if (/^\/\/|^--|^===|^══/.test(t)) return true;
  return false;
}

function scan() {
  const results = [];
  for (const file of walk(ROOT)) {
    const rel = relative(join(ROOT, ".."), file).replace(/\\/g, "/");
    if (!EXTS.has(file.slice(file.lastIndexOf(".")))) continue;
    if (SKIP_SUFFIX.test(file)) continue;
    if (SKIP_NAMES.has(file.slice(file.lastIndexOf("/") + 1))) continue;
    // 语言包本身就是译文，不算硬编码（路径形如 src/i18n/...）
    if (rel.includes("/i18n/")) continue;

    let text;
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    const lines = text.split(/\r?\n/);
    const hits = [];
    lines.forEach((line, i) => {
      if (isCommentOrTrivia(line)) return;
      // 去掉行内 // 注释再抽字符串，避免把注释当文案
      const code = line.replace(/\/\/.*$/, "");
      let found = false;
      for (const s of extractStrings(code)) {
        // 中文
        if (CJK.test(s)) { hits.push({ line: i + 1, lang: "zh", text: s }); found = true; continue; }
        // 英文短语
        if (EN_PHRASE.test(s) && (s.match(EN_WORD) ?? []).length >= 2) {
          // 排除纯标识符/路径/常量
          if (/^[A-Za-z0-9_./:,-]+$/.test(s)) continue;
          hits.push({ line: i + 1, lang: "en", text: s }); found = true;
        }
      }
      // JSX 里的裸文本节点（不含引号的中文文案）
      if (!found && jsxText(code)) {
        hits.push({ line: i + 1, lang: "zh", text: code.trim().slice(0, 80) });
      }
    });
    if (hits.length) results.push({ file: rel, count: hits.length, hits });
  }
  results.sort((a, b) => b.count - a.count);
  return results;
}

const results = scan();
const total = results.reduce((n, r) => n + r.count, 0);
const zhTotal = results.reduce((n, r) => n + r.hits.filter((h) => h.lang === "zh").length, 0);
const enTotal = results.reduce((n, r) => n + r.hits.filter((h) => h.lang === "en").length, 0);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ files: results.length, total, zhTotal, enTotal, results }, null, 2));
} else {
  console.log(`\n硬编码字符串扫描（frontend/src，排除测试与 i18n 目录）\n`);
  console.log(`文件数：${results.length}  字符串总数：${total}（中文 ${zhTotal} / 英文 ${enTotal}）\n`);
  for (const r of results) {
    console.log(`${r.file}  (${r.count})`);
    for (const h of r.hits.slice(0, 5)) {
      const preview = h.text.length > 60 ? h.text.slice(0, 60) + "…" : h.text;
      console.log(`   L${h.line} [${h.lang}] ${preview}`);
    }
    if (r.hits.length > 5) console.log(`   … 另有 ${r.hits.length - 5} 处`);
  }
  console.log(`\n汇总：${results.length} 个文件，${total} 处硬编码（中文 ${zhTotal} / 英文 ${enTotal}）。`);
}