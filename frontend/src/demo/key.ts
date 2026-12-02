/**
 * 演示模式快照文件名规则。与 scripts/demo/key-vectors.json 的 _doc 完全一致，
 * 并由 demoKey.test.ts 逐条对拍该向量文件；快照脚本（Python）用同一份向量。
 *
 *   path            去掉 API 前缀（/api/v1）与首尾斜杠后加前导 /
 *   canonical_query 查询参数去掉空值，按 (key, value) 排序，key / value 各自 encodeURIComponent，
 *                   用 & 连接
 *   file            demo-data{path}/{sha1(canonical_query) 十六进制前 16 位}.json；无参数时为 _.json
 */

/** 与 Python urllib.parse.quote(safe="-_.!~*'()") 对齐：encodeURIComponent 之外再把 !'()* 也转义。 */
const encodeComponent = (s: string): string =>
  encodeURIComponent(s).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);

/** 原始 (key, value) 对，保持出现顺序；同 key 允许多次出现。 */
export type RawParam = [string, string];

function safeDecode(s: string): string {
  try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; }
}

/** URL 查询串 → 原始参数对。 */
export function paramsFromSearch(search: string): RawParam[] {
  const out: RawParam[] = [];
  const body = search.startsWith("?") ? search.slice(1) : search;
  for (const part of body.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const k = eq < 0 ? part : part.slice(0, eq);
    const v = eq < 0 ? "" : part.slice(eq + 1);
    out.push([safeDecode(k), safeDecode(v)]);
  }
  return out;
}

/** 丢弃空值，按 (key, value) 排序，各自编码后用 & 连接。 */
export function canonicalQuery(params: Iterable<RawParam>): string {
  const kept: RawParam[] = [];
  for (const [k, v] of params) {
    if (v == null || v === "") continue;
    kept.push([k, v]);
  }
  kept.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return kept.map(([k, v]) => `${encodeComponent(k)}=${encodeComponent(v)}`).join("&");
}

/** sha1(text) 的十六进制前 16 位。 */
export async function sha1Prefix16(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

export interface DemoKey {
  path: string;
  canonicalQuery: string;
  /** 站点根相对路径，例如 demo-data/news/headlines/_.json */
  file: string;
}

/**
 * 去掉 API 前缀后的 path + 参数对 → 快照键。
 * sha1 由调用方注入（测试里用 node:crypto 对拍；浏览器用 crypto.subtle）。
 */
export async function demoKeyOf(
  pathIn: string,
  params: Iterable<RawParam>,
  sha1: (text: string) => Promise<string>,
): Promise<DemoKey> {
  const path = `/${pathIn.replace(/^\/+|\/+$/g, "")}`;
  const cq = canonicalQuery(params);
  const name = cq ? `${await sha1(cq)}.json` : "_.json";
  return { path, canonicalQuery: cq, file: `demo-data${path}/${name}` };
}

/** 请求 URL → 快照键。URL 可以是相对 /api/v1/...，也可以是带 VITE_API_BASE_URL 前缀的绝对地址。 */
export async function demoKey(url: string, apiBase: string, sha1: (text: string) => Promise<string> = sha1Prefix16): Promise<DemoKey> {
  const { path, params } = splitUrl(url, apiBase);
  return demoKeyOf(path, params, sha1);
}

/**
 * 易变参数：时间戳、日期区间、视野范围、坐标。快照生成时会去掉它们（见 scripts/demo/merge_recorded.py），
 * 精确键读不到时前端也去掉它们再查一次。两边必须保持同一份名单。
 */
export const DEMO_VOLATILE_KEYS: ReadonlySet<string> = new Set(["at", "t", "time", "date", "start", "end", "bbox", "lat", "lon", "offset"]);

/**
 * 去掉易变参数仍读不到时的固定替身参数（按 path）。
 * /aircraft/live：带 bbox 才走社区 ADS-B（不带 bbox 会落到 OpenSky，演示版不能收录），
 * 所以快照只存一份全球 bbox 的社区 ADS-B 数据，任意视野都读它。
 */
export const DEMO_PARAM_ALIASES: Readonly<Record<string, RawParam[]>> = {
  "/aircraft/live": [["bbox", "-180,-90,180,90"], ["limit", "3000"]],
};

/**
 * 这些接口的时间参数是必填的，去掉会 422：快照里把它们存成字面值 "@snapshot"
 * （生成快照时脚本换成真实时间再请求后端），前端未命中时同样把这几个参数换成 "@snapshot"。
 */
export const DEMO_SNAPSHOT_PARAMS: Readonly<Record<string, readonly string[]>> = {
  "/space/solar-system/positions": ["at"],
  "/space/solar-system/orbits": ["at"],
  "/space/solar-system/spacecraft-positions": ["at"],
  "/economy/fx/history": ["start", "end"],
};

/** 去掉易变参数；登记在 DEMO_SNAPSHOT_PARAMS 里的改成 "@snapshot"。 */
export function stripVolatile(path: string, params: RawParam[]): RawParam[] {
  const norm = `/${path.replace(/^\/+|\/+$/g, "")}`;
  const keep = DEMO_SNAPSHOT_PARAMS[norm] ?? [];
  return params
    .filter(([k]) => !DEMO_VOLATILE_KEYS.has(k) || keep.includes(k))
    .map(([k, v]): RawParam => (keep.includes(k) ? [k, "@snapshot"] : [k, v]));
}

/** 精确键 → 去掉易变参数 → 固定替身，依次尝试（去重）。 */
export async function demoKeyCandidates(url: string, apiBase: string, sha1: (text: string) => Promise<string> = sha1Prefix16): Promise<DemoKey[]> {
  const { path, params } = splitUrl(url, apiBase);
  const norm = `/${path.replace(/^\/+|\/+$/g, "")}`;
  const lists: RawParam[][] = [params, stripVolatile(path, params)];
  if (DEMO_PARAM_ALIASES[norm]) lists.push(DEMO_PARAM_ALIASES[norm]);
  const out: DemoKey[] = [];
  for (const list of lists) {
    const k = await demoKeyOf(path, list, sha1);
    if (!out.some((o) => o.file === k.file)) out.push(k);
  }
  return out;
}

/** 判断请求是否指向后端 API（相对 /api/v1/... 或 apiBase 开头的绝对地址）。 */
export function isApiUrl(url: string, apiBase: string): boolean {
  if (!url) return false;
  const base = trimBase(apiBase);
  const baseOrigin = /^https?:\/\/[^/]+/i.exec(base)?.[0]?.toLowerCase() ?? null;
  const basePath = base.slice(baseOrigin?.length ?? 0);
  let rest = url;
  if (/^https?:\/\//i.test(url)) {
    const m = /^(https?:\/\/[^/]+)(\/.*)?$/i.exec(url);
    if (!m) return false;
    // 绝对地址只认与 apiBase 同源的
    if (!baseOrigin || m[1].toLowerCase() !== baseOrigin) return false;
    rest = m[2] ?? "/";
  }
  return rest === basePath || rest.startsWith(`${basePath}/`);
}

function trimBase(apiBase: string): string {
  return apiBase.replace(/\/+$/, "");
}

/** 去掉 API 前缀，拆出 path（无首尾斜杠）与原始参数对。 */
export function splitUrl(url: string, apiBase: string): { path: string; params: RawParam[] } {
  let rest = url;
  const absolute = /^https?:\/\/[^/]+(\/.*)?$/i.exec(url);
  if (absolute) rest = absolute[1] ?? "/";
  const base = trimBase(apiBase).replace(/^https?:\/\/[^/]+/i, "");
  if (base && rest.startsWith(`${base}/`)) rest = rest.slice(base.length);
  else if (base && rest === base) rest = "/";
  else if (base && !rest.startsWith("/")) rest = `/${rest}`;
  const qi = rest.indexOf("?");
  const pathPart = qi < 0 ? rest : rest.slice(0, qi);
  const search = qi < 0 ? "" : rest.slice(qi);
  return { path: pathPart.replace(/^\/+|\/+$/g, ""), params: paramsFromSearch(search) };
}

/** 浏览器环境下的 sha1 是否可用（crypto.subtle 需要 secure context：https 或 localhost）。 */
export function subtleAvailable(): boolean {
  return typeof crypto !== "undefined" && !!crypto.subtle;
}
