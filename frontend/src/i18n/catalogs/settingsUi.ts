/**
 * 「全部设置导出 / 导入」界面文案。分组 id 与 settingsBundle 白名单键名无关，只翻译 label/hint。
 */

import type { Trio } from "../catalog";
import type { SettingsGroupId } from "../../utils/settingsBundle";

export const SETTINGS_GROUP_TEXT: Record<SettingsGroupId, { label: Trio; hint: Trio }> = {
  appearance: {
    label: { "zh-CN": "外观", en: "Appearance", ja: "外観" },
    hint: {
      "zh-CN": "界面风格、主题、强调色、字体、界面语言、缩放、动效与三维视效开关",
      en: "UI style, theme, accent, font, language, zoom, motion and 3D effect switches",
      ja: "UI スタイル、テーマ、アクセントカラー、フォント、表示言語、拡大率、モーションと 3D 効果",
    },
  },
  map: {
    label: { "zh-CN": "地图与图层", en: "Map & layers", ja: "地図とレイヤー" },
    hint: {
      "zh-CN": "底图与历史年份、开启的图层、图层分组折叠、分层设色、云图、闪电窗口、街景与推演设置",
      en: "Basemap and historical year, enabled layers, group collapse, hypsometric tint, clouds, lightning window, street-level and simulation settings",
      ja: "ベースマップと歴史年、有効なレイヤー、グループの折りたたみ、段彩、雲画像、雷、ストリートビューと推演",
    },
  },
  layout: {
    label: { "zh-CN": "布局与城市栏", en: "Layout & city bar", ja: "レイアウトと都市バー" },
    hint: {
      "zh-CN": "侧栏与详情面板宽度、三维图层面板开合、顶栏关注城市",
      en: "Sidebar and detail widths, 3D layer panel, watched cities in the header",
      ja: "サイドバーと詳細パネルの幅、3D レイヤーパネル、ヘッダーのウォッチ都市",
    },
  },
  workspace: {
    label: { "zh-CN": "工作区偏好", en: "Workspace preferences", ja: "ワークスペースの設定" },
    hint: {
      "zh-CN": "太阳系工作区开关与单位、宏观经济关注、广播播放器与收藏",
      en: "Solar System switches and units, macro watchlist, broadcast player and favorites",
      ja: "太陽系ワークスペースのスイッチと単位、マクロ経済のウォッチ、放送プレーヤーとお気に入り",
    },
  },
  data: {
    label: { "zh-CN": "我的数据（可选）", en: "My data (optional)", ja: "マイデータ（任意）" },
    hint: {
      "zh-CN": "图钉、战术标绘与导入的图层——这是你的内容而不是设置，默认不导出",
      en: "Pins, tactical plots and imported layers — your content, not settings. Off by default",
      ja: "ピン、戦術標定、インポートしたレイヤー。設定ではなく内容そのもので、既定では書き出しません",
    },
  },
};

export const SETTINGS_UI: Record<string, Trio> = {
  intro: {
    "zh-CN": "一键导出全部设置（外观、地图与图层、布局、关注城市、各工作区偏好）为文件，在另一台电脑或另一个 GGIP 实例里导入即可还原。",
    en: "Export every setting (appearance, map and layers, layout, watched cities, workspace preferences) to a file, then import it on another computer or another GGIP instance.",
    ja: "すべての設定（外観、地図とレイヤー、レイアウト、ウォッチ都市、各ワークスペース）をファイルに書き出し、別の端末や別の GGIP で読み戻せます。",
  },
  excludes: {
    "zh-CN": "不包含",
    en: "Does not include",
    ja: "含まないもの",
  },
  excludesBody: {
    "zh-CN": " MapTiler 等各类密钥、令牌、登录凭证，也不含「密钥」面板里保存在服务端的内容和本地接收机连接信息，这些需要在新实例里自行配置。",
    en: " MapTiler or any other keys, tokens and login credentials, nor secrets stored on the server by the Keys panel, nor local receiver connection details. Configure those again on the new instance.",
    ja: " MapTiler などの鍵、トークン、ログイン資格情報、および「鍵」パネルがサーバーに保存した内容とローカル受信機の接続情報。新しいインスタンスで改めて設定してください。",
  },
  includeData: {
    "zh-CN": "同时导出我的数据（图钉、战术标绘、导入的图层）",
    en: "Also export my data (pins, tactical plots, imported layers)",
    ja: "マイデータ（ピン、戦術標定、インポートしたレイヤー）も書き出す",
  },
  includeDataHint: {
    "zh-CN": "这是你的内容而不是设置，体积可能较大；默认不导出。",
    en: "This is your content, not settings, and may be large. Off by default.",
    ja: "設定ではなくあなたの内容で、サイズが大きくなることがあります。既定では書き出しません。",
  },
  exportBtn: { "zh-CN": "导出全部设置", en: "Export all settings", ja: "すべての設定を書き出す" },
  importBtn: { "zh-CN": "导入设置文件…", en: "Import settings file…", ja: "設定ファイルを読み込む…" },
  fileAria: { "zh-CN": "选择设置文件", en: "Choose a settings file", ja: "設定ファイルを選択" },
  exported: {
    "zh-CN": "已导出 {{n}} 项设置{{extra}}。文件不含密钥与登录凭证。",
    en: "Exported {{n}} settings{{extra}}. The file contains no keys or login credentials.",
    ja: "{{n}} 件の設定を書き出しました{{extra}}。ファイルに鍵やログイン資格情報は含まれません。",
  },
  redacted: {
    "zh-CN": "（自动剔除了 {{n}} 处疑似密钥内容）",
    en: " (removed {{n}} likely-secret values)",
    ja: "（秘密らしい値を {{n}} 件取り除きました）",
  },
  exportFail: {
    "zh-CN": "导出失败：浏览器不允许读取本机存储（可能处于隐私模式）",
    en: "Export failed: the browser will not read local storage (private mode?)",
    ja: "書き出しに失敗しました。ブラウザがローカルストレージを読めません（プライベートモードの可能性）。",
  },
  previewAria: { "zh-CN": "导入预览", en: "Import preview", ja: "読み込みプレビュー" },
  exportedAt: { "zh-CN": "导出于 {{when}}", en: "Exported {{when}}", ja: "{{when}} に書き出し" },
  countItems: { "zh-CN": "（{{n}} 项）", en: " ({{n}})", ja: "（{{n}} 件）" },
  ignored: {
    "zh-CN": "已忽略 {{n}} 个不属于设置白名单的项：{{list}}",
    en: "Ignored {{n}} entries outside the settings allowlist: {{list}}",
    ja: "設定の許可リストにない項目を {{n}} 件無視しました：{{list}}",
  },
  invalidItem: { "zh-CN": "(无效项)", en: "(invalid entry)", ja: "（無効な項目）" },
  redactedImport: {
    "zh-CN": "导入时清除了 {{n}} 处疑似密钥内容。",
    en: "Removed {{n}} likely-secret values while importing.",
    ja: "読み込み時に秘密らしい値を {{n}} 件取り除きました。",
  },
  overwrite: {
    "zh-CN": "应用会覆盖本机上同名的设置，并刷新页面；其余设置保持不变。",
    en: "Apply overwrites matching settings on this device and reloads the page. Everything else stays.",
    ja: "適用すると同名の設定を上書きしてページを再読み込みします。それ以外はそのままです。",
  },
  apply: { "zh-CN": "应用并刷新页面", en: "Apply and reload", ja: "適用して再読み込み" },
  cancel: { "zh-CN": "取消", en: "Cancel", ja: "キャンセル" },
  applied: {
    "zh-CN": "已写入 {{n}} 项设置，正在刷新页面使其生效…",
    en: "Wrote {{n}} settings. Reloading so they take effect…",
    ja: "{{n}} 件を書き込みました。反映のため再読み込みしています…",
  },
  applyFail: {
    "zh-CN": "写入失败：本机存储不可用或已满",
    en: "Write failed: local storage is unavailable or full",
    ja: "書き込みに失敗しました。ローカルストレージが使えないか、空きがありません。",
  },
  err_too_large: { "zh-CN": "文件过大（超过 12 MB），不像是 GGIP 设置文件", en: "File is over 12 MB and does not look like a GGIP settings file", ja: "ファイルが 12 MB を超えており、GGIP の設定ファイルではないようです" },
  err_bad_json: { "zh-CN": "不是有效的 JSON 文件", en: "Not a valid JSON file", ja: "有効な JSON ファイルではありません" },
  err_bad_schema: { "zh-CN": "这不是 GGIP 导出的设置文件（缺少 schema 标记）", en: "This is not a GGIP settings export (missing schema marker)", ja: "GGIP の書き出しファイルではありません（schema がありません）" },
  err_version_new: {
    "zh-CN": "设置文件版本（{{version}}）比当前程序支持的（{{supported}}）新，请先升级 GGIP",
    en: "Settings file version ({{version}}) is newer than this build supports ({{supported}}). Upgrade GGIP first",
    ja: "設定ファイルの版（{{version}}）が、このプログラムの対応版（{{supported}}）より新しいです。先に GGIP を更新してください",
  },
  err_missing_entries: { "zh-CN": "设置文件缺少 entries 列表", en: "Settings file has no entries list", ja: "設定ファイルに entries がありません" },
  err_too_many: { "zh-CN": "设置项过多，文件可能已损坏", en: "Too many entries; the file may be corrupt", ja: "項目が多すぎます。ファイルが壊れている可能性があります" },
  err_empty: { "zh-CN": "文件里没有可应用的设置项", en: "The file has no settings that can be applied", ja: "適用できる設定項目がファイルにありません" },
};
