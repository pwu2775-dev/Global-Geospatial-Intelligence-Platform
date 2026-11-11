/** 各数据源独立串行采样。下一次请求只在当前请求结束后启动，避免慢接口饥饿。 */
export function startSolarPolling(task: (signal: AbortSignal) => Promise<void>, interval: number | null): () => void {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    try { await task(controller.signal); }
    catch { /* 数据源负责显示错误；轮询本身不因一次失败终止。 */ }
    if (!controller.signal.aborted && interval !== null) timer = setTimeout(run, interval);
  };
  void run();
  return () => { controller.abort(); clearTimeout(timer); };
}
