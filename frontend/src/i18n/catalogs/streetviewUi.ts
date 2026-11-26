/**
 * 街景查看器（StreetviewPanel.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(STREETVIEW_UI, "streetview")。
 *
 * 口径：
 *  - 拍摄者用户名、影像 id 属于数据，保留原文。
 *  - 日期时间用 Intl.DateTimeFormat 按语言格式化；分辨率、坐标数字随语言分组。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const STREETVIEW_UI: Record<string, Trio> = {
  title: r("街景查看器", "Street View Viewer", "ストリートビュービューアー"),

  // ── 影像详情开关 ──
  showInfo: r("显示影像详情", "Show image details", "画像詳細を表示"),
  hideInfo: r("隐藏影像详情", "Hide image details", "画像詳細を隠す"),
  showInfoTitle: r("显示影像详情（拍摄者/日期/同地点历史版本）", "Show image details (creator / date / historical versions of the same place)", "画像詳細を表示（撮影者／日付／同地点の履歴バージョン）"),
  hideInfoTitle: r("隐藏影像详情", "Hide image details", "画像詳細を隠す"),

  // ── 小地图 ──
  hideMinimap: r("关闭小地图", "Turn off minimap", "ミニマップをオフ"),
  showMinimap: r("开启小地图", "Turn on minimap", "ミニマップをオン"),

  // ── 下载 ──
  downloadImage: r("下载当前街景图片", "Download current street view image", "現在のストリートビュー画像をダウンロード"),
  downloadFailedRetry: r("下载失败，点击重试", "Download failed. Click to retry", "ダウンロードに失敗しました。クリックで再試行"),

  // ── 全屏 / 关闭 ──
  enterFullscreen: r("全屏查看", "Fullscreen", "全画面表示"),
  exitFullscreen: r("退出全屏", "Exit fullscreen", "全画面を終了"),
  closeViewer: r("关闭街景查看器", "Close street view viewer", "ストリートビュービューアーを閉じる"),

  // ── 信息面板 ──
  loadingInfo: r("正在加载影像详情…", "Loading image details…", "画像詳細を読み込み中…"),
  creator: r("拍摄者：", "Creator: ", "撮影者："),
  capturedAt: r("拍摄时间：", "Captured: ", "撮影日時："),
  resolution: r("分辨率：", "Resolution: ", "解像度："),
  unknown: r("未知", "Unknown", "不明"),
  dateVariants: r("同一地点·不同日期（{{n}}）", "Same place · different dates ({{n}})", "同地点・異なる日付（{{n}}）"),

  // ── 缩放手柄 ──
  dragResize: r("拖动改变大小", "Drag to resize", "ドラッグでサイズ変更"),
};
