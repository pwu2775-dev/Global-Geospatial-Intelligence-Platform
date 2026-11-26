/**
 * 在线照片（OnlinePhotos.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos")。
 *
 * 口径：
 *  - 图片标题、作者、许可、描述、后端 warning 原文属于数据，保留后端原文，不进本表。
 *  - 可见文案 / title / aria-label / 空态 / 加载 / 错误一律走本表模板。
 *  - 数字（张数、百分比、坐标）与日期用 Intl 格式化。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ONLINE_PHOTOS_UI: Record<string, Trio> = {
  // ── 入口 / 窗口标题 ──
  onlinePhotos: r("在线照片", "Online Photos", "オンライン写真"),
  onlinePhotosWindow: r("在线照片独立窗口", "Online Photos Window", "オンライン写真ウィンドウ"),

  // ── 控件 ──
  scope: r("范围", "Radius", "範囲"),
  photoScope: r("照片搜索范围", "Photo search radius", "写真検索範囲"),
  linkedPlace: r("照片关联地点", "Photo linked place", "写真の関連地点"),
  nearby: r("附近地理照片", "Nearby geo photos", "付近の地理写真"),
  refreshPhotos: r("刷新照片列表", "Refresh photo list", "写真リストを更新"),
  refreshOnlinePhotos: r("刷新在线照片", "Refresh online photos", "オンライン写真を更新"),
  placeWithDistance: r("{{name}} · {{km}} km", "{{name}} · {{km}} km", "{{name}} · {{km}} km"),

  // ── 状态 / 空态 / 错误 ──
  loadingOnlinePhotos: r("正在加载在线照片…", "Loading online photos…", "オンライン写真を読み込み中…"),
  onlinePhotosUnavailable: r("在线照片暂不可用，请重试", "Online photos are unavailable. Try again.", "オンライン写真は利用できません。再試行してください。"),
  nearbyUnavailable: r("附近照片暂不可用，可重试或选择关联地点。", "Nearby photos are unavailable. Retry or pick a linked place.", "付近の写真は利用できません。再試行するか、関連地点を選択してください。"),
  retryOnlinePhotos: r("重试在线照片", "Retry online photos", "オンライン写真を再試行"),
  retry: r("重试", "Retry", "再試行"),
  noPhotosInScope: r("当前范围没有可用照片。可扩大范围，或选择上方的关联地点。", "No photos in this radius. Widen the radius or pick a linked place above.", "この範囲に利用できる写真がありません。範囲を広げるか、上の関連地点を選択してください。"),
  previewUnavailable: r("预览不可用", "Preview unavailable", "プレビュー利用不可"),
  viewPhoto: r("查看照片：{{label}}", "View photo: {{label}}", "写真を表示：{{label}}"),
  browseAllWindow: r("浏览全部 · 独立窗口（{{n}}）", "Browse all · window ({{n}})", "すべて表示 · ウィンドウ（{{n}}）"),
  browseAllWindowAria: r("独立窗口浏览", "Open in window", "ウィンドウで表示"),

  // ── 来源说明（长文模板）──
  inlineSource: r(
    "Wikimedia Commons · OsmAnd 照片索引\n可能含历史照片或示意图，不代表此刻现场。",
    "Wikimedia Commons · OsmAnd photo index\nMay contain historical photos or artwork; not necessarily the current scene.",
    "Wikimedia Commons · OsmAnd 写真インデックス\n歴史的写真や図版を含む場合があり、現在の現場を示すものではありません。",
  ),
  windowSource: r(
    "Wikimedia Commons · OsmAnd 照片索引。附近照片按拍摄坐标查询；关联地点的照片按条目关联，不一定拍摄于选点。最多显示 60 张。",
    "Wikimedia Commons · OsmAnd photo index. Nearby photos are queried by capture coordinates; linked-place photos come from the place entry and may not be taken at the point. Up to 60 photos are shown.",
    "Wikimedia Commons · OsmAnd 写真インデックス。付近の写真は撮影座標で照会し、関連地点の写真は項目の関連付けに基づくため、選択地点で撮影されたとは限りません。最大 60 枚まで表示します。",
  ),

  // ── 独立窗口 ──
  selectedPoint: r(
    "选点：{{lat}}°，{{lon}}° · 窗口固定在此位置，可独立拖动与缩放",
    "Point: {{lat}}°, {{lon}}° · window is pinned here and can be moved and resized freely",
    "選択地点：{{lat}}°、{{lon}}° · ウィンドウはこの位置に固定され、独立して移動・サイズ変更できます",
  ),
  prevPhoto: r("上一张照片", "Previous photo", "前の写真"),
  nextPhoto: r("下一张照片", "Next photo", "次の写真"),

  // ── 详情 ──
  zoomOut: r("缩小图片", "Zoom out", "縮小"),
  zoomIn: r("放大图片", "Zoom in", "拡大"),
  fitWindow: r("图片适应窗口", "Fit image to window", "画像をウィンドウに合わせる"),
  fitWindowShort: r("适应窗口", "Fit", "合わせる"),
  imageUnavailable: r("图片暂不可用，请打开来源页面查看。", "The image is unavailable. Open the source page to view it.", "画像は利用できません。ソースページでご確認ください。"),
  author: r("作者", "Author", "作者"),
  noAuthor: r("暂无作者信息", "No author information", "作者情報なし"),
  photoDate: r("图片日期", "Photo date", "撮影日"),
  noDate: r("暂无日期", "No date", "日付なし"),
  license: r("许可", "License", "ライセンス"),
  viewLicense: r("查看许可", "View license", "ライセンスを表示"),
  seeSourcePage: r("详见来源页面", "See source page", "ソースページを参照"),
  distanceToPoint: r("距选点", "Distance to point", "選択地点からの距離"),
  infoPartiallyUnavailable: r("部分图片信息暂不可用，详情可查看来源页面。", "Some photo details are unavailable. See the source page for more.", "一部の写真情報は利用できません。詳細はソースページをご確認ください。"),
  downloadOriginal: r("下载原图", "Download original", "原図をダウンロード"),
  downloadingOriginal: r("正在获取原图…", "Fetching original…", "原図を取得中…"),
  sourcePage: r("来源页面", "Source page", "ソースページ"),
  downloadFailed: r("下载失败，请重试或从来源页面下载。", "Download failed. Retry or download from the source page.", "ダウンロードに失敗しました。再試行するか、ソースページからダウンロードしてください。"),
};

/** 已知后端 warning 原文 → 目录键；未知 warning 保留原文。 */
export const PHOTO_WARNING_KEY: Record<string, string> = {
  "附近照片暂不可用": "nearbyUnavailable",
};
