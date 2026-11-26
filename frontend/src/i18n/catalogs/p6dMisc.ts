import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_MISC_TEXT: Record<string, Trio> = {
  localRequestFailed: r("请求失败", "Request failed", "リクエストに失敗しました"),
  localProgressFailed: r("读取进度失败", "Failed to read progress", "進行状況の読み取りに失敗しました"),
  localLoadListFailed: r("加载本地数据清单失败", "Failed to load the local dataset list", "ローカルデータセット一覧の読み込みに失敗しました"),
  localStartDownloadFailed: r("启动下载失败", "Failed to start download", "ダウンロードの開始に失敗しました"),
  localDownloadFailed: r("下载失败", "Download failed", "ダウンロードに失敗しました"),
  localCreateRegionFailed: r("创建区域数据集失败", "Failed to create the regional dataset", "地域データセットの作成に失敗しました"),
  localCheckFailed: r("检查更新失败", "Failed to check for updates", "更新の確認に失敗しました"),
  localDeleteFailed: r("删除失败", "Delete failed", "削除に失敗しました"),

  climateRequestFailedWithStatus: r("请求失败（{{status}}）", "Request failed ({{status}})", "リクエストに失敗しました（{{status}}）"),
  climateUnknownError: r("未知错误", "Unknown error", "不明なエラー"),
  climateDetailWithStatus: r("{{text}}（{{status}}）", "{{text}} ({{status}})", "{{text}}（{{status}}）"),

  demMapterhornLabel: r("Mapterhorn（高精度）", "Mapterhorn (high precision)", "Mapterhorn（高精度）"),
  demAwsLabel: r("AWS Terrarium（约 30 m）", "AWS Terrarium (approx. 30 m)", "AWS Terrarium（約 30 m）"),

  ooniRequestFailed: r("OONI 数据请求失败", "OONI data request failed", "OONI データのリクエストに失敗しました"),

  adizSourceUnavailable: r("数据源暂不可用", "Data source temporarily unavailable", "データソースを一時的に利用できません"),
  adizActivityLoadFailed: r("活动数据加载失败", "Failed to load activity data", "活動データの読み込みに失敗しました"),

  geojsonNotParseable: r("内容不是可解析的 GeoJSON 对象", "Content is not a parseable GeoJSON object", "解析可能な GeoJSON オブジェクトではありません"),
  geojsonFeaturesNotArray: r("FeatureCollection.features 不是数组", "FeatureCollection.features is not an array", "FeatureCollection.features が配列ではありません"),

  loadFailed: r("加载失败", "Failed to load", "読み込みに失敗しました"),

  geosatTimingUnavailable: r("云图时间信息暂不可用", "Satellite imagery timing information temporarily unavailable", "衛星雲画像の時刻情報を一時的に利用できません"),

  localReceiverUnavailable: r("无法连接 GGIP 本地接收机接口，请检查后端服务", "Cannot connect to the GGIP local receiver interface — check the backend service", "GGIP ローカル受信機インターフェースに接続できません。バックエンドサービスを確認してください"),

  pinDefaultName: r("图钉 {{n}}", "Pin {{n}}", "ピン {{n}}"),

  cameraUnnamed: r("未命名摄像头", "Unnamed camera", "名称未設定のカメラ"),

  plotInvalidFeatureCollection: r("不是有效的 GeoJSON FeatureCollection", "Not a valid GeoJSON FeatureCollection", "有効な GeoJSON FeatureCollection ではありません"),
};
