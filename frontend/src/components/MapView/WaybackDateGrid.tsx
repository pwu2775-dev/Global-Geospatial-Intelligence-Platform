/**
 * 历史影像"确切拍摄日期"网格——Wayback 的发布日期只是"这批瓦片打包发布的日期"，
 * 同一批里没更新过的区域仍然沿用旧底片，实际拍摄时间可能和发布日期差好几年。
 * 参照 OSM iD 编辑器卫星影像面板的做法：按屏幕格子查 Esri 影像元数据服务，
 * 逐格标出这片视野里各处的真实拍摄日期。仅在「历史影像·Wayback」开启时生效。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useWaybackReleases } from "../../hooks/useWaybackReleases";

const COLS = 4;
const ROWS = 3;

interface Cell {
  date: string;
  loading: boolean;
}

const emptyGrid = (): Cell[] => Array(COLS * ROWS).fill(null).map(() => ({ date: "", loading: true }));

export default function WaybackDateGrid() {
  const map = useMap();
  const containerRef = useRef<HTMLDivElement>(null);
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const showDates = useMapStore((s) => s.showWaybackDates);
  const releaseNum = useMapStore((s) => s.waybackReleaseNum);
  const projection = useMapStore((s) => s.projection);
  const pitch = useMapStore((s) => s.pitch);
  const { releases } = useWaybackReleases();
  const [cells, setCells] = useState<Cell[]>(emptyGrid);

  const enabled = activeBasemapId === "esri-wayback" && showDates;
  // 屏幕格子＝像素平均切格再反推经纬度，只有正俯视（不倾斜、非三维地球）时
  // 屏幕格子才近似对应地面等面积区域；一旦有俯仰角或切到球体投影，同样的屏幕
  // 网格在地面上对应的范围会严重不均（远处地平线一格可能横跨几十公里），
  // 视觉上就是"贴在摄像机上"而不是"画在地图上"——所以这两种情况下直接不查、不画。
  const geometryOk = projection === "mercator" && pitch < 1;
  const active = enabled && geometryOk;
  const metadataUrl = releases.find((r) => r.releaseNum === releaseNum)?.metadataLayerUrl ?? null;

  const refresh = useCallback(() => {
    if (!map || !metadataUrl || !containerRef.current) return undefined;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return undefined;

    const b = map.getBounds();
    const mapExtent = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
    const imageDisplay = `${Math.round(rect.width)},${Math.round(rect.height)},96`;

    const points: { col: number; row: number; lng: number; lat: number }[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const px = (col + 0.5) * (rect.width / COLS);
        const py = (row + 0.5) * (rect.height / ROWS);
        const { lng, lat } = map.unproject([px, py]);
        points.push({ col, row, lng, lat });
      }
    }

    const controller = new AbortController();
    setCells(emptyGrid());

    Promise.all(points.map(async ({ col, row, lng, lat }) => {
      // 单点超时兜底，且只取消这一点自己的请求——不能共用批次级 controller，
      // 否则一格慢了会把同批其余 11 格也一起打断。
      const pointController = new AbortController();
      const onBatchAbort = () => pointController.abort();
      controller.signal.addEventListener("abort", onBatchAbort);
      const timeout = setTimeout(() => pointController.abort(), 8000);
      try {
        const url = `${metadataUrl}/identify?geometry=${encodeURIComponent(JSON.stringify({ x: lng, y: lat }))}` +
          `&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1` +
          `&mapExtent=${encodeURIComponent(mapExtent)}&imageDisplay=${encodeURIComponent(imageDisplay)}` +
          `&returnGeometry=false&f=json`;
        const res = await fetch(url, { signal: pointController.signal });
        const data = await res.json();
        const date: string = data?.results?.[0]?.attributes?.SRC_DATE2 ?? "";
        return { col, row, date };
      } catch {
        return { col, row, date: "" };
      } finally {
        clearTimeout(timeout);
        controller.signal.removeEventListener("abort", onBatchAbort);
      }
    })).then((results) => {
      if (controller.signal.aborted) return;
      setCells((prev) => {
        const next = prev.slice();
        for (const r of results) next[r.row * COLS + r.col] = { date: r.date, loading: false };
        return next;
      });
    });

    return () => controller.abort();
  }, [map, metadataUrl]);

  useEffect(() => {
    if (!map || !active) return;
    let cancelRefresh: (() => void) | undefined;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      cancelRefresh?.();
      cancelRefresh = refresh();
    };
    const onMoveEnd = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(run, 250);
    };
    run();
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      if (debounce) clearTimeout(debounce);
      cancelRefresh?.();
    };
  }, [map, active, refresh]);

  if (enabled && !geometryOk) {
    return (
      <div style={{
        position: "absolute", top: 64, left: "50%", transform: "translateX(-50%)", zIndex: 5,
        pointerEvents: "none", fontSize: 10, color: "var(--text-2)",
        background: "rgba(6,12,20,0.85)", border: "1px solid var(--border, #2a2a2a)", padding: "4px 10px",
      }}>
        拍摄日期网格只在正俯视（不倾斜、平面模式）下可用——当前有俯仰角或处于三维地球，回到垂直俯视再看
      </div>
    );
  }

  if (!active) return null;

  return (
    <div ref={containerRef} style={{ position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none" }}>
      <div style={{
        display: "grid",
        gridTemplateColumns: `repeat(${COLS}, 1fr)`,
        gridTemplateRows: `repeat(${ROWS}, 1fr)`,
        width: "100%", height: "100%",
      }}>
        {cells.map((c, i) => (
          <div key={i} style={{
            border: "1px solid rgba(68,255,136,0.28)",
            display: "flex", alignItems: "flex-end", justifyContent: "flex-start", padding: 5,
          }}>
            <span style={{
              fontSize: 10, fontFamily: "var(--font-mono, monospace)",
              color: "var(--text-1, #e8e8e8)", background: "rgba(6,12,20,0.85)",
              border: "1px solid var(--border, #2a2a2a)", padding: "1px 5px", whiteSpace: "nowrap",
            }}>
              {c.loading ? "查询中…" : (c.date || "无数据")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
