/** 太阳系工作区的用户设置（图层、单位、泛光、昼夜光照等）记在浏览器本地，重新打开页面后恢复。 */
import { useEffect, useState } from "react";

const PREFIX = "ggip-solar-";

function read<T>(key: string, initial: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return initial;
    const value = JSON.parse(raw) as unknown;
    // 对象型设置与默认值合并：以后新增的图层开关不会因为旧记录缺字段而变成 undefined。
    if (initial && typeof initial === "object" && !Array.isArray(initial) && value && typeof value === "object") return { ...initial, ...(value as object) } as T;
    return typeof value === typeof initial ? (value as T) : initial;
  } catch { return initial; }
}

/** 与 useState 同形，但会把值写进 localStorage；存储不可用（隐私模式等）时退回普通状态。 */
export function useStoredState<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => read(key, initial));
  useEffect(() => {
    try { window.localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* 忽略 */ }
  }, [key, value]);
  return [value, setValue];
}
