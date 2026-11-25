/**
 * 「全部设置」导出 / 导入：把本机浏览器里 GGIP 的偏好（外观、地图与图层、布局、关注城市、各工作区设置）
 * 打包成一个 JSON 文件，可在另一个 GGIP 实例里导入并应用。
 *
 * 安全原则（导出与导入两端都执行，互为兜底）：
 *  1. 只认白名单里的 localStorage 键；未登记的键（含各类缓存、密钥覆盖项）一律不进文件。
 *  2. 白名单之外再明确列出「永不导出」的键（MapTiler / Mapillary 密钥、自托管瓦片地址等）。
 *  3. 对每个值递归清洗：属性名像密钥 / 令牌 / 密码 / Cookie 的整项丢弃，字符串里的 key=、token= 等查询参数去值。
 *  4. 后端「密钥」面板里保存的密钥、本地接收机连接信息存在服务端，本来就不在浏览器里，不会进文件。
 */

export const SETTINGS_SCHEMA = "ggip-settings";
export const SETTINGS_VERSION = 1;
export const MAX_BUNDLE_BYTES = 12 * 1024 * 1024;
const MAX_ENTRIES = 300;

export type SettingsGroupId = "appearance" | "map" | "layout" | "workspace" | "data";

export interface GroupDef {
  id: SettingsGroupId; label: string; hint: string; exact: string[]; prefixes: string[]; optional?: boolean;
}

export const SETTINGS_GROUPS: GroupDef[] = [
  { id: "appearance", label: "外观", hint: "界面风格、主题、强调色、字体、界面语言、缩放、动效与三维视效开关",
    exact: ["ggip-appearance", "ggip-solar-bloom", "ggip-locale"], prefixes: [] },
  { id: "map", label: "地图与图层", hint: "底图与历史年份、开启的图层、图层分组折叠、分层设色、云图、闪电窗口、街景与推演设置",
    exact: ["ggip-map-settings", "ggip-layers-view", "ggip-layerpanel-collapsed", "ggip-hypso", "ggip-taiwan-adiz",
      "ggip-lightning-window", "ggip-streetview", "ggip-simulation-settings", "ggip-geosat"], prefixes: ["ggip-geosat-"] },
  { id: "layout", label: "布局与城市栏", hint: "侧栏与详情面板宽度、三维图层面板开合、顶栏关注城市",
    exact: ["ggip-sidebar-w", "ggip-detail-w", "ggip-cesium-layers", "ggip-city-watch"], prefixes: [] },
  { id: "workspace", label: "工作区偏好", hint: "太阳系工作区开关与单位、宏观经济关注、广播播放器与收藏",
    exact: ["ggip-macro-settings", "ggip-broadcast"], prefixes: ["ggip-solar-"] },
  { id: "data", label: "我的数据（可选）", hint: "图钉、战术标绘与导入的图层——这是你的内容而不是设置，默认不导出",
    exact: ["ggip-user-pins", "ggip-user-plot", "ggip-user-import"], prefixes: [], optional: true },
];

/** 即使将来有人把前缀放宽，这些键也绝不导出 / 导入。 */
const NEVER_KEYS = new Set([
  "ggip-maptiler-frontend-keys", "ggip-maptiler-key-idx", "ggip-mapillary-key-idx",
  "ggip-protomaps-url", "ggip-protomaps-build", "ggip-protomaps-build-ts",
  "ggip-overpass-history", "ggip-ui-settings", "ggip-feed-sweep",
]);
const NEVER_PATTERN = /(^|[-_])(keys?|tokens?|secrets?|passwords?|credentials?|cookies?)([-_]|$)/i;

export function groupOfKey(key: string): GroupDef | null {
  if (NEVER_KEYS.has(key) || NEVER_PATTERN.test(key)) return null;
  return SETTINGS_GROUPS.find((g) => g.exact.includes(key) || g.prefixes.some((p) => key.startsWith(p))) ?? null;
}

// ── 清洗 ────────────────────────────────────────────────
const SECRET_NAME = /(api[-_ ]?key|apikey|access[-_ ]?(key|token)|secret|passw(or)?d|credential|authorization|bearer|cookie|private[-_ ]?key|^token$|[-_]token$|^key$|[-_]keys?$|^keys$)/i;
const SECRET_QUERY = /([?&;](?:key|api_?key|apikey|token|access_token|auth|signature|sig|x-api-key)=)[^&#\s"']+/gi;

export interface ScrubStats { redacted: number }

export function scrubValue(value: unknown, stats: ScrubStats): unknown {
  if (typeof value === "string") {
    return value.replace(SECRET_QUERY, (_m, prefix: string) => { stats.redacted++; return `${prefix}REDACTED`; });
  }
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, stats));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_NAME.test(k)) { stats.redacted++; continue; }
      out[k] = scrubValue(v, stats);
    }
    return out;
  }
  return value;
}

// ── 打包 ────────────────────────────────────────────────
export interface BundleEntry { key: string; value: unknown; raw?: boolean }
export interface SettingsBundle {
  schema: typeof SETTINGS_SCHEMA; version: number; app: "GGIP"; exportedAt: string;
  groups: SettingsGroupId[]; redacted: number; entries: BundleEntry[];
}

function toEntry(key: string, text: string, stats: ScrubStats): BundleEntry {
  try { return { key, value: scrubValue(JSON.parse(text), stats) }; }
  catch { return { key, value: scrubValue(text, stats), raw: true }; }
}

export function collectSettings(
  storage: Pick<Storage, "length" | "key" | "getItem">,
  opts: { includeData?: boolean; now?: Date } = {},
): SettingsBundle {
  const stats: ScrubStats = { redacted: 0 };
  const entries: BundleEntry[] = [];
  const groups = new Set<SettingsGroupId>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key) continue;
    const group = groupOfKey(key);
    if (!group || (group.optional && !opts.includeData)) continue;
    const text = storage.getItem(key);
    if (text == null) continue;
    entries.push(toEntry(key, text, stats));
    groups.add(group.id);
  }
  entries.sort((a, b) => a.key.localeCompare(b.key));
  return {
    schema: SETTINGS_SCHEMA, version: SETTINGS_VERSION, app: "GGIP", exportedAt: (opts.now ?? new Date()).toISOString(),
    groups: SETTINGS_GROUPS.filter((g) => groups.has(g.id)).map((g) => g.id), redacted: stats.redacted, entries,
  };
}

// ── 解析与应用 ──────────────────────────────────────────
export interface ParsedSettings {
  bundle: SettingsBundle;
  /** 各分组将写入的键数（已再次清洗并按白名单过滤）。 */
  counts: Partial<Record<SettingsGroupId, number>>;
  /** 因不在白名单、疑似密钥或格式不对而丢弃的键。 */
  ignored: string[];
  /** 导入时又被清洗掉的疑似密钥项数。 */
  redacted: number;
}
export type ParseResult = { ok: true; parsed: ParsedSettings } | { ok: false; error: string };

export function parseSettings(text: string): ParseResult {
  if (text.length > MAX_BUNDLE_BYTES) return { ok: false, error: "文件过大（超过 12 MB），不像是 GGIP 设置文件" };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "不是有效的 JSON 文件" }; }
  const o = raw as Partial<SettingsBundle> | null;
  if (!o || typeof o !== "object" || o.schema !== SETTINGS_SCHEMA) return { ok: false, error: "这不是 GGIP 导出的设置文件（缺少 schema 标记）" };
  if (typeof o.version !== "number" || o.version > SETTINGS_VERSION) {
    return { ok: false, error: `设置文件版本（${String(o.version)}）比当前程序支持的（${SETTINGS_VERSION}）新，请先升级 GGIP` };
  }
  if (!Array.isArray(o.entries)) return { ok: false, error: "设置文件缺少 entries 列表" };
  if (o.entries.length > MAX_ENTRIES) return { ok: false, error: "设置项过多，文件可能已损坏" };

  const stats: ScrubStats = { redacted: 0 };
  const entries: BundleEntry[] = [];
  const ignored: string[] = [];
  const counts: Partial<Record<SettingsGroupId, number>> = {};
  for (const e of o.entries as BundleEntry[]) {
    if (!e || typeof e.key !== "string") { ignored.push("(无效项)"); continue; }
    const group = groupOfKey(e.key);
    if (!group) { ignored.push(e.key); continue; }
    entries.push({ key: e.key, value: scrubValue(e.value, stats), ...(e.raw ? { raw: true } : {}) });
    counts[group.id] = (counts[group.id] ?? 0) + 1;
  }
  if (!entries.length) return { ok: false, error: "文件里没有可应用的设置项" };
  const bundle: SettingsBundle = {
    schema: SETTINGS_SCHEMA, version: o.version, app: "GGIP", exportedAt: typeof o.exportedAt === "string" ? o.exportedAt : "",
    groups: SETTINGS_GROUPS.filter((g) => counts[g.id]).map((g) => g.id), redacted: stats.redacted, entries,
  };
  return { ok: true, parsed: { bundle, counts, ignored, redacted: stats.redacted } };
}

/** 写入本机存储；只写 selected 分组。返回实际写入的键。调用方随后应刷新页面让各 store 重新读取。 */
export function applySettings(bundle: SettingsBundle, storage: Pick<Storage, "setItem">, selected?: SettingsGroupId[]): string[] {
  const written: string[] = [];
  for (const e of bundle.entries) {
    const group = groupOfKey(e.key);
    if (!group || (selected && !selected.includes(group.id))) continue;
    storage.setItem(e.key, e.raw ? String(e.value) : JSON.stringify(e.value));
    written.push(e.key);
  }
  return written;
}

export function settingsFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `ggip-settings-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}
