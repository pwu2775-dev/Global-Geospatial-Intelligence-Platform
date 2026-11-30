/**
 * 桌面版界面设置的本机备份与恢复。
 *
 * localStorage 按「地址 + 端口」分开存；桌面版后端的固定端口可能被 Windows 动态保留（Hyper-V / WSL / Docker），
 * 换成随机端口后界面就像一个新站点，所有设置都不见了。这里把整份 localStorage 同步到后端数据目录
 * （/api/v1/desktop/settings → %APPDATA%/GGIP/ui-settings.json），启动时若本地没有任何 ggip- 设置就从备份恢复。
 *
 * 必须在应用模块（各 zustand persist store）导入之前完成恢复，所以 main.tsx 先等它，再动态导入 appMain。
 * 网页版 / 源码运行时后端返回 enabled=false，什么都不做。
 */

const API = ((import.meta as any).env?.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");
const URL_ = `${API}/desktop/settings`;
export const SYNC_INTERVAL_MS = 3000;

type StorageLike = Pick<Storage, "length" | "key" | "getItem" | "setItem">;

export function snapshot(storage: StorageLike): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k == null) continue;
    const v = storage.getItem(k);
    if (v != null) out[k] = v;
  }
  return out;
}

function hasAppSettings(storage: StorageLike): boolean {
  for (let i = 0; i < storage.length; i++) if (storage.key(i)?.startsWith("ggip-")) return true;
  return false;
}

export interface RestoreResult { enabled: boolean; restored: number }

/** 启动时调用：后端是桌面模式且本地没有 ggip- 设置时，把备份写回 localStorage。任何失败都静默放行。 */
export async function restoreDesktopSettings(
  fetchImpl: typeof fetch = fetch,
  storage: StorageLike = localStorage,
  timeoutMs = 1500,
): Promise<RestoreResult> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(URL_, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) return { enabled: false, restored: 0 };
    const body = await r.json();
    if (!body?.enabled) return { enabled: false, restored: 0 };
    const entries = body.entries;
    if (!entries || typeof entries !== "object" || hasAppSettings(storage)) return { enabled: true, restored: 0 };
    let n = 0;
    for (const [k, v] of Object.entries(entries)) {
      if (typeof v !== "string") continue;
      try { storage.setItem(k, v); n++; } catch { /* 配额满：能写多少写多少 */ }
    }
    return { enabled: true, restored: n };
  } catch {
    return { enabled: false, restored: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/** 把当前 localStorage 推到后端；内容没变就不发。返回新的「上次已同步」文本。 */
export async function pushIfChanged(
  last: string | null,
  fetchImpl: typeof fetch = fetch,
  storage: StorageLike = localStorage,
): Promise<string | null> {
  const text = JSON.stringify({ entries: snapshot(storage) });
  if (text === last) return last;
  try {
    const r = await fetchImpl(URL_, { method: "PUT", headers: { "Content-Type": "application/json" }, body: text });
    return r.ok ? text : last;
  } catch {
    return last;
  }
}

/** 桌面模式下周期同步，并在窗口隐藏时补一次。 */
export function startDesktopSettingsSync(): () => void {
  let last: string | null = null;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { last = await pushIfChanged(last); } finally { busy = false; }
  };
  void tick();
  const id = setInterval(tick, SYNC_INTERVAL_MS);
  const onHide = () => { if (document.visibilityState === "hidden") void tick(); };
  document.addEventListener("visibilitychange", onHide);
  return () => { clearInterval(id); document.removeEventListener("visibilitychange", onHide); };
}
