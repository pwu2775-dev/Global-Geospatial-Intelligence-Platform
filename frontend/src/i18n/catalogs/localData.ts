/**
 * 侧栏「本地数据」面板文案。数据集名、描述、来源名、许可、警告、update_reason、进度 message 来自后端，不在这里翻译。
 */

import type { Trio } from "../catalog";

const row = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const LOCAL_DATA: Record<string, Trio> = {
  justNow: row("刚刚", "Just now", "たった今"),
  minutesAgo: row("{{n}} 分钟前", "{{n}} min ago", "{{n}} 分前"),
  hoursAgo: row("{{n}} 小时前", "{{n}} h ago", "{{n}} 時間前"),
  daysAgo: row("{{n}} 天前", "{{n}} d ago", "{{n}} 日前"),

  "state.absent": row("未下载", "Not downloaded", "未ダウンロード"),
  "state.ready": row("已就绪", "Ready", "準備完了"),
  "state.downloading": row("下载中", "Downloading", "ダウンロード中"),
  "state.building": row("构建中", "Building", "構築中"),
  "state.error": row("出错", "Error", "エラー"),

  updTrue: row("有可用更新", "Update available", "更新あり"),
  updFalse: row("已是最新", "Up to date", "最新です"),
  updNull: row("未检查", "Not checked", "未確認"),

  buildingIndexMsg: row("正在构建索引：{{msg}}", "Building index: {{msg}}", "索引を構築中：{{msg}}"),
  buildingIndexEllipsis: row("正在构建索引…", "Building index…", "索引を構築中…"),
  progressAria: row("下载进度", "Download progress", "ダウンロードの進捗"),
  percentLine: row("{{pct}}%（{{done}} / {{total}}）", "{{pct}}% ({{done}} / {{total}})", "{{pct}}%（{{done}} / {{total}}）"),
  downloadedUnknown: row("已下载 {{size}}（总大小未知）", "Downloaded {{size}} (total size unknown)", "{{size}} ダウンロード済み（合計サイズ不明）"),
  regionFetching: row("正在取数…", "Fetching…", "取得中…"),

  bigWarn: row(
    "下载量级大(约 {{mb}} MB)，首次构建索引需要几分钟，请保持面板打开。",
    "Large download (about {{mb}} MB). The first index build takes a few minutes — keep this panel open.",
    "ダウンロードは大きいです（約 {{mb}} MB）。最初の索引構築に数分かかります。このパネルは開いたままにしてください。",
  ),
  kSource: row("来源", "Source", "出典"),
  kLicense: row("许可", "License", "ライセンス"),
  kBbox: row("选区", "Selection", "選択範囲"),
  kSize: row("大小", "Size", "サイズ"),
  kStorms: row("风暴数", "Storms", "嵐の数"),
  kGrid: row("网格点", "Grid points", "格子点"),
  kRecords: row("记录数", "Records", "レコード数"),
  kLocal: row("本地更新", "Local update", "ローカル更新"),
  kStatus: row("更新状态", "Update status", "更新状態"),
  kChecked: row("上次检查", "Last check", "前回の確認"),
  kKey: row("密钥", "Key", "鍵"),
  timePair: row("{{time}}（{{rel}}）", "{{time}} ({{rel}})", "{{time}}（{{rel}}）"),
  neverChecked: row("从未检查", "Never checked", "未確認"),
  notePrefix: row("注意：{{text}}", "Note: {{text}}", "注意：{{text}}"),

  downloadBusy: row("下载中…", "Downloading…", "ダウンロード中…"),
  generateLocal: row("生成到本地", "Save locally", "ローカルに生成"),
  downloadAbout: row("下载（约 {{mb}} MB）", "Download (~{{mb}} MB)", "ダウンロード（約 {{mb}} MB）"),
  regenerate: row("重新生成", "Regenerate", "再生成"),
  update: row("更新", "Update", "更新"),
  checking: row("检查中…", "Checking…", "確認中…"),
  checkUpdates: row("检查更新", "Check for updates", "更新を確認"),
  delete: row("删除", "Delete", "削除"),
  confirmAsk: row("确认删除本地数据？", "Delete the local data?", "ローカルデータを削除しますか？"),
  confirm: row("确认", "Confirm", "確認"),
  cancel: row("取消", "Cancel", "キャンセル"),

  ariaDownload: row("下载 {{name}}", "Download {{name}}", "{{name}} をダウンロード"),
  ariaUpdate: row("更新 {{name}}", "Update {{name}}", "{{name}} を更新"),
  ariaCheck: row("检查 {{name}} 更新", "Check {{name}} for updates", "{{name}} の更新を確認"),
  ariaDelete: row("删除 {{name}}", "Delete {{name}}", "{{name}} を削除"),
  ariaConfirmDelete: row("确认删除 {{name}}", "Confirm delete {{name}}", "{{name}} の削除を確認"),
  ariaCancelDelete: row("取消删除", "Cancel delete", "削除をキャンセル"),

  keyServer: row("需服务端配置密钥", "Needs a server-side key", "サーバー側の鍵が必要"),
  keyOn: row("密钥已配置", "Key configured", "鍵は設定済み"),
  keyOnHint: row(
    "已配置不代表当前一定可用；某把密钥失效或额度耗尽时，地图会自动回退到免密钥底图",
    "Configured does not guarantee it works right now. If a key fails or its quota runs out, the map falls back to a keyless basemap.",
    "設定済みでも今使えるとは限りません。鍵が失効するか枠を使い切ると、鍵不要のベースマップに自動で戻ります。",
  ),
  keyOff: row("密钥未配置", "Key not configured", "鍵は未設定"),
  keyOffEnv: row(
    "未配置 {{env}} 时这块底图在底图切换器中不可用",
    "Without {{env}} this basemap is unavailable in the basemap switcher",
    "{{env}} が未設定のとき、このベースマップは切替に出ません",
  ),
  keyOffPlain: row(
    "未配置密钥时这块底图在底图切换器中不可用",
    "Without a key this basemap is unavailable in the basemap switcher",
    "鍵が未設定のとき、このベースマップは切替に出ません",
  ),
  onlineBadge: row("在线底图", "Online basemap", "オンラインベースマップ"),
  onlineNote: row(
    "瓦片由浏览器按需逐块取用，不存在“整份下载”，故此处不提供下载按钮。",
    "The browser fetches tiles as needed. There is no single full download, so this card has no download button.",
    "タイルはブラウザが必要な分だけ取ります。「一式ダウンロード」はないため、ここにはダウンロードボタンを置きません。",
  ),
  ariaOpenKeys: row("打开密钥设置（{{name}}）", "Open key settings ({{name}})", "鍵の設定を開く（{{name}}）"),
  openKeys: row("打开密钥设置", "Open key settings", "鍵の設定を開く"),

  "group.typhoon": row("台风", "Typhoons", "台風"),
  "group.climate": row("气候", "Climate", "気候"),
  "group.biology": row("生物", "Biology", "生物"),
  "group.space": row("航天", "Space", "宇宙"),
  "group.base": row("基础数据", "Base data", "基礎データ"),
  "group.region": row("区域数据（按选区生成）", "Regional data (built from a selection)", "区域データ（選択範囲から生成）"),
  "group.online": row("在线底图（需密钥）", "Online basemaps (key required)", "オンラインベースマップ（鍵が必要）"),

  searchPlaceholder: row("搜索数据集名/来源/描述...", "Search dataset name / source / description...", "データセット名・出典・説明を検索..."),
  readyWord: row("已就绪", "Ready", "準備完了"),
  totalWord: row("总占用", "Total size", "合計"),
  onlineWord: row("在线底图", "Online basemaps", "オンラインベースマップ"),
  noLocalParen: row("（不占本地空间）", " (no local disk)", "（ローカル容量は使いません）"),
  ariaCheckAll: row("检查全部更新", "Check all for updates", "すべての更新を確認"),
  checkAllBusy: row("检查中…", "Checking…", "確認中…"),
  checkAll: row("检查全部更新", "Check all for updates", "すべての更新を確認"),
  ariaRefresh: row("刷新", "Refresh", "更新"),
  refreshBusy: row("刷新中…", "Refreshing…", "更新中…"),
  refresh: row("刷新", "Refresh", "更新"),
  loading: row("加载中…", "Loading…", "読み込み中…"),
};
