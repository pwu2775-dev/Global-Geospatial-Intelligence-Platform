import { fill, textOf, type Trio } from "../catalog";
import type { Language } from "../types";
import type { LayerStatus } from "../../store/layerStatusStore";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const MAP_DIAGNOSTICS = {
  unknown: r("未知错误", "Unknown error", "不明なエラー"),
  upstream: r("上游数据源不可用（信源故障或网络受限）", "Upstream source unavailable (service or network issue)", "上流のデータソースを利用できません（サービスまたはネットワークの問題）"),
  rateLimited: r("请求过于频繁，已被数据源限流", "Request rate limit reached", "データソースのリクエスト上限に達しました"),
  notFound: r("数据源地址不存在（404）", "Source not found (404)", "データソースが見つかりません（404）"),
  denied: r("数据源拒绝访问（可能缺少 API 密钥）", "Source denied access (an API key may be required)", "データソースへのアクセスが拒否されました（API キーが必要な場合があります）"),
  badRequest: r("请求参数不被数据源接受", "Source rejected the request parameters", "データソースがリクエストのパラメーターを受け付けませんでした"),
  network: r("网络不可达（后端未启动或被拦截）", "Network unreachable (backend may be stopped or blocked)", "ネットワークに接続できません（バックエンドが停止または遮断されている可能性があります）"),
  invalid: r("数据源返回了无法解析的内容", "Source returned unreadable data", "データソースからの応答を解析できません"),
  emptyView: r("数据源正常，当前视野内无要素", "Source is available. No features in the current view.", "データソースは正常です。表示範囲にフィーチャがありません。"),
  timeout: r("请求超时", "Request timed out", "リクエストがタイムアウトしました"),
  endpointMissing: r("接口不存在（404）", "Endpoint not found (404)", "エンドポイントが見つかりません（404）"),
  invalidParameters: r("请求参数不被接受", "Request parameters rejected", "リクエストのパラメーターが拒否されました"),
  backendError: r("后端错误（{{status}}）", "Backend error ({{status}})", "バックエンドエラー（{{status}}）"),
  // 三维地球工作区的星表（非图层面板图层，仅经状态栏「信源异常」提示；见 cesiumScene.installStarfield）
  starfieldLoadFailed: r("星表加载失败，三维星空为空（{{status}}）", "Star catalog failed to load; the 3D sky is empty ({{status}})", "星カタログの読み込みに失敗し、3D 星空は空です（{{status}}）"),
} satisfies Record<string, Trio>;

export type MapDiagnosticId = keyof typeof MAP_DIAGNOSTICS;

export function layerDiagnosticMessage(status: LayerStatus, language: Language): string | undefined {
  const id = status.diagnosticId;
  return id ? fill(textOf(language, MAP_DIAGNOSTICS[id], "mapDiagnostics", id), { status: status.message ?? "" }) : status.message;
}
