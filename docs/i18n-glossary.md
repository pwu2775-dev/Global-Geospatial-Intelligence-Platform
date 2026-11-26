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
| 生物多样性 | Biodiversity | 生物多様性 | 生物面板 |
| 物种 / 学名 | Species / Scientific name | 種 / 学名 | 学名保留拉丁名 |
| 俗名 | Vernacular name | 俗名 | |
| 分类联想 | Taxon suggest | 分類連想 | GBIF 面板 |
| 阶元（界门纲目科属种） | Rank (kingdom/phylum/class/order/family/genus/species) | 階級（界・門・綱・目・科・属・種） | GBIF 分类链 |
| 规范名 | Canonical name | 正基準名 | |
| 下级分类 | Subordinate taxa | 下位分類 | |
| 出现记录 | Occurrence records | 出現記録 | |
| 栖息地 | Habitat | 生息地 | |
| 入侵种 | Invasive species | 外来侵入種 | |
| 物候 | Phenology | フェノロジー | |
| IUCN 红色名录 | IUCN Red List | IUCN レッドリスト | 等级：低懸念 LC／準絶滅危惧 NT／危急 VU／絶滅危惧 EN／近絶滅 CR／野生絶滅 EW／絶滅 EX／データ不足 DD／未評価 NE |
| 采样强度 | Sampling effort | サンプリング強度 | 分面口径 |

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

## 12. 核打击推演面板（第 6 期新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 爆心 / 爆心位置 | Ground zero | 爆心 | |
| 当量 | Yield | 威力 | 核当量 |
| 千吨 / 兆吨 | kiloton (kt) / megaton (Mt) | キロトン / メガトン | 缩写三语一致 |
| 空中起爆 / 接触地爆 | Air burst / Surface burst | 空中爆発 / 地表爆発 | |
| 起爆高度 | Burst height | 起爆高度 | |
| 冲击波超压 | Blast overpressure | 爆風過圧 | psi 缩写保留 |
| 火球 | Fireball | 火球 | |
| 蘑菇云 / 爆云 | Mushroom cloud | 爆雲 / キノコ雲 | 面板用「爆云」 |
| 云底 / 云顶 / 云冠 / 菌柄 | Cloud base / top / cap / stem | 雲底 / 雲頂 / キャップ / ステム | |
| 弹坑 | Crater | クレーター | |
| 热辐射 | Thermal radiation | 熱放射 | |
| 一/二/三度烧伤 | First-/second-/third-degree burns | 一度/二度/三度熱傷 | 日文用「熱傷」（医学标准） |
| 早期核辐射 | Initial nuclear radiation | 初期核放射線 | |
| 放射性沉降 / 落尘 | Radioactive fallout | 放射性降下物（フォールアウト） | |
| 剂量率 | Dose rate | 線量率 | |
| 裂变份额 / 聚变份额 | Fission fraction / Fusion fraction | 核分裂割合 / 核融合割合 | |
| Way-Wigner 衰减规律 | Way-Wigner decay rule | Way-Wigner 減衰則 | 专有名保留 |
| 下风向 / 羽流 | Downwind / Plume | 風下 / プルーム | |
| 大气透过率 | Atmospheric transmissivity | 大気透過率 | |
| 地形通视 / 地形遮蔽 | Terrain line-of-sight / Terrain shielding | 地形通視 / 地形遮蔽 | |
| 估计死亡 / 估计受伤 | Estimated fatalities / injuries | 推定死亡者 / 推定負傷者 | |
| 次生火灾风险 | Secondary fire risk | 二次火災リスク | |
| 毁伤等级：全毁/严重破坏/中度破坏/轻度破坏/玻璃破损/完好 | Total destruction / Severe / Moderate / Light damage / Broken glass / Intact | 全壊 / 重大損壊 / 中程度の損壊 / 軽度の損壊 / ガラス破損 / 無損傷 | 后端枚举 id→译名映射 |
| 暴露人口 | Exposed population | 暴露人口 | |

## 13. 详情面板台风分支（detailPanelUi）

后端 /osint/cyclones 下发的 catname / basin_zh / dir_zh 为中文；前端改用枚举 id（category 等级代码、basin 海域代码、dir_deg 角度）查 `frontend/src/i18n/catalogs/detailPanelUi.ts` 取名，查不到 id 回退后端原文。

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 热带气旋 | Tropical cyclone | 熱帯低気圧 | 代码 TC 兜底项 |
| 热带低压 | Tropical depression | 熱帯低気圧（TD） | 代码 TD；日文加 TD 缩写与 TC 项区分 |
| 热带风暴 | Tropical storm | 熱帯嵐 | 代码 TS |
| 一级～五级飓风 | Category 1–5 hurricane | カテゴリー1～5 ハリケーン | Saffir-Simpson 1–5 |
| 西北太平洋 | NW Pacific | 北西太平洋 | 海域代码 WP |
| 东北太平洋 | NE Pacific | 北東太平洋 | EP |
| 中太平洋 | Central Pacific | 中部太平洋 | CP |
| 北大西洋 | North Atlantic | 北大西洋 | NA / AL |
| 北印度洋 | North Indian Ocean | 北インド洋 | NI / IO |
| 南印度洋 | South Indian Ocean | 南インド洋 | SI |
| 南太平洋 | South Pacific | 南太平洋 | SP |
| 南大西洋 | South Atlantic | 南大西洋 | SA |
| 十六方位（北～北北西） | N / NNE / NE / ENE / E / ESE / SE / SSE / S / SSW / SW / WSW / W / WNW / NW / NNW | 北 / 北北東 / 北東 / 東北東 / 東 / 東南東 / 南東 / 南南東 / 南 / 南南西 / 南西 / 西南西 / 西 / 西北西 / 北西 / 北北西 | 与后端 _COMPASS16 同角度分档（dir_deg → 22.5° 一档） |

## 13. 天文观测工作台（AstroTopic 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 暗窗 | Dark window | 暗窩 | 天文夜内无晨昏蒙影干扰的观测时段；「窩」为日语字形取舍：日语天文圈惯用「ダークタイム」，此处选汉字「暗窩」保持表意一致 |
| 晨昏蒙影 | Twilight | 薄明 | 民用/航海/天文薄明 = civil/nautical/astronomical twilight |
| 天文昏影终 / 天文晨影始 | Astronomical dusk end / dawn start | 天文薄明終 / 天文薄明始 | |
| 观星指数 | Stargazing index | 観星指数 | |
| 宜观星（夜） | Good stargazing night | 観星適夜 | 组合条件口径：暗窗 ∩ 月照 ≤25% ∩ 云量 ≤30% |
| 新月窗口 | New-moon window | 新月期間 | |
| 原始暗夜 / 乡村暗区 / 县域辉光 / 城市近郊辉光 / 城市核心亮区 | Pristine dark sky / Rural dark zone / County glow / Suburban glow / Urban core bright zone | 原始暗夜 / 農村暗域 / 町域グロー / 市郊グロー / 都市中心明域 | 光污染五级后端中文枚举 → 稳定 id 映射（pristine/rural/county/suburban/urbanCore） |
| 星下点 | Subpoint | 星下点 | 天体正对地面的地理位置 |
| 系统质心 / 行星本体 | System barycenter / Planet body | 系重心 / 惑星本体 | DE440 星历两种中心口径；日语「重心」取天力学惯用 |
| 视星等 / 星等 | Apparent magnitude | 視等級 / 等級 | |
| 赤经 / 赤纬 | RA / Dec（赤経 / 赤緯） | 赤経 / 赤緯 | en 用天文缩写 RA/Dec |
| 月龄 | Moon age | 月齢 | |
| 娥眉月 / 盈凸月 / 亏凸月 / 残月 | Waxing Crescent / Waxing Gibbous / Waning Gibbous / Waning Crescent | 三日月 / 十三夜月 / 寝待月 / 有明月 | 日文月相采用传统和名（旧历月名），天文圈通用 |
| 太阳中天 / 太阳子夜 / 月亮中天 / 月亮下中天 | Solar noon / Solar midnight / Moon transit / Moon lower transit | 太陽中天 / 太陽真夜中 / 月中天 / 月下中天 | |
| 沙尘气溶胶 | Dust aerosol | ダストエアロゾル | Open-Meteo Air Quality 透明度参考 |
| 深空网 | DSN (Deep Space Network) | DSN（深宇宙ネットワーク） | 台址类型「射电/深空网」缩写保留英文 |
