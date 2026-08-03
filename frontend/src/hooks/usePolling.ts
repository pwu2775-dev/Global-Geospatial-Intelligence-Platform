/**
 * 可见性感知的轮询。
 *
 * 此前全项目 18 处 setInterval 都无条件运行：切到别的标签页、最小化、锁屏之后，
 * ADS-B(12s)、军机(30s)、雷达(5min)、气象网格(10min) 仍在照常请求。
 * 对 OpenSky / Open-Meteo / adsb.lol 这类有配额或限流的信源是实打实的浪费，
 * 而这段时间的数据根本没人看。
 *
 * 规则：
 *   · 页面不可见 → 停止计时器，完全不发请求
 *   · 重新可见   → 若距上次执行已超过一个周期，立刻补一次，再恢复计时
 *     （否则回到页面会先看到一段陈旧数据，直到下个周期才刷新）
 *
 * 注意 requestAnimationFrame 循环不需要这套处理——浏览器在标签页隐藏时
 * 本就会暂停 rAF；只有 setInterval / setTimeout 会继续跑。
 */

import { useEffect, useRef } from "react";

interface Options {
  /** 为 false 时完全不轮询（如图层未开启） */
  enabled?: boolean;
  /** 挂载时是否立即执行一次，默认 true */
  immediate?: boolean;
}

export function usePolling(
  callback: () => void,
  intervalMs: number,
  { enabled = true, immediate = true }: Options = {},
) {
  const cbRef = useRef(callback);
  const lastRunRef = useRef(0);
  cbRef.current = callback;   // 保持最新，避免因回调标识变化而反复重建计时器

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    let timer: ReturnType<typeof setInterval> | undefined;

    const run = () => {
      lastRunRef.current = Date.now();
      cbRef.current();
    };

    const start = () => {
      if (timer !== undefined) return;
      timer = setInterval(run, intervalMs);
    };
    const stop = () => {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stop();
        return;
      }
      // 回到前台：数据已过期则立即补一次，避免盯着陈旧画面等下一个周期
      if (Date.now() - lastRunRef.current >= intervalMs) run();
      start();
    };

    if (immediate) run();
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, intervalMs, immediate]);
}
