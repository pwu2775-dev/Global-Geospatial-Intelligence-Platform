import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6C_BROADCAST: Record<string, Trio> = {
  noStreamUrl: r("无可用流地址", "No usable stream URL", "使用できるストリームURLがありません"),
  videoLoadFailed: r(
    "视频流无法加载（可能受地域/防盗链限制）",
    "Video stream could not be loaded (possibly region- or referrer-restricted)",
    "動画ストリームを読み込めませんでした（地域制限またはリファラ制限の可能性）",
  ),
  audioLoadFailed: r("音频流无法加载", "Audio stream could not be loaded", "音声ストリームを読み込めませんでした"),
  hlsUnsupported: r("浏览器不支持 HLS 播放", "This browser does not support HLS playback", "このブラウザは HLS 再生に対応していません"),
  playerInitFailed: r("播放器初始化失败", "Player initialization failed", "プレーヤーの初期化に失敗しました"),
  pinLockedTitle: r("已锁定（点击解锁）", "Locked (click to unlock)", "固定中（クリックで解除）"),
  pinUnlockTitle: r("锁定位置与大小", "Lock position and size", "位置とサイズを固定"),
  stopTitle: r("停止", "Stop", "停止"),
  buffering: r("缓冲中…", "Buffering…", "バッファリング中…"),
  radioLabel: r("电台{{meta}}", "Radio{{meta}}", "ラジオ{{meta}}"),
  seekTitle: r("拖动定位（右端为直播）", "Drag to seek (right end is live)", "ドラッグしてシーク（右端がライブ）"),
  liveTitle: r("直播中", "Live", "ライブ中"),
  backToLive: r("回到直播", "Back to live", "ライブに戻る"),
  unmuteTitle: r("取消静音", "Unmute", "ミュート解除"),
  muteTitle: r("静音", "Mute", "ミュート"),
  homepageTitle: r("节目主页", "Program homepage", "番組のホームページ"),
};
