/** 桌面版「检查更新」（AppUpdateSection.tsx）的三语目录。 */
import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const APP_UPDATE_TEXT: Record<string, Trio> = {
  title: r("检查更新", "Check for updates", "アップデートの確認"),
  current: r("当前版本 {{v}}", "Current version {{v}}", "現在のバージョン {{v}}"),
  channelStore: r("来源：微软商店", "Source: Microsoft Store", "入手元：Microsoft Store"),
  channelInstaller: r("来源：安装包", "Source: installer", "入手元：インストーラー"),
  channelDev: r("来源：源码 / 开发运行", "Source: running from source", "入手元：ソースから実行"),
  checkBtn: r("检查更新", "Check now", "今すぐ確認"),
  checking: r("正在检查…", "Checking…", "確認中…"),
  latest: r("已是最新版本", "You are up to date", "最新バージョンです"),
  available: r("发现新版本 {{v}}", "New version {{v}} available", "新しいバージョン {{v}} があります"),
  unavailable: r("暂时无法检查更新，请稍后再试", "Can't check for updates right now. Try again later.", "現在アップデートを確認できません。後でもう一度お試しください。"),
  checkedAt: r("上次检查：{{t}}", "Last checked: {{t}}", "最終確認：{{t}}"),
  openStore: r("前往微软商店更新", "Update in Microsoft Store", "Microsoft Store で更新"),
  storeFailed: r("无法打开微软商店，请手动打开商店的「下载和更新」。", "Couldn't open the Microsoft Store. Open Downloads and updates there manually.", "Microsoft Store を開けませんでした。ストアの「ダウンロードと更新」を手動で開いてください。"),
  download: r("下载更新", "Download update", "アップデートをダウンロード"),
  downloading: r("正在下载 {{p}}", "Downloading {{p}}", "ダウンロード中 {{p}}"),
  verifying: r("正在校验…", "Verifying…", "検証中…"),
  install: r("安装并重启", "Install and restart", "インストールして再起動"),
  installing: r("正在启动安装程序，应用将自动关闭", "Starting the installer; the app will close", "インストーラーを起動します。アプリは自動的に閉じます"),
  downloadFailed: r("下载失败：{{e}}", "Download failed: {{e}}", "ダウンロードに失敗しました：{{e}}"),
  manual: r("该版本无法自动安装，请到发布页手动下载。", "This release can't be installed automatically. Download it from the releases page.", "このリリースは自動インストールできません。リリースページから手動でダウンロードしてください。"),
  releases: r("打开发布页", "Open releases page", "リリースページを開く"),
  devNote: r("开发 / 源码运行不支持自动更新。", "Automatic updates aren't supported when running from source.", "ソースから実行している場合、自動更新には対応していません。"),
  auto: r("启动后自动检查更新（每天一次）", "Check automatically after launch (once a day)", "起動後に自動で確認（1 日 1 回）"),
  privacy: r("只访问 GitHub 公开发布接口，不上传任何个人信息。", "Only contacts GitHub's public release API. No personal information is uploaded.", "GitHub の公開リリース API にのみアクセスし、個人情報は送信しません。"),
  notes: r("更新说明", "Release notes", "リリースノート"),
  badge: r("有新版本", "Update available", "新バージョンあり"),
};
