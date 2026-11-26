/**
 * 侧栏「广播电视」面板文案。电台/频道名、国家名、分类、错误 detail 来自接口时不翻译。
 * 短波页在 HFTab.tsx，不在本表。
 */

import type { Trio } from "../catalog";

const row = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const BROADCAST_UI: Record<string, Trio> = {
  "mode.radio": row("广播电台", "Radio", "ラジオ"),
  "mode.tv": row("电视直播", "Live TV", "テレビ中継"),
  "mode.hf": row("短波", "Shortwave", "短波"),

  "country.world": row("全球", "Global", "全世界"),
  "country.CN": row("中国", "China", "中国"),
  "country.US": row("美国", "United States", "米国"),
  "country.GB": row("英国", "United Kingdom", "英国"),
  "country.JP": row("日本", "Japan", "日本"),
  "country.DE": row("德国", "Germany", "ドイツ"),
  "country.FR": row("法国", "France", "フランス"),
  "country.RU": row("俄罗斯", "Russia", "ロシア"),
  "country.KR": row("韩国", "South Korea", "韓国"),

  favorites: row("收藏", "Favorites", "お気に入り"),
  favoritesEmpty: row(
    "暂无收藏。播放节目时点击 ☆ 或播放器里的星标即可加入。",
    "No favorites yet. While something is playing, click the star here or on the player to add it.",
    "お気に入りはまだありません。再生中に ☆ かプレーヤーの星を押すと追加できます。",
  ),
  kindTv: row("电视", "TV", "テレビ"),
  kindRadio: row("电台", "Radio", "ラジオ"),

  radioTimeout: row("广播目录请求超时，请重试。", "The radio directory timed out. Try again.", "ラジオ一覧の要求がタイムアウトしました。再試行してください。"),
  radioFail: row(
    "广播目录加载失败，请检查后端或信源连接后重试。",
    "The radio directory failed to load. Check the backend or the source, then try again.",
    "ラジオ一覧を読み込めませんでした。バックエンドかソースの接続を確認して再試行してください。",
  ),
  radioPlaceholder: row("搜索电台名称…", "Search station names…", "ラジオ局名を検索…"),
  searching: row("检索中…", "Searching…", "検索中…"),
  retry: row("重试", "Retry", "再試行"),
  radioEmpty: row("无结果，换个关键词或国家试试。", "No results. Try another keyword or country.", "結果がありません。キーワードか国を変えてみてください。"),

  tvPlaceholder: row("搜索频道名称（全球）…", "Search channel names (worldwide)…", "チャンネル名を検索（全世界）…"),
  tvCountryPlaceholder: row("选择国家/地区…", "Choose a country or region…", "国・地域を選択…"),
  countParen: row("（{{n}}）", " ({{n}})", "（{{n}}）"),
  tvLoading: row("加载中…", "Loading…", "読み込み中…"),
  tvEmpty: row(
    "选择国家或搜索频道以查看可播放的电视直播。",
    "Choose a country or search for a channel to see live TV you can play.",
    "国を選ぶかチャンネルを検索すると、再生できるテレビ中継が表示されます。",
  ),
  restricted: row("可能受限", "May be restricted", "制限されている可能性"),
  search: row("搜索", "Search", "検索"),
  favOff: row("加入收藏", "Add to favorites", "お気に入りに追加"),
  favOn: row("取消收藏", "Remove favorite", "お気に入りを解除"),
};
