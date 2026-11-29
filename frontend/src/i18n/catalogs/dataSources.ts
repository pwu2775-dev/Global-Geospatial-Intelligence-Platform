/**
 * 数据源页的信源名称与覆盖说明。
 * id 稳定，与 DataSourcesPage 的条目一一对应。
 * 语言切换后要更新，所以在组件渲染里用 textOf(language, ...) 取值，不要在模块顶层调用。
 */

import type { Trio } from "../catalog";

export interface SourceCopy {
  name: Trio;
  note: Trio;
}

export const DATA_SOURCES: Record<string, SourceCopy> = {
  "basemap.carto": {
    name: { "zh-CN": "CARTO / ESRI / OSM", en: "CARTO / ESRI / OSM", ja: "CARTO / ESRI / OSM" },
    note: { "zh-CN": "暗色·Positron·卫星影像·地形·标准底图，免密钥", en: "Dark · Positron · satellite imagery · terrain · standard basemap; no API key", ja: "ダーク・Positron・衛星画像・地形・標準ベースマップ。キー不要" },
  },
  "basemap.protomaps": {
    name: { "zh-CN": "Protomaps（PMTiles 矢量底图）", en: "Protomaps (PMTiles vector basemap)", ja: "Protomaps（PMTiles ベクターベースマップ）" },
    note: { "zh-CN": "零密钥零额度的自托管 OSM 矢量瓦片：底图目录可直接切换 **Protomaps Dark / Light**；当 MapTiler 密钥额度耗尽或 CARTO 矢量底图返回 401/403/429 时**自动无感兜底**切换到它。数据 © OpenStreetMap 贡献者", en: "Self-hosted OSM vector tiles with no API key and no quota: the basemap list can switch directly to **Protomaps Dark / Light**; when the MapTiler key quota is exhausted or the CARTO vector basemap returns 401/403/429, it **falls back automatically, with no visible hitch**. Data © OpenStreetMap contributors", ja: "キーも利用枠も不要のセルフホスト OSM ベクタータイル。ベースマップ一覧から **Protomaps Dark / Light** へ直接切り替えられる。MapTiler のキー枠を使い切ったとき、または CARTO のベクターベースマップが 401/403/429 を返したときは、**自動で途切れなくフォールバック**する。データ © OpenStreetMap 貢献者" },
  },
  "basemap.mapterhorn": {
    name: { "zh-CN": "Mapterhorn 地形瓦片", en: "Mapterhorn terrain tiles", ja: "Mapterhorn 地形タイル" },
    note: { "zh-CN": "有高精度覆盖的地区（日本/欧洲/美国部分地区）自动用于分层设色与雨滴流向，© Mapterhorn；免费公共端点，无公开限流/SLA，覆盖外与中国境内退回 AWS。三维 Cesium 地形的源数据全程用它的 z12（全球覆盖、平滑、CDN 约 0.4 s/张）", en: "Where high-resolution coverage exists (parts of Japan, Europe and the United States) it is used automatically for hypsometric tint and raindrop flow paths, © Mapterhorn. Free public endpoint, with no published rate limit or SLA; outside that coverage, and inside China, it falls back to AWS. Source data for the 3D Cesium terrain uses its z12 throughout (global coverage, smooth, CDN about 0.4 s/tile)", ja: "高精度のカバレッジがある地域（日本・欧州・米国の一部）では、段彩と雨滴の流下方向に自動で使う。© Mapterhorn。無料の公開エンドポイントで、公開されたレート制限も SLA もない。カバレッジ外と中国国内は AWS に戻る。3D Cesium 地形のソースデータは全域でその z12 を使う（全球カバー、平滑、CDN 約 0.4 s/枚）" },
  },
  "basemap.awsTerrain": {
    name: { "zh-CN": "AWS Terrain Tiles（Mapzen Terrarium）", en: "AWS Terrain Tiles (Mapzen Terrarium)", ja: "AWS Terrain Tiles（Mapzen Terrarium）" },
    note: { "zh-CN": "全球 DEM，供 2D 地形阴影、分层设色地形与雨滴流向使用，免密钥，海底部分分辨率较粗；三维 Cesium 不用它的 z13 级（东京实测有高达 90 m 的噪声）", en: "Global DEM for 2D hillshade, hypsometric tint and raindrop flow paths; no API key; seafloor resolution is coarser. The 3D Cesium view does not use its z13 level (noise measured in Tokyo reaches 90 m)", ja: "全球 DEM。2D の陰影起伏、段彩地形、雨滴の流下方向に使う。キー不要。海底の分解能は粗い。3D Cesium ではその z13 を使わない（東京での実測ノイズは最大 90 m）" },
  },
  "basemap.osmFlow": {
    name: { "zh-CN": "OpenStreetMap / Overpass + Nominatim（雨滴流向）", en: "OpenStreetMap / Overpass + Nominatim (raindrop flow paths)", ja: "OpenStreetMap / Overpass + Nominatim（雨滴の流下方向）" },
    note: { "zh-CN": "沿流路匹配命名河流/溪/运河与湖/水库/池塘，行政区反查；按就近要素推断，OSM 缺数据处会缺失或误配，Nominatim 限速 1 次/秒", en: "Matches named rivers, streams and canals, and lakes, reservoirs and ponds, along the flow path, and reverse-geocodes the admin area. Inferred from the nearest feature; where OSM has no data the match may be missing or wrong. Nominatim is limited to 1 request/second", ja: "流路に沿って、名称のある川・小川・運河と、湖・貯水池・池を照合し、行政区を逆ジオコーディングする。最寄りの地物から推定するため、OSM にデータがない場所では欠けるか誤って対応する。Nominatim は 1 回/秒まで" },
  },
  "basemap.esriCanvas": {
    name: { "zh-CN": "Esri Canvas 深/浅灰 + World Street Map（三维 Cesium 底图）", en: "Esri Canvas dark/light gray + World Street Map (3D Cesium basemap)", ja: "Esri Canvas 濃灰/薄灰 + World Street Map（3D Cesium ベースマップ）" },
    note: { "zh-CN": "三维地球的深色/浅色/街道底图，免密钥；Canvas 只到 z16；二维用的 CARTO 矢量底图不受影响，但 CARTO 的栅格瓦片现对任何级别都只返回一张 API KEY REQUIRED 占位图，所以三维里改用 Esri 近似（样式与二维不完全一致）", en: "Dark, light and street basemaps for the 3D Earth; no API key; Canvas only goes to z16. The CARTO vector basemap used in 2D is unaffected, but CARTO raster tiles now return only an API KEY REQUIRED placeholder at every zoom, so the 3D view uses an Esri approximation instead (the style does not fully match 2D)", ja: "3D 地球のダーク、ライト、道路ベースマップ。キー不要。Canvas は z16 まで。2D で使う CARTO ベクターベースマップには影響しないが、CARTO のラスタータイルは今どのズームでも API KEY REQUIRED のプレースホルダ 1 枚しか返さない。そのため 3D では Esri で近似する（スタイルは 2D と完全には一致しない）" },
  },
  "basemap.naturalEarthIi": {
    name: { "zh-CN": "Natural Earth II（CesiumJS 自带）", en: "Natural Earth II (bundled with CesiumJS)", ja: "Natural Earth II（CesiumJS 同梱）" },
    note: { "zh-CN": "三维地球两极的垫底影像（含 ±90°，本地文件不走网络），深色底图下去色压暗；与底图有可见接缝", en: "Underlay imagery at the poles of the 3D Earth (includes ±90°; a local file, so it does not use the network). Desaturated and darkened under the dark basemap. A seam with the basemap is visible", ja: "3D 地球の両極に敷く画像（±90° を含む。ローカルファイルなのでネットワークを使わない）。ダークのベースマップでは脱色して暗くする。ベースマップとの継ぎ目が見える" },
  },
  "basemap.egm96": {
    name: { "zh-CN": "EGM96 大地水准面（PROJ 数据 CDN）", en: "EGM96 geoid (PROJ data CDN)", ja: "EGM96 ジオイド（PROJ データ CDN）" },
    note: { "zh-CN": "三维里地形与飞机的海拔换算成椭球高（东京约 +37 m、印度南端约 −98 m），否则 PLATEAU 等建筑悬空；0.5° 压缩网格约 520 KB，随前端发布，精度约分米到米级", en: "In 3D, converts terrain and aircraft altitude to ellipsoidal height (about +37 m at Tokyo, about −98 m at the southern tip of India); otherwise buildings such as PLATEAU float. A 0.5° compressed grid of about 520 KB, shipped with the frontend; accuracy about decimetres to metres", ja: "3D では地形と航空機の標高を楕円体高に換算する（東京で約 +37 m、インド南端で約 −98 m）。これがないと PLATEAU などの建物が浮く。0.5° の圧縮グリッド約 520 KB をフロントエンドに同梱。精度はおよそデシメートルからメートル" },
  },
  "basemap.hyg": {
    name: { "zh-CN": "HYG 恒星星表（三维星空）", en: "HYG star catalog (3D starfield)", ja: "HYG 恒星カタログ（3D 星空）" },
    note: { "zh-CN": "Hipparcos / Yale 亮星 / Gliese 合并星表约 10 万颗（J2000 位置、视星等、色指数），画成锐利的点，银河弥散光由星表密度算出，不用任何星空图片；CC BY-SA 4.0，© astronexus/HYG-Database。银河没有暗尘带，不如照片精细", en: "A merged Hipparcos / Yale Bright Star / Gliese catalog of about 100,000 stars (J2000 position, apparent magnitude, color index), drawn as sharp points. Diffuse Milky Way light is computed from catalog density, with no starfield image. CC BY-SA 4.0, © astronexus/HYG-Database. The Milky Way has no dark dust lane, so it is less detailed than a photograph", ja: "Hipparcos / Yale 輝星 / Gliese を合わせた約 10 万星のカタログ（J2000 の位置、視等級、色指数）を、鋭い点として描く。天の川の拡散光はカタログの密度から計算し、星空の画像は使わない。CC BY-SA 4.0、© astronexus/HYG-Database。天の川に暗いダストレーンはなく、写真ほど精細ではない" },
  },
  "basemap.liveClouds": {
    name: { "zh-CN": "Live Cloud Maps 全球云图（三维远景云层）", en: "Live Cloud Maps global cloud map (3D distant cloud layer)", ja: "Live Cloud Maps 全球雲図（3D の遠景の雲）" },
    note: { "zh-CN": "clouds.matteason.co.uk，基于 EUMETSAT 卫星数据的灰度全球云图，每 3 小时更新、非实时；站点声明可免费用于任何用途；缩小到全球视角才显示、放大渐隐；离线或源站不可用时如实不显示云", en: "clouds.matteason.co.uk, a grayscale global cloud map based on EUMETSAT satellite data, updated every 3 hours and not real-time. The site states it may be used free for any purpose. Shown only when zoomed out to a global view, and it fades as you zoom in. When offline or the origin is unavailable, clouds are honestly not shown", ja: "clouds.matteason.co.uk。EUMETSAT の衛星データに基づくグレースケールの全球雲図で、3 時間ごとに更新され、リアルタイムではない。サイトはいかなる用途でも無料で使えると述べている。全球まで縮小したときだけ表示し、拡大するとフェードする。オフライン、または配信元が使えないときは、雲を表示しない" },
  },
  "basemap.sentinel2": {
    name: { "zh-CN": "Sentinel-2 无云合成（EOX）", en: "Sentinel-2 cloudless mosaic (EOX)", ja: "Sentinel-2 雲なし合成（EOX）" },
    note: { "zh-CN": "约 10m 分辨率，免密钥，非商用", en: "About 10 m resolution, no API key, non-commercial", ja: "約 10 m 分解能。キー不要。非商用" },
  },
  "basemap.gibsTruecolor": {
    name: { "zh-CN": "NASA GIBS 近实时真彩", en: "NASA GIBS near-real-time true color", ja: "NASA GIBS 準リアルタイム・トゥルーカラー" },
    note: { "zh-CN": "含真实云层，逐日更新，免密钥", en: "Includes real cloud cover, updated daily, no API key", ja: "実際の雲を含む。日次更新。キー不要" },
  },
  "basemap.maptiler": {
    name: { "zh-CN": "MapTiler", en: "MapTiler", ja: "MapTiler" },
    note: { "zh-CN": "HD 卫星/地形，需密钥，支持多密钥逗号分隔轮询容错", en: "HD satellite and terrain; an API key is required; several keys separated by commas are polled so one failure is tolerated", ja: "HD の衛星と地形。キーが必要。複数のキーをカンマ区切りで順に試し、1 つが失敗しても続けられる" },
  },
  "basemap.bing": {
    name: { "zh-CN": "Bing Maps 卫星影像（Microsoft）", en: "Bing Maps satellite imagery (Microsoft)", ja: "Bing Maps 衛星画像（Microsoft）" },
    note: { "zh-CN": "需免费密钥，后端代理转换 quadkey 瓦片地址", en: "A free API key is required; the backend proxy converts quadkey tile URLs", ja: "無料のキーが必要。バックエンドのプロキシが quadkey のタイル URL を変換する" },
  },
  "basemap.wayback": {
    name: { "zh-CN": "Esri Wayback", en: "Esri Wayback", ja: "Esri Wayback" },
    note: { "zh-CN": "约 195+ 历史发布批次，可逐格标注真实拍摄日期", en: "About 195+ historical release batches; each cell can be labeled with the real capture date", ja: "約 195 以上の過去のリリース。セルごとに実際の撮影日を付けられる" },
  },
  "basemap.ohm": {
    name: { "zh-CN": "OpenHistoricalMap", en: "OpenHistoricalMap", ja: "OpenHistoricalMap" },
    note: { "zh-CN": "**历史底图 + 历史空间检索**：矢量样式按公元年份过滤要素（1–2025 年，地图下方与侧栏均有时间轴）；检索走其自部署的 Nominatim，返回历史地名与政权并附存续年代。众包数据，覆盖随地区和年代差异很大，数据 © OpenHistoricalMap 贡献者（公有领域为主，见其版权页）", en: "**Historical basemap + historical spatial search**: the vector style filters features by year CE (years 1–2025; there is a timeline both under the map and in the sidebar). Search uses its self-hosted Nominatim and returns historical place names and polities with the years they existed. Crowdsourced data; coverage varies greatly by region and era. Data © OpenHistoricalMap contributors (mostly public domain; see their copyright page)", ja: "**歴史ベースマップ + 歴史空間検索**：ベクタースタイルが西暦年で地物を絞り込む（1–2025 年。地図の下とサイドバーの両方にタイムラインがある）。検索は自前で置いた Nominatim を使い、歴史上の地名と政権を、存続した年代付きで返す。クラウドソースのデータで、カバレッジは地域と年代で大きく異なる。データ © OpenHistoricalMap 貢献者（主にパブリックドメイン。著作権のページを参照）" },
  },
  "basemap.tianditu": {
    name: { "zh-CN": "天地图（国家基础地理信息中心）", en: "Tianditu (National Geomatics Center of China)", ja: "天地図（国家基礎地理情報センター）" },
    note: { "zh-CN": "官方现行边界注记（非中立参考）+ 卫星影像底图；均需服务端配置密钥，经后端代理、密钥不下发浏览器；**卫星影像中国境内为 GCJ-02 加偏（与 WGS-84 底图偏移约 300–500 米），境外通常无偏**", en: "Official current boundary labels (not a neutral reference) plus a satellite-imagery basemap. Both need a key configured on the server and are proxied by the backend; the key is not sent to the browser. **Satellite imagery inside China is offset in GCJ-02 (about 300–500 m from the WGS-84 basemap); outside China it is usually not offset**", ja: "公式の現行境界の注記（中立な参照ではない）と、衛星画像のベースマップ。どちらもサーバー側のキー設定が必要で、バックエンドがプロキシし、キーはブラウザへ渡さない。**衛星画像は中国国内が GCJ-02 のずれ（WGS-84 ベースマップとの差は約 300–500 m）で、国外は通常ずれない**" },
  },
  "basemap.sentinel2Cloudless": {
    name: { "zh-CN": "Sentinel-2 cloudless（EOX）", en: "Sentinel-2 cloudless (EOX)", ja: "Sentinel-2 cloudless（EOX）" },
    note: { "zh-CN": "Cesium 三维卫星底图的远中景：10 m 全球无云镶嵌（含 Copernicus Sentinel 数据）；需按 EOX 要求署名，其免费层使用条款（疑为非商用）未能在线核实，商用前须自行确认", en: "Mid and far views of the Cesium 3D satellite basemap: a 10 m global cloudless mosaic (contains Copernicus Sentinel data). Attribution is required as EOX asks. The free-tier terms (apparently non-commercial) could not be verified online; confirm them yourself before commercial use", ja: "Cesium の 3D 衛星ベースマップの中景と遠景：10 m の全球雲なしモザイク（Copernicus Sentinel のデータを含む）。EOX の求めどおりクレジットが必要。無料層の利用条件（非商用とみられる）はオンラインでは確認できなかった。商用の前に自身で確認すること" },
  },
  "basemap.marineRegions": {
    name: { "zh-CN": "Marine Regions（VLIZ 弗拉芒海洋研究所）", en: "Marine Regions (VLIZ, Flanders Marine Institute)", ja: "Marine Regions（VLIZ、フランダース海洋研究所）" },
    note: { "zh-CN": "海上边界（EEZ 专属经济区边界线：基线/12海里/200海里/中间线/条约线/未划定），WMS 瓦片，CC BY 4.0，无需密钥；数据集参考，非法律认定", en: "Maritime boundaries (EEZ lines: baseline / 12 nautical miles / 200 nautical miles / median line / treaty line / undelimited), WMS tiles, CC BY 4.0, no API key. A dataset for reference, not a legal determination", ja: "海上境界（EEZ 排他的経済水域の境界線：基線 / 12 海里 / 200 海里 / 中間線 / 条約線 / 未画定）。WMS タイル、CC BY 4.0、キー不要。データセットとしての参照であり、法的な認定ではない" },
  },
  "aviation.opensky": {
    name: { "zh-CN": "OpenSky Network", en: "OpenSky Network", ja: "OpenSky Network" },
    note: { "zh-CN": "实时 ADS-B 位置与全球通行量汇总（覆盖不均，非全球真实航班总数）；机场到/离港列表需免费 OAuth2 注册", en: "Real-time ADS-B positions and a global traffic summary (coverage is uneven; this is not the true worldwide flight total). Airport arrival and departure lists need a free OAuth2 registration", ja: "リアルタイムの ADS-B 位置と、全球の通行量の集計（カバレッジは均一ではなく、全球の実際の便数の合計ではない）。空港の到着・出発リストには無料の OAuth2 登録が必要" },
  },
  "aviation.awc": {
    name: { "zh-CN": "Aviation Weather Center（NOAA/NWS AWC）", en: "Aviation Weather Center (NOAA/NWS AWC)", ja: "Aviation Weather Center（NOAA/NWS AWC）" },
    note: { "zh-CN": "免密钥的实测航空气象：全球约 5,200 个 METAR 报站的实测飞行类别（VFR/MVFR/IFR/LIFR）与在效 SIGMET 危险区多边形（火山灰/雷暴/颠簸/积冰/热带气旋）。METAR 约每小时更新一次，页面显示的是各站观测时刻而非请求时刻；SIGMET 由各 FIR 气象当局签发，AWC 只是聚合方。上游未给出飞行类别的站不绘制，也不按能见度/云底自行推算；覆盖不到的位置如实留空", en: "Observed aviation weather with no API key: observed flight category (VFR/MVFR/IFR/LIFR) at about 5,200 METAR stations worldwide, and polygons for SIGMET hazard areas in effect (volcanic ash / thunderstorm / turbulence / icing / tropical cyclone). METAR is updated about once an hour; the page shows each station's observation time, not the time of the request. SIGMETs are issued by the meteorological authority of each FIR; AWC is only the aggregator. Stations for which the upstream gives no flight category are not drawn, and the category is not inferred from visibility or cloud base. Locations outside coverage are left blank", ja: "キー不要の実測航空気象。全球約 5,200 の METAR 報局における実測の飛行カテゴリ（VFR/MVFR/IFR/LIFR）と、有効な SIGMET 危険区域のポリゴン（火山灰 / 雷雨 / 乱気流 / 着氷 / 熱帯低気圧）。METAR は約 1 時間に 1 回更新され、ページに出るのは各局の観測時刻であり、リクエストした時刻ではない。SIGMET は各 FIR の気象当局が発表し、AWC は集約する側にすぎない。上流が飛行カテゴリを出さない局は描かず、視程や雲底から自ら推算もしない。カバーできない位置はそのまま空ける" },
  },
  "aviation.wikidata": {
    name: { "zh-CN": "Wikidata（航空事故 / 海难记录）", en: "Wikidata (aviation accidents / maritime disasters)", ja: "Wikidata（航空事故 / 海難の記録）" },
    note: { "zh-CN": "CC0，知名事故的坐标/日期/遇难人数；非官方事故数据库，不代表全部事故（ASN、IOM 等对程序化访问返回 403，不可用）", en: "CC0. Coordinates, date and fatalities for well-known accidents. Not an official accident database, and not every accident (ASN, IOM and similar return 403 to programmatic access and cannot be used)", ja: "CC0。知られた事故の座標、日付、死者数。公式の事故データベースではなく、すべての事故を表すものではない（ASN や IOM などはプログラムからのアクセスに 403 を返し、使えない）" },
  },
  "aviation.adsbdb": {
    name: { "zh-CN": "adsbdb", en: "adsbdb", ja: "adsbdb" },
    note: { "zh-CN": "机型全称/照片/注册运营方增强信息", en: "Added detail: full aircraft-type name, photo, and registered operator", ja: "機種の正式名称、写真、登録運航者を補う情報" },
  },
  "aviation.eurocontrol": {
    name: { "zh-CN": "EUROCONTROL（欧洲航空安全组织）AIU", en: "EUROCONTROL (European Organisation for the Safety of Air Navigation) AIU", ja: "EUROCONTROL（欧州航空安全機関）AIU" },
    note: { "zh-CN": "公开 CSV，免密钥：欧洲约 377 座机场的**每日**航班量（起飞/到达/合计），2016 年起逐年发布。IFR 口径只有部分机场提供（2026 年 95/377 座），且 IFR 与总量**不是同一计量口径、不构成子集关系**（实测有 13.9% 的行 IFR 反而大于总量），因此界面不把它当占比展示。按 EUROCONTROL 发布周期更新，非实时", en: "Public CSV, no API key: **daily** flight counts (departures / arrivals / total) for about 377 airports in Europe, published year by year since 2016. The IFR basis is available for only some airports (95 of 377 in 2026), and IFR and the total **are not the same unit of measure and do not form a subset** (in the measured data, 13.9% of rows have IFR greater than the total), so the UI does not present it as a share. Updated on EUROCONTROL's release cycle, not in real time", ja: "公開 CSV、キー不要。欧州の約 377 空港の**日次**便数（出発 / 到着 / 合計）で、2016 年から年ごとに公開されている。IFR の集計基準があるのは一部の空港だけ（2026 年は 377 のうち 95）。しかも IFR と合計は**同じ計量基準ではなく、部分集合の関係にない**（実測では 13.9% の行で IFR の方が合計より大きい）。そのため画面では割合として出さない。EUROCONTROL の公開周期で更新され、リアルタイムではない" },
  },
  "aviation.liveatc": {
    name: { "zh-CN": "LiveATC", en: "LiveATC", ja: "LiveATC" },
    note: { "zh-CN": "机场管制塔实时音频频道，覆盖以美国及主要机场为主", en: "Live audio channels from airport control towers; coverage is mainly the United States and major airports", ja: "空港管制塔のリアルタイム音声チャンネル。カバレッジは主に米国と主要な空港" },
  },
  "aviation.eurostat": {
    name: { "zh-CN": "Eurostat 航空统计", en: "Eurostat aviation statistics", ja: "Eurostat 航空統計" },
    note: { "zh-CN": "免密钥：欧盟国家机场旅客量与货运量官方 JSON-stat 统计，国家口径（机场对/月度口径另有其他数据集）。**官方统计、非实时**；界面按国家筛选，缺少年份标「—」", en: "No API key: official JSON-stat statistics of passenger and freight volumes at airports in EU countries, on a country basis (airport-pair and monthly bases are other datasets). **Official statistics, not real-time**. The UI filters by country, and a missing year is shown as \"—\"", ja: "キー不要。EU 諸国の空港における旅客量と貨物量の公式 JSON-stat 統計で、国単位（空港ペアや月次は別のデータセット）。**公式統計であり、リアルタイムではない**。画面は国で絞り、欠けている年は「—」とする" },
  },
  "aviation.vatsim": {
    name: { "zh-CN": "VATSIM", en: "VATSIM", ja: "VATSIM" },
    note: { "zh-CN": "在线虚拟管制席位、呼号/频率/ATIS 文本", en: "Online virtual controller positions, and callsign, frequency and ATIS text", ja: "オンラインの仮想管制席と、コールサイン、周波数、ATIS のテキスト" },
  },
  "aviation.faaCifp": {
    name: { "zh-CN": "FAA CIFP（美国航路航点）", en: "FAA CIFP (United States airway waypoints)", ja: "FAA CIFP（米国の航空路ウェイポイント）" },
    note: { "zh-CN": "美国公有领域：约 3.2 万个航路航点，从 CIFP（ARINC 424）解析生成 GeoJSON 航点图层；**仅覆盖美国**，随 AIRAC 周期更新，需先在「本地数据」下载", en: "United States public domain: about 32,000 airway waypoints, parsed from CIFP (ARINC 424) into a GeoJSON waypoint layer. **United States only**. Updated with the AIRAC cycle. Download it first under Local data", ja: "米国のパブリックドメイン。約 3.2 万の航空路ウェイポイントを CIFP（ARINC 424）から読み、GeoJSON のウェイポイントレイヤーにする。**米国だけをカバーする**。AIRAC 周期で更新される。先に「ローカルデータ」でダウンロードする" },
  },
  "aviation.ourairports": {
    name: { "zh-CN": "OurAirports", en: "OurAirports", ja: "OurAirports" },
    note: { "zh-CN": "全球约 1.1 万个地面导航台/信标（VOR/DME/NDB/TACAN），免密钥；按类型用 FAA 标准符号绘制（VOR 六边形/DME 方框/TACAN 齿轮/NDB 圆点），点击看频率/DME 波道/磁差/功率", en: "About 11,000 ground navaids and beacons worldwide (VOR/DME/NDB/TACAN), no API key. Drawn with the FAA standard symbol for each type (VOR hexagon / DME square / TACAN gear / NDB dot). Click for frequency, DME channel, magnetic variation and power", ja: "全球約 1.1 万の地上航法施設とビーコン（VOR/DME/NDB/TACAN）。キー不要。種別ごとに FAA の標準記号で描く（VOR は六角形、DME は四角、TACAN は歯車、NDB は点）。クリックすると周波数、DME チャネル、磁気偏角、出力が見られる" },
  },
  "maritime.aisstream": {
    name: { "zh-CN": "AISStream", en: "AISStream", ja: "AISStream" },
    note: { "zh-CN": "实时 AIS 船舶位置，需密钥", en: "Real-time AIS vessel positions; an API key is required", ja: "リアルタイムの AIS 船舶位置。キーが必要" },
  },
  "maritime.digitrafficAis": {
    name: { "zh-CN": "Digitraffic 芬兰 AIS", en: "Digitraffic Finland AIS", ja: "Digitraffic フィンランド AIS" },
    note: { "zh-CN": "芬兰经济区实时船位**实测**（约 850 艘，含航速/航向/航行状态），免密钥；**仅芬兰经济区、不是全球**，约每分钟更新", en: "**Observed** real-time vessel positions in Finland's economic zone (about 850 vessels, including speed, course and navigational status), no API key. **Finland's economic zone only, not global**. Updated about once a minute", ja: "フィンランド経済水域におけるリアルタイム船位の**実測**（約 850 隻。速力、針路、航行状態を含む）。キー不要。**フィンランドの経済水域だけで、全球ではない**。約 1 分ごとに更新" },
  },
  "maritime.portwatch": {
    name: { "zh-CN": "PortWatch（IMF）", en: "PortWatch (IMF)", ja: "PortWatch（IMF）" },
    note: { "zh-CN": "全球港口在港船舶、28 个海运要冲日过船量（滞后约 7 天）与中断事件，卫星 AIS 日级估算", en: "Vessels in port worldwide, daily vessel transits at 28 maritime chokepoints (lag of about 7 days) and disruption events. Daily estimates from satellite AIS", ja: "世界の港湾の入港船舶、28 の海上チョークポイントの 1 日の通航隻数（約 7 日遅れ）、および途絶の事象。衛星 AIS による日次の推定" },
  },
  "maritime.locode": {
    name: { "zh-CN": "UNECE UN/LOCODE", en: "UNECE UN/LOCODE", ja: "UNECE UN/LOCODE" },
    note: { "zh-CN": "联合国欧洲经济委员会的全球贸易运输地点代码表，免密钥：约 11.6 万条，含港口/机场/公路铁路场站/内陆枢纽/边境口岸/邮局/管道（8 位功能码）、坐标与 IATA 码，用于代码关联与检索。**约 8 成条目带坐标，机场类仅约三分之一带坐标**，无坐标的条目不能落图", en: "The global code list of trade and transport locations from the United Nations Economic Commission for Europe, no API key: about 116,000 entries, including ports, airports, road and rail terminals, inland hubs, border crossings, post offices and pipelines (an 8-character function code), plus coordinates and IATA codes, used to link and search codes. **About 80% of entries have coordinates; only about one third of airport entries do**. Entries without coordinates cannot be placed on the map", ja: "国連欧州経済委員会による、貿易・輸送地点の全球コード表。キー不要。約 11.6 万件で、港湾、空港、道路・鉄道ターミナル、内陸ハブ、国境拠点、郵便局、パイプライン（8 桁の機能コード）、座標と IATA コードを含み、コードの結び付けと検索に使う。**約 8 割の項目に座標があり、空港の類は約 3 分の 1 だけが座標を持つ**。座標のない項目は地図に置けない" },
  },
  "maritime.eurostat": {
    name: { "zh-CN": "Eurostat 海运统计", en: "Eurostat maritime statistics", ja: "Eurostat 海運統計" },
    note: { "zh-CN": "免密钥：欧盟港口货物吞吐（千吨）官方 JSON-stat 统计，国家/港口口径。**官方统计、非实时，季度数据滞后约 10 个月、年度约 16 个月**", en: "No API key: official JSON-stat statistics of cargo throughput at EU ports (thousand tonnes), on a country or port basis. **Official statistics, not real-time; quarterly data lag about 10 months and annual data about 16 months**", ja: "キー不要。EU 港湾の貨物取扱量（千トン）の公式 JSON-stat 統計で、国または港湾単位。**公式統計でありリアルタイムではない。四半期データは約 10 か月遅れ、年次は約 16 か月遅れ**" },
  },
  "maritime.unctad": {
    name: { "zh-CN": "UNCTAD LSCI / PLSCI", en: "UNCTAD LSCI / PLSCI", ja: "UNCTAD LSCI / PLSCI" },
    note: { "zh-CN": "免密钥：班轮/港口连通性指数，季度，**基准 2023 Q1 = 100**——衡量接入全球班轮网络的强度，不是货量或实时船位。国家用 UN M49 数字码、港口用 UNCTAD 港码", en: "No API key: liner and port connectivity indices, quarterly, **baseline 2023 Q1 = 100**. They measure how strongly a place is tied into the global liner network, not cargo volume or real-time vessel positions. Countries use UN M49 numeric codes; ports use UNCTAD port codes", ja: "キー不要。定期船と港湾の連結性指数。四半期で、**基準は 2023 Q1 = 100**。全球の定期船ネットワークへのつながり方の強さを測るもので、貨物量やリアルタイムの船位ではない。国は UN M49 の数字コード、港湾は UNCTAD の港コード" },
  },
  "road.ovapi": {
    name: { "zh-CN": "OVapi（GTFS-RT）", en: "OVapi (GTFS-RT)", ja: "OVapi（GTFS-RT）" },
    note: { "zh-CN": "荷兰全国列车/地铁/有轨电车/公交实时位置", en: "Real-time positions of trains, metro, trams and buses across the Netherlands", ja: "オランダ全国の列車、地下鉄、路面電車、バスのリアルタイム位置" },
  },
  "road.digitraffic": {
    name: { "zh-CN": "Digitraffic / Fintraffic", en: "Digitraffic / Fintraffic", ja: "Digitraffic / Fintraffic" },
    note: { "zh-CN": "芬兰铁路实时列车位置 + 公路 TMS 交通传感器", en: "Real-time train positions on Finnish railways, plus road TMS traffic sensors", ja: "フィンランド鉄道のリアルタイム列車位置と、道路の TMS 交通センサー" },
  },
  "road.citybikes": {
    name: { "zh-CN": "CityBikes", en: "CityBikes", ja: "CityBikes" },
    note: { "zh-CN": "全球共享单车网络与站点实时可用车位", en: "Bike-share networks worldwide, and real-time open docks at stations", ja: "世界のシェアサイクル網と、ステーションのリアルタイムの空き台数" },
  },
  "road.tomtom": {
    name: { "zh-CN": "TomTom", en: "TomTom", ja: "TomTom" },
    note: { "zh-CN": "道路拥堵矢量瓦片 + 事故/施工检索，需密钥", en: "Road-congestion vector tiles, plus incident and roadwork search; an API key is required", ja: "道路渋滞のベクタータイルと、事故・工事の検索。キーが必要" },
  },
  "road.transitland": {
    name: { "zh-CN": "Transitland", en: "Transitland", ja: "Transitland" },
    note: { "zh-CN": "全球公交/地铁 GTFS 聚合检索，需密钥，覆盖取决于当地是否公开发布", en: "Aggregated search of bus and metro GTFS worldwide; an API key is required. Coverage depends on whether the local operator publishes the data", ja: "世界のバス・地下鉄 GTFS を集約して検索する。キーが必要。カバレッジは、現地が公開しているかどうかによる" },
  },
  "road.osrm": {
    name: { "zh-CN": "OSRM（project-osrm.org）", en: "OSRM (project-osrm.org)", ja: "OSRM（project-osrm.org）" },
    note: { "zh-CN": "人员疏散推演与路线规划的道路网络路由，公共演示服务器", en: "Road-network routing for evacuation simulation and route planning; the public demo server", ja: "避難シミュレーションと経路計画のための道路網ルーティング。公開デモサーバー" },
  },
  "road.osm3d": {
    name: { "zh-CN": "OpenStreetMap / Overpass（立体路网）", en: "OpenStreetMap / Overpass (grade-separated road network)", ja: "OpenStreetMap / Overpass（立体道路網）" },
    note: { "zh-CN": "主干道到三级路的桥梁/隧道层级、车道数、单行、人行横道；缺标签处车道数按等级估算，车道线为示意，主站高峰期常 504，已内置三镜像容错", en: "Bridge and tunnel levels, lane counts, one-way restrictions and pedestrian crossings, from primary roads down to tertiary. Where the tag is missing, lane count is estimated from the road class; lane lines are schematic. The main instance often returns 504 at peak times; three mirrors are built in for failover", ja: "幹線道路から三次道路までの、橋とトンネルの階層、車線数、一方通行、横断歩道。タグがない箇所の車線数は道路の等級から推定し、車線は模式である。本家は混雑時にしばしば 504 を返す。3 つのミラーを内蔵して切り替える" },
  },
  "weather.openMeteo": {
    name: { "zh-CN": "Open-Meteo", en: "Open-Meteo", ja: "Open-Meteo" },
    note: { "zh-CN": "当前/预报/历史归档/海洋网格/空气质量/GloFAS 洪水/探空等压面，免密钥；逐小时云量与沙尘另供天文观测工作台做观星天气修正（暗窗夜间均云量、透明度参考）", en: "Current conditions, forecast, historical archive, ocean grids, air quality, GloFAS flood and sounding pressure levels; no API key. Hourly cloud cover and dust are also passed to the astronomy observing workbench to adjust stargazing weather (mean cloud over the night of the dark window, and a transparency reference)", ja: "現況、予報、過去アーカイブ、海洋グリッド、大気質、GloFAS の洪水、高層観測の等圧面。キー不要。1 時間ごとの雲量とダストは、天文観測ワークベンチの観星天気の補正にも渡す（暗窓の夜の平均雲量と、透明度の参考）" },
  },
  "weather.metNorway": {
    name: { "zh-CN": "MET Norway / Yr", en: "MET Norway / Yr", ja: "MET Norway / Yr" },
    note: { "zh-CN": "**Locationforecast 2.0**：全球约 9 天逐小时数值预报，CC BY 4.0 / NLOD **免密钥、可用于商用**；多源实况校验与「一个密钥都没配」时的自动兜底源。读数来自数值模式的当前时刻值、**非站点实测**，北欧精度最佳；按上游条款带识别 User-Agent、坐标截断到 4 位小数，并遵守 `Expires` 不提前重取。另用 **Sunrise 3.0** 为分析面板提供官方日月事件：月出月落与方位角、月亮中天高度、JPL 星历月相角、太阳中天/子夜——本地近似历算无法提供，免密钥", en: "**Locationforecast 2.0**: a global hourly numerical forecast for about 9 days, CC BY 4.0 / NLOD, **no API key, and commercial use is allowed**. Used to cross-check observations from several sources, and as the automatic fallback when no API key is configured at all. Readings are the model's value at the current time, **not a station observation**; accuracy is best in the Nordic region. As the upstream terms require, requests send an identifying User-Agent, coordinates are truncated to 4 decimal places, and `Expires` is honored so data is not fetched again early. **Sunrise 3.0** also supplies official sun and moon events for the analysis panel: moonrise and moonset with azimuth, the Moon's altitude at transit, the JPL-ephemeris lunar phase angle, and solar transit and midnight — which a local approximate calendar cannot provide. No API key", ja: "**Locationforecast 2.0**：全球約 9 日の 1 時間ごとの数値予報。CC BY 4.0 / NLOD で、**キーは不要、商用もできる**。複数ソースの実況照合と、キーを一つも設定していないときの自動フォールバックに使う。値は数値モデルの現在時刻の出力であり、**観測所の実測ではない**。精度は北欧で最も良い。上流の条件に従い、識別用の User-Agent を付け、座標は小数第 4 位で切り捨て、`Expires` を守って早めに取り直さない。さらに **Sunrise 3.0** が、分析パネルへ公式の太陽と月の事象を出す。月の出と入りと方位角、月の南中高度、JPL 天体暦の月相角、太陽の南中と正子。手元の近似暦では出せない。キー不要" },
  },
  "weather.openWeather": {
    name: { "zh-CN": "OpenWeatherMap", en: "OpenWeatherMap", ja: "OpenWeatherMap" },
    note: { "zh-CN": "**气象覆盖瓦片**：云量/降水/温度/气压；同一把密钥另供后端 One Call 3.0 做多源实况校验与故障时兜底，并取 **alerts 官方气象预警**（Open-Meteo 不提供预警数据；需在账户里单独订阅 One Call，每天 1000 次免费）", en: "**Weather overlay tiles**: cloud, precipitation, temperature and pressure. The same key also feeds backend One Call 3.0, to cross-check observations from several sources and to fall back when something fails, and to fetch **alerts, the official weather warnings** (Open-Meteo does not provide warning data; One Call must be subscribed separately on the account, with 1,000 free calls per day)", ja: "**気象オーバーレイタイル**：雲量、降水、気温、気圧。同じキーはバックエンドの One Call 3.0 にも使い、複数ソースの実況照合と障害時のフォールバック、および **alerts、公式の気象警報**の取得に充てる（Open-Meteo は警報データを出さない。アカウントで One Call を別に購読する必要があり、1 日 1,000 回まで無料）" },
  },
  "weather.qweather": {
    name: { "zh-CN": "和风天气 QWeather", en: "QWeather", ja: "QWeather" },
    note: { "zh-CN": "多源实况校验与故障时兜底：**实时天气 v7**（温度/体感/湿度/风/气压/降水），国内直连、中国大陆数据质量好；需控制台的**专属 API Host** + API Key 或 EdDSA 签名 JWT，公共 devapi.qweather.com 仅兼容回退。另接 **实时天气预警 v1** 提供全球官方气象预警（旧版 v7 预警已于 2026-10-01 停服，新接口建议用 JWT）。各家观测时刻与模式口径不同，偏差属正常，界面只做对照不判定真值", en: "Cross-checks observations from several sources, and falls back when something fails: **real-time weather v7** (temperature, feels-like, humidity, wind, pressure, precipitation), connected directly inside China, with good data quality for mainland China. It needs the console's **dedicated API Host** plus an API key or an EdDSA-signed JWT; the public devapi.qweather.com is only a compatibility fallback. **Real-time weather warnings v1** also provides official weather warnings worldwide (the old v7 warnings were shut down on 2026-10-01; the new API recommends JWT). Observation times and model bases differ between providers, so disagreement is normal; the UI only sets them side by side and does not decide which value is true", ja: "複数ソースの実況照合と、障害時のフォールバック。**リアルタイム天気 v7**（気温、体感、湿度、風、気圧、降水）。国内へ直接つなぎ、中国本土のデータ品質が良い。コンソールの**専用 API Host**に加え、API キーまたは EdDSA 署名の JWT が必要。公開の devapi.qweather.com は互換のためのフォールバックに限る。さらに **リアルタイム天気警報 v1** が、世界の公式気象警報を出す（旧 v7 の警報は 2026-10-01 に停止。新しい API は JWT を勧める）。各社で観測時刻とモデルの基準が違うので、差が出るのは普通である。画面は並べて見るだけで、どれが真値かは決めない" },
  },
  "weather.coops": {
    name: { "zh-CN": "NOAA CO-OPS", en: "NOAA CO-OPS", ja: "NOAA CO-OPS" },
    note: { "zh-CN": "美国验潮站实时潮位与高低潮预测", en: "Real-time tide level and high and low tide predictions at U.S. tide gauges", ja: "米国の検潮所における、リアルタイムの潮位と、満潮・干潮の予測" },
  },
  "weather.ndbc": {
    name: { "zh-CN": "NOAA NDBC", en: "NOAA NDBC", ja: "NOAA NDBC" },
    note: { "zh-CN": "全球浮标/固定站/DART 海啸浮标实时站表与**现场实测**观测（风向/风速/波高/气压/海温等，约 10 分钟更新），免密钥；缺失字段标「—」，不补 0", en: "A real-time station list for buoys, fixed stations and DART tsunami buoys worldwide, and **in-situ observations** (wind direction, wind speed, wave height, pressure, sea temperature and similar, updated about every 10 minutes); no API key. Missing fields are marked \"—\" and are not filled with 0", ja: "世界のブイ、固定局、DART 津波ブイのリアルタイム局一覧と、**現場の実測**（風向、風速、波高、気圧、海温など。約 10 分ごとに更新）。キー不要。欠ける項目は「—」とし、0 では埋めない" },
  },
  "weather.argo": {
    name: { "zh-CN": "Argo 海洋剖面浮标", en: "Argo ocean profiling floats", ja: "Argo 海洋プロファイリングフロート" },
    note: { "zh-CN": "全球约 4000 个自动浮标的**水下温度/盐度剖面**（经 EMODnet Physics ERDDAP 分发），免密钥。**浮标只在上浮阶段约每 10 天回传一次，有延迟；坐标非实时船位**", en: "**Subsurface temperature and salinity profiles** from about 4,000 automatic floats worldwide (distributed through EMODnet Physics ERDDAP); no API key. **A float reports only about once every 10 days, while it is ascending, and there is a delay; the coordinates are not a real-time vessel position**", ja: "世界の約 4,000 の自動フロートによる**水面下の水温・塩分のプロファイル**（EMODnet Physics の ERDDAP 経由で配信）。キー不要。**フロートは浮上しているあいだに約 10 日に 1 回しか送り返さず、遅れがある。座標はリアルタイムの船位ではない**" },
  },
  "weather.gbif": {
    name: { "zh-CN": "GBIF 生物多样性", en: "GBIF biodiversity", ja: "GBIF 生物多様性" },
    note: { "zh-CN": "全球物种**观测记录**与**分类系统**聚合库（CC BY/CC0），免密钥：按学名/分类/国家/位置检索出现记录，另提供分类联想、分类详情与下级分类逐级下钻（侧栏「生物」面板；学名联想零命中时回退全文检索，可按俗名匹配）。深挖：**IUCN 红色名录等级**（经 GBIF 中转官方红名录，多数类群未评估——缺失如实显示「未收录」）、**物种图片**（版权/许可随条目展示，未标注许可如实提示）、**出现记录分面统计**（国家/年份/月份，反映采样强度）、**观测密度瓦片图层**（api.gbif.org/v2/map，记录密度≠物种丰度）与地图**右键附近物种查询**。**是聚合库，覆盖有强地理与机构偏差，不代表某物种完整分布，也不能当「某地没有该物种」的证据；分类来自 GBIF backbone，非官方权威名录，俗名为多方来源**", en: "An aggregated store of global species **occurrence records** and the **taxonomy** (CC BY/CC0); no API key. Search occurrence records by scientific name, taxon, country or location, and also get taxon suggestions, taxon detail and a step-by-step drill-down into child taxa (the Biology panel in the sidebar; if scientific-name suggestions return nothing, it falls back to full-text search, which can match a common name). Further in: **IUCN Red List category** (the official Red List relayed through GBIF; most taxa are not assessed — a gap is shown honestly as \"not listed\"), **species images** (copyright and license are shown with the record; if no license is stated, that is said plainly), **occurrence facet counts** (country, year and month, which reflect sampling effort), an **observation-density tile layer** (api.gbif.org/v2/map; record density is not species abundance) and a **right-click query for species nearby** on the map. **It is an aggregate. Coverage has a strong geographic and institutional bias. It does not represent a species' complete distribution, and it is not evidence that a place lacks that species. Taxonomy comes from the GBIF backbone, not an official authority list, and common names come from several sources**", ja: "世界の種の**出現記録**と**分類体系**を集めた庫（CC BY/CC0）。キー不要。学名、分類、国、位置で出現記録を検索でき、分類の候補、分類の詳細、下位分類への段階的な掘り下げもある（サイドバーの「生物」パネル。学名の候補が 0 件のときは全文検索に戻り、俗名でも一致し得る）。さらに、**IUCN レッドリストの等級**（公式レッドリストを GBIF 経由で得る。大半の分類群は未評価で、欠けるときは「未収録」とそのまま出す）、**種の画像**（著作権とライセンスは項目ごとに出す。ライセンスの記載がなければその旨を示す）、**出現記録のファセット集計**（国、年、月。サンプリングの強さを反映する）、**観測密度のタイルレイヤー**（api.gbif.org/v2/map。記録の密度は種の豊富さではない）、地図の**右クリックによる付近の種の検索**。**集約した庫である。カバレッジには地理と機関による強い偏りがある。ある種の完全な分布を表さず、「その場所にその種はいない」証拠にもならない。分類は GBIF backbone に由来し、公式の権威ある名簿ではなく、俗名は複数の出所から来ている**" },
  },
  "weather.obis": {
    name: { "zh-CN": "OBIS 海洋出现记录", en: "OBIS marine occurrence records", ja: "OBIS 海洋出現記録" },
    note: { "zh-CN": "海洋生物多样性数据交换门户的**海洋物种出现记录**聚合库（WoRMS 学名后端），免密钥：按 WoRMS 学名或 AphiaID 检索（生物面板·海洋 OBIS 子页）。**海洋采样偏差极强：考察航线/近岸/贡献大国水域记录多，内陆与深海近空白；记录多≠物种多**，不代表某海洋物种的完整分布。每条带 AphiaID，可现场验证 WoRMS 学名状态", en: "An aggregated store of **marine species occurrence records** from the ocean-biodiversity data-exchange portal (scientific names from WoRMS); no API key. Search by WoRMS scientific name or AphiaID (Biology panel, marine OBIS subpage). **Marine sampling bias is extreme: records are numerous along survey tracks, near shore and in the waters of the countries that contribute most, while inland waters and the deep sea are nearly empty. More records does not mean more species.** It does not represent the complete distribution of a marine species. Each record carries an AphiaID, so the WoRMS name status can be checked on the spot", ja: "海洋生物多様性のデータ交換ポータルによる、**海洋の種の出現記録**の集約（学名の背後は WoRMS）。キー不要。WoRMS の学名または AphiaID で検索する（生物パネルの海洋 OBIS サブページ）。**海洋のサンプリングの偏りは極めて強い。調査の航路、沿岸、貢献の大きい国の水域に記録が多く、内陸と深海はほとんど空白である。記録が多いことは種が多いことではない**。ある海洋種の完全な分布を表さない。各件に AphiaID があり、その場で WoRMS の学名の状態を確かめられる" },
  },
  "weather.inaturalist": {
    name: { "zh-CN": "iNaturalist 公民科学观测", en: "iNaturalist citizen-science observations", ja: "iNaturalist 市民科学の観測" },
    note: { "zh-CN": "社区复核的**物种观测**库（免密钥，生物面板·公民科学子页）。**quality_grade（研究级/待鉴定/非研究级）是 iNat 社区共识分级，不是官方权威鉴定**，逐条随记录展示；受威胁物种返回**官方模糊化后的公开版坐标**（带提示）；许可来自贡献者自选，未选即「保留所有权利」如实显示；覆盖有人类活动偏差", en: "A community-reviewed store of **species observations** (no API key; Biology panel, citizen-science subpage). **quality_grade (research grade / needs identification / not research grade) is a consensus grade of the iNat community, not an official authoritative identification**, and it is shown with each record. Threatened species return the **public coordinates after the official obscuring** (with a notice). The license is whatever the contributor chose; if none was chosen, \"all rights reserved\" is shown as-is. Coverage is biased toward where people are active", ja: "コミュニティが確認した**種の観測**の庫（キー不要。生物パネルの市民科学サブページ）。**quality_grade（研究グレード / 同定待ち / 研究グレード以外）は iNat コミュニティの合意による等級であり、公式の権威ある同定ではない**。記録ごとに示す。脅威にさらされた種は、**公式にぼかしたあとの公開版座標**を返す（注記付き）。ライセンスは貢献者が自分で選んだもので、未選択なら「すべての権利を留保」とそのまま出す。カバレッジは人の活動のある場所に偏る" },
  },
  "weather.worms": {
    name: { "zh-CN": "WoRMS 海洋名录", en: "WoRMS marine register", ja: "WoRMS 海洋生物名録" },
    note: { "zh-CN": "世界海洋物种名录（marinespecies.org，OBIS 的学名后端），免密钥。**只覆盖海洋类群**：status=accepted 为接受名，unaccepted（异名）时给出现行有效学名与异名原因；按名检索是 like 模糊匹配（如实标注）。环境生境位（海洋/咸淡/淡水/陆生）0/1 照常保留", en: "World Register of Marine Species (marinespecies.org, the scientific-name backend for OBIS); no API key. **Marine taxa only**: status=accepted is an accepted name; when unaccepted (a synonym) it gives the current valid scientific name and the reason it is a synonym. Search by name is a like fuzzy match (labeled as such). The environment and habitat bits (marine / brackish / freshwater / terrestrial) are kept as 0/1", ja: "世界海洋生物名録（marinespecies.org。OBIS の学名の背後）。キー不要。**海洋の分類群だけをカバーする**。status=accepted は受理名。unaccepted（異名）のときは、現行の有効学名と異名である理由を出す。名前での検索は like のあいまい一致である（その旨を表示する）。環境と生息地のビット（海洋 / 汽水域 / 淡水 / 陸生）の 0/1 はそのまま残す" },
  },
  "weather.bioOverview": {
    name: { "zh-CN": "生物概览统计", en: "Biology overview statistics", ja: "生物の概況統計" },
    note: { "zh-CN": "生物面板首页的**全局 KPI 与类群分布**聚合（免密钥，缓存 6 小时）：GBIF 观测记录数与数据集数、OBIS 海洋记录数、iNaturalist 观察数与物种数，以及 iNat 13 大生物类群按观测数降序的条形图。**记录数反映采样投入与数据贡献，不等于物种总数或真实生物多样性**；三库口径不可相互比较；单个源失败该指标显示「—」不写 0。另有两条可下载的**本地数据集**：GBIF Backbone 简化版分类树（约 466 MB，整合分类观点非各国官方名录）与 IUCN 红色名录物种清单（GBIF 托管 Darwin Core Archive，约 20 MB；**是清单快照而非 IUCN 官方空间分布批量包**）", en: "Aggregated **global KPIs and the distribution across taxon groups** on the Biology panel home (no API key, cached for 6 hours): GBIF occurrence-record count and dataset count, OBIS marine record count, iNaturalist observation count and species count, and a bar chart of iNat's 13 major groups of life in descending order of observations. **Record counts reflect sampling effort and data contribution. They are not the total number of species or true biodiversity**. The three databases use different bases and cannot be compared with each other. If one source fails, that figure is shown as \"—\" and is not written as 0. There are also two downloadable **local datasets**: a simplified GBIF Backbone taxonomy tree (about 466 MB; a compiled taxonomic view, not each country's official list) and the IUCN Red List species checklist (a Darwin Core Archive hosted by GBIF, about 20 MB; **a checklist snapshot, not the official IUCN bulk package of spatial distributions**)", ja: "生物パネルの先頭にある、**全体の KPI と分類群の分布**の集約（キー不要、6 時間キャッシュ）。GBIF の観測記録数とデータセット数、OBIS の海洋記録数、iNaturalist の観察数と種数、および iNat の 13 の大きな生物分類群を観測数の多い順に並べた棒グラフ。**記録数はサンプリングへの投入とデータの貢献を反映する。種の総数や、実際の生物多様性ではない**。3 つの庫は集計の基準が違い、互いに比べられない。1 つのソースが失敗した指標は「—」とし、0 とは書かない。ダウンロードできる**ローカルデータセット**が 2 つある。GBIF Backbone の簡略な分類ツリー（約 466 MB。まとめられた分類の見方であり、各国の公式名簿ではない）と、IUCN レッドリストの種の一覧（GBIF がホストする Darwin Core Archive、約 20 MB。**一覧のスナップショットであり、IUCN 公式の空間分布の一括パッケージではない**）" },
  },
  "weather.nwis": {
    name: { "zh-CN": "USGS NWIS 水文", en: "USGS NWIS hydrology", ja: "USGS NWIS 水文" },
    note: { "zh-CN": "美国地质调查局**实时**水位/流量/水温/降水（约 10 分钟更新），免密钥。**仅美国，非全球**；00065 水位是当地标尺读数非绝对高程", en: "U.S. Geological Survey **real-time** water level, discharge, water temperature and precipitation (updated about every 10 minutes); no API key. **United States only, not global**. Parameter 00065 water level is the local gage reading, not an absolute elevation", ja: "米国地質調査所の**リアルタイム**の水位、流量、水温、降水（約 10 分ごとに更新）。キー不要。**米国だけで、全球ではない**。00065 の水位は現地の標尺の読みであり、絶対標高ではない" },
  },
  "weather.openaq": {
    name: { "zh-CN": "OpenAQ 空气质量", en: "OpenAQ air quality", ja: "OpenAQ 大気質" },
    note: { "zh-CN": "全球实测空气质量站点聚合（v3，PM2.5/PM10/NO₂/O₃ 等），需免费 OPENAQ_API_KEY。**覆盖随各站点上报而异，某区域查不到站点/污染物不等于该处空气达标**；不同污染物数值不可跨污染物比大小或换算 AQI；移动站点坐标只是采样瞬间位置；-9999 无数据填充值按缺失处理，不写 0", en: "An aggregate of measured air-quality stations worldwide (v3; PM2.5, PM10, NO₂, O₃ and others). A free OPENAQ_API_KEY is required. **Coverage varies with what each station reports. Finding no station or pollutant in an area does not mean the air there meets the standard**. Values for different pollutants cannot be ranked across pollutants or converted to an AQI. A mobile station's coordinates are only its position at the moment of sampling. The -9999 fill for no data is treated as missing and is not written as 0", ja: "世界の実測大気質ステーションの集約（v3。PM2.5、PM10、NO₂、O₃ など）。無料の OPENAQ_API_KEY が必要。**カバレッジは各局が何を報告するかで変わる。ある地域で局や汚染物質が見つからなくても、そこの大気が基準を満たすとは限らない**。異なる汚染物質の数値を、汚染物質をまたいで大小比べたり、AQI に換算したりはできない。移動局の座標は、採取した瞬間の位置にすぎない。-9999 の無データ埋め値は欠測として扱い、0 とは書かない" },
  },
  "weather.gibsSeaIce": {
    name: { "zh-CN": "NASA GIBS", en: "NASA GIBS", ja: "NASA GIBS" },
    note: { "zh-CN": "两极海冰范围（AMSR2）", en: "Polar sea-ice extent (AMSR2)", ja: "両極の海氷の範囲（AMSR2）" },
  },
  "weather.landMask": {
    name: { "zh-CN": "陆地掩膜（Natural Earth 国家面栅格化）", en: "Land mask (Natural Earth country polygons, rasterized)", ja: "陸マスク（Natural Earth の国ポリゴンをラスター化）" },
    note: { "zh-CN": "海流/海浪粒子避开陆地：后端把本地 ne_50m_admin_0_countries 栅格成 0.25° 位图；陆地占比 34.5%（真实约 29%，海岸像素算陆地，偏保守）；需先在「本地数据」下载国界，缺失时如实返回 503", en: "So ocean-current and wave particles avoid land: the backend rasterizes the local ne_50m_admin_0_countries into a 0.25° bitmap. Land accounts for 34.5% (reality is about 29%; coastal pixels count as land, so this is conservative). Download country borders under Local data first; if they are missing, it honestly returns 503", ja: "海流と波浪の粒子が陸を避けるため、バックエンドが手元の ne_50m_admin_0_countries を 0.25° のビットマップにラスター化する。陸の割合は 34.5%（実際は約 29%。海岸のピクセルを陸と数えるので、控えめな側に寄る）。先に「ローカルデータ」で国境をダウンロードする。欠けるときは、そのまま 503 を返す" },
  },
  "weather.gibsGeo": {
    name: { "zh-CN": "NASA GIBS 静止卫星（GOES-East/West · Himawari-9）", en: "NASA GIBS geostationary satellites (GOES-East/West · Himawari-9)", ja: "NASA GIBS 静止衛星（GOES-East/West · Himawari-9）" },
    note: { "zh-CN": "真彩/可见光/干净红外/空气质量合成，10 分钟一帧，约 1 小时延迟，非实时；无 Sandwich/水汽/Meteosat", en: "True color, visible, clean infrared and air-quality composites; one frame every 10 minutes, about a 1 hour delay, not real-time. No Sandwich, water vapor or Meteosat", ja: "トゥルーカラー、可視、クリーン赤外、大気質の合成。10 分に 1 フレーム、約 1 時間の遅れ、リアルタイムではない。Sandwich、水蒸気、Meteosat はない" },
  },
  "weather.hurricanes": {
    name: { "zh-CN": "ArcGIS Active Hurricanes / GDACS", en: "ArcGIS Active Hurricanes / GDACS", ja: "ArcGIS Active Hurricanes / GDACS" },
    note: { "zh-CN": "活跃气旋路径，前者主源、后者回退", en: "Tracks of active cyclones; the first is the primary source and the second is the fallback", ja: "活動中のサイクロンの経路。前者を主ソース、後者をフォールバックとする" },
  },
  "weather.ibtracs": {
    name: { "zh-CN": "NOAA IBTrACS v04r01", en: "NOAA IBTrACS v04r01", ja: "NOAA IBTrACS v04r01" },
    note: { "zh-CN": "历史台风 1980 年至今，约 4800 个风暴，本地库需手动下载构建", en: "Historical typhoons from 1980 to the present, about 4,800 storms. The local database must be downloaded and built by hand", ja: "1980 年から現在までの過去の台風。約 4,800 の嵐。手元の庫は手動でダウンロードして構築する" },
  },
  "climate.gml": {
    name: { "zh-CN": "NOAA GML", en: "NOAA GML", ja: "NOAA GML" },
    note: { "zh-CN": "CO₂ / CH₄ / N₂O 温室气体本底观测", en: "Baseline observations of the greenhouse gases CO₂ / CH₄ / N₂O", ja: "温室効果ガス CO₂ / CH₄ / N₂O のバックグラウンド観測" },
  },
  "climate.gistemp": {
    name: { "zh-CN": "NASA GISTEMP", en: "NASA GISTEMP", ja: "NASA GISTEMP" },
    note: { "zh-CN": "全球气温距平", en: "Global temperature anomaly", ja: "全球の気温偏差" },
  },
  "climate.reanalyzer": {
    name: { "zh-CN": "Climate Reanalyzer", en: "Climate Reanalyzer", ja: "Climate Reanalyzer" },
    note: { "zh-CN": "ERA5 全球日均气温、OISST 全球海表温度", en: "ERA5 global daily mean temperature, and OISST global sea-surface temperature", ja: "ERA5 の全球日平均気温と、OISST の全球海面水温" },
  },
  "climate.nsidc": {
    name: { "zh-CN": "NSIDC v4.0", en: "NSIDC v4.0", ja: "NSIDC v4.0" },
    note: { "zh-CN": "北极海冰范围（v3.0 已停止更新）", en: "Arctic sea-ice extent (v3.0 is no longer updated)", ja: "北極の海氷の範囲（v3.0 は更新を停止している）" },
  },
  "climate.owid": {
    name: { "zh-CN": "Our World in Data", en: "Our World in Data", ja: "Our World in Data" },
    note: { "zh-CN": "分国碳排放（总量/人均）", en: "Carbon emissions by country (total / per capita)", ja: "国別の炭素排出（総量 / 一人あたり）" },
  },
  "power.openinframap": {
    name: { "zh-CN": "OpenInfraMap", en: "OpenInfraMap", ja: "OpenInfraMap" },
    note: { "zh-CN": "全球输电网（按电压着色）、变电站、电厂、油气管道；设施**位置**，不是运行数据", en: "The global transmission grid (colored by voltage), substations, power plants and oil and gas pipelines. Facility **locations**, not operational data", ja: "世界の送電網（電圧で色分け）、変電所、発電所、石油・ガスのパイプライン。施設の**位置**であり、運転データではない" },
  },
  "power.eia": {
    name: { "zh-CN": "EIA（美国能源信息署）Open Data", en: "EIA (U.S. Energy Information Administration) Open Data", ja: "EIA（米国エネルギー情報局）Open Data" },
    note: { "zh-CN": "需免费密钥。四条口径：① 电力——美国精选 40 个平衡区域逐小时负荷与分燃料发电；② 油气与燃料——美国天然气库存（周，BCF）、原油产量（月）、煤炭产量（年，short tons）、原油进口来源国；③ 电力零售、可运行发电机组、逐电厂发电；④ 国际能源统计——全球各国**年度**一次能源的生产/消费与五类构成（煤/气/油/核/可再生）。**口径陷阱：一次能源构成的五类合计单位是 quadrillion Btu，而总量单位是 MTOE（上游对同一序列还会额外返回 TJ 变体），三者不可互相换算**", en: "A free API key is required. Four bases: (1) electricity — hourly load and generation by fuel for 40 selected U.S. balancing authorities; (2) oil, gas and fuels — U.S. natural-gas storage (weekly, BCF), crude production (monthly), coal production (annual, short tons) and countries of origin for crude imports; (3) retail electricity, operable generators and generation by plant; (4) international energy statistics — **annual** primary-energy production and consumption for countries worldwide, and a five-way mix (coal / gas / oil / nuclear / renewables). **Unit trap: the five parts of the primary-energy mix are summed in quadrillion Btu, while the total is in MTOE (the upstream also returns an extra TJ variant of the same series). The three cannot be converted into one another**", ja: "無料のキーが必要。基準は 4 つ。(1) 電力 — 米国の選ばれた 40 のバランス区域について、1 時間ごとの負荷と燃料別の発電。(2) 石油・ガスと燃料 — 米国の天然ガス在庫（週次、BCF）、原油生産（月次）、石炭生産（年次、short tons）、原油輸入の相手国。(3) 電力の小売、運転できる発電機、発電所ごとの発電。(4) 国際エネルギー統計 — 世界各国の**年次**の一次エネルギー生産と消費、および 5 区分の構成（石炭 / ガス / 石油 / 原子力 / 再生可能）。**単位の落とし穴：一次エネルギー構成の 5 区分を合計した単位は quadrillion Btu で、総量の単位は MTOE である（上流は同じ系列の TJ 版も余分に返す）。この 3 つは互いに換算できない**" },
  },
  "power.owid": {
    name: { "zh-CN": "Our World in Data 全球能源数据集", en: "Our World in Data global energy dataset", ja: "Our World in Data の全球エネルギーデータセット" },
    note: { "zh-CN": "免密钥，CC BY 4.0：各国逐年（1900–2024）能源与电力结构，约 2.3 万行 × 130 列——煤/油/气/核/水/风/光/生物质的消费、发电、占比与人均，另有电力需求、单位 GDP 能耗与电力碳强度。已下载为本地数据集。**上游表里混有 World / Europe / High-income 这类聚合实体，本项目按 ISO 三字码识别并排除，不当作国家**", en: "No API key, CC BY 4.0: year-by-year (1900–2024) energy and electricity mix by country, about 23,000 rows by 130 columns — consumption, generation, share and per capita for coal, oil, gas, nuclear, hydro, wind, solar and biomass, plus electricity demand, energy use per unit of GDP and the carbon intensity of electricity. Already downloaded as a local dataset. **The upstream table also mixes in aggregate entities such as World, Europe and High-income. This project recognizes them by ISO three-letter code and excludes them, and does not treat them as countries**", ja: "キー不要、CC BY 4.0。各国の年ごと（1900–2024）のエネルギーと電力の構成。約 2.3 万行 × 130 列。石炭、石油、ガス、原子力、水力、風力、太陽光、バイオマスの消費、発電、割合、一人あたりに加え、電力需要、GDP あたりのエネルギー、電力の炭素強度。ローカルデータセットとしてダウンロード済み。**上流の表には World、Europe、High-income のような集約された実体も混ざっている。本プロジェクトは ISO の 3 文字コードで見分けて除き、国としては扱わない**" },
  },
  "power.worldbank": {
    name: { "zh-CN": "World Bank 能源指标", en: "World Bank energy indicators", ja: "World Bank のエネルギー指標" },
    note: { "zh-CN": "免密钥：可再生发电占比、人均能源使用、可再生占最终能源消费（年度，覆盖全球）", en: "No API key: renewable share of electricity generation, energy use per capita, and renewables as a share of final energy consumption (annual, with global coverage)", ja: "キー不要。再生可能による発電の割合、一人あたりのエネルギー使用、最終エネルギー消費に占める再生可能の割合（年次、全球をカバー）" },
  },
  "power.nasaPower": {
    name: { "zh-CN": "NASA POWER", en: "NASA POWER", ja: "NASA POWER" },
    note: { "zh-CN": "免密钥：任意点位的太阳辐照（水平面总/直接法向/散射/晴空）、10 米与 50 米风速、风向、气温。**是 2001–2020 的 20 年气候态、来自 MERRA-2 等再分析，不是当前实测**", en: "No API key: solar irradiance at any point (global horizontal, direct normal, diffuse and clear-sky), wind speed at 10 m and 50 m, wind direction and air temperature. **This is a 20-year climatology for 2001–2020, from reanalysis such as MERRA-2, not a current observation**", ja: "キー不要。任意の地点の日射（水平面の全天、直達法線、散乱、晴天）、10 m と 50 m の風速、風向、気温。**2001–2020 の 20 年の気候値であり、MERRA-2 などの再解析に由来し、現在の実測ではない**" },
  },
  "power.solarAtlas": {
    name: { "zh-CN": "Global Solar Atlas（Solargis）", en: "Global Solar Atlas (Solargis)", ja: "Global Solar Atlas（Solargis）" },
    note: { "zh-CN": "免密钥：任意点位的 PVOUT（光伏发电量 kWh/kWp）、GHI/DNI/DIF/GTI、最佳倾角与年均温。**为 Solargis 模型推算值，不是现场实测**；数据期见其 layers 元数据", en: "No API key: PVOUT (photovoltaic yield, kWh/kWp), GHI/DNI/DIF/GTI, optimum tilt and mean annual temperature at any point. **These are Solargis model estimates, not measurements taken on site**. For the data period, see its layers metadata", ja: "キー不要。任意の地点の PVOUT（太陽光発電量 kWh/kWp）、GHI/DNI/DIF/GTI、最適な傾斜角、年平均気温。**Solargis のモデルによる推算値であり、現場の実測ではない**。データの期間は、その layers のメタデータを参照" },
  },
  "power.wri": {
    name: { "zh-CN": "WRI 全球电厂清单", en: "WRI global power plant list", ja: "WRI の全球発電所リスト" },
    note: { "zh-CN": "约 3.5 万座电厂的国别、容量(MW)、经纬度、燃料类型、投运年份、估算发电量，免密钥，CC BY 4.0，本地数据集。**快照库，非实时：装机数据截至各电厂 year_of_capacity_data（实测约 2000–2019）**；容量/年份缺失标「—」不补 0", en: "Country, capacity (MW), coordinates, fuel type, year of commissioning and estimated generation for about 35,000 plants; no API key, CC BY 4.0, a local dataset. **A snapshot store, not real-time: capacity data is as of each plant's year_of_capacity_data (the observed years are about 2000–2019)**. Missing capacity or year is marked \"—\" and is not filled with 0", ja: "約 3.5 万の発電所について、国、容量（MW）、経緯度、燃料の種類、運転開始年、推定発電量。キー不要、CC BY 4.0、ローカルデータセット。**スナップショットの庫であり、リアルタイムではない。設備容量は各発電所の year_of_capacity_data の時点（実測はおよそ 2000–2019）**。容量や年が欠けるときは「—」とし、0 では埋めない" },
  },
  "power.carbonIntensity": {
    name: { "zh-CN": "Carbon Intensity API", en: "Carbon Intensity API", ja: "Carbon Intensity API" },
    note: { "zh-CN": "英国全国口径实时负荷/发电构成/碳强度", en: "Real-time load, generation mix and carbon intensity on a United Kingdom national basis", ja: "英国を全国単位で集計した、リアルタイムの負荷、発電の構成、炭素強度" },
  },
  "power.electricityMaps": {
    name: { "zh-CN": "Electricity Maps", en: "Electricity Maps", ja: "Electricity Maps" },
    note: { "zh-CN": "免费层的 `/v3/zones` 只提供全球约 350 个电网分区**名录**（无实时数值）；实时碳强度/构成需付费，免费层限 1 个分区、50 次/小时", en: "On the free tier, `/v3/zones` only provides a **directory** of about 350 grid zones worldwide (no real-time values). Real-time carbon intensity and mix are paid; the free tier is limited to 1 zone and 50 calls per hour", ja: "無料層の `/v3/zones` は、世界の約 350 の電力網ゾーンの**名簿**だけを出す（リアルタイムの数値はない）。リアルタイムの炭素強度と構成は有料。無料層は 1 ゾーン、1 時間に 50 回まで" },
  },
  "power.entsoe": {
    name: { "zh-CN": "ENTSO-E Transparency Platform", en: "ENTSO-E Transparency Platform", ja: "ENTSO-E Transparency Platform" },
    note: { "zh-CN": "欧洲输电运营商联盟：日前电价、分燃料发电、负荷、跨境潮流，维度比 EIA 更丰富。**未接入**——注册后还需人工发邮件申请（约 3 个工作日），须用户本人操作", en: "European Network of Transmission System Operators for Electricity: day-ahead prices, generation by fuel, load and cross-border flows, with richer dimensions than EIA. **Not connected** — after you register you still have to apply by sending an email yourself (about 3 business days); the user has to do it in person", ja: "欧州の送電系統運用者のネットワーク。前日の電力価格、燃料別の発電、負荷、国境を越える潮流。次元は EIA より多い。**未接続** — 登録したあとも、自分でメールを送って申請する必要がある（約 3 営業日）。利用する本人が行う" },
  },
  "osint.firms": {
    name: { "zh-CN": "NASA FIRMS", en: "NASA FIRMS", ja: "NASA FIRMS" },
    note: { "zh-CN": "VIIRS 近实时活动火点", en: "VIIRS near-real-time active fire points", ja: "VIIRS の準リアルタイムの活動中の火点" },
  },
  "osint.usgs": {
    name: { "zh-CN": "USGS", en: "USGS", ja: "USGS" },
    note: { "zh-CN": "24 小时地震目录", en: "24-hour earthquake catalog", ja: "24 時間の地震カタログ" },
  },
  "osint.smithsonian": {
    name: { "zh-CN": "Smithsonian 全新世火山计划", en: "Smithsonian Holocene volcano program", ja: "Smithsonian 完新世火山プログラム" },
    note: { "zh-CN": "全球火山静态目录", en: "A static global volcano catalog", ja: "世界の火山の静的なカタログ" },
  },
  "osint.gdelt": {
    name: { "zh-CN": "GDELT", en: "GDELT", ja: "GDELT" },
    note: { "zh-CN": "全球新闻地理事件（24h）；另供实时情报流的**标题**条目（主题词机器筛选，约 5 秒/次限流，限流时标「限流」而非「无事件」，**未经人工核实**）", en: "Geocoded global news events (24h). It also supplies **headline** items for the live intelligence feed (machine-filtered by topic terms, rate-limited to about one request every 5 seconds; when limited it is labeled \"rate limited\" rather than \"no events\", and it is **not manually verified**)", ja: "世界のニュースの地理事象（24 時間）。リアルタイム情報の流れへ**見出し**の項目も出す（主題語で機械的に選び、約 5 秒に 1 回まで。制限に当たったときは「事象なし」ではなく「制限中」と出し、**人手では確認していない**）" },
  },
  "osint.rss": {
    name: { "zh-CN": "UN News / 半岛电视台 / Hacker News", en: "UN News / Al Jazeera / Hacker News", ja: "UN News / アルジャジーラ / Hacker News" },
    note: { "zh-CN": "免密钥 RSS 新闻，供实时情报流；Hacker News 归「科技」类，半岛电视台含体育/社会等非安全内容", en: "RSS news with no API key, for the live intelligence feed. Hacker News is filed under Technology. Al Jazeera includes non-security content such as sports and society", ja: "キー不要の RSS ニュース。リアルタイム情報の流れに使う。Hacker News は「テクノロジー」に入る。アルジャジーラにはスポーツや社会など、安全以外の内容も含まれる" },
  },
  "news.catalog": {
    name: { "zh-CN": "实时新闻源目录（约 100 家出版方官方 RSS）", en: "Live news source catalog (about 100 publishers' official RSS feeds)", ja: "リアルタイムニュースのソース目録（発行元の公式 RSS 約 100 件）" },
    note: { "zh-CN": "新闻面板与「新闻（按国家聚合）」图层：只抓取**标题、链接、发布时间、来源与 ≤280 字摘要**，不抓正文、不缓存全文；点击条目跳转原文并标明出处，**版权归原出版方**。按可信等级（1 通讯社/官方 … 4 聚合/博客）与国家背景标注分级；Google News 搜索组条款偏个人非商用、默认关闭。地址全部从出版方官网逐个实测（backend/scripts/probe_news_sources.py）", en: "News panel and the \"news by country\" layer: only **headline, link, publish time, source and a summary of at most 280 characters** are fetched; full text is never stored. Items link to the original article with attribution; **copyright stays with the original publishers**. Sources carry a credibility tier (1 wire/official … 4 aggregator/blog) and a state-backed flag; the Google News search group leans towards personal, non-commercial use and is off by default. Every feed URL was verified against the publisher's own site (backend/scripts/probe_news_sources.py)", ja: "ニュースパネルと「国別ニュース」レイヤー：**見出し・リンク・公開時刻・出典・280 字以内の要約**のみを取得し、本文は保存しない。項目をクリックすると出典付きで元記事へ飛ぶ。**著作権は元の発行元に帰属**する。信頼度（1 通信社・公式 … 4 アグリゲーター・ブログ）と国営背景の表示で分ける。Google News 検索グループは個人・非商用寄りの規約のため既定で無効。URL はすべて発行元の公式サイトで個別に検証した（backend/scripts/probe_news_sources.py）" },
  },
  "osint.rainviewer": {
    name: { "zh-CN": "RainViewer", en: "RainViewer", ja: "RainViewer" },
    note: { "zh-CN": "近实时降水雷达", en: "Near-real-time precipitation radar", ja: "準リアルタイムの降水レーダー" },
  },
  "osint.blitzortung": {
    name: { "zh-CN": "Blitzortung 闪电", en: "Blitzortung lightning", ja: "Blitzortung の雷" },
    note: { "zh-CN": "志愿者探测网的**实时闪电点位**，后端按需连接并按时间增量拉取；用于闪电图层、气候「雷电」统计与航空「雷击对机场的影响」，定位质量随探测站密度而异", en: "**Real-time lightning points** from a volunteer detection network. The backend connects when needed and pulls increments by time. Used for the lightning layer, the climate lightning statistic, and aviation's look at how lightning affects airports. Location quality varies with the density of detection stations", ja: "ボランティアの検知網による**リアルタイムの落雷点**。バックエンドは必要なときに接続し、時刻の増分で取得する。雷のレイヤー、気候の「雷」の統計、航空の「雷が空港に与える影響」に使う。位置の品質は検知局の密度によって変わる" },
  },
  "osint.abusech": {
    name: { "zh-CN": "abuse.ch", en: "abuse.ch", ja: "abuse.ch" },
    note: { "zh-CN": "已定位的活跃僵尸网络 C2 服务器", en: "Geolocated active botnet C2 servers", ja: "位置の分かっている、活動中のボットネット C2 サーバー" },
  },
  "osint.ooni": {
    name: { "zh-CN": "OONI", en: "OONI", ja: "OONI" },
    note: { "zh-CN": "国家级网络干预测量聚合", en: "Country-level aggregates of network-interference measurements", ja: "国単位に集約した、ネットワークへの介入の測定" },
  },
  "osint.mapillary": {
    name: { "zh-CN": "Mapillary", en: "Mapillary", ja: "Mapillary" },
    note: { "zh-CN": "众包街景影像，CC BY-SA 4.0，需密钥", en: "Crowdsourced street-level imagery, CC BY-SA 4.0; an API key is required", ja: "クラウドソースのストリート画像。CC BY-SA 4.0。キーが必要" },
  },
  "osint.plateau": {
    name: { "zh-CN": "Project PLATEAU（国交省）", en: "Project PLATEAU (MLIT)", ja: "Project PLATEAU（国交省）" },
    note: { "zh-CN": "日本三维城市模型 3D Tiles，仅覆盖日本", en: "3D Tiles city models of Japan; Japan only", ja: "日本の 3D 都市モデル（3D Tiles）。日本だけをカバーする" },
  },
  "osint.osm2world": {
    name: { "zh-CN": "OSM2World", en: "OSM2World", ja: "OSM2World" },
    note: { "zh-CN": "OSM 生成三维瓦片，覆盖范围仅中欧（约 5.6–16.9°E, 45.1–55.8°N）", en: "3D tiles generated from OSM. Coverage is Central Europe only (about 5.6–16.9°E, 45.1–55.8°N)", ja: "OSM から生成した 3D タイル。カバレッジは中欧だけ（約 5.6–16.9°E、45.1–55.8°N）" },
  },
  "osint.threedmr": {
    name: { "zh-CN": "3dmr.eu（FOSSGIS）", en: "3dmr.eu (FOSSGIS)", ja: "3dmr.eu（FOSSGIS）" },
    note: { "zh-CN": "OSM 社区众包三维模型库，全球稀疏点位", en: "A crowdsourced 3D model library from the OSM community; sparse points worldwide", ja: "OSM コミュニティによるクラウドソースの 3D モデル庫。世界に点在し、密度は低い" },
  },
  "osint.earthSearch": {
    name: { "zh-CN": "Element 84 Earth Search", en: "Element 84 Earth Search", ja: "Element 84 Earth Search" },
    note: { "zh-CN": "Sentinel-2 逐场景采集目录（STAC）", en: "A per-scene acquisition catalog for Sentinel-2 (STAC)", ja: "Sentinel-2 の、シーンごとの取得カタログ（STAC）" },
  },
  "osint.inpe": {
    name: { "zh-CN": "INPE Brazil Data Cube", en: "INPE Brazil Data Cube", ja: "INPE Brazil Data Cube" },
    note: { "zh-CN": "CBERS-4A/WPM 逐场景目录，覆盖南美洲", en: "A per-scene catalog for CBERS-4A/WPM; covers South America", ja: "CBERS-4A/WPM のシーンごとのカタログ。南米をカバーする" },
  },
  "osint.vantor": {
    name: { "zh-CN": "Vantor Open Data（原 Maxar）", en: "Vantor Open Data (formerly Maxar)", ja: "Vantor Open Data（旧 Maxar）" },
    note: { "zh-CN": "策展式灾害事件影像目录，CC BY-NC 4.0", en: "A curated catalog of disaster-event imagery, CC BY-NC 4.0", ja: "災害の事象について選定された画像カタログ。CC BY-NC 4.0" },
  },
  "camera.traffic": {
    name: { "zh-CN": "多国交通局静态快照", en: "Static snapshots from transport agencies in several countries", ja: "複数の国の交通当局による静止スナップショット" },
    note: { "zh-CN": "约 14 个信源，含港澳/加州/NSW/安大略 511/不列颠哥伦比亚 DriveBC/卡尔加里等", en: "About 14 sources, including Hong Kong and Macau, California, NSW, Ontario 511, British Columbia DriveBC, Calgary and others", ja: "約 14 のソース。香港とマカオ、カリフォルニア、NSW、オンタリオ 511、ブリティッシュコロンビアの DriveBC、カルガリーなどを含む" },
  },
  "camera.live": {
    name: { "zh-CN": "公开直播摄像头", en: "Public live cameras", ja: "公開ライブカメラ" },
    note: { "zh-CN": "人工核实，YouTube 官方 iframe 嵌入播放", en: "Checked by hand, and played with the official YouTube iframe embed", ja: "人手で確認し、YouTube の公式 iframe 埋め込みで再生する" },
  },
  "economy.fiscaldata": {
    name: { "zh-CN": "U.S. Treasury FiscalData", en: "U.S. Treasury FiscalData", ja: "U.S. Treasury FiscalData" },
    note: { "zh-CN": "联邦债务总额与各期限国债平均利率，免密钥", en: "Total federal debt and the average interest rate on Treasury securities of each maturity; no API key", ja: "連邦債務の総額と、年限ごとの国債の平均金利。キー不要" },
  },
  "economy.worldbank": {
    name: { "zh-CN": "World Bank", en: "World Bank", ja: "World Bank" },
    note: { "zh-CN": "主要经济体 GDP / 通胀 / 失业率 / 军费占比，免密钥", en: "GDP, inflation, unemployment and the share of military spending for major economies; no API key", ja: "主要な経済の GDP、インフレ、失業率、軍事費の割合。キー不要" },
  },
  "economy.undp": {
    name: { "zh-CN": "UNDP HDR 人类发展指数", en: "UNDP HDR Human Development Index", ja: "UNDP HDR 人間開発指数" },
    note: { "zh-CN": "HDI / IHDI 综合指数时间序列（2025 HDR，观测截至 2023），免密钥，本地数据集。**HDI 是健康/教育/生活水平三项的综合指数，不是民权/自由/治理评分**；IHDI 仅 2010 年起有值；缺失显示「—」不当作零", en: "Time series of the HDI and IHDI composite indices (2025 HDR; observations through 2023); no API key; a local dataset. **HDI is a composite index of health, education and standard of living. It is not a score of civil rights, freedom or governance**. IHDI has values only from 2010 onward. Missing values are shown as \"—\" and are not treated as zero", ja: "HDI と IHDI の総合指数の時系列（2025 HDR。観測は 2023 年まで）。キー不要。ローカルデータセット。**HDI は健康、教育、生活水準の 3 項目の総合指数であり、市民権、自由、統治の評点ではない**。IHDI に値があるのは 2010 年以降だけである。欠ける値は「—」とし、ゼロとは扱わない" },
  },
  "economy.comtrade": {
    name: { "zh-CN": "UN Comtrade", en: "UN Comtrade", ja: "UN Comtrade" },
    note: { "zh-CN": "大宗贸易流", en: "Bulk trade flows", ja: "大口の貿易の流れ" },
  },
  "economy.fred": {
    name: { "zh-CN": "FRED", en: "FRED", ja: "FRED" },
    note: { "zh-CN": "宏观利率", en: "Macro interest rates", ja: "マクロの金利" },
  },
  "economy.frankfurter": {
    name: { "zh-CN": "Frankfurter 汇率", en: "Frankfurter exchange rates", ja: "Frankfurter 為替レート" },
    note: { "zh-CN": "官方机构**日频参考汇率**，支持换算与最长五年历史；逐项保留参考日期，不标作实时成交价（可选 Twelve Data 分钟外汇，需自配密钥）", en: "**Daily reference rates** from official institutions. Conversion is supported, and history goes back at most five years. Each item keeps its reference date and is not labeled as a real-time traded price (optional minute FX from Twelve Data needs a key you supply)", ja: "公的機関の**日次の参考レート**。換算ができ、履歴は最長 5 年。項目ごとに参考日を残し、リアルタイムの約定価格とは表示しない（任意の Twelve Data の分足為替は、自分で用意したキーが必要）" },
  },
  "recon.nvd": {
    name: { "zh-CN": "NVD", en: "NVD", ja: "NVD" },
    note: { "zh-CN": "CVE 漏洞检索（关键字） + 最近 N 天新发布 CVE（按日期窗口）", en: "CVE vulnerability search (by keyword), plus CVEs newly published in the last N days (by a date window)", ja: "CVE の脆弱性検索（キーワード）と、直近 N 日に新たに公開された CVE（日付の窓で区切る）" },
  },
  "recon.kev": {
    name: { "zh-CN": "CISA KEV", en: "CISA KEV", ja: "CISA KEV" },
    note: { "zh-CN": "CISA 已知被利用漏洞目录（免密钥）：官方认定「已在实际攻击中被利用」的漏洞清单，含勒索关联/法证/修复截止标记。**KEV 不等于全部漏洞，dueDate 是联邦机构修复截止非通用 deadline**", en: "The CISA Known Exploited Vulnerabilities catalog (no API key): the official list of vulnerabilities determined to have been exploited in real attacks, with flags for ransomware association, evidence and the remediation deadline. **KEV is not every vulnerability. dueDate is the remediation deadline for federal agencies, not a general-purpose deadline**", ja: "CISA の、悪用が知られている脆弱性のカタログ（キー不要）。公式に「実際の攻撃で悪用された」とされた脆弱性の一覧で、ランサムウェアとの関連、証拠、修正期限の印を含む。**KEV は脆弱性のすべてではない。dueDate は連邦機関の修正期限であり、汎用の deadline ではない**" },
  },
  "recon.abusech": {
    name: { "zh-CN": "abuse.ch", en: "abuse.ch", ja: "abuse.ch" },
    note: { "zh-CN": "已定位的活跃僵尸网络 C2 服务器（Feodo Tracker）", en: "Geolocated active botnet C2 servers (Feodo Tracker)", ja: "位置の分かっている、活動中のボットネット C2 サーバー（Feodo Tracker）" },
  },
  "recon.block": {
    name: { "zh-CN": "blockstream.info / Blockscout", en: "blockstream.info / Blockscout", ja: "blockstream.info / Blockscout" },
    note: { "zh-CN": "加密钱包地址追踪", en: "Tracing of cryptocurrency wallet addresses", ja: "暗号資産ウォレットのアドレスの追跡" },
  },
  "recon.sanctions": {
    name: { "zh-CN": "OpenSanctions / OFAC", en: "OpenSanctions / OFAC", ja: "OpenSanctions / OFAC" },
    note: { "zh-CN": "全球制裁名单检索", en: "Search of global sanctions lists", ja: "世界の制裁リストの検索" },
  },
  "conflict.acled": {
    name: { "zh-CN": "ACLED", en: "ACLED", ja: "ACLED" },
    note: { "zh-CN": "武装冲突/爆炸/抗议事件，含伤亡，需免费凭据", en: "Armed-conflict, explosion and protest events, including casualties; free credentials are required", ja: "武力紛争、爆発、抗議の事象。死傷者を含む。無料の資格情報が必要" },
  },
  "conflict.ucdp": {
    name: { "zh-CN": "UCDP（乌普萨拉冲突数据计划）", en: "UCDP (Uppsala Conflict Data Program)", ja: "UCDP（ウプサラ紛争データプログラム）" },
    note: { "zh-CN": "武装冲突地理事件库 GED v24.1，免密钥（本地数据集）：约 35 万条暴力事件（1989–2023）。**仅收录达死亡阈值的冲突（≥25 死亡/年），低于阈值不收录；死亡数是 UCDP 估计、可能修订；坐标随精度递减，不是精确点位**", en: "Georeferenced Event Dataset of armed conflict, GED v24.1; no API key (a local dataset): about 350,000 violent events (1989–2023). **Only conflicts that reach the fatality threshold are included (at least 25 deaths per year); below the threshold they are not. Fatality counts are UCDP estimates and may be revised. Coordinates get coarser as precision drops, and they are not exact points**", ja: "武力紛争の地理事象データセット GED v24.1。キー不要（ローカルデータセット）。約 35 万件の暴力事象（1989–2023）。**死亡の閾値に達した紛争だけを収録する（1 年に 25 人以上）。閾値未満は収録しない。死者数は UCDP の推定であり、改訂され得る。座標は精度が下がるにつれて粗くなり、正確な地点ではない**" },
  },
  "conflict.reliefweb": {
    name: { "zh-CN": "ReliefWeb（UN OCHA）", en: "ReliefWeb (UN OCHA)", ja: "ReliefWeb（UN OCHA）" },
    note: { "zh-CN": "联合国灾害通报，需免费 appname", en: "United Nations disaster reports; a free appname is required", ja: "国連の災害通報。無料の appname が必要" },
  },
  "conflict.who": {
    name: { "zh-CN": "WHO", en: "WHO", ja: "WHO" },
    note: { "zh-CN": "疫情通报，按国名解析落图", en: "Outbreak reports, placed on the map by resolving the country name", ja: "感染症の発生通報。国名を解決して地図に置く" },
  },
  "conflict.deepstate": {
    name: { "zh-CN": "DeepStateMap", en: "DeepStateMap", ja: "DeepStateMap" },
    note: { "zh-CN": "乌克兰战线实时占领区", en: "Real-time occupied areas along the Ukraine frontline", ja: "ウクライナの前線における、リアルタイムの占領地域" },
  },
  "conflict.taiwanMnd": {
    name: { "zh-CN": "台湾国防部每日通报（经 Median Monitor 整理）", en: "Taiwan Ministry of National Defense daily bulletin (compiled via Median Monitor)", ja: "台湾国防部の日次通報（Median Monitor が整理）" },
    note: { "zh-CN": "解放军机舰/气球活动区域与防空识别区，2024-09 起；示意图非实测航迹（约 ±60 km），依政府资料开放授权条款，需署名", en: "Areas of PLA aircraft, vessel and balloon activity, and the air defense identification zone (ADIZ), from 2024-09. A schematic, not an observed track (about ±60 km). Under the government open-data license terms; attribution is required", ja: "解放軍の航空機、艦艇、気球の活動区域と、防空識別圏（ADIZ）。2024-09 から。模式図であり、実測の航跡ではない（約 ±60 km）。政府のオープンデータの許諾条件に従い、クレジットの表示が必要" },
  },
  "space.celestrak": {
    name: { "zh-CN": "CelesTrak", en: "CelesTrak", ja: "CelesTrak" },
    note: { "zh-CN": "TLE 轨道根数，客户端 SGP4 实时推算", en: "TLE orbital elements, propagated in real time on the client with SGP4", ja: "TLE の軌道要素。クライアント上で SGP4 によりリアルタイムに伝播する" },
  },
  "space.ll2": {
    name: { "zh-CN": "The Space Devs（Launch Library 2）", en: "The Space Devs (Launch Library 2)", ja: "The Space Devs（Launch Library 2）" },
    note: { "zh-CN": "近期发射计划的实时链路，免费层严格限流（匿名 15 次/小时），只用于即将发射/近期发射；1957 年以来的全量历史发射不走它（见下条档案快照）", en: "A live link for near-term launch schedules. The free tier is strictly rate-limited (15 anonymous calls per hour) and is used only for launches that are imminent or recent. The full historical record of launches since 1957 does not go through it (see the archive snapshot below)", ja: "近い時期の打ち上げ計画への、リアルタイムの接続。無料層は厳しく制限され（匿名で 1 時間に 15 回）、まもなくの打ち上げと最近の打ち上げにだけ使う。1957 年以降の歴史上の打ち上げの全量は、ここを通さない（次のアーカイブのスナップショットを参照）" },
  },
  "space.mcval": {
    name: { "zh-CN": "mcval.org / Zenodo 历史发射档案", en: "mcval.org / Zenodo historical launch archive", ja: "mcval.org / Zenodo の歴史的打ち上げアーカイブ" },
    note: { "zh-CN": "**1957 年至今约 7,651 次轨道发射 / 51 个发射场**的本地静态快照（Launch Library 2 + CelesTrak SATCAT + Jonathan McDowell GCAT + Wikidata 整合），CC BY 4.0，约 1.8 MB CSV。按发射场/年代/结果/关键词检索，供航天面板「历史档案」分区与「统计与分析」工作台（趋势/成功率/载人探月探火专题）使用。**历史数据低频手动更新**，可在「本地数据」页下载并检查更新", en: "A local static snapshot of **about 7,651 orbital launches and 51 launch sites from 1957 to the present** (Launch Library 2 + CelesTrak SATCAT + Jonathan McDowell GCAT + Wikidata, combined), CC BY 4.0, a CSV of about 1.8 MB. Search by launch site, era, outcome or keyword. Used by the Historical archive section of the space panel and by the Statistics and analysis workbench (trends, success rate, and topics on crewed flight, the Moon and Mars). **The historical data is updated by hand, and not often**. It can be downloaded and checked for updates on the Local data page", ja: "**1957 年から現在まで、約 7,651 回の軌道打ち上げと 51 の射場**の、手元の静的なスナップショット（Launch Library 2、CelesTrak SATCAT、Jonathan McDowell GCAT、Wikidata を合わせたもの）。CC BY 4.0。約 1.8 MB の CSV。射場、年代、結果、キーワードで検索する。宇宙パネルの「歴史アーカイブ」と、「統計と分析」のワークベンチ（傾向、成功率、有人飛行・月・火星の特集）に使う。**歴史データは手動で、低い頻度で更新する**。「ローカルデータ」のページでダウンロードし、更新を確認できる" },
  },
  "space.wiki": {
    name: { "zh-CN": "Wikipedia / Wikimedia Commons（航天媒体）", en: "Wikipedia / Wikimedia Commons (space media)", ja: "Wikipedia / Wikimedia Commons（宇宙のメディア）" },
    note: { "zh-CN": "发射场/回收场/科研设施卡片的精选实景照与机构矢量 Logo、NASA/ESA/Roscosmos 等机构标注，图片与任务摘要经后端代理获取；版权归原权利人、仅作识别用途", en: "Selected photographs of launch sites, landing sites and research facilities on those cards, plus organization vector logos and labels for NASA, ESA, Roscosmos and similar. Images and mission summaries are fetched through the backend proxy. Copyright stays with the original rightsholder; used for identification only", ja: "射場、回収場、研究施設のカードに載せる、選んだ実景の写真と、機関のベクター Logo、NASA、ESA、Roscosmos などの機関の表示。画像とミッションの要約はバックエンドのプロキシ経由で取る。著作権は元の権利者にあり、識別のためだけに使う" },
  },
  "space.swpc": {
    name: { "zh-CN": "NOAA SWPC", en: "NOAA SWPC", ja: "NOAA SWPC" },
    note: { "zh-CN": "OVATION 极光带预报", en: "OVATION auroral-oval forecast", ja: "OVATION のオーロラ帯の予報" },
  },
  "space.donki": {
    name: { "zh-CN": "NASA DONKI / OMNI", en: "NASA DONKI / OMNI", ja: "NASA DONKI / OMNI" },
    note: { "zh-CN": "**日球层空间天气**：DONKI 的 CME / 耀斑 / SEP / 行星际激波事件与 WSA-ENLIL 到达预报，OMNI2 历年太阳风；最近数日用 SWPC 实时数据补充，逐条标注来源", en: "**Heliospheric space weather**: DONKI events for CME, flares, SEP and interplanetary shocks, and WSA-ENLIL arrival forecasts, plus OMNI2 solar wind over the years. The most recent days are filled in with SWPC real-time data, and each item is labeled with its source", ja: "**太陽圏の宇宙天気**。DONKI の CME、フレア、SEP、惑星間衝撃波の事象と、WSA-ENLIL の到達予報、それに OMNI2 の年々の太陽風。直近の数日は SWPC のリアルタイムデータで補い、件ごとに出典を表示する" },
  },
  "space.gravity": {
    name: { "zh-CN": "NASA PDS 重力场（GRAIL GRGM1200A / MRO JGMRO_120F）", en: "NASA PDS gravity fields (GRAIL GRGM1200A / MRO JGMRO_120F)", ja: "NASA PDS 重力場（GRAIL GRGM1200A / MRO JGMRO_120F）" },
    note: { "zh-CN": "**月球与火星重力场**：球谐系数首次流式下载后缓存本地，合成 1° 自由空气异常与大地水准面（月球取前 180 阶，约 30 km 分辨率）", en: "**Lunar and Martian gravity fields**: spherical-harmonic coefficients are streamed once and then cached locally, and combined into a 1° free-air anomaly and geoid (the Moon uses the first 180 degrees, about 30 km resolution)", ja: "**月と火星の重力場**。球面調和係数を最初にストリームで取得して手元にキャッシュし、1° のフリーエア異常とジオイドを合成する（月は最初の 180 次、約 30 km の分解能）" },
  },
  "space.blackMarble": {
    name: { "zh-CN": "NASA GIBS / VIIRS Black Marble 2016", en: "NASA GIBS / VIIRS Black Marble 2016", ja: "NASA GIBS / VIIRS Black Marble 2016" },
    note: { "zh-CN": "**夜光 / 光污染**：2016 年度合成影像（**非实时灯光**），既作地图夜光栅格叠加，也供点位 5×5 像素亮度中位数采样与航天「天文观测工作台」的全球台址光污染批量统计。8-bit 调色灰度值、等级与 Bortle 均为**估算口径、非现场测量**；台址坐标取自半静态预设表（与地图「射电望远镜/天文台」图层同源）。该工作台另复用 MET Norway Sunrise 3.0 官方日月事件与 GGIP 本地天文历算（见「气象与海洋」分类），不新增第三方信源", en: "**Night lights / light pollution**: the 2016 annual composite (**not real-time lights**). It is both a night-light raster overlay on the map and the source for a 5×5-pixel median brightness sample at a point, and for batch light-pollution statistics of observatory sites worldwide in the space astronomy observing workbench. The 8-bit color-mapped grayscale, the grade and Bortle are all an **estimated basis, not a measurement taken on site**. Site coordinates come from a semi-static preset table (the same source as the map layer of radio telescopes and observatories). That workbench also reuses official sun and moon events from MET Norway Sunrise 3.0 and GGIP's local astronomical calendar (see the Weather & ocean category) and adds no new third-party source", ja: "**夜間の光 / 光害**。2016 年の年次合成画像（**リアルタイムの灯光ではない**）。地図に重ねる夜間光のラスターであり、地点での 5×5 ピクセルの輝度中央値の採取と、宇宙の天文観測ワークベンチにおける世界の観測地点の光害の一括統計にも使う。8-bit に階調を振ったグレー値、等級、Bortle は、いずれも**推定の基準であり、現場の測定ではない**。地点の座標は半静的な既定の表から取る（地図の「電波望遠鏡 / 天文台」レイヤーと同じ出所）。このワークベンチは、MET Norway Sunrise 3.0 の公式の太陽・月の事象と、GGIP の手元の天文暦も再利用する（「気象と海洋」の分類を参照）。新しい第三者のソースは増やさない" },
  },
  "space.de440": {
    name: { "zh-CN": "NASA/JPL DE440 行星星历（本地文件）", en: "NASA/JPL DE440 planetary ephemeris (local file)", ja: "NASA/JPL DE440 惑星天体暦（ローカルファイル）" },
    note: { "zh-CN": "**行星视位置**：太阳系九大天体的官方数值星历（覆盖 1849–2150 年，公有领域），以 skyfield **完全离线**计算——零网络、免密钥、不受代理波动影响。供天文观测工作台「行星天象」分区：视赤经赤纬（of-date）、地平高度方位、相位角/照亮比、Müller 近似视星等与星下点定位。119MB 星历文件已在「本地数据」页「航天」分组登记为「JPL DE440 行星星历」，支持**下载/检查更新/删除**（下载自 JPL NAIF，静态归档基本不会更新；下载后立即生效无需重启）。星历缺失时该分区降级为放置提示，其余功能不受影响。本机文件缺火星~冥王星的行星本体段，自动以**系统质心**口径兜底并在表格如实标注", en: "**Apparent positions of the planets**: the official numerical ephemeris of the nine major bodies of the solar system (covers 1849–2150, public domain), computed **fully offline** with skyfield — no network, no API key, and unaffected by proxy instability. Used by the Planetary phenomena section of the astronomy observing workbench: apparent right ascension and declination (of-date), altitude and azimuth on the horizon, phase angle and illuminated fraction, Müller approximate apparent magnitude, and the subsatellite point. The 119 MB ephemeris file is registered on the Local data page, in the Space group, as JPL DE440 planetary ephemeris, and supports **download, check for updates, and delete** (downloaded from JPL NAIF; a static archive that essentially does not change; it takes effect immediately after download, with no restart). If the ephemeris is missing, that section falls back to a notice telling you to place the file, and the other functions are unaffected. The local file lacks the planetary-body segments from Mars through Pluto and automatically falls back to a **system-barycenter** basis, which the table states plainly", ja: "**惑星の視位置**。太陽系の主要な 9 天体の公式の数値天体暦（1849–2150 年をカバー、パブリックドメイン）を、skyfield で**完全にオフライン**で計算する。ネットワークは不要、キーは不要、プロキシの揺らぎも受けない。天文観測ワークベンチの「惑星の天象」に使う。視赤経と赤緯（of-date）、地平座標の高度と方位、位相角と輝面比、Müller の近似視等級、直下点。119MB の天体暦ファイルは「ローカルデータ」のページの「宇宙」グループに「JPL DE440 惑星天体暦」として登録され、**ダウンロード、更新の確認、削除**ができる（JPL NAIF から取得する。静的なアーカイブで、基本的に更新されない。ダウンロードした直後に有効になり、再起動は不要）。天体暦がないとき、その区画はファイルを置くよう案内する表示に下がり、ほかの機能は影響を受けない。手元のファイルには火星から冥王星までの惑星本体のセグメントが欠けており、自動的に**系の重心**を基準にして補い、表にその旨をそのまま書く" },
  },
  "space.horizons": {
    name: { "zh-CN": "JPL Horizons（在线星历）", en: "JPL Horizons (online ephemeris)", ja: "JPL Horizons（オンライン天体暦）" },
    note: { "zh-CN": "**深空航天器与小天体**：旅行者 1/2 号、新视野号、先驱者 10/11 号、朱诺号、帕克、Psyche、露西号、JUICE、欧罗巴快船、OSIRIS-APEX、韦布、贝皮可伦坡号、太阳轨道器、罗曼太空望远镜，以及日地 L1/L2 的 SOHO、DSCOVR、Wind、ACE、IMAP、欧几里得共 **22 台**的日心 ICRF 位置矢量与**瞬时轨道根数（倾角、偏心率）**；月球 / 火星轨道器（LRO、Danuri、月船二号、MRO、奥德赛、火星快车、ExoMars TGO、希望号）取母星质心 ICRF 位置 + 速度（三次 Hermite 插值）；太阳系工作区按月预取 ±30 天窗口写盘后**本地插值**（限 2 路并发 + 30 分钟负缓存，播放期零上游请求）。另为卫星轨道根数离线拟合提供数据。免密钥官方接口；结果为**星历计算或预测，不是实时遥测**，部分任务在所选时间无星历", en: "**Deep-space spacecraft and small bodies**: heliocentric ICRF position vectors and **osculating orbital elements (inclination and eccentricity)** for Voyager 1 and 2, New Horizons, Pioneer 10 and 11, Juno, Parker, Psyche, Lucy, JUICE, Europa Clipper, OSIRIS-APEX, Webb, BepiColombo, Solar Orbiter, the Roman Space Telescope, and the Sun-Earth L1/L2 craft SOHO, DSCOVR, Wind, ACE, IMAP and Euclid, **22 craft in all**. Lunar and Mars orbiters (LRO, Danuri, Chandrayaan-2, MRO, Mars Odyssey, Mars Express, ExoMars TGO and Hope) use the parent body's barycentric ICRF position and velocity (cubic Hermite interpolation). The solar-system workspace prefetches a window of ±30 days each month, writes it to disk, and then **interpolates locally** (at most 2 requests at once, plus a 30-minute negative cache; no upstream requests while playing). It also supplies data for offline fitting of satellite orbital elements. An official API with no key. Results are an **ephemeris computation or a prediction, not real-time telemetry**. Some missions have no ephemeris at the selected time", ja: "**深宇宙の宇宙機と小天体**。ボイジャー 1 と 2、ニュー・ホライズンズ、パイオニア 10 と 11、ジュノー、パーカー、Psyche、ルーシー、JUICE、エウロパ・クリッパー、OSIRIS-APEX、ウェッブ、ベピコロンボ、ソーラー・オービター、ロマン宇宙望遠鏡、および太陽と地球の L1/L2 にある SOHO、DSCOVR、Wind、ACE、IMAP、ユークリッド、合わせて **22 機**について、日心の ICRF 位置ベクトルと**接触軌道要素（傾斜角と離心率）**を取る。月と火星の周回機（LRO、Danuri、チャンドラヤーン 2 号、MRO、マーズ・オデッセイ、マーズ・エクスプレス、ExoMars TGO、ホープ）は、母天体の重心の ICRF 位置と速度を取る（3 次の Hermite 補間）。太陽系ワークスペースは月ごとに ±30 日の窓を先に取り、ディスクへ書いたあと**手元で補間する**（同時は 2 本まで、加えて 30 分のネガティブキャッシュ。再生中の上流へのリクエストはゼロ）。衛星の軌道要素をオフラインで適合するためのデータも渡す。キー不要の公式 API。結果は**天体暦の計算または予測であり、リアルタイムのテレメトリではない**。選んだ時刻に天体暦がないミッションもある" },
  },
  "space.norad": {
    name: { "zh-CN": "NORAD 两行根数（地球轨道卫星 / 空间站）", en: "NORAD two-line elements (Earth-orbit satellites / space stations)", ja: "NORAD 二行軌道要素（地球周回の衛星 / 宇宙ステーション）" },
    note: { "zh-CN": "**地球轨道 76 个主要平台**：国际空间站、**中国空间站（天宫）**、哈勃、钱德拉、TESS、Terra / Aqua / Aura、Landsat 8/9、Suomi NPP、NOAA-20、GPM、SWOT、ICESat-2、哨兵-6、SDO；**中国 42 颗**（高分一至七号、资源一 / 三号、中巴 04 / 04A、海洋一 / 二号、陆地探测一号、高景、张衡一号、风云三 / 四号，以及悟空号、慧眼、墨子号；编号取自自然资源卫星遥感云服务平台的卫星目录并经 TLE 源按名称核对）；**日本 10 颗**（大地二 / 四号、GCOM-W1 / C、GOSAT 系列、向日葵 8 / 9 号、XRISM）；以及流星-M、电子-L、北极-M、AstroSat、XMM-牛顿等。数据为公开 NORAD 两行根数（与 CelesTrak 同源），经 tle.ivanstanojevic.me 的公开 JSON 接口逐颗取得并写入本地快照，上游不通时用最近一次快照；前端用 SGP4 传播并经岁差折回 ICRF，与 JPL Horizons 同刻向量比对约 0.3 km。导航星座与巨型星座不收录；轨道倾角取自根数。**精度约公里级，随根数老化下降，不是实时遥测**", en: "**76 major platforms in Earth orbit**: the International Space Station, the **Chinese Space Station (Tiangong)**, Hubble, Chandra, TESS, Terra / Aqua / Aura, Landsat 8/9, Suomi NPP, NOAA-20, GPM, SWOT, ICESat-2, Sentinel-6 and SDO; **42 Chinese satellites** (Gaofen-1 through Gaofen-7, Ziyuan-1 / Ziyuan-3, CBERS-04 / 04A, Haiyang-1 / Haiyang-2, LuTan-1, SuperView, Zhangheng-1, Fengyun-3 / Fengyun-4, plus Wukong, Huiyan and Micius; catalog numbers are taken from the satellite catalog of the natural-resources satellite remote-sensing cloud service platform and checked by name against the TLE source); **10 Japanese satellites** (Daichi-2 / Daichi-4, GCOM-W1 / C, the GOSAT series, Himawari-8 / 9 and XRISM); plus Meteor-M, Elektro-L, Arktika-M, AstroSat, XMM-Newton and others. The data are the public NORAD two-line elements (the same source as CelesTrak), fetched one craft at a time from the public JSON API at tle.ivanstanojevic.me and written into a local snapshot; if the upstream is unreachable, the most recent snapshot is used. The frontend propagates with SGP4 and precesses back to ICRF. Compared with a JPL Horizons vector at the same epoch, the difference is about 0.3 km. Navigation constellations and mega-constellations are not included. Inclination is taken from the elements. **Accuracy is on the order of kilometres, it falls as the elements age, and this is not real-time telemetry**", ja: "**地球周回の主要 76 プラットフォーム**。国際宇宙ステーション、**中国宇宙ステーション（天宮）**、ハッブル、チャンドラ、TESS、Terra / Aqua / Aura、Landsat 8/9、Suomi NPP、NOAA-20、GPM、SWOT、ICESat-2、Sentinel-6、SDO。**中国の 42 機**（Gaofen-1 から Gaofen-7、Ziyuan-1 / Ziyuan-3、CBERS-04 / 04A、Haiyang-1 / Haiyang-2、LuTan-1、SuperView、Zhangheng-1、風雲 3 号 / 4 号、ならびに悟空、慧眼、墨子。番号は自然資源衛星リモートセンシングのクラウドサービスプラットフォームの衛星目録から取り、TLE のソースで名称を照合する）。**日本の 10 機**（だいち 2 号 / 4 号、GCOM-W1 / C、GOSAT シリーズ、ひまわり 8 号 / 9 号、XRISM）。ならびにメテオール-M、エレクトロ-L、アルクティカ-M、AstroSat、XMM-ニュートンなど。データは公開の NORAD 二行軌道要素（CelesTrak と同一の源）で、tle.ivanstanojevic.me の公開 JSON API から 1 機ずつ取得し、手元のスナップショットへ書く。上流が不通のときは、直近のスナップショットを使う。フロントエンドは SGP4 で伝播し、歳差を戻して ICRF にする。同時刻の JPL Horizons のベクトルと比べると差は約 0.3 km。航法のコンステレーションと巨大コンステレーションは収録しない。軌道傾斜角は要素から取る。**精度はキロメートルの桁で、要素が古くなると下がり、リアルタイムのテレメトリではない**" },
  },
  "space.cneos": {
    name: { "zh-CN": "JPL CNEOS CAD（近地天体接近）", en: "JPL CNEOS CAD (near-Earth object close approaches)", ja: "JPL CNEOS CAD（地球近傍天体の接近）" },
    note: { "zh-CN": "**未来 60 天、距地球 0.05 AU 以内**的预测接近事件（可按小行星/彗星筛选），保留名义距离、3σ 最小/最大距离与时间不确定度；这是**接近记录，不代表撞击风险或预警**。上游零结果时返回空列表，界面显示「该范围内暂无返回记录」", en: "Predicted close-approach events **in the next 60 days and within 0.05 AU of Earth** (you can filter by asteroid or comet). The nominal distance, the 3σ minimum and maximum distance, and the time uncertainty are kept. These are **approach records. They do not represent impact risk or a warning**. When the upstream returns nothing, the list is empty and the UI shows that no records were returned in this range", ja: "**今後 60 日、地球から 0.05 AU 以内**の、予測された接近の事象（小惑星か彗星で絞り込める）。名目の距離、3σ の最小距離と最大距離、時刻の不確かさを残す。これは**接近の記録である。衝突のリスクや警報を意味しない**。上流が 0 件のときは空のリストを返し、画面はこの範囲に返された記録はまだない、と出す" },
  },
  "space.treks": {
    name: { "zh-CN": "NASA/JPL Solar System Treks（月球/火星 WMTS）", en: "NASA/JPL Solar System Treks (Moon/Mars WMTS)", ja: "NASA/JPL Solar System Treks（月 / 火星の WMTS）" },
    note: { "zh-CN": "月球 LRO WAC 全球镶嵌（约 100 米/像素）与火星 Viking MDIM 2.1 彩色镶嵌（约 232 米/像素），用于太阳系工作区的天体表面模式；**静态影像、非实时、非全球亚米级**，按天体真实半径构造椭球，叠加 LOLA / MOLA 实测高程网格", en: "The Moon LRO WAC global mosaic (about 100 m/pixel) and the Mars Viking MDIM 2.1 color mosaic (about 232 m/pixel), for body-surface mode in the solar-system workspace. **Static imagery, not real-time, and not global sub-metre**. An ellipsoid is built from the body's true radius, with measured LOLA / MOLA elevation grids overlaid", ja: "月の LRO WAC 全球モザイク（約 100 m/画素）と、火星の Viking MDIM 2.1 カラーモザイク（約 232 m/画素）。太陽系ワークスペースの天体表面モードに使う。**静的な画像であり、リアルタイムではなく、全球がサブメートルでもない**。天体の実際の半径で楕円体を作り、LOLA / MOLA の実測標高グリッドを重ねる" },
  },
  "space.sbdb": {
    name: { "zh-CN": "JPL SBDB（小天体轨道根数）", en: "JPL SBDB (small-body orbital elements)", ja: "JPL SBDB（小天体の軌道要素）" },
    note: { "zh-CN": "**太阳系工作区约 70 个根数目标**：9 颗矮行星、23 颗小行星、17 颗彗星与星际天体的日心黄道 J2000 吻切根数（scripts/build_solar_elements.py 离线生成快照随代码发布），前端二体开普勒传播（椭圆与双曲线）；25 颗行星卫星的平根数由 Horizons 两年窗口拟合。与 Horizons 真实矢量比对多数卫星角误差 < 1°，强摄动目标（如土卫七）误差较大，界面标注「根数传播（近似）」", en: "**About 70 element targets in the solar-system workspace**: osculating heliocentric ecliptic J2000 elements for 9 dwarf planets, 23 asteroids, and 17 comets and interstellar objects (an offline snapshot from scripts/build_solar_elements.py, shipped with the code). The frontend propagates two-body Kepler orbits, both ellipse and hyperbola. Mean elements for 25 planetary satellites are fit from a two-year Horizons window. Compared with true Horizons vectors, most satellites have an angular error under 1°. Strongly perturbed targets (such as Hyperion) have a larger error, and the UI labels them element propagation (approximate)", ja: "**太陽系ワークスペースの、約 70 の要素目標**。矮惑星 9、小惑星 23、彗星と恒星間天体 17 について、日心黄道の J2000 接触要素（scripts/build_solar_elements.py がオフラインで作ったスナップショットを、コードと一緒に配る）。フロントエンドは二体のケプラー伝播を行う（楕円と双曲線）。惑星の衛星 25 の平均要素は、Horizons の 2 年の窓から適合する。Horizons の真のベクトルと比べると、大半の衛星の角誤差は 1° 未満である。摂動の強い目標（ヒペリオンなど）は誤差が大きく、画面には「要素の伝播（近似）」と出す" },
  },
  "space.eyes": {
    name: { "zh-CN": "NASA Eyes on the Solar System（航天器模型）", en: "NASA Eyes on the Solar System (spacecraft models)", ja: "NASA Eyes on the Solar System（宇宙機モデル）" },
    note: { "zh-CN": "朱诺号、新视野号、Psyche、露西号、JUICE、欧罗巴快船、罗曼太空望远镜，以及国际空间站、哈勃、钱德拉、Terra / Aqua / Aura、Landsat、各火星 / 月球轨道器、日地 L1 / L2 探测器等共 40 个航天器 glTF 模型取自 eyes.nasa.gov 公开静态资产（Courtesy NASA/JPL-Caltech，VTAD 制作），经 gltf-transform 做 Draco 压缩、贴图缩到 1024 px 后随前端发布；按 JPL 图像使用政策署名 Courtesy NASA/JPL-Caltech，不暗示 NASA/JPL 背书。仅取模型，不复制其应用程序与星历二进制", en: "glTF models of 40 spacecraft in all — Juno, New Horizons, Psyche, Lucy, JUICE, Europa Clipper, the Roman Space Telescope, plus the International Space Station, Hubble, Chandra, Terra / Aqua / Aura, Landsat, the various Mars and Moon orbiters, Sun-Earth L1/L2 probes and others — taken from public static assets on eyes.nasa.gov (Courtesy NASA/JPL-Caltech, produced by VTAD). They are Draco-compressed with gltf-transform, textures are scaled to 1024 px, and then shipped with the frontend. Credited as Courtesy NASA/JPL-Caltech under the JPL Image Use Policy, with no implied endorsement by NASA or JPL. Only the models are taken; the application and the ephemeris binaries are not copied", ja: "ジュノー、ニュー・ホライズンズ、Psyche、ルーシー、JUICE、エウロパ・クリッパー、ロマン宇宙望遠鏡、ならびに国際宇宙ステーション、ハッブル、チャンドラ、Terra / Aqua / Aura、Landsat、それぞれの火星と月の周回機、太陽と地球の L1/L2 の探査機など、合わせて 40 機の glTF モデルを、eyes.nasa.gov の公開された静的アセットから取る（Courtesy NASA/JPL-Caltech、VTAD 制作）。gltf-transform で Draco 圧縮し、テクスチャを 1024 px に縮小してからフロントエンドに同梱する。JPL の画像利用ポリシーに従い Courtesy NASA/JPL-Caltech と表記し、NASA/JPL による推奨を示唆しない。取るのはモデルだけで、アプリケーションと天体暦のバイナリは複製しない" },
  },
  "space.nasa3d": {
    name: { "zh-CN": "NASA 3D Resources（航天器模型）", en: "NASA 3D Resources (spacecraft models)", ja: "NASA 3D Resources（宇宙機モデル）" },
    note: { "zh-CN": "旅行者、先驱者、帕克太阳探测器、韦布望远镜、OSIRIS-REx（用于 OSIRIS-APEX）的官方 glTF 模型（NASA/JPL-Caltech，公有领域）；目录页「旅行者的伟大旅程」线框由 Voyager Probe (A) 离线提取", en: "Official glTF models of Voyager, Pioneer, the Parker Solar Probe, the Webb telescope and OSIRIS-REx (used for OSIRIS-APEX) (NASA/JPL-Caltech, public domain). The wireframe on the catalog page Voyager's grand tour is extracted offline from Voyager Probe (A)", ja: "ボイジャー、パイオニア、パーカー・ソーラー・プローブ、ウェッブ宇宙望遠鏡、OSIRIS-REx（OSIRIS-APEX に使う）の公式 glTF モデル（NASA/JPL-Caltech、パブリックドメイン）。目録ページ「ボイジャーの偉大な旅」のワイヤーフレームは、Voyager Probe (A) からオフラインで取り出す" },
  },
  "space.usgsAstro": {
    name: { "zh-CN": "USGS Astrogeology（行星全球镶嵌图 · 地名）", en: "USGS Astrogeology (planetary global mosaics · place names)", ja: "USGS Astrogeology（惑星の全球モザイク · 地名）" },
    note: { "zh-CN": "**卫星 / 矮行星近景球贴图**：木卫一至四、土卫二至五与土卫八、土卫六、火卫一、海卫一、冥王星、冥卫一、谷神星 14 幅全球镶嵌图（公有领域，经 PDS 影像节点镜像下载并缩至 2048×1024，`backend/scripts/build_moon_textures.py`）；以及月球 / 火星约 1000 个 **IAU 地名**（行星命名表，`backend/scripts/build_surface_names.py`）。贴图覆盖与分辨率随任务而异，土卫六为红外波段镶嵌", en: "**Close-range globe textures for satellites and dwarf planets**: 14 global mosaics — Jupiter I through IV, Saturn II through V and Saturn VIII, Saturn VI, Phobos, Triton, Pluto, Charon and Ceres (public domain, downloaded from a mirror of the PDS imaging node and scaled to 2048×1024, `backend/scripts/build_moon_textures.py`) — plus about 1,000 **IAU place names** for the Moon and Mars (the planetary nomenclature table, `backend/scripts/build_surface_names.py`). Texture coverage and resolution vary by mission. Titan is an infrared-band mosaic", ja: "**衛星と矮惑星の、近景の球テクスチャ**。全球モザイク 14 枚。木星 I から IV、土星 II から V と土星 VIII、土星 VI、フォボス、トリトン、冥王星、カロン、ケレス（パブリックドメイン。PDS 画像ノードのミラーから取得し、2048×1024 に縮小。`backend/scripts/build_moon_textures.py`）。ならびに月と火星の約 1000 の **IAU 地名**（惑星の命名表。`backend/scripts/build_surface_names.py`）。テクスチャのカバレッジと分解能はミッションによって異なる。タイタンは赤外バンドのモザイクである" },
  },
  "space.celestial": {
    name: { "zh-CN": "d3-celestial 星座连线", en: "d3-celestial constellation lines", ja: "d3-celestial の星座の連結線" },
    note: { "zh-CN": "IAU 88 星座连线与中文名（© Olaf Frohn，BSD-3-Clause），太阳系工作区星座图层使用；与 HYG 星点共用 J2000 天球", en: "Lines for the 88 IAU constellations, with Chinese names (© Olaf Frohn, BSD-3-Clause), used by the constellation layer in the solar-system workspace. They share the J2000 celestial sphere with the HYG star points", ja: "IAU の 88 星座の連結線と中国語名（© Olaf Frohn、BSD-3-Clause）。太陽系ワークスペースの星座レイヤーで使う。HYG の星点と J2000 の天球を共有する" },
  },
  "space.macrostrat": {
    name: { "zh-CN": "Macrostrat", en: "Macrostrat", ja: "Macrostrat" },
    note: { "zh-CN": "全球地质图与分层地质柱，标准地质配色", en: "A global geologic map and stratigraphic columns, in standard geologic colors", ja: "世界の地質図と層序柱状図。標準の地質の配色" },
  },
  "sim.hazards": {
    name: { "zh-CN": "核打击 / 地震 / 洪水 / 海啸 / 野火 / 风暴", en: "Nuclear strike / earthquake / flood / tsunami / wildfire / storm", ja: "核攻撃 / 地震 / 洪水 / 津波 / 山火事 / 嵐" },
    note: { "zh-CN": "基于公开发表的效应标度律自行计算，外部数据源均为增强项而非前置条件", en: "Computed in-house from published effect scaling laws. External data sources are enhancements, not prerequisites", ja: "公開された効果のスケーリング則に基づいて、自ら計算する。外部のデータソースはいずれも補強であり、前提条件ではない" },
  },
  "broadcast.radioBrowser": {
    name: { "zh-CN": "Radio-Browser", en: "Radio-Browser", ja: "Radio-Browser" },
    note: { "zh-CN": "全球电台点，多镜像容错（de2/de1/fr1/nl1/at1）", en: "Radio stations worldwide, with failover across several mirrors (de2/de1/fr1/nl1/at1)", ja: "世界のラジオ局。複数のミラーで切り替える（de2/de1/fr1/nl1/at1）" },
  },
  "broadcast.iptv": {
    name: { "zh-CN": "iptv-org / Free-TV", en: "iptv-org / Free-TV", ja: "iptv-org / Free-TV" },
    note: { "zh-CN": "网络电视频道目录", en: "A directory of internet-television channels", ja: "インターネットテレビのチャンネル目録" },
  },
  "broadcast.kiwisdr": {
    name: { "zh-CN": "KiwiSDR", en: "KiwiSDR", ja: "KiwiSDR" },
    note: { "zh-CN": "全球短波接收机，可远程调谐", en: "Shortwave receivers worldwide, which can be tuned remotely", ja: "世界の短波受信機。遠隔で同調できる" },
  },
  "broadcast.shoutcast": {
    name: { "zh-CN": "Shoutcast", en: "Shoutcast", ja: "Shoutcast" },
    note: { "zh-CN": "部分电台音频流", en: "Audio streams for some stations", ja: "一部の局の音声ストリーム" },
  },
  "admin.naturalEarth": {
    name: { "zh-CN": "Natural Earth", en: "Natural Earth", ja: "Natural Earth" },
    note: { "zh-CN": "国家边界、省/州界", en: "Country borders, and province and state boundaries", ja: "国境と、省および州の境界" },
  },
  "admin.gadm": {
    name: { "zh-CN": "GADM", en: "GADM", ja: "GADM" },
    note: { "zh-CN": "全球行政区划边界（国/省/市/县四级，GeoJSON），免密钥。**边界系第三方整理，不构成官方领土主张，仅作参考图层**；各国可用层级不同", en: "Global administrative boundaries (country, province, city and county — four levels, GeoJSON); no API key. **The boundaries were compiled by a third party. They do not constitute an official territorial claim and are only a reference layer**. Which levels are available differs by country", ja: "世界の行政区画の境界（国、省、市、県の 4 段階。GeoJSON）。キー不要。**境界は第三者が整理したものであり、公式の領土の主張を構成せず、参照用のレイヤーにすぎない**。使える階層は国によって異なる" },
  },
  "admin.worldpop": {
    name: { "zh-CN": "WorldPop", en: "WorldPop", ja: "WorldPop" },
    note: { "zh-CN": "全球 100m 高分辨率人口**栅格**目录（DOI/许可/下载链接），免密钥。**只提供下载链接、不提供按经纬度取人口值**；数据是随机森林 dasymetric **模型估算**，不是普查登记数", en: "A catalog of global 100 m high-resolution population **rasters** (DOI, license and download links); no API key. **It only provides download links. It does not return a population value for a latitude and longitude**. The data are random-forest dasymetric **model estimates**, not census registration counts", ja: "世界の 100 m 高分解能の人口**ラスター**の目録（DOI、ライセンス、ダウンロードのリンク）。キー不要。**出すのはダウンロードのリンクだけで、経緯度から人口の値は取れない**。データはランダムフォレストによる dasymetric の**モデル推定**であり、センサスの登録数ではない" },
  },
  "admin.ghsl": {
    name: { "zh-CN": "GHSL（全球人居栅格）", en: "GHSL (global human-settlement rasters)", ja: "GHSL（全球の人間居住ラスター）" },
    note: { "zh-CN": "Copernicus 全球人口/建成区栅格（COG 下载）。**无机器可读目录**，本平台仅登记入口与状态，不做在线查询；与现有的 NASA SEDAC GPW 人口栅格图层是同类可替代产品", en: "Copernicus global population and built-up rasters (COG download). **There is no machine-readable catalog**. This platform only registers the entry point and the status, and does not query it online. It is a similar product that can stand in for the existing NASA SEDAC GPW population raster layer", ja: "Copernicus の全球の人口と市街地のラスター（COG のダウンロード）。**機械が読める目録はない**。本プラットフォームは入口と状態を登録するだけで、オンラインでは照会しない。既存の NASA SEDAC GPW の人口ラスターレイヤーと同種で、代わりに使える製品である" },
  },
  "admin.census": {
    name: { "zh-CN": "US Census", en: "US Census", ja: "US Census" },
    note: { "zh-CN": "美国州/县**官方十年普查**人口（2020，权威矢量统计），需免费 CENSUS_API_KEY。**仅美国**；未配置密钥时界面如实显示「未配置密钥」", en: "**Official decennial census** population for U.S. states and counties (2020; authoritative vector statistics). A free CENSUS_API_KEY is required. **United States only**. When no key is configured, the UI honestly shows that no key is configured", ja: "米国の州と郡の、**公式の 10 年ごとのセンサス**人口（2020 年。権威のあるベクター統計）。無料の CENSUS_API_KEY が必要。**米国だけ**。キーを設定していないときは、画面はキー未設定とそのまま出す" },
  },
  "admin.macrostrat": {
    name: { "zh-CN": "Macrostrat", en: "Macrostrat", ja: "Macrostrat" },
    note: { "zh-CN": "地质图与地层柱（同上，太空与科研栏亦引用）", en: "Geologic map and stratigraphic column (the same source as above; also cited under Space & research)", ja: "地質図と層序柱状図（上と同じ。宇宙と研究の欄でも参照している）" },
  },
  "admin.nominatim": {
    name: { "zh-CN": "Nominatim", en: "Nominatim", ja: "Nominatim" },
    note: { "zh-CN": "地名搜索与逆地理编码代理；「搜索全部源」模式下与 Photon、GeoNames、OpenCage 并行聚合去重（本机外呼多镜像并行提速），单源失败不影响其他源", en: "A proxy for place-name search and reverse geocoding. In search-all-sources mode it aggregates and deduplicates in parallel with Photon, GeoNames and OpenCage (outbound calls from this machine hit several mirrors in parallel, which speeds them up). One source failing does not affect the others", ja: "地名検索と逆ジオコーディングのプロキシ。「すべてのソースを検索」では、Photon、GeoNames、OpenCage と並列に集約し、重複を除く（この端末からの外向きの呼び出しは、複数のミラーを並列にして速くする）。1 つのソースが失敗しても、ほかには影響しない" },
  },
  "admin.photon": {
    name: { "zh-CN": "Photon（Komoot）", en: "Photon (Komoot)", ja: "Photon（Komoot）" },
    note: { "zh-CN": "免密钥的地名正向/反向地理编码，作为多源聚合链路的一员与 Nominatim 互补", en: "Forward and reverse geocoding of place names with no API key. One member of the multi-source chain, complementing Nominatim", ja: "キー不要の、地名の順ジオコーディングと逆ジオコーディング。複数ソースを束ねる流れの一員で、Nominatim を補う" },
  },
  "admin.opencage": {
    name: { "zh-CN": "OpenCage 地理编码", en: "OpenCage geocoding", ja: "OpenCage ジオコーディング" },
    note: { "zh-CN": "正向/反向地理编码，需免费 OPENCAGE_API_KEY（2500 次/天）。**第三方数据，地址与边界来自 OSM 等贡献者，不构成官方领土主张**；confidence 是置信度(0~10)非精度米数；无结果与上游失败是两回事", en: "Forward and reverse geocoding. A free OPENCAGE_API_KEY is required (2,500 calls per day). **Third-party data. Addresses and boundaries come from contributors such as OSM and do not constitute an official territorial claim**. confidence is a confidence score (0–10), not a precision in metres. No results and an upstream failure are two different things", ja: "順ジオコーディングと逆ジオコーディング。無料の OPENCAGE_API_KEY が必要（1 日 2,500 回）。**第三者のデータである。住所と境界は OSM などの貢献者に由来し、公式の領土の主張を構成しない**。confidence は信頼度（0〜10）であり、精度をメートルで表したものではない。結果がないことと、上流が失敗することは別である" },
  },
  "admin.geonames": {
    name: { "zh-CN": "GeoNames", en: "GeoNames", ja: "GeoNames" },
    note: { "zh-CN": "全球地名与地理要素 gazetteer：名称搜索、地图中心附近居民点、要素类别与地名详情（含行政层级、要素类型、人口/海拔参考值和 GeoNames ID）。需免费用户名；10,000 credits/日、1,000 credits/小时。人口与坐标为参考记录，不是普查或官方边界；按 CC BY 4.0 署名 GeoNames", en: "A global gazetteer of place names and geographic features: name search, populated places near the map center, feature class, and place-name detail (including the admin hierarchy, feature type, population and elevation reference values, and the GeoNames ID). A free username is required; 10,000 credits per day and 1,000 credits per hour. Population and coordinates are reference records, not a census or an official boundary. Attribute GeoNames under CC BY 4.0", ja: "世界の地名と地理的地物の gazetteer。名称の検索、地図の中心付近の集落、地物の分類、地名の詳細（行政の階層、地物の種類、人口と標高の参考値、GeoNames ID を含む）。無料のユーザー名が必要。1 日 10,000 credits、1 時間 1,000 credits。人口と座標は参考の記録であり、センサスや公式の境界ではない。CC BY 4.0 に従い GeoNames を表示する" },
  },
  "admin.mledoze": {
    name: { "zh-CN": "mledoze/countries", en: "mledoze/countries", ja: "mledoze/countries" },
    note: { "zh-CN": "国家元数据", en: "Country metadata", ja: "国のメタデータ" },
  },
};
