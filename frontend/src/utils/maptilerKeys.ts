/**
 * MapTiler 多密钥轮询：`VITE_MAPTILER_API_KEY` 支持逗号分隔配置多个密钥，
 * 某个密钥失效/超额（style.json 403）时自动换下一个，不需要手动改 .env 重启。
 *
 * 当前用到第几个密钥的下标存在 sessionStorage：同一浏览器会话内不会对已知
 * 失效的密钥重复发起请求；全部密钥都试过之后 active() 返回空串，调用方
 * （MapView.tsx）据此回退到免密钥的 CARTO 底图。密钥面板可保存当前浏览器覆盖，
 * 该设置优先于构建期 VITE_MAPTILER_API_KEY，清除覆盖后恢复构建期配置。
 */

export function parseMaptilerKeys(raw: string): string[] {
  return raw.split(",").map((k) => k.trim()).filter(Boolean);
}

interface KeyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface KeyRotator {
  /** 当前应使用的密钥；全部密钥都已知失效时返回空串。 */
  active(): string;
  /** 标记当前密钥失效，切到下一个。返回是否还有下一个可用密钥。 */
  advance(): boolean;
}

export function createKeyRotator(
  keys: string[],
  storage: KeyStorage,
  storageKey: string = "ggip-maptiler-key-idx",
): KeyRotator {
  let index = 0;
  try {
    const raw = storage.getItem(storageKey);
    const n = raw ? parseInt(raw, 10) : 0;
    index = Number.isFinite(n) && n >= 0 && n < keys.length ? n : 0;
  } catch { /* 隐私模式等场景下 sessionStorage 不可用，从头开始 */ }

  return {
    active: () => (index < keys.length ? keys[index] : ""),
    advance: () => {
      if (index >= keys.length) return false;
      index += 1;
      try { storage.setItem(storageKey, String(index)); } catch { /* 同上 */ }
      return index < keys.length;
    },
  };
}

const _viteKeys = parseMaptilerKeys(((import.meta as any).env?.VITE_MAPTILER_API_KEY ?? "") as string);
const _overrideStorageKey = "ggip-maptiler-frontend-keys";
const _storage: KeyStorage = typeof sessionStorage !== "undefined"
  ? sessionStorage
  : { getItem: () => null, setItem: () => { /* SSR/无 sessionStorage 环境下静默忽略 */ } };
let _rotatorKeysSignature: string | null = null;
let _rotator: KeyRotator | null = null;

function currentSettings(): { keys: string[]; source: "browser" | "vite"; overridden: boolean } {
  try {
    const override = localStorage.getItem(_overrideStorageKey);
    if (override !== null) return { keys: parseMaptilerKeys(override), source: "browser", overridden: true };
  } catch { /* 隐私模式禁止 localStorage 时仍可使用 Vite 配置 */ }
  return { keys: _viteKeys, source: "vite", overridden: false };
}

function currentRotator(): KeyRotator {
  const { keys } = currentSettings();
  const signature = keys.join("\u0000");
  if (!_rotator || signature !== _rotatorKeysSignature) {
    _rotatorKeysSignature = signature;
    _rotator = createKeyRotator(keys, _storage);
  }
  return _rotator;
}

/** 当前应使用的 MapTiler 密钥；没配置或全部已知失效时返回空串。 */
export function activeMaptilerKey(): string {
  return currentRotator().active();
}

/** 标记当前密钥失效，切到下一个。返回是否还有下一个可用密钥。 */
export function advanceMaptilerKey(): boolean {
  return currentRotator().advance();
}

/** 是否配置了至少一个 MapTiler 密钥（不代表当前一定可用，仅供 UI 文案判断）。 */
export function hasAnyMaptilerKey(): boolean {
  return currentSettings().keys.length > 0;
}

/** Number of frontend MapTiler keys embedded by Vite; never returns key values. */
export function maptilerKeyCount(): number {
  return currentSettings().keys.length;
}

/** Returns the browser-visible client keys only to the local settings UI. */
export function getMaptilerFrontendKeySettings(): { keys: string[]; source: "browser" | "vite"; overridden: boolean } {
  const settings = currentSettings();
  return { ...settings, keys: [...settings.keys] };
}

/** Store a browser-local override; API keys are client keys already sent to MapTiler. */
export function saveMaptilerFrontendKeys(raw: string): void {
  localStorage.setItem(_overrideStorageKey, parseMaptilerKeys(raw).join(","));
  try { _storage.setItem("ggip-maptiler-key-idx", "0"); } catch { /* session storage may be unavailable */ }
  _rotator = null;
  _rotatorKeysSignature = null;
}

/** Remove browser override and resume the VITE_MAPTILER_API_KEY build-time value. */
export function resetMaptilerFrontendKeys(): void {
  localStorage.removeItem(_overrideStorageKey);
  try { _storage.setItem("ggip-maptiler-key-idx", "0"); } catch { /* session storage may be unavailable */ }
  _rotator = null;
  _rotatorKeysSignature = null;
}
