/**
 * 专业比例尺（画面右下角）——军工/情报风格：
 *  - 分段刻度条（明暗相间 + 0/半程/全程刻度标注），读数精细
 *  - 通过 unproject + 球面距离实测地距，平面/三维地球两种投影下都准确
 *  - 附注公里·海里·分辨率(米/像素)
 */

import { useEffect, useRef, useState } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";

const MAX_W = 144;                 // 比例尺条目标最大像素宽
const R = 6371008.8;               // 地球平均半径（米）

function haversine(a: [number, number], b: [number, number]): number {
  const toR = Math.PI / 180;
  const dlat = (b[1] - a[1]) * toR, dlng = (b[0] - a[0]) * toR;
  const la1 = a[1] * toR, la2 = b[1] * toR;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// 取 {1,2,5}×10ⁿ 中不超过 x 的最大整洁值
function niceBelow(x: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / p;
  return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p;
}

const trim = (n: number) => Number(n.toFixed(2)).toString();
const fmtLen = (m: number, unit = true) =>
  m >= 1000 ? `${trim(m / 1000)}${unit ? " km" : ""}` : `${trim(m)}${unit ? " m" : ""}`;

interface Bar { w: number; meters: number; full: string; half: string; sub: string; }

export default function ScaleBar() {
  const map = useMap();
  const showScaleBar = useMapStore((s) => s.showScaleBar);
  const [bar, setBar] = useState<Bar | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    if (!map || !showScaleBar) { setBar(null); return; }
    const compute = () => {
      pending.current = false;
      try {
        const cont = map.getContainer();
        const W = cont.clientWidth, H = cont.clientHeight;
        if (W < 80 || H < 80) { setBar(null); return; }
        // 在比例尺所在区域水平取 100px 实测地距 → 米/像素
        const y = H - 72, x = W - 170;
        // 不用 map.unproject：开着三维地形时它走 terrain.pointCoordinate → gl.readPixels 同步回读
        // GPU 帧缓冲，每次 move 两次，实测单次可达数十毫秒（多图层卡顿的来源之一）。比例尺不需要
        // 逐像素地形精度，用不带 terrain 的海平面反投影（纯矩阵运算）。
        const tr = (map as any).transform;
        const PointCtor = tr.centerPoint.constructor;
        const p1 = tr.screenPointToLocation(new PointCtor(x, y));
        const p2 = tr.screenPointToLocation(new PointCtor(x + 100, y));
        if (!p1 || !p2) { setBar(null); return; }
        const mpp = haversine([p1.lng, p1.lat], [p2.lng, p2.lat]) / 100;
        if (!isFinite(mpp) || mpp <= 0 || mpp > 5e6) { setBar(null); return; }
        const meters = niceBelow(mpp * MAX_W);
        const w = meters / mpp;
        if (!isFinite(w) || w < 8) { setBar(null); return; }
        const nmi = meters / 1852;
        setBar({
          w,
          meters,
          full: fmtLen(meters),
          half: fmtLen(meters / 2, false),
          sub: `${fmtLen(meters)} · ${trim(nmi)} nmi · ${mpp < 10 ? mpp.toFixed(2) : Math.round(mpp)} m/px`,
        });
      } catch { setBar(null); }
    };
    const onMove = () => { if (pending.current) return; pending.current = true; requestAnimationFrame(compute); };
    compute();
    map.on("move", onMove);
    map.on("resize", onMove);
    return () => { map.off("move", onMove); map.off("resize", onMove); };
  }, [map, showScaleBar]);

  if (!bar || !showScaleBar) return null;
  const w = bar.w, half = w / 2, q = w / 4;
  const light = "rgba(222,232,242,0.92)", dark = "rgba(222,232,242,0.10)";

  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        // 抬到右下角 MapLibre 归属/信息控件之上，并随右侧面板开合左移避让
        right: "calc(var(--right-panel-w, 0px) + 14px)",
        bottom: "calc(var(--status-h) + 40px)",
        zIndex: 15,
        pointerEvents: "none",
        padding: "6px 11px 6px",
        background: "rgba(5, 10, 20, 0.82)",
        border: "1px solid var(--border)",
        borderRadius: 3,
        backdropFilter: "blur(10px)",
        fontFamily: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
        color: "var(--text-2)",
        boxShadow: "0 2px 10px rgba(0,0,0,0.45)",
        transition: "right 0.18s ease",
      }}
    >
      <svg width={w} height={28} style={{ overflow: "visible", display: "block" }}>
        {/* 刻度数字 */}
        <g fontSize="8.5" fill="var(--text-1)" fontFamily="inherit">
          <text x={0} y={7} textAnchor="start">0</text>
          <text x={half} y={7} textAnchor="middle" fill="var(--text-2)">{bar.half}</text>
          <text x={w} y={7} textAnchor="end">{bar.full}</text>
        </g>
        {/* 明暗相间分段条 */}
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={i * q} y={14} width={q} height={7}
            fill={i % 2 === 0 ? light : dark} stroke="rgba(222,232,242,0.85)" strokeWidth={0.6} />
        ))}
        {/* 主刻度（0 / 半 / 全，向下延伸）*/}
        {[0, half, w].map((x, i) => (
          <line key={"M" + i} x1={x} x2={x} y1={11} y2={25} stroke="var(--green)" strokeWidth={1} />
        ))}
        {/* 次刻度（四分位）*/}
        {[q, 3 * q].map((x, i) => (
          <line key={"m" + i} x1={x} x2={x} y1={14} y2={24} stroke="rgba(222,232,242,0.6)" strokeWidth={0.6} />
        ))}
      </svg>

      <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 5, letterSpacing: "0.02em" }}>
        {bar.sub}
      </div>
    </div>
  );
}
