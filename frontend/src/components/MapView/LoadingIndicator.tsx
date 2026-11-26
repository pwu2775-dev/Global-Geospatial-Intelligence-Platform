/**
 * 地景加载进度显示（谷歌地球式）——跟踪 MapLibre 瓦片/地形流式加载：
 *  - 统计在途瓦片请求，换算为进度百分比 + 进度条
 *  - 加载中显示旋转地球图标 + "地景加载 NN%"，全部就绪后填满并淡出
 * 通过 dataloading/data/idle 事件统计，rAF 节流避免频繁重渲染。
 */

import { useEffect, useRef, useState } from "react";
import { useCatalog } from "../../i18n/catalog";
import { BANNER } from "../../i18n/catalogs/banner";
import { useMap } from "./MapView";

export default function LoadingIndicator() {
  const text = useCatalog(BANNER, "banner");
  const map = useMap();
  const [pct, setPct] = useState(100);
  const [active, setActive] = useState(false);

  const pendingRef = useRef(0);
  const maxRef = useRef(0);
  const rafRef = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!map) return;

    const schedule = () => {
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const max = maxRef.current;
        const done = max - pendingRef.current;
        const p = max > 0 ? Math.min(100, Math.round((done / max) * 100)) : 100;
        setPct(p);
        setActive(pendingRef.current > 0);
      });
    };

    const onLoading = (e: any) => {
      if (e?.dataType !== "source" || !e.tile) return;
      pendingRef.current += 1;
      maxRef.current = Math.max(maxRef.current, pendingRef.current);
      if (hideTimer.current) { clearTimeout(hideTimer.current); hideTimer.current = undefined; }
      schedule();
    };
    const onData = (e: any) => {
      if (e?.dataType !== "source" || !e.tile) return;
      pendingRef.current = Math.max(0, pendingRef.current - 1);
      schedule();
    };
    const onIdle = () => {
      pendingRef.current = 0;
      setPct(100);
      // 短暂显示 100% 再淡出
      hideTimer.current = setTimeout(() => { maxRef.current = 0; setActive(false); }, 280);
    };

    map.on("dataloading", onLoading);
    map.on("data", onData);
    map.on("idle", onIdle);
    return () => {
      map.off("dataloading", onLoading);
      map.off("data", onData);
      map.off("idle", onIdle);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [map]);

  return (
    <div style={{
      position: "absolute", bottom: "calc(var(--status-h) + 12px)", left: "50%",
      transform: `translateX(-50%) translateY(${active ? 0 : 8}px)`,
      zIndex: 18, pointerEvents: "none",
      opacity: active ? 1 : 0, transition: "opacity 0.35s ease, transform 0.35s ease",
      display: "flex", alignItems: "center", gap: 9,
      background: "var(--status-bg)", border: "1px solid var(--border-strong)",
      backdropFilter: "blur(14px)", padding: "6px 12px 7px",
      fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-2)",
      minWidth: 178,
    }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--live)" strokeWidth="1.6"
        style={{ animation: "ggipSpin 1.1s linear infinite", flexShrink: 0 }}>
        <circle cx="12" cy="12" r="9" opacity="0.3" />
        <path d="M12 3 A9 9 0 0 1 21 12" />
        <ellipse cx="12" cy="12" rx="9" ry="3.6" opacity="0.5" />
        <ellipse cx="12" cy="12" rx="3.6" ry="9" opacity="0.5" />
      </svg>
      <div style={{ flex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
          <span style={{ letterSpacing: "0.04em" }}>{text("terrainLoading")}</span>
          <span style={{ color: "var(--live)", fontWeight: 700 }}>{pct}%</span>
        </div>
        <div style={{ height: 2.5, background: "var(--control-track)", overflow: "hidden" }}>
          <div style={{
            height: "100%", width: `${pct}%`, background: "var(--live)",
            transition: "width 0.2s linear", boxShadow: "0 0 6px var(--live)",
          }} />
        </div>
      </div>
    </div>
  );
}
