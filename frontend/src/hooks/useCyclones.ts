/** 轮询全球活跃热带气旋列表（独立于图层开关，供侧栏列表与详情面板使用）。 */

import { useEffect, useRef, useCallback } from "react";
import apiClient from "../api/client";
import { useDataStore } from "../store/dataStore";
import type { Cyclone } from "../types";
import { usePolling } from "./usePolling";

export function useCyclones() {
  const setCyclones = useDataStore((s) => s.setCyclones);

  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const load = useCallback(() => {
    apiClient.get<{ storms: Cyclone[] }>("/osint/cyclones/list", { timeout: 40000 })
      .then((r) => { if (aliveRef.current) setCyclones(r.data.storms ?? []); })
      .catch(() => {});
  }, [setCyclones]);

  usePolling(load, 30 * 60 * 1000);
}
