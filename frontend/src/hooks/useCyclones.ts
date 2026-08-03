/** 轮询全球活跃热带气旋列表（独立于图层开关，供侧栏列表与详情面板使用）。 */

import { useEffect } from "react";
import apiClient from "../api/client";
import { useDataStore } from "../store/dataStore";
import type { Cyclone } from "../types";

export function useCyclones() {
  const setCyclones = useDataStore((s) => s.setCyclones);

  useEffect(() => {
    let alive = true;
    const load = () => apiClient.get<{ storms: Cyclone[] }>("/osint/cyclones/list", { timeout: 40000 })
      .then((r) => { if (alive) setCyclones(r.data.storms ?? []); })
      .catch(() => {});
    load();
    const t = setInterval(load, 30 * 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, [setCyclones]);
}
