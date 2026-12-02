/** Axios HTTP client for GGIP backend API. */

import axios from "axios";
import { layerStatus } from "../store/layerStatusStore";
import { endpointToLayerIds } from "../utils/layerRegistry";
import type { MapDiagnosticId } from "../i18n/catalogs/mapDiagnostics";
import { isDemo } from "../demo";
import { demoText } from "../i18n/catalogs/demo";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

/** 区分有稳定含义的 HTTP 失败与原始错误。 */
function describe(error: any): { code?: MapDiagnosticId; detail?: string } {
  // 演示模式：读不到快照（含屏蔽路径）统一按「在线演示不提供此查询」报告，不叫用户重试
  if (isDemo) {
    const body = error?.response?.data;
    const msg = typeof body === "string" ? body : body && typeof body === "object" ? JSON.stringify(body) : String(error?.message ?? "");
    if (error?.response?.status === 503 || msg.includes("demo_unavailable")) {
      // 必须带 demoNoData 代码：下面的拦截器据此把图层标成「演示版无数据」，
      // 只给 detail 会落到 layerStatus.error，覆盖演示适配器刚写的演示标签
      return { code: "demoNoData", detail: demoText("unavailableQuery") ?? "" };
    }
  }
  const status = error?.response?.status;
  if (status === 502 || status === 503 || status === 504) return { code: "upstream" };
  if (status === 429) return { code: "rateLimited" };
  if (status === 404) return { code: "endpointMissing" };
  if (status === 401 || status === 403) return { code: "denied" };
  if (status === 400) return { code: "invalidParameters" };
  if (status >= 500) return { code: "backendError", detail: String(status) };
  if (error?.code === "ECONNABORTED") return { code: "timeout" };
  if (error?.request) return { code: "network" };
  return error?.message ? { detail: error.message } : { code: "unknown" };
}

// 请求成功 → 若该端点对应某个图层，清掉它此前的失败态
apiClient.interceptors.response.use(
  (response) => {
    for (const id of endpointToLayerIds(response.config?.url)) layerStatus.ok(id);
    return response;
  },
  (error) => {
    const url = error?.config?.url;
    const { code, detail } = describe(error);

    // 归属到具体图层 → 图层面板上标红；归属不到的（面板专用端点）仅记录日志
    for (const id of endpointToLayerIds(url)) {
      if (code) layerStatus.diagnostic(id, code, detail);
      else if (detail) layerStatus.error(id, detail);
    }

    if (code === "demoNoData") {
      // 演示版缺快照是预期情况，不当错误刷控制台
    } else if (error.response) {
      console.error(`API Error ${error.response.status}: ${url}`, error.response.data);
    } else if (error.request) {
      console.error(`API Network Error: ${url}`, error.message);
    }
    return Promise.reject(error);
  }
);

export default apiClient;
