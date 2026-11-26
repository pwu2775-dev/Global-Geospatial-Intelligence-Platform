# GGIP 多语言术语表（i18n Glossary）

界面支持三种语言：**简体中文（zh-CN，基准语言）**、**English（en）**、**日本語（ja）**。
通用翻译键以 `frontend/src/i18n/locales/zh-CN.ts` 为基准。按实体 ID 维护的三语目录在 `frontend/src/i18n/catalogs/`。通用文案缺失时回退中文并在开发环境告警。

本表用于维护一致性，尤其是**带专业含义的术语**（军标、气象、天文、航空、海事）。
规则：**拿不准就保留英文原名或缩写**，不要按字面臆造译名；新增译法先登记在此再改语言包。

---

## 1. 产品与通用概念

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 全球地理情报平台 | Global Geospatial Intelligence Platform | グローバル地理空間情報プラットフォーム | 产品全名，缩写 GGIP 三语一致 |
| 界面语言 | Interface language | インターフェース言語 | |
| 界面风格 | UI style | UI スタイル | |
| 主题 | Theme | テーマ | |
| 强调色 | Accent color | アクセントカラー | |
| 外观 | Appearance | 外観 | |
| 恢复默认外观 | Reset default appearance | デフォルト外観に戻す | |
| 数据源与覆盖 | Data Sources & Coverage | データソースとカバレッジ | |
| 关于 | About | このプロジェクトについて | |
| 图层 | Layers | レイヤー | |
| 状态栏 | Status bar | ステータスバー | |
| 侧栏 | Sidebar | サイドバー | |
| 顶栏 | Header | ヘッダー | |
| 右键菜单 | Context menu | コンテキストメニュー | 第 2 期 |

## 2. 地图与地理

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 底图 | Basemap | ベースマップ | |
| 历史底图 | Historical basemap | 歴史ベースマップ | |
| 墨卡托投影 | Mercator projection | メルカトル図法 | |
| 三维地球 | 3D globe | 3D 地球 | |
| 行星轨道 | Planetary orbit | 惑星軌道 | |
| 星下点 / 太阳直射点 | Subsatellite point / Subsolar point | 直下点 / 太陽直下点 | 天文术语，保留「直下点」 |
| 晨昏线 | Terminator | 明暗境界線 | |
| 分层设色地形 | Hypsometric tint | 段彩地形 | 地形学术语 |
| 地形阴影（晕渲） | Hillshade | 陰影起伏（ヒルシェード） | |
| 等高线 | Contours | 等高線 | |
| 经纬网 / UTM / MGRS | Graticule / UTM / MGRS | 経緯線網 / UTM / MGRS | UTM、MGRS 三语均保留缩写 |
| 时区区划 | Time zones | タイムゾーン | |
| 专属经济区（EEZ） | Exclusive Economic Zone (EEZ) | 排他的経済水域（EEZ） | 保留 EEZ 缩写 |

## 3. 航空 / 海事

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| ADS-B | ADS-B | ADS-B | 三语一致，不翻译 |
| AIS | AIS | AIS | 三语一致，不翻译 |
| 呼号 | Callsign | コールサイン | |
| 飞行情报区（FIR） | Flight Information Region (FIR) | 飛行情報区（FIR） | 保留 FIR |
| SIGMET | SIGMET | SIGMET | 航空危险天气报，三语一致 |
| METAR | METAR | METAR | 例行航空天气报，三语一致 |
| 飞行类别（VFR/MVFR/IFR/LIFR） | Flight category (VFR/MVFR/IFR/LIFR) | 飛行カテゴリ（VFR/MVFR/IFR/LIFR） | 缩写不译 |
| 航路航点 | Airway waypoint | 航空路ウェイポイント | |
| 导航台（VOR/DME/NDB/TACAN） | Navaid (VOR/DME/NDB/TACAN) | 航法施設（VOR/DME/NDB/TACAN） | 缩写不译 |
| 港口 | Port | 港湾 | |
| 在港船舶 | Vessels in port | 入港船舶 | |
| 海运要冲 | Maritime chokepoint | 海上チョークポイント | |

## 4. 气象 / 海洋

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 风场 | Wind field | 風場（風の場） | |
| 海流 | Ocean current | 海流 | |
| 海浪 / 浪高 | Waves / Wave height | 波浪 / 波高 | |
| 海冰浓度 | Sea ice concentration | 海氷濃度 | |
| 降水 | Precipitation | 降水 | |
| 气温（2m） | Temperature (2m) | 気温（2m） | |
| 海平面气压 | Mean sea level pressure | 海面気圧 | |
| 探空（Skew-T） | Sounding (Skew-T) | 高層観測（Skew-T） | Skew-T 保留 |
| 台风 / 飓风 | Typhoon / Hurricane | 台風 / ハリケーン | |
| 静止卫星云图 | Geostationary satellite imagery | 静止衛星雲画像 | |
| 有效波高 | Significant wave height | 有義波高 | |
| 潮汐 / 验潮站 | Tides / Tide gauge | 潮汐 / 検潮所 | |

## 5. 航天 / 天文

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 在轨航天器 | Orbital spacecraft | 軌道上の宇宙機 | |
| 轨道根数（TLE） | Orbital elements (TLE) | 軌道要素（TLE） | TLE 不译 |
| 两行根数 | Two-Line Element (TLE) | 二行軌道要素（TLE） | |
| 星历 | Ephemeris | 天体暦 | |
| 深空探测器 | Deep-space probe | 深宇宙探査機 | |
| 日球层 | Heliosphere | 太陽圏 | |
| 拉格朗日点 | Lagrange point | ラグランジュ点 | |
| 小行星带 / 柯伊伯带 / 奥尔特云 | Asteroid belt / Kuiper belt / Oort cloud | 小惑星帯 / カイパーベルト / オールトの雲 | |
| 近地天体（NEO） | Near-Earth Object (NEO) | 地球近傍天体（NEO） | |
| 空间天气 | Space weather | 宇宙天気 | |
| 相位角 / 照亮比 | Phase angle / Illuminated fraction | 位相角 / 輝面比 | |
| 视星等 | Apparent magnitude | 視等級 | |
| 赤经 / 赤纬 | Right ascension / Declination | 赤経 / 赤緯 | |
| 星座 | Constellation | 星座 | |
| 重力场（球谐系数） | Gravity field (spherical harmonics) | 重力場（球面調和係数） | |

## 6. 军事 / 情报

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 军标（战术标绘） | Military symbology (tactical plotting) | 軍用シンボル（戦術標定） | 保留「軍用シンボル」 |
| 战线 / 前线 | Frontline | 前線 | |
| 冲突区 | Conflict zone | 紛争地域 | |
| 军事基地 | Military base | 軍事基地 | |
| 防空识别区（ADIZ） | Air Defense Identification Zone (ADIZ) | 防空識別圏（ADIZ） | 保留 ADIZ |
| 开源情报（OSINT） | Open-source intelligence (OSINT) | オープンソース情報（OSINT） | 保留 OSINT |
| 僵尸网络 C2 | Botnet C2 | ボットネット C2 | C2 不译 |
| 制裁名单 | Sanctions list | 制裁リスト | |
| 信源异常 | Source errors | ソース異常 | |

## 7. 遥感 / 生态 / 能源

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 真彩影像 | True color imagery | トゥルーカラー画像 | |
| 地表覆盖 | Land cover | 土地被覆 | |
| 植被指数（NDVI） | Vegetation index (NDVI) | 植生指数（NDVI） | 保留 NDVI |
| 观测密度 | Observation density | 観測密度 | |
| 分层地质柱 | Stratigraphic column | 層序柱状図 | 地质学术语 |
| 输电线网 / 变电站 | Transmission grid / Substation | 送電網 / 変電所 | |
| 海底光缆 | Submarine cable | 海底ケーブル | |
| 核电站 | Nuclear power plant | 原子力発電所 | |
| 太阳能电站 | Solar power plant | 太陽光発電所 | |

## 8. 灾害推演

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 灾害与事件推演 | Disaster & event simulation | 災害・事象推演 | |
| 核打击 | Nuclear strike | 核攻撃 | |
| 海啸 | Tsunami | 津波 | |
| 野火 | Wildfire | 山火事 | |
| 风暴 | Storm | 嵐 | |
| 疏散推演 | Evacuation simulation | 避難シミュレーション | |
| 毁伤评估 | Damage assessment | 被害評価 | |

---

## 9. 未定 / 保留英文原名的术语

以下术语目前**刻意保留英文原名或缩写**，不强行译出，以免误导：

- `ADS-B`、`AIS`、`SIGMET`、`METAR`、`TLE`、`SGP4`、`NDVI`、`EEZ`、`ADIZ`、`FIR`
- `C2`（僵尸网络命令控制）
- `Skew-T`、`LOD1`
- 第三方数据源名（OpenStreetMap、NASA GIBS、GDELT、KiwiSDR、Tianditu、National Geomatics Center of China …）保留原名；国土地理院英文使用 Geospatial Information Authority of Japan。
- `Rocket Lab Launch Complex 1` 的日文目录保留项目原有英文设施名。
- `LandSpace`、`iSpace`、`Blue Origin`、`Rocket Lab`、`SpaceX`、`United Launch Alliance` 在日文机构目录中保留英文品牌名。
- `QWeather`、`SASClouds` 用于密钥面板的英日信源标题，保留提供方标识。
- 月球和火星地貌标注在英日界面采用 IAU 正式原名。任务目录中 `Beresheet` 与 `Schiaparelli EDM` 沿用英文任务名。见 [USGS 行星地名录](https://www.usgs.gov/tools/gazetteer-planetary-nomenclature)。
- 图层 id、状态码、API 端点：不翻译，界面翻译靠 id → 键映射

## 10. 维护约定

科研设施日文目录保留 Deep Space Communications Complex 各站及 Qitai、Jiamusi、Kashi、Lenghu Saiteng 等站的英文名称。FAST、LOFAR、TESS、LAMOST 等沿用设施或项目缩写。

1. 新增术语先在本表登记三语对照，再写进 `frontend/src/i18n/locales/*.ts`。
2. 中文为基准：`zh-CN.ts` 是键的 truth source，英/日只写差异。
3. 专有名词使用通行译名或机构自用名称。保留设施编号、数据集标识和产品缩写。
4. 拿不准的专业术语保留英文并在此表「未定」区记录，等确认后再补译名。

## 11. 第 5 期新增目录术语

| 中文 | English | 日本語 | 依据 |
| --- | --- | --- | --- |
| 拜科努尔航天发射场 | Baikonur Cosmodrome | バイコヌール宇宙基地 | [JAXA 国际空间站 FAQ](https://humans-in-space.jaxa.jp/faq/detail/000448.html) |
| 肯尼迪航天中心 LC-39A | Kennedy Space Center LC-39A | ケネディ宇宙センター LC-39A | [JAXA 国际空间站 FAQ](https://humans-in-space.jaxa.jp/faq/detail/000448.html)、[NASA 发射台历史](https://www.nasa.gov/news-release/nasa-signs-agreement-with-spacex-for-use-of-historic-launch-pad-2/) |
| 种子岛宇宙中心 | Tanegashima Space Center | 種子島宇宙センター | [JAXA 设施介绍](https://www.jaxa.jp/about/centers/tnsc/index_j.html) |
| 隼鸟 2 号 | Hayabusa2 | はやぶさ2 | [JAXA 发射记录](https://www.isas.jaxa.jp/missions/spacecraft/current/hayabusa2.html) |
| 工具授权 | Tool permissions | ツールの権限 | 智能体授权矩阵 |
| 昴星团望远镜 | Subaru Telescope | すばる望遠鏡 | [国立天文台](https://www.nao.ac.jp/research/telescope/subaru.html) |
| 阿塔卡马大型毫米波／亚毫米波阵列 | ALMA | アルマ望遠鏡（ALMA） | [国立天文台](https://www.nao.ac.jp/research/telescope/alma.html) |
| 地图聚焦 | Map focus | 地図フォーカス | 智能体地图推送 |
| 建筑轮廓 | Building footprint | 建物の輪郭 | OSM 查询预设 |
| 静海基地（阿波罗 11 号） | Tranquility Base · Apollo 11 | 静かの基地（アポロ11号） | [NASA 阿波罗着陆记录](https://nssdc.gsfc.nasa.gov/planetary/lunar/apolloland.html) |
