/**
 * Esri World Imagery Wayback 历史影像发布批次列表——公开只读配置，CORS 开放，
 * 直接前端拉取（同 esri-satellite/esri-terrain 直连模式，不经后端代理）。
 * 一次性拉取全量批次（约 250+ 条，~100KB），模块级缓存，全应用只请求一次。
 */

import { useEffect, useState } from "react";

export interface WaybackRelease {
  releaseNum: number;
  date: string; // YYYY-MM-DD，从 itemTitle 解析
  title: string;
}

const CONFIG_URL = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json";

function parseDate(title: string): string {
  const m = title.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : title;
}

async function fetchReleases(): Promise<WaybackRelease[]> {
  const res = await fetch(CONFIG_URL);
  if (!res.ok) throw new Error(`wayback config ${res.status}`);
  const data: Record<string, { itemTitle: string }> = await res.json();
  return Object.entries(data)
    .map(([releaseNum, v]) => ({ releaseNum: Number(releaseNum), date: parseDate(v.itemTitle), title: v.itemTitle }))
    .sort((a, b) => (a.date < b.date ? 1 : -1)); // 新→旧
}

let cache: Promise<WaybackRelease[]> | null = null;

export function useWaybackReleases() {
  const [releases, setReleases] = useState<WaybackRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    if (!cache) cache = fetchReleases();
    cache
      .then((list) => { if (alive) { setReleases(list); setLoading(false); } })
      .catch((e) => {
        if (alive) { setError(e instanceof Error ? e.message : String(e)); setLoading(false); }
        cache = null; // 允许下次重新拉取
      });
    return () => { alive = false; };
  }, []);

  return { releases, loading, error };
}
