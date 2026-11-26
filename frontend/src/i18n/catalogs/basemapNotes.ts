/**
 * 底图说明。中文仍由 basemapCatalog.note 原样暴露（zh-CN 行为不变）。
 * 英 / 日由 localizedBasemapNote 取出，BaseMapSwitcher 在渲染时调用。
 */

import type { Trio } from "../catalog";

const VECTOR: Trio = {
  "zh-CN": "矢量参考底图 · 路网与地名更新由提供方决定",
  en: "Vector reference basemap · the provider decides when roads and names update",
  ja: "ベクター参照ベースマップ · 道路と地名の更新時期は提供元が決めます",
};

export const BASEMAP_NOTES: Record<string, Trio> = {
  "carto-dark": VECTOR,
  "carto-positron": VECTOR,
  "carto-voyager": VECTOR,
  openhistoricalmap: {
    "zh-CN": "按年份查看历史地名、边界和道路 · 覆盖随地区和年代而异",
    en: "Historical names, boundaries and roads by year · coverage varies by place and era",
    ja: "年ごとに歴史的な地名・境界・道路を表示 · カバー範囲は地域と年代で異なります",
  },
  "protomaps-dark": {
    "zh-CN": "单文件 PMTiles 矢量底图（中文标注）· 零密钥零额度，MapTiler/CARTO 不可用时的自托管兜底 · 远程 daily build 或本地文件",
    en: "Single-file PMTiles vector basemap (Chinese labels) · no key and no quota; a self-hosted fallback when MapTiler/CARTO is down · remote daily build or a local file",
    ja: "単一ファイルの PMTiles ベクター（中国語注記）· キーも利用枠も不要。MapTiler/CARTO が使えないときの自己ホスト予備 · リモートの daily build かローカルファイル",
  },
  "protomaps-light": {
    "zh-CN": "同上，浅色主题 · © OpenStreetMap（ODbL 署名）",
    en: "Same as above, light theme · © OpenStreetMap (ODbL attribution)",
    ja: "上に同じ、淡色テーマ · © OpenStreetMap（ODbL の帰属表示）",
  },
  "satellite-global-hd": {
    "zh-CN": "远景：2024 无云合成约 10m；近景：Esri 高清镶嵌 · 清晰度/拍摄日期随地区不同 · EOX 非商用",
    en: "Far: 2024 cloudless composite at about 10 m; near: Esri HD mosaic · sharpness and capture date vary by region · EOX is non-commercial",
    ja: "遠景は 2024 年の無雲合成（約 10 m）、近景は Esri の高解像度モザイク · 鮮明さと撮影日は地域により異なる · EOX は非商用",
  },
  "maptiler-satellite": {
    "zh-CN": "卫星影像与矢量注记 · 多日期镶嵌，不代表实时现场",
    en: "Satellite imagery with vector labels · a multi-date mosaic, not a live view",
    ja: "衛星画像とベクター注記 · 複数日付のモザイクであり、いまの現場そのものではない",
  },
  "maptiler-terrain": {
    "zh-CN": "户外地图与地形晕渲 · 参考底图",
    en: "Outdoor map with hillshade · reference basemap",
    ja: "アウトドア地図と陰影起伏 · 参照ベースマップ",
  },
  "esri-satellite": {
    "zh-CN": "全球卫星/航空影像镶嵌 · 部分区域亚米级，清晰度与日期随地区变化",
    en: "Global satellite and aerial mosaic · sub-meter in places; sharpness and date vary by region",
    ja: "全世界の衛星・航空写真モザイク · 一部はサブメートル。鮮明さと日付は地域により異なる",
  },
  "esri-terrain": {
    "zh-CN": "地形晕渲 · 参考底图",
    en: "Hillshade · reference basemap",
    ja: "陰影起伏 · 参照ベースマップ",
  },
  "eox-s2cloudless": {
    "zh-CN": "2025 年度无云合成 · 约 10m 原始分辨率，非实时 · 非商用",
    en: "2025 annual cloudless composite · about 10 m native, not real-time · non-commercial",
    ja: "2025 年の無雲年次合成 · 原解像度は約 10 m、リアルタイムではない · 非商用",
  },
  "gibs-truecolor": {
    "zh-CN": "近实时真彩（约 T-1 日）· 含云层，最细 z9，只宜宏观判读",
    en: "Near-real-time true color (about T-1 day) · includes clouds, finest at z9, for a broad read only",
    ja: "準リアルタイムのトゥルーカラー（約 T-1 日）· 雲を含む。最細は z9 で、広域の判読向け",
  },
  "esri-wayback": {
    "zh-CN": "历史影像发布批次 · 发布日期不等于拍摄日期",
    en: "Historical imagery release batches · the release date is not the capture date",
    ja: "歴史画像の公開バッチ · 公開日は撮影日ではない",
  },
  "bing-satellite": {
    "zh-CN": "多日期卫星/航空影像镶嵌 · 需 Bing Maps 密钥",
    en: "Multi-date satellite and aerial mosaic · requires a Bing Maps key",
    ja: "複数日付の衛星・航空写真モザイク · Bing Maps キーが必要",
  },
  "tianditu-satellite": {
    "zh-CN": "中国官方影像 · 需天地图密钥 · 中国境内 GCJ-02 加偏（与 WGS-84 底图偏移约 300–500 米），境外通常无偏",
    en: "Official China imagery · requires a Tianditu key · GCJ-02 offset inside China (about 300–500 m versus a WGS-84 basemap); usually none outside China",
    ja: "中国の公式画像 · 天地図キーが必要 · 中国国内は GCJ-02 のずれ（WGS-84 ベースマップに対し約 300–500 m）。国外は通常ずれなし",
  },
  "gsi-pale": {
    "zh-CN": "日本区域 · 国土地理院淡色地図",
    en: "Japan · GSI pale map",
    ja: "日本域 · 国土地理院の淡色地図",
  },
  "gsi-photo": {
    "zh-CN": "日本区域 · 国土地理院无缝航空影像",
    en: "Japan · GSI seamless aerial imagery",
    ja: "日本域 · 国土地理院のシームレス航空写真",
  },
  "osm-standard": {
    "zh-CN": "社区编辑的栅格标准样式 · © OpenStreetMap contributors",
    en: "Community-edited standard raster style · © OpenStreetMap contributors",
    ja: "コミュニティ編集の標準ラスター · © OpenStreetMap contributors",
  },
  "carto-dark-raster": {
    "zh-CN": "暗色路网栅格版 · 可叠加在卫星图上并调透明度 · 缩放不如矢量锐利",
    en: "Dark road raster · overlay on satellite and adjust opacity · less sharp than vectors when zooming",
    ja: "暗色道路のラスター版 · 衛星画像の上に重ねて透明度を調整できる · 拡大時はベクターほど鮮鋭ではない",
  },
  "carto-positron-raster": {
    "zh-CN": "浅色路网栅格版 · 可叠加在卫星图上并调透明度 · 缩放不如矢量锐利",
    en: "Light road raster · overlay on satellite and adjust opacity · less sharp than vectors when zooming",
    ja: "淡色道路のラスター版 · 衛星画像の上に重ねて透明度を調整できる · 拡大時はベクターほど鮮鋭ではない",
  },
  "carto-voyager-raster": {
    "zh-CN": "路网+地名栅格版 · 可叠加在卫星图上并调透明度 · 缩放不如矢量锐利",
    en: "Roads and place-name raster · overlay on satellite and adjust opacity · less sharp than vectors when zooming",
    ja: "道路と地名のラスター版 · 衛星画像の上に重ねて透明度を調整できる · 拡大時はベクターほど鮮鋭ではない",
  },
};

/** 目录里继续用的中文说明。 */
export function zhBasemapNote(id: string): string {
  return BASEMAP_NOTES[id]?.["zh-CN"] ?? "";
}
