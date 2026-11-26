import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_MOSAIC_TEXT: Record<string, Trio> = {
  missingTile: r("该级别缺少影像瓦片", "No imagery tiles at this zoom level", "このズームレベルには画像タイルがありません"),
  tileHttp: r("瓦片 HTTP {{status}}", "Tile HTTP {{status}}", "タイル HTTP {{status}}"),
  tileDecode: r("瓦片解码失败", "Failed to decode the tile", "タイルのデコードに失敗しました"),
  canvasBlocked: r(
    "导出失败：浏览器跨域安全策略拒绝了该画布",
    "Export failed: the browser's cross-origin policy blocked this canvas",
    "書き出しに失敗しました：ブラウザの同一生成元ポリシーでこのキャンバスが拒否されました",
  ),
  tileRequestFailed: r(
    "{{source}} 瓦片请求失败：该位置/级别可能无影像，或网络/跨域请求失败{{hint}}",
    "{{source}} tile request failed: there may be no imagery at this place/zoom, or the network/cross-origin request failed{{hint}}",
    "{{source}} のタイル取得に失敗しました：この場所・ズームに画像がないか、ネットワーク／クロスオリジン要求に失敗した可能性があります{{hint}}",
  ),
  waybackHint: r("；请检查历史发布批次（该服务无需密钥）", "; check the historical release batch (this service needs no key)", "；過去画像のリリースバッチを確認してください（このサービスはキー不要）"),
  bingHint: r("；请检查 Bing 密钥", "; check the Bing key", "；Bing キーを確認してください"),
  canvasUnsupported: r("浏览器不支持画布导出", "This browser does not support canvas export", "このブラウザはキャンバス書き出しに対応していません"),
  canvasExportForbidden: r(
    "该信源的瓦片不允许导出到本地文件（浏览器跨域安全策略），请更换信源",
    "This source's tiles cannot be exported to a local file (browser cross-origin policy); choose another source",
    "このソースのタイルはローカルファイルに書き出せません（ブラウザの同一生成元ポリシー）。別のソースを選んでください",
  ),
  tilesMissingInSelection: r(
    "Z{{zoom}} 的选区内仍有瓦片缺失或请求失败，已停止导出，避免生成空白图片；请重试或更换信源",
    "Some tiles are still missing or failed at Z{{zoom}} in this selection; export stopped to avoid a blank image — retry or choose another source",
    "選択範囲の Z{{zoom}} に取得できないタイルがあるため、空の画像を生成しないよう書き出しを停止しました。再試行するか別のソースを選んでください",
  ),
  upstreamRejected: r(
    "{{source}} 请求被上游拒绝或服务异常（HTTP {{status}}）；不是影像级别不足，请稍后重试{{hint}}",
    "{{source}} request was rejected upstream or the service failed (HTTP {{status}}); this is not a missing zoom level — retry later{{hint}}",
    "{{source}} の要求が上流で拒否されたかサービス異常です（HTTP {{status}}）。画像レベル不足ではないため、しばらくしてから再試行してください{{hint}}",
  ),
  waybackBatchHint: r("或在历史影像中更换发布批次", " or try another historical release batch", " または過去画像のリリースバッチを変更してください"),
  notImagery: r(
    "{{source}} 返回的不是影像，请更换信源或发布批次",
    "{{source}} returned something other than imagery; choose another source or release batch",
    "{{source}} が画像以外を返しました。別のソースまたはリリースバッチを選んでください",
  ),
  networkTimeout: r(
    "{{source}} 网络、跨域或超时错误，不能据此判定影像级别；请重试",
    "{{source}} had a network, cross-origin or timeout error; this cannot establish the imagery level — retry",
    "{{source}} でネットワーク・クロスオリジン・タイムアウトのエラーが発生しました。画像レベルは判定できないため再試行してください",
  ),
  noCoverage: r(
    "该信源在选区内没有可导出的影像，请更换信源或发布批次",
    "This source has no exportable imagery in the selection; choose another source or release batch",
    "選択範囲内にこのソースで書き出し可能な画像がありません。別のソースまたはリリースバッチを選んでください",
  ),
};
