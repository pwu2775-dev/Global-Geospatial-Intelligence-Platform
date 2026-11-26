/**
 * 「密钥」面板文案。信源名、说明、字段标签来自 /keys/status，不在这里翻译。
 */

import type { Trio } from "../catalog";

export const KEYS_UI: Record<string, Trio> = {
  originUser: {
    "zh-CN": "已配置 · 用户填写 · {{n}} 个密钥",
    en: "Configured · entered by you · {{n}} keys",
    ja: "設定済み · ユーザー入力 · 鍵 {{n}} 件",
  },
  originEnv: {
    "zh-CN": "已配置 · 来自 .env",
    en: "Configured · from .env",
    ja: "設定済み · .env から",
  },
  originNone: { "zh-CN": "未配置", en: "Not configured", ja: "未設定" },
  secAgo: { "zh-CN": "{{n}}秒前", en: "{{n}}s ago", ja: "{{n}}秒前" },
  minAgo: { "zh-CN": "{{n}}分钟前", en: "{{n}} min ago", ja: "{{n}}分前" },
  hourAgo: { "zh-CN": "{{n}}小时前", en: "{{n}} h ago", ja: "{{n}}時間前" },
  notTested: { "zh-CN": "尚未测试", en: "Not tested yet", ja: "未テスト" },
  errSave: {
    "zh-CN": "浏览器未允许本地存储，无法保存底图密钥。",
    en: "This browser blocked local storage, so the basemap key could not be saved.",
    ja: "ブラウザがローカル保存を拒否したため、ベースマップの鍵を保存できません。",
  },
  errReset: {
    "zh-CN": "浏览器未允许本地存储，无法恢复构建配置。",
    en: "This browser blocked local storage, so the build configuration could not be restored.",
    ja: "ブラウザがローカル保存を拒否したため、ビルド設定を戻せません。",
  },
  frontendLine: {
    "zh-CN": "前端底图密钥 · {{source}} · {{n}} 把",
    en: "Frontend basemap keys · {{source}} · {{n}} keys",
    ja: "フロントのベースマップ鍵 · {{source}} · {{n}} 件",
  },
  sourceBrowser: {
    "zh-CN": "本浏览器覆盖配置",
    en: "overridden in this browser",
    ja: "このブラウザで上書き",
  },
  sourceBuild: {
    "zh-CN": "VITE_MAPTILER_API_KEY 构建配置",
    en: "VITE_MAPTILER_API_KEY from the build",
    ja: "ビルド時の VITE_MAPTILER_API_KEY",
  },
  hide: { "zh-CN": "隐藏", en: "Hide", ja: "隠す" },
  showKeys: { "zh-CN": "查看密钥", en: "Show keys", ja: "鍵を表示" },
  editFrontend: { "zh-CN": "修改前端密钥", en: "Edit frontend keys", ja: "フロントの鍵を変更" },
  setFrontend: { "zh-CN": "配置前端密钥", en: "Set frontend keys", ja: "フロントの鍵を設定" },
  restoreEnv: { "zh-CN": "恢复 .env", en: "Restore .env", ja: ".env に戻す" },
  ariaList: {
    "zh-CN": "MapTiler 前端密钥列表",
    en: "MapTiler frontend key list",
    ja: "MapTiler フロント鍵の一覧",
  },
  placeholder: {
    "zh-CN": "密钥1, 密钥2（英文逗号分隔）",
    en: "key1, key2 (comma-separated)",
    ja: "鍵1, 鍵2（カンマ区切り）",
  },
  ariaHideInput: { "zh-CN": "隐藏输入的密钥", en: "Hide typed keys", ja: "入力した鍵を隠す" },
  ariaShowInput: { "zh-CN": "显示输入的密钥", en: "Show typed keys", ja: "入力した鍵を表示" },
  browserHint: {
    "zh-CN": "保存后仅存于本浏览器，并优先于 VITE_MAPTILER_API_KEY；刷新页面后生效。客户端密钥会用于浏览器地图请求。",
    en: "Saved only in this browser and preferred over VITE_MAPTILER_API_KEY. Applies after a reload. The client key is sent with browser map requests.",
    ja: "保存先はこのブラウザだけで、VITE_MAPTILER_API_KEY より優先されます。ページを再読み込みすると有効になります。クライアント鍵はブラウザの地図リクエストに使われます。",
  },
  saveReload: {
    "zh-CN": "保存并刷新页面生效",
    en: "Save and reload to apply",
    ja: "保存して再読み込みで反映",
  },
  cancel: { "zh-CN": "取消", en: "Cancel", ja: "キャンセル" },
  basemapKeys: { "zh-CN": "底图密钥：{{state}}", en: "Basemap keys: {{state}}", ja: "ベースマップ鍵：{{state}}" },
  basemapOn: { "zh-CN": "已配置 · {{n}} 把轮询", en: "Configured · {{n}} in rotation", ja: "設定済み · {{n}} 件をローテーション" },
  basemapOff: { "zh-CN": "未配置", en: "Not configured", ja: "未設定" },
  backendKeys: {
    "zh-CN": "后端密钥（等高线/探针）：{{state}}",
    en: "Backend key (contours / probes): {{state}}",
    ja: "バックエンド鍵（等高線 / プローブ）：{{state}}",
  },
  backendOff: { "zh-CN": "未配置 · 可选", en: "Not configured · optional", ja: "未設定 · 任意" },
  applyDocs: { "zh-CN": "申请密钥", en: "Request a key", ja: "鍵を申請" },
  active: { "zh-CN": "当前激活", en: "Active now", ja: "現在有効" },
  standby: { "zh-CN": "备用", en: "Standby", ja: "予備" },
  emptyKey: { "zh-CN": "（空）", en: "(empty)", ja: "（空）" },
  testing: { "zh-CN": "测试中…", en: "Testing…", ja: "テスト中…" },
  test: { "zh-CN": "测试", en: "Test", ja: "テスト" },
  changeKeys: { "zh-CN": "更改密钥", en: "Change keys", ja: "鍵を変更" },
  rotate: { "zh-CN": "轮换", en: "Rotate", ja: "ローテーション" },
  rotateTitle: {
    "zh-CN": "手动切换到下一个密钥",
    en: "Switch to the next key now",
    ja: "次の鍵へ手動で切り替え",
  },
  clear: { "zh-CN": "清空", en: "Clear", ja: "クリア" },
  clearTitle: {
    "zh-CN": "清空并回退到 .env 配置",
    en: "Clear and fall back to .env",
    ja: "クリアして .env に戻す",
  },
  fillKeys: { "zh-CN": "填写密钥", en: "Enter keys", ja: "鍵を入力" },
  removeRow: { "zh-CN": "删除这一组", en: "Remove this set", ja: "この組を削除" },
  addKey: {
    "zh-CN": "再加一个密钥（用于轮询）",
    en: "Add another key (for rotation)",
    ja: "鍵を追加（ローテーション用）",
  },
  saving: { "zh-CN": "保存中…", en: "Saving…", ja: "保存中…" },
  save: { "zh-CN": "保存", en: "Save", ja: "保存" },
  testOk: { "zh-CN": "正常：{{detail}}", en: "OK: {{detail}}", ja: "正常：{{detail}}" },
  testFail: { "zh-CN": "失败：{{detail}}", en: "Failed: {{detail}}", ja: "失敗：{{detail}}" },
  testFailRequest: { "zh-CN": "测试请求失败", en: "Test request failed", ja: "テスト要求に失敗しました" },
  loading: {
    "zh-CN": "加载信源密钥登记表…",
    en: "Loading the source key registry…",
    ja: "ソース鍵の一覧を読み込み中…",
  },
  summary: {
    "zh-CN": "{{done}} / {{total}} 个信源已配置密钥",
    en: "{{done}} / {{total}} sources have a key",
    ja: "{{done}} / {{total}} 件のソースに鍵を設定済み",
  },
  refresh: { "zh-CN": "刷新", en: "Refresh", ja: "更新" },
  footer: {
    "zh-CN": "已保存的密钥只显示脱敏预览，\"更改密钥\"需要重新整份填写。同一信源可填写多个密钥——某个密钥请求返回鉴权失败/限流（401/403/429）时，后端会在下一次请求里自动切换到下一个密钥重试；也可以手动点\"轮换\"立即切换。留空则回退使用根 .env 的静态配置。",
    en: "Saved keys are shown only as a masked preview. \"Change keys\" means entering the whole set again. A source can hold several keys — on 401/403/429 the backend tries the next key on the following request, or you can Rotate now. Leave them empty to fall back to the root .env.",
    ja: "保存済みの鍵はマスクしたプレビューだけを表示します。「鍵を変更」は一式を入れ直す操作です。同じソースに複数の鍵を置けます。401/403/429 のときは次のリクエストで次の鍵を試し、すぐに切り替えるなら「ローテーション」です。空にするとルートの .env に戻ります。",
  },
};
