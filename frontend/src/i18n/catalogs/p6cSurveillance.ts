import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6C_SURVEILLANCE: Record<string, Trio> = {
  kindLive: r("直播", "Live", "ライブ"),
  liveLoadFailed: r(
    "直播摄像头加载失败，请稍后重试",
    "Live camera feeds failed to load. Try again later.",
    "ライブカメラの読み込みに失敗しました。しばらくして再試行してください。",
  ),
  snapshotLoadFailed: r(
    "快照摄像头加载失败——部分交通局接口超时或不可达，可稍后重试",
    "Snapshot cameras failed to load — some transport-agency endpoints timed out or are unreachable. Try again later.",
    "スナップショットカメラの読み込みに失敗しました。一部の交通機関APIがタイムアウトまたは到達不能です。しばらくして再試行してください。",
  ),
  intro: r(
    "交通局静态快照摄像头 + 经核实的公开直播摄像头，点击列表项定位并预览。",
    "Static transport-agency snapshot cameras + verified public live cameras. Click a list item to locate and preview it.",
    "交通機関の静止画カメラ＋確認済みの公開ライブカメラ。リスト項目をクリックすると地図で位置を表示しプレビューできます。",
  ),
  liveSourceCount: r("直播源", "Live sources", "ライブソース"),
  snapshotSourceCount: r("静态快照源", "Static snapshot sources", "静止画ソース"),
  allSources: r("全部来源", "All sources", "すべてのソース"),
  searchPlaceholder: r("按名称 / 城市 / 来源 / 国家过滤…", "Filter by name / city / source / country…", "名前／都市／ソース／国で絞り込み…"),
  truncatedNote: r(
    "命中 {{matched}} 条，已达显示上限，仅列出前 {{shown}} 条—— 用检索词或来源筛选缩小范围查看其余结果。",
    "{{matched}} matches; display limit reached. Only the first {{shown}} are shown — narrow the search term or source filter to see the rest.",
    "{{matched}} 件が該当しました。表示上限のため先頭 {{shown}} 件のみ表示しています。検索語またはソースで絞り込むと残りを確認できます。",
  ),
  noMatches: r("未找到匹配的摄像头。", "No matching cameras found.", "一致するカメラが見つかりません。"),
  noFrame: r("该摄像头暂无可用画面。", "No image is available for this camera.", "このカメラには表示できる画像がありません。"),
  enlargeAria: r("放大查看 {{name}}", "Enlarge {{name}}", "{{name}} を拡大表示"),
  enlargeView: r("放大查看", "Enlarge", "拡大表示"),
  downloadAria: r("下载 {{name}} 当前画面", "Download the current image from {{name}}", "{{name}} の現在の画像をダウンロード"),
  downloadCurrent: r("下载当前画面", "Download current image", "現在の画像をダウンロード"),
  snapshotHistoryNote: r(
    "窗口内可下载与查看历史影像——每次查看/下载都会为本平台留存一帧。",
    "Download and view historical imagery in the pop-out — every view or download saves a frame for this platform.",
    "ポップアウト内では過去画像をダウンロード・閲覧できます。表示またはダウンロードごとに1フレームを本プラットフォームへ保存します。",
  ),
  sourceFooter: r(
    "快照源来自各地交通局公开接口(TfL/WSDOT/LTA/NDW/THB/NZTA/ODOT/MiDrive/香港运输署/Caltrans/澳洲NSW/安大略511/DriveBC/卡尔加里)，5 分钟缓存； 直播源为人工核实的公开摄像头(EarthCam 等)，不使用未经同意公开的私人监控源。",
    "Snapshot sources come from public transport-agency APIs (TfL/WSDOT/LTA/NDW/THB/NZTA/ODOT/MiDrive/Hong Kong Transport Department/Caltrans/NSW/Transport Ontario 511/DriveBC/Calgary), cached for 5 minutes; live sources are manually verified public cameras (e.g. EarthCam), and private surveillance feeds published without consent are not used.",
    "スナップショットは各地の交通機関の公開API（TfL/WSDOT/LTA/NDW/THB/NZTA/ODOT/MiDrive/香港運輸署/Caltrans/オーストラリアNSW/オンタリオ511/DriveBC/カルガリー）から取得し、5分間キャッシュします。ライブソースは手動で確認した公開カメラ（EarthCam など）のみで、同意なく公開された個人監視カメラは使用しません。",
  ),

  noFeedUrl: r("该摄像头没有可用的画面地址", "This camera has no usable image URL.", "このカメラには使用できる画像URLがありません。"),
  frameLabel: r("{{time}}（{{origin}}）", "{{time}} ({{origin}})", "{{time}}（{{origin}}）"),
  upstreamHistory: r("上游历史", "Upstream history", "上流の過去画像"),
  platformArchive: r("本平台存档", "Platform archive", "本プラットフォームのアーカイブ"),
  upstreamPickedLabel: r(
    "上游历史 · {{time}}（新加坡时间）",
    "Upstream history · {{time}} (Singapore time)",
    "上流の過去画像 · {{time}}（シンガポール時間）",
  ),
  viewerTitle: r("监控画面 · {{name}}", "Camera view · {{name}}", "監視映像 · {{name}}"),
  cityLabel: r("　城市：", " City:", " 都市："),
  currentDisplay: r("当前显示：", "Currently showing: ", "現在表示中："),
  refreshAria: r("刷新当前画面", "Refresh the current image", "現在の画像を更新"),
  noDownloadable: r("暂无可下载画面", "No image available to download", "ダウンロードできる画像がありません"),
  liveNoDownload: r(
    "直播画面归属原始信源，不提供下载与历史",
    "Live video belongs to the original source; downloads and history are not provided",
    "ライブ映像は元の情報源に帰属し、ダウンロードと履歴は提供されません",
  ),
  imageLoadFailed: r(
    "画面加载失败：上游不可达或该时刻没有可用影像",
    "Image failed to load: the upstream is unreachable or no imagery is available at that time.",
    "画像を読み込めませんでした。上流に到達できない、またはその時刻に画像がありません。",
  ),
  fetchingImage: r("正在取画面…", "Fetching image…", "画像を取得中…"),
  historyImages: r("历史影像", "Historical imagery", "過去画像"),
  frameCount: r("（{{n}} 帧）", " ({{n}} frames)", "（{{n}} フレーム）"),
  pickTimeAria: r("选择历史时刻", "Select a historical time", "過去の時刻を選択"),
  pickAtButton: r("取该时刻画面", "Get image at this time", "この時刻の画像を取得"),
  singaporeTime: r("按新加坡时间", "Times in Singapore time", "シンガポール時間で入力"),
  noArchiveNote: r(
    "本平台还没有这台相机的存档——每次放大查看或下载都会自动留存一帧，历史由此累积。",
    "This platform has no archive for this camera yet — every enlargement or download automatically saves a frame, which builds up the history.",
    "本プラットフォームにはこのカメラのアーカイブがまだありません。拡大表示やダウンロードのたびに自動的に1フレームを保存し、履歴が蓄積されます。",
  ),
  fileMissingSuffix: r(" · 文件已不在磁盘", " · file no longer on disk", " · ファイルはディスク上にありません"),
};
