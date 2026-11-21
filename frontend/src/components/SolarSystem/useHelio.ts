/**
 * 日球层空间天气编排：按模拟时间确保事件窗口已取，安装/更新 Cesium 图形层，向面板提供当前事件。
 * 工作区只需调用一次并把返回值交给 HelioPanel。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { Cartesian3, Viewer } from "cesium";
import { conditionsAt, eventsNear, useSpaceWeatherStore, windowOf, type HelioEvent } from "../../store/spaceWeatherStore";
import { installHelioLayer, type HelioLayerControl, type HelioObserver } from "./solarHelioLayer";

/**
 * 场景里画哪些事件（面板仍列出全部）：
 *  · 耀斑只画 M/X 级或与其他事件关联的（一个窗口里常有上百个 C 级耀斑）；
 *  · CME 默认只画「重点」：做过 WSA-ENLIL 模拟、速度 ≥ 800 km/s，或当前选中的——活跃期同时在途的 CME 可达四五十个，
 *    全画会叠成一团；面板里可切到「全部」。
 */
export const KEY_CME_SPEED = 800;
export function drawableEvents(events: HelioEvent[], allCmes = false, selected: string | null = null): HelioEvent[] {
  return events.filter((e) => {
    if (e.kind === "CME") return !!e.geometry && (allCmes || e.id === selected || !!e.enlil || e.geometry.speed >= KEY_CME_SPEED);
    if (e.kind === "FLR") return /^[MX]/i.test(e.class ?? "") || e.linked.length > 0;
    return false;
  });
}

export function useHelio(opt: {
  /** 只取数不画图（如只开了地球磁层，也需要同一份太阳风窗口）。 */
  fetchOnly?: boolean;
  active: boolean; parker: boolean; getViewer: () => Viewer | null; scale: number;
  epochRef: React.MutableRefObject<number>; epochMs: number;
  positionOf: (id: number) => Cartesian3 | undefined; observers: () => HelioObserver[];
}) {
  const windows = useSpaceWeatherStore((s) => s.windows);
  const ensure = useSpaceWeatherStore((s) => s.ensure);
  const [selected, setSelected] = useState<string | null>(null);
  const [allCmes, setAllCmes] = useState(false);
  const ctl = useRef<HelioLayerControl | null>(null);
  const windowsRef = useRef(windows);
  windowsRef.current = windows;
  const optRef = useRef(opt);
  optRef.current = opt;

  const win = windowOf(opt.epochMs);
  useEffect(() => { if (opt.active || opt.fetchOnly) ensure(opt.epochMs); }, [opt.active, opt.fetchOnly, win]);   // eslint-disable-line react-hooks/exhaustive-deps

  const near = useMemo(() => eventsNear(windows, win * 30 * 86_400_000 + 1), [windows, win]);
  // 取数失败（后端重启、上游抖动）不能一直停在错误状态：30 秒后重试（ensure 只会重发失败或过期的窗口）
  useEffect(() => {
    if (near.status !== "error" || !(opt.active || opt.fetchOnly)) return;
    const t = setTimeout(() => ensure(optRef.current.epochMs), 30_000);
    return () => clearTimeout(t);
  }, [near.status, opt.active, opt.fetchOnly]);   // eslint-disable-line react-hooks/exhaustive-deps
  const drawable = useMemo(() => drawableEvents(near.events, allCmes, selected), [near.events, allCmes, selected]);

  // 工作区的 Viewer 在本 Hook 之后的 effect 里才创建：没有就逐帧等，装好后计数 +1 触发首次 set。
  const [installed, setInstalled] = useState(0);
  useEffect(() => {
    if (!opt.active) return;
    let c: HelioLayerControl | null = null;
    let raf = 0;
    const attempt = () => {
      const v = optRef.current.getViewer();
      if (!v || v.isDestroyed()) { raf = requestAnimationFrame(attempt); return; }
      c = installHelioLayer(v, {
        scale: optRef.current.scale,
        simNow: () => optRef.current.epochRef.current,
        positionOf: (id) => optRef.current.positionOf(id),
        observers: () => optRef.current.observers(),
        windAt: (ms) => conditionsAt(windowsRef.current, ms).speed,
      });
      ctl.current = c;
      setInstalled((n) => n + 1);
    };
    attempt();
    return () => { cancelAnimationFrame(raf); if (c) { c.destroy(); if (ctl.current === c) ctl.current = null; } };
  }, [opt.active]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    ctl.current?.set({ events: drawable, visible: opt.active, parker: opt.parker, selected });
  }, [drawable, opt.active, opt.parker, selected, installed]);

  const cond = conditionsAt(windows, opt.epochMs);
  return { ...near, selected, setSelected, allCmes, setAllCmes, wind: cond.speed, kp: cond.kp, windSource: cond.source, windows };
}
