/** Axios HTTP client for GGIP backend API. */

import axios from "axios";
import { layerStatus } from "../store/layerStatusStore";
import { endpointToLayerIds } from "../utils/layerRegistry";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

/** 把 HTTP 失败整理成一句可直接展示给用户的中文说明。 */
function describe(error: any): string {
  const status = error?.response?.status;
  if (status === 502 || status === 503 || status === 504) return "上游数据源不可用（信源故障或网络受限）";
  if (status === 429) return "请求过于频繁，已被数据源限流";
  if (status === 404) return "接口不存在（404）";
  if (status === 401 || status === 403) return "数据源拒绝访问（可能缺少 API 密钥）";
  if (status === 400) return "请求参数不被接受";
  if (status >= 500) return `后端错误（${status}）`;
  if (error?.code === "ECONNABORTED") return "请求超时";
  if (error?.request) return "网络不可达（后端未启动或被拦截）";
  return error?.message || "未知错误";
}

// 请求成功 → 若该端点对应某个图层，清掉它此前的失败态
apiClient.interceptors.response.use(
  (response) => {
    for (const id of endpointToLayerIds(response.config?.url)) layerStatus.ok(id);
    return response;
  },
  (error) => {
    const url = error?.config?.url;
    const msg = describe(error);

    // 归属到具体图层 → 图层面板上标红；归属不到的（面板专用端点）仅记录日志
    for (const id of endpointToLayerIds(url)) layerStatus.error(id, msg);

    if (error.response) {
      console.error(`API Error ${error.response.status}: ${url}`, error.response.data);
    } else if (error.request) {
      console.error(`API Network Error: ${url}`, error.message);
    }
    return Promise.reject(error);
  }
);

export default apiClient;
