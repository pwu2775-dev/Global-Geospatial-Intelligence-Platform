/**
 * 高分辨率卫星影像拼接导出（SatelliteMosaicTool.tsx）三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(SATELLITE_MOSAIC_TEXT, "satelliteMosaic")，
 * 模块顶层绝不调用任何翻译函数（语言切换后不会更新）。
 *
 * 信源名称与说明是数据（tileMosaic.ts 的 MOSAIC_SOURCES.label / resNote，中文），
 * 这里按信源 id 建 id→三语映射，界面用 MOSAIC_SOURCE_TEXT / MOSAIC_SOURCE_NOTE
 * 查表，查不到才回退数据里的原字符串——不按中文字符串匹配。
 * 卫星名（Sentinel-2 / Landsat / Esri / Bing / GSI）保留英文原名。
 * 用语遵循 docs/i18n-glossary.md：镶嵌 → Mosaic / モザイク，合成 → Composite / 合成，
 * 瓦片 → Tile / タイル，云量 → Cloud cover / 雲量，分辨率 → Resolution / 解像度。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

/** 面板本体文案 */
export const SATELLITE_MOSAIC_TEXT: Record<string, Trio> = {
  panelTitle: r("高分辨率影像拼接导出", "High-Resolution Imagery Mosaic Export", "高解像度画像モザイクの書き出し"),
  close: r("关闭", "Close", "閉じる"),
  closePanelAria: r("关闭拼接导出面板", "Close mosaic export panel", "モザイク書き出しパネルを閉じる"),

  // 选区形状
  shapeRect: r("矩形", "Rectangle", "矩形"),
  shapePolygon: r("多边形", "Polygon", "ポリゴン"),

  // 框选手势提示（以 key 记在 state 里，渲染期再取词）
  hintRect: r("在地图上按住并拖动框出矩形区域", "Press and drag on the map to draw a rectangle", "地図上で押したままドラッグして矩形を描きます"),
  hintPolygon: r("单击添加顶点，双击完成（至少 3 个点）", "Click to add vertices; double-click to finish (3+ points)", "クリックで頂点を追加、ダブルクリックで完了（3 点以上）"),
  hintNeedThree: r("至少需要 3 个顶点，请继续单击添加", "At least 3 vertices are needed — keep clicking to add", "頂点は 3 つ以上必要です。クリックを続けて追加してください"),

  // 信源
  sourceLabel: r("信源", "Source", "ソース"),

  // 历史发布批次（仅 esri-wayback）
  wbBatchLabel: r("历史发布批次", "Historical release batch", "過去画像のリリースバッチ"),
  wbSelectAria: r("导出历史影像批次", "Export historical imagery batch", "過去画像のバッチを書き出す"),
  wbLoading: r("正在加载发布批次…", "Loading release batches…", "リリースバッチを読み込み中…"),
  wbNoBatches: r("无可用批次", "No batches available", "利用可能なバッチがありません"),
  wbOutOfCatalog: r("批次 {{n}}（不在当前目录）", "Batch {{n}} (not in the current catalog)", "バッチ {{n}}（現在のカタログ外）"),
  wbLoadFailed: r("批次目录加载失败：{{reason}}", "Failed to load the batch catalog: {{reason}}", "バッチカタログの読み込みに失敗：{{reason}}"),
  wbNote: r(
    "发布批次不等于拍摄日期；选择仅用于本次导出。",
    "A release batch is not a capture date; the choice applies to this export only.",
    "リリースバッチは撮影日ではありません。この選択は今回の書き出しにのみ適用されます。",
  ),

  // 计划指标
  metricZoom: r("缩放", "Zoom", "ズーム"),
  metricTiles: r("瓦片", "Tiles", "タイル"),
  metricOutputPixels: r("输出像素", "Output pixels", "出力ピクセル"),
  approxSize: r("约 {{size}}", "≈ {{size}}", "約 {{size}}"),

  // 多边形裁切与分块说明
  polyFetchNote: r(
    "多边形圈选：仍按外接矩形抓取瓦片，导出时按形状裁切——PNG 格式下形状之外为透明，",
    "Polygon selection: tiles are still fetched over the bounding rectangle and cropped to the shape on export — outside the shape stays transparent in PNG,",
    "ポリゴン選択：タイルは外接矩形で取得し、書き出し時に形状で切り抜きます。PNG では形状の外側が透明になり、",
  ),
  polyJpegNote: r(
    "JPEG 无透明通道，形状之外会被浏览器填充为纯色背景。",
    " JPEG has no alpha channel, so the browser fills outside the shape with a solid background.",
    " JPEG は透過を持たないため、形状の外側はブラウザが単色背景で埋めます。",
  ),
  chunkPlanNote: r(
    "单文件安全尺寸上限 {{dim}}×{{dim}}px，该选区将自动拆分为 {{rows}}×{{cols}} 个分块（共 {{count}} 张），打包为 ZIP 下载（内含缩略预览图与可直接用浏览器打开查看完整拼图的 HTML 文件）。",
    "Single-file safety limit is {{dim}}×{{dim}}px, so this selection is split into {{rows}}×{{cols}} chunks ({{count}} images) and packed into one ZIP (with a thumbnail preview and an HTML file you can open in a browser to see the whole mosaic).",
    "単一ファイルの安全上限は {{dim}}×{{dim}}px のため、この選択範囲は {{rows}}×{{cols}} の {{count}} 枚に自動で分割し、ZIP にまとめてダウンロードします（縮小プレビュー画像と、ブラウザで開くだけで全体を確認できる HTML ファイルを同梱）。",
  ),
  tileLimitNote: r(
    "所选区域在该信源最大缩放级别下需要抓取 {{need}} 片瓦片，超过单次导出上限（{{max}} 片），请缩小选区。",
    "At this source’s maximum zoom the selection needs {{need}} tiles, over the per-export limit of {{max}} — narrow the selection.",
    "このソースの最大ズームでは {{need}} 枚のタイルが必要で、1 回の上限（{{max}} 枚）を超えています。範囲を狭めてください。",
  ),

  // 格式与动作
  formatLabel: r("格式", "Format", "形式"),
  formatJpeg: r("JPEG（体积小）", "JPEG (smaller file)", "JPEG（容量小）"),
  formatPng: r("PNG（无损）", "PNG (lossless)", "PNG（可逆圧縮）"),
  metaLabel: r("写入地理元数据", "Embed geospatial metadata", "地理メタデータを埋め込む"),
  metaNote: r(
    "在导出的图片中写入四至经纬度、中心坐标、缩放级别、信源与版权信息（JPEG 写入 EXIF，PNG 写入 iTXt 文本块）；分块打包 ZIP 时另附 {{file}}。",
    "Writes bounds, center coordinates, zoom level, source and attribution into each exported image (EXIF for JPEG, iTXt text chunks for PNG); chunked ZIP exports also include {{file}}.",
    "書き出した画像に四隅の緯度経度・中心座標・ズームレベル・ソース・著作権情報を書き込みます（JPEG は EXIF、PNG は iTXt テキストチャンク）。分割 ZIP 書き出し時は {{file}} も同梱します。",
  ),
  runExport: r("开始拼接导出", "Start mosaic export", "モザイク書き出しを開始"),
  reselect: r("重新框选", "Reselect", "選択し直す"),
  cancel: r("取消", "Cancel", "キャンセル"),
  downloadKind: r("下载 {{kind}}", "Download {{kind}}", "{{kind}} をダウンロード"),

  // 状态与错误
  errNoBatch: r("请先加载并选择有效的历史影像发布批次", "Load and pick a valid historical imagery release batch first", "先に有効な過去画像のリリースバッチを読み込んで選択してください"),
  probing: r("正在试探信源可用性…", "Probing source availability…", "ソースの可用性を確認しています…"),
  fetchingChunk: r(
    "正在拼接第 {{index}}/{{total}} 块 · 累计 {{done}}/{{all}} 瓦片",
    "Stitching chunk {{index}}/{{total}} · {{done}}/{{all}} tiles so far",
    "{{index}}/{{total}} 個目の分割を結合中 · 累計 {{done}}/{{all}} タイル",
  ),
  fetchingTiles: r("正在拼接：{{done}}/{{all}} 瓦片", "Stitching: {{done}}/{{all}} tiles", "結合中：{{done}}/{{all}} タイル"),
  noticeDowngrade: r(
    "该位置无完整 Z{{wanted}} 影像，已自动降至 Z{{actual}}；每像素地面距离约增至 {{factor}} 倍，输出为实际级别像素，不作放大。",
    "No complete Z{{wanted}} imagery covers this area, so the export dropped to Z{{actual}}; ground distance per pixel grows by ≈{{factor}}× and the output keeps the real-level pixels (nothing is upscaled).",
    "この位置には Z{{wanted}} の完全な画像がないため、Z{{actual}} に自動で下げました。1 ピクセルあたりの地上距離は約 {{factor}} 倍になります。出力は実際のレベルのピクセルのままで、拡大はしていません。",
  ),
  noticeRetry: r(
    "选区内部 Z{{z}} 存在无影像瓦片，正在自动降至 Z{{next}} 重新导出…",
    "Some tiles inside the selection have no imagery at Z{{z}} — retrying the export at Z{{next}}…",
    "選択範囲内の Z{{z}} に画像のないタイルがあるため、Z{{next}} に自動で下げて再書き出ししています…",
  ),
  noticeProbe: r(
    "该选区 Z{{z}} 存在无影像覆盖，正在自动检查 Z{{next}}…",
    "Z{{z}} has coverage gaps in this selection — checking Z{{next}}…",
    "この選択範囲の Z{{z}} に画像のない領域があるため、Z{{next}} を確認しています…",
  ),

  // 结果
  previewAlt: r("拼接结果预览", "Mosaic result preview", "モザイク結果のプレビュー"),
  resultDowngraded: r(
    "原请求 Z{{wanted}}，实际降级导出 Z{{actual}} · ",
    "Requested Z{{wanted}}, exported at Z{{actual}} · ",
    "要求は Z{{wanted}}、実際は Z{{actual}} に下げて書き出し · ",
  ),
  resultSummary: r("{{source}} · Z{{zoom}} · 总计 {{w}}×{{h}}px", "{{source}} · Z{{zoom}} · {{w}}×{{h}}px total", "{{source}} · Z{{zoom}} · 合計 {{w}}×{{h}}px"),
  resultChunked: r(
    " · 已拆分为 {{rows}}×{{cols}} 个分块（共 {{count}} 张，打包 ZIP，内含「{{viewer}}」可直接用浏览器打开看完整大图）",
    " · split into {{rows}}×{{cols}} chunks ({{count}} images) in one ZIP, including “{{viewer}}” to open the full mosaic in a browser",
    " · {{rows}}×{{cols}} に分割済み（全 {{count}} 枚を ZIP に同梱。「{{viewer}}」をブラウザで開くと全体を確認できます）",
  ),
  resultFailed: r("（{{n}} 片瓦片抓取失败，对应位置留白）", "({{n}} tiles failed to fetch; those spots are blank)", "（{{n}} 枚のタイル取得に失敗し、その位置は空白です）"),
  resultMetadata: r(" · 已写入地理元数据", " · geospatial metadata embedded", " · 地理メタデータを埋め込み済み"),
  resultMetadataFile: r("（ZIP 内另附 {{file}}）", " ({{file}} included in the ZIP)", "（ZIP に {{file}} を同梱）"),

  // ZIP 内附带的 HTML 查看器
  viewerTitle: r("GGIP 高分辨率拼接结果", "GGIP high-resolution mosaic result", "GGIP 高解像度モザイク結果"),
  viewerHeading: r(
    "GGIP 高分辨率影像拼接 · {{source}} · Z{{zoom}} · 共 {{count}} 个分块无缝拼接 · 用浏览器缩放（Ctrl + 滚轮）查看细节，拖动滚动条平移",
    "GGIP high-resolution imagery mosaic · {{source}} · Z{{zoom}} · {{count}} chunks joined seamlessly · zoom with the browser (Ctrl + wheel) for detail and scroll to pan",
    "GGIP 高解像度画像モザイク · {{source}} · Z{{zoom}} · 全 {{count}} 分割を継ぎ目なく結合 · ブラウザのズーム（Ctrl + ホイール）で詳細を確認し、スクロールで移動できます",
  ),
  viewerChunkAlt: r(
    "第 {{row}} 行第 {{col}} 列分块",
    "Mosaic chunk at row {{row}}, column {{col}}",
    "{{row}} 行 {{col}} 列の分割画像",
  ),
};

/** 信源名称（tileMosaic.ts MOSAIC_SOURCES.label 的 id→三语映射） */
export const MOSAIC_SOURCE_TEXT: Record<string, Trio> = {
  "esri-satellite": r("Esri 卫星影像", "Esri Satellite Imagery", "Esri 衛星画像"),
  "esri-wayback": r("Esri 历史影像（Wayback）", "Esri Historical Imagery (Wayback)", "Esri 過去画像（Wayback）"),
  "bing-satellite": r("Bing 卫星影像", "Bing Satellite Imagery", "Bing 衛星画像"),
  "eox-s2cloudless": r("Sentinel-2 无云合成", "Sentinel-2 Cloudless Composite", "Sentinel-2 クラウドレス合成"),
  "gsi-photo": r("日本 GSI 航空写真", "GSI Japan Aerial Photographs", "日本 GSI 航空写真"),
};

/** 信源分辨率说明（MOSAIC_SOURCES.resNote 的 id→三语映射） */
export const MOSAIC_SOURCE_NOTE: Record<string, Trio> = {
  "esri-satellite": r(
    "全球 · 多日期镶嵌 · 各地原始分辨率不同，自动降至可用级别，免密钥",
    "Global · multi-date mosaic · native resolution varies by area and falls back to the best available level · no API key",
    "全世界 · 複数日付のモザイク · 地域ごとに元の解像度が異なるため利用可能なレベルまで自動的に切り替え · キー不要",
  ),
  "esri-wayback": r(
    "全球 · 历史发布批次 · 部分区域可达亚米级，免密钥；可独立选择发布批次，不改变底图",
    "Global · historical release batches · sub-metre in some areas · no API key; the batch applies to this export only and leaves the basemap untouched",
    "全世界 · 過去のリリースバッチ · 一部地域はサブメートル級 · キー不要。バッチは今回の書き出しにのみ適用され、ベースマップは変わりません",
  ),
  "bing-satellite": r(
    "全球 · 多日期镶嵌 · 需在「密钥」面板配置 Bing Maps 密钥",
    "Global · multi-date mosaic · requires a Bing Maps key in the Keys panel",
    "全世界 · 複数日付のモザイク · 「キー」パネルで Bing Maps キーの設定が必要",
  ),
  "eox-s2cloudless": r(
    "全球 · 年度合成 · 赤道约 4.8m/像素（非高清，免密钥全球兜底）",
    "Global · annual composite · ≈4.8 m/pixel at the equator (not high-resolution; key-free global fallback)",
    "全世界 · 年間合成 · 赤道付近で約 4.8 m/ピクセル（高解像度ではなく、キー不要の全世界フォールバック）",
  ),
  "gsi-photo": r(
    "仅日本区域 · 赤道约 0.6m/像素，免密钥",
    "Japan only · ≈0.6 m/pixel at the equator · no API key",
    "日本のみ · 赤道付近で約 0.6 m/ピクセル · キー不要",
  ),
};
