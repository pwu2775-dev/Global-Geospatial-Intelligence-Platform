import { useEffect, useState } from "react";

export interface AsyncState<T> { data: T | null; error: string | null; loading: boolean }

/** 挂载时执行一次异步加载；卸载后不再写状态。 */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> {
  const [s, setS] = useState<AsyncState<T>>({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    load().then((data) => { if (alive) setS({ data, error: null, loading: false }); })
      .catch((e) => { if (alive) setS({ data: null, error: e?.response?.data?.meta?.error || e?.message || "加载失败", loading: false }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return s;
}
