import { useEffect, useState } from "react";
import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const fallback = () => textOf(currentLanguage(), P6D_MISC_TEXT.loadFailed, "p6dMisc", "loadFailed");

export interface AsyncState<T> { data: T | null; error: string | null; loading: boolean }

/** 挂载时执行一次异步加载；卸载后不再写状态。 */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> {
  const [s, setS] = useState<AsyncState<T>>({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    load().then((data) => { if (alive) setS({ data, error: null, loading: false }); })
      .catch((e) => { if (alive) setS({ data: null, error: e?.response?.data?.meta?.error || e?.message || fallback(), loading: false }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return s;
}
