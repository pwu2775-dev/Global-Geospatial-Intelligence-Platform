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
| 标绘 / 战术标绘（面板） | Plot / Tactical plot (panel) | プロット / 戦術標定（パネル） | PlotPanel 三语化新增，ja 保留「戦術標定」 |
| 要素 | Feature | フィーチャ | GeoJSON 惯例 |
| 路径 | Path | 経路 | 标绘工具枚举 |
| 选区 | Polygon | ポリゴン | 标绘工具枚举，意译为几何概念 |
| 军标标签 | Symbol label | シンボルラベル | |
| 敌我标识 | Affiliation | 敵味方識別 | 我方 Friend 友軍 / 敌方 Hostile 敵軍 / 中立 Neutral 中立 / 未知 Unknown 不明 |
| 兵种 | Unit type | 兵種 | 步兵 Infantry 歩兵 / 装甲 Armor 装甲 / 炮兵 Artillery 砲兵 / 防空 Air defense 防空 / 侦察 Reconnaissance 偵察 / 陆航 Army aviation 陸上航空 / 工兵 Engineer 工兵 / 通信 Signal 通信 / 补给 Supply 補給 / 医疗 Medical 衛生 / 指挥所 Command post 指揮所 / 固定翼 Fixed-wing 固定翼 / 直升机 Helicopter ヘリコプター / 无人机 UAV UAV（無人機） / 水面舰艇 Surface vessel 水上艦 / 潜艇 Submarine 潜水艦 |
| 规模（编制） | Echelon | 規模（編制） | 连 Company 中隊 / 营 Battalion 大隊 / 团 Regiment 連隊 / 旅 Brigade 旅団 / 师 Division 師団；不标 None 表記なし |
| 箭头 / 虚线 | Arrow / Dashed | 矢印 / 破線 | 线样式开关 |
| 填充（不透明度） | Fill (opacity) | 塗り（不透明度） | 选区样式 |
| 撤销一点 | Undo point | 頂点を1つ戻す | |
| 清除草稿 | Clear draft | 下書きを消去 | |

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

## 14. 航天发射统计与分析工作台（LaunchAnalyticsWorkspace 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 发射窗口 | Launch window | 発射ウィンドウ | |
| 载荷 | Payload | ペイロード | |
| 运载火箭 | Launch vehicle | ロケット | 表头列名「运载火箭」 |
| 发射场 | Launch site | 発射場 | |
| 发射场所在国 | Launch-site country | 発射場のある国 | 对比口径，不等于发射国 |
| 运营方所属国/集团 | Operator country/group | 運用主体の所属国/グループ | 主口径 |
| 目标轨道 | Target orbit | 目標軌道 | |
| 近地轨道 | Low Earth orbit (LEO) | 低軌道（LEO） | |
| 太阳同步轨道 | Sun-synchronous orbit (SSO) | 太陽同期軌道（SSO） | |
| 地球同步转移轨道 | Geostationary transfer orbit (GTO) | 静止移行軌道（GTO） | |
| 地球同步轨道 / 直接入轨 GEO | Geostationary orbit (GSO) / Direct GEO | 静止軌道（GSO）/ 直接静止軌道 | |
| 中地球轨道 | Medium Earth orbit (MEO) | 中軌道（MEO） | |
| 大椭圆轨道 | Highly elliptical orbit | 大楕円軌道 | |
| 极地轨道 | Polar orbit | 極軌道 | |
| 亚轨道 | Suborbital | 準軌道 | |
| 月球转移轨道 / TLI | Trans-lunar injection | 月遷移軌道 | |
| 日心轨道 | Heliocentric orbit | 太陽中心軌道 | |
| 飞掠 | Flyby | フライバイ | 金星飞掠 / 火星飞掠 |
| 远地点 / 近地点 | Apogee / Perigee | 遠地点 / 近地点 | |
| 部分失败 | Partial failure | 部分的失敗 | 结果枚举 |
| 成功率 | Success rate | 成功率 | 成功次数 / 全部发射 |
| 巨型星座 | Mega-constellation | メガコンステレーション | 星链等；剔除口径按钮 |
| 共同基期 = 100 | Common base = 100 | 共通基準年 = 100 | 归一化口径 |
| 缺失不补零 | Gaps are not zero-filled | 欠損はゼロ埋めしない | 对齐口径 |
| 载人航天 | Crewed spaceflight / Human exploration | 有人宇宙飛行 / 有人探査 | 任务类型枚举用 Human exploration |
| 探月 / 探火 | Lunar / Mars exploration | 月探査 / 火星探査 | 专题标签 |
| 拼车发射 | Dedicated rideshare | 専用ライドシェア | |
| 货运补给 | Resupply | 物資補給 | |
| 技术验证 | Technology demonstration | 技術実証 | |
| 日球物理 | Heliophysics | 太陽圏物理学 | |
| 靶标/试验 | Test target | 標的/試験 | |
| 发射档案快照 | Launch archive snapshot | 発射アーカイブのスナップショット | mcval/Zenodo CC BY 4.0 |

## 15. RECON 网络情报面板（reconPanelUi 新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 被动网络情报 | Passive network intelligence | パッシブなサイバー情報 | |
| DNS 解析 | DNS resolution | DNS 解決 | DoH 缩写保留 |
| IP 情报 | IP intelligence | IP 情報 | |
| 定位（打 pin） | Locate | 地図で表示 | 按钮语义是"在地图上显示"，日文按功能译 |
| 城市级估算 | City-level estimate | 都市レベル推定 | IP 定位口径 |
| 国家质心 | Country centroid | 国の重心 | WHOIS 注册国定位口径 |
| 注册商 | Registrar | レジストラ | 域名注册服务商 |
| 注册地≠实际运营地 | Registration place ≠ actual operation place | 登録地 ≠ 実際の運用地 | 诚实口径句 |
| 颁发给 / 颁发者 | Issued to / Issuer | 発行先 / 発行者 | X.509 证书字段 |
| 有效期 | Validity | 有効期間 | 证书 not_before → not_after |
| SAN（Subject Alternative Name） | SAN | SAN | 缩写不译 |
| 签名算法 | Signature algorithm | 署名アルゴリズム | |
| 链深度 | Chain depth | チェーンの深さ | 证书链层数 |
| 已知被利用漏洞（KEV） | Known Exploited Vulnerabilities (KEV) | 既知の悪用済み脆弱性（KEV） | CISA 目录，保留 KEV |
| 勒索关联 | Ransomware-linked | ランサムウェア関連 | KEV 标记 |
| 法证分类 / 法证 | Forensic triage / Evidence | フォレンジック判定 / フォレンジック | KEV 标记；日文取フォレンジック |
| 修复截止 | Due (remediation deadline) | 修正期限 | KEV dueDate |
| 统计窗口 | Statistics window | 集計期間 | |
| 免密钥限流 | Keyless rate limit | キーなしのレート制限 | NVD 5 次/30 秒 |
| 加密钱包追踪 | Crypto wallet tracking | 暗号資産ウォレット追跡 | ja 用「暗号資産」（日本官方用语），不用「暗号通貨」 |
| 累计收入 / 累计支出 | Total received / Total sent | 累計受取 / 累計送金 | 链上金额口径 |
| 待确认 | Unconfirmed / Pending | 未確認 | mempool 交易 |
| 合约地址 / 外部账户 | Contract / Externally owned | コントラクト / 外部所有アカウント | ETH 账户类型 |
| OFAC 制裁地址 | OFAC sanctioned address | OFAC 制裁アドレス | OFAC 缩写不译 |

## 16. 航天发射档案与发射场/回收场（LaunchArchive / LaunchSites 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 历史档案 / 全球轨道发射历史档案 | Launch archive / Global orbital launch archive | 発射アーカイブ / 世界の軌道発射アーカイブ | |
| 发射记录 / 工位（发射台） | Launch record / Pad | 発射記録 / 発射台 | |
| 编目载荷 | Catalogued payloads | 登録ペイロード | |
| 运营方（政府 / 商业） | Operator (government / commercial) | 運用者（政府 / 民間） | ja 商业用「民間」 |
| 成功 / 失败 / 部分失败 | Success / Failure / Partial failure | 成功 / 失敗 / 部分失敗 | LL2 outcome 枚举 id→译名 |
| 卡纳维拉尔角太空军基地 | Cape Canaveral Space Force Station | ケープカナベラル宇宙軍基地 | 档案 site 英文名→译名映射 |
| 范登堡太空军基地 | Vandenberg Space Force Base | ヴァンデンバーグ宇宙軍基地 | |
| 玛希亚（火箭实验室 LC-1） | Rocket Lab Launch Complex 1, Mahia | Rocket Lab Launch Complex 1, Mahia | 日文沿用设施英文名约定 |
| 回收场 · 着陆场 | Recovery & landing sites | 回収場・着陸場 | |
| 使用机构 | Operating agencies | 使用機関 | |
| 回收记录 / 代表性任务 | Recovery records / representative missions | 回収記録／代表的ミッション | |
| 卡纳维拉尔角着陆区 LZ-1/LZ-2 | Landing Zones 1 & 2 (LZ-1/LZ-2) | ケープカナベラル着陸地点 LZ-1/LZ-2 | |
| 反推返回（返回发射场着陆） | Boostback return-to-launch-site (RTLS) | ブーストバック（RTLS） | |
| 星际基地（博卡奇卡） | Starbase, Texas | スターベース（ボカチカ） | |
| 超重型助推器 / 星舰 | Super Heavy booster / Starship | スーパーヘビーブースター / スターシップ | |
| 发射塔机械臂（“筷子”） | Launch tower catch arms ("chopsticks") | 発射タワーの「箸」アーム | |
| 集成飞行试验 | Integrated Flight Test (IFT) | 統合飛行試験（IFT） | |
| 航天飞机着陆设施 | Shuttle Landing Facility (SLF) | シャトル着陸施設（SLF） | |
| 一号发射场（Corn Ranch） | Corn Ranch (Launch Site One) | コーン・ランチ（発射場1） | |
| 蓝色起源 / 新谢泼德 | Blue Origin / New Shepard | ブルーオリジン / ニューシェパード | ja 品牌名用片假名通行写法 |
| 东风着陆场 | Dongfeng Landing Site | 東風着陸場 | |
| 四子王旗着陆场 / 阿木古郎草原 | Siziwang Banner Landing Site / Amugulang grassland | 四子王旗着陸場 / アムグラン草原 | 「阿木古郎」蒙语意为平安 |
| 哈萨克草原回收区（杰兹卡兹甘） | Zhezkazgan Landing Area | カザフ草原回収地域（ジェスカズガン） | |
| 准备就绪 / 待定 / 待确认 | Go / TBD / TBC | Go（準備完了）/ TBD（未定）/ TBC（未確認） | LL2 status_abbrev 枚举 |
| 推迟保持 / 飞行中 | Hold / In flight | ホールド / 飛行中 | LL2 status_abbrev 枚举 |

## 17. 太阳系工作台（SolarSystemWorkspace 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 星历 | Ephemeris | 星暦 | |
| 根数 / 轨道根数 | Orbital elements | 軌道要素 | |
| 系统质心 | System barycenter | 系の重心 | DE440 barycenter 口径 |
| 日心 | Heliocentric | 日心 | |
| 近日点 / 远日点 | Perihelion / Aphelion | 近日点 / 遠日点 | |
| 近地点（近木点等） | Periapsis (perijove 等) | 近点（木星近点など） | 按母星名组词 |
| 轨道倾角 | Orbital inclination | 軌道傾斜角 | |
| 偏心率 | Eccentricity | 離心率 | |
| 光行时 | Light time | 光行時間 | |
| 自转轴 / 轴倾角 | Rotation axis / axial tilt | 自転軸 / 轴傾斜角 | |
| 星下点 | Subpoint | 星下点 | |
| 视位置 | Apparent position | 視位置 | |
| 两行根数 | Two-line elements (TLE) | 二行要素 | |
| 接近事件 / 近地天体 | Close approach / Near-Earth object (NEO) | 接近イベント / 地球接近天体 | CNEOS CAD 口径 |
| 小天体 | Small body | 小天体 | |
| 矮行星 | Dwarf planet | 準惑星 | |
| 探索目标 / 目标目录 | Explore target / Target catalog | 探索対象 / 対象カタログ | |
| 内太阳系 / 太阳系全景 | Inner solar system / Solar System overview | 内太陽系 / 太陽系全景 | |
| 测距 | Measure distance | 距離測定 | |
| 泛光 | Bloom | ブルーム | |
| 恒星目录 | Star catalog | 恒星カタログ | |
| 经纬网间距 | Graticule spacing | 経緯網の間隔 | |
| 实测高程 | Measured elevation | 実測標高 | |
| 影像瓦片（剩余块数） | Imagery tiles (tiles left) | 画像タイル（残り枚数） | |
| 目标档案 | Target profile | 対象ファイル | 详情卡数据口径 |
| 已知卫星 N 颗 | N known moons | 既知の衛星 N 個 | |
| 引力弹弓 / 发射窗口 | Gravity assist / launch window | スイングバイ / 発射ウィンドウ | 天体动力学面板 |
| 大巡游 | Grand Tour | グランドツアー | 旅行者任务史术语 |
| 暗淡蓝点 | Pale Blue Dot | ペール・ブルー・ドット | 通行片假名 |
| 静海 | Sea of Tranquility | 静の海 | Apollo 11 着陆点 |
| 空间站 / 空间天文台 | Space station / Space observatory | 宇宙ステーション / 宇宙天文台 | |
| 对地观测 / 气象卫星 / 科学卫星 | Earth observation / Weather satellite / Science satellite | 地球観測 / 気象衛星 / 科学衛星 | SAT kind 枚举 |
| 行星轨道器 | Planetary orbiter | 惑星オービター | |
| 星际天体 | Interstellar object | 星間天体 | 双曲线轨道口径 |
| 逃逸轨迹 | Escape trajectory | 脱出軌道 | |
| 黄道面 / ICRF 赤道面 | Ecliptic plane / ICRF equatorial plane | 黄道面 / ICRF 赤道面 | |

## 18. 小行星撞击与供水供电推演面板（asteroidPanelUi / utilityPanelUi 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 撞击点 / 落点 | Impact point | 衝突点 / 落下地点 | |
| 近地天体（NEO） | Near-Earth object (NEO) | 地球接近天体（NEO） | 缩写三语一致 |
| 冲击能量 / 动能 | Impact energy / Kinetic energy | 衝突エネルギー / 運動エネルギー | |
| TNT 当量 | TNT equivalent (yield) | TNT 換算威力 | |
| 陨石坑 / 终坑 | Crater / Final crater | クレーター / 最終クレーター | |
| 空爆 | Airburst | 空中爆発 | |
| 触地撞击 | Ground impact | 地表衝突 | |
| 进入速度 | Entry velocity | 進入速度 | |
| 进入角 | Entry angle | 進入角 | |
| 来向方位角 | Approach azimuth | 進入方位角 | |
| 冰质（彗星）/ 石质 / 铁质 | Icy (cometary) / Stony / Iron | 氷質（彗星）/ 石質 / 鉄質 | 密度预设枚举 |
| 喷出物 | Ejecta | 噴出物 | |
| 尘柱 / 尘羽 | Dust column / Dust plume | ダストコラム / ダストプルーム | |
| 火山灰航空阈值 | Volcanic-ash aviation thresholds | 火山灰の航空しきい値 | VAAC 缩写保留 |
| 撞击海啸 | Impact tsunami | 衝突津波 | |
| 断电 / 停水 | Power outage / Water outage | 停電 / 断水 | 故障类型枚举 |
| 整体停运假设 | Full-outage assumption | 全面停止仮定 | |
| 损毁比例区间 | Damage-ratio interval | 損壊率区間 | |
| 装机容量 | Installed capacity | 設備容量 | WRI 快照口径 |
| 燃料构成 | Fuel mix | 燃料構成 | 燃料名保留为数据 |
| 备用缓冲（备用发电机/水箱） | Backup buffer (backup generators / water tanks) | 予備バッファ（予備発電機/貯水槽） | |
| 电力线 / 管线 / 电气化铁路 | Power line / Pipeline / Electrified rail | 送電線 / パイプライン / 電化鉄道 | |
| 廊道 | Corridor | 回廊 | |
| 牵引变电所供电臂 | Traction substation supply section | 変電所の饋電区間 | |
| 通古斯 / 车里雅宾斯克型 | Tunguska / Chelyabinsk type | ツングースカ / チェリャビンスク型 | 事件名保留 |
| Collins et al. (2005) 标度律 | Collins et al. (2005) scaling laws | Collins et al. (2005) のスケーリング則 | 文献名保留 |

## 19. 空间查询面板（spatialQueryUi 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 可见要素统计 | Visible-feature statistics | 可視フィーチャ統計 | 基于已渲染要素的口径 |
| 矩形框选 | Rectangle selection | 矩形選択 | |
| 半径选 | Radius selection | 半径選択 | |
| 多边形圈选 | Polygon selection | ポリゴン選択 | |
| 统计缩放 | Stats at zoom | 統計ズーム | 统计时的 zoom 级别 |
| 万km²（密度单位） | /10,000 km² | 万km² | 中文/日文沿用「万」，英文换算 |
| 有效多样性 | Effective diversity | 実効多様性 | 逆 Simpson 指数 |
| 重心离散 | Spread from centroid | 重心からのばらつき | |
| 跨源邻近 | Cross-source proximity | ソース間近接 | |
| 邻近仅表示空间距离关系 | Proximity only indicates spatial distance | 近接は空間的な距離関係を示すだけ | 诚实口径句 |
| 船舶(航行) / 船舶(锚泊) | Vessels (underway) / (anchored) | 船舶（航行中）/（停泊中） | 图层枚举 id→译名 |
| 民航航班 / 军用航空器 | Civil flights / Military aircraft | 民間航空機 / 軍用航空機 | |
| 平均地速 | Avg ground speed | 平均対地速度 | 航空术语 |
| 互联网中断 | Internet outages | インターネット遮断 | OONI 系枚举 |

## 20. 陆路运输面板（transportPanelUi 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 陆路运输 | Land transport | 陸上交通 | 侧栏 tab「陆运」已有译名 Land |
| 公路总里程 / 公路密度 | Total road length / Road density | 道路総延長 / 道路密度 | WDI 指标 |
| 铺装公路占比 | Paved road share | 舗装道路比率 | |
| 公路/铁路货运周转量 | Road/Rail freight (tonne-km) | 道路/鉄道貨物輸送量（トンキロ） | 周转量=tonne-km |
| 铁路客运周转量 | Rail passenger transport (passenger-km) | 鉄道旅客輸送量（人キロ） | |
| 航空载客量 / 航空货运周转量 | Air passengers / Air freight (tonne-km) | 航空旅客数 / 航空貨物輸送量（トンキロ） | |
| 港口集装箱吞吐量 | Port container throughput (TEU) | 港コンテナ取扱量（TEU） | |
| 缺失不补零 | Gaps are not zero-filled | 欠損はゼロ埋めしません | 诚实口径句，与第 14 期一致 |
| 信源不可用 | Source unavailable | 情報源が利用できません | |
| 覆盖以欧洲为主 | Coverage is mainly European | カバーは欧州が中心 | Eurostat 口径 |
| 公共交通专题 | Public transit topic | 公共交通特集 | |
| 铁路网叠加 | Railway network overlay | 鉄道網オーバーレイ | OpenRailwayMap 图层 |
| 已返回线形 | Geometries returned | 取得形状数 | GTFS 线形 |
| 已加载线路类型 | Loaded route types | 読み込み済みの路線タイプ | |
| 轻轨/有轨电车 | Light rail / Tram | ライトレール／路面電車 | GTFS route_type 枚举 |
| 单轨 | Monorail | モノレール | GTFS route_type 枚举 |
| 大洲名（亚洲/欧洲/非洲等） | Asia / Europe / Africa … | アジア / ヨーロッパ / アフリカ … | 后端英文枚举 id→译名 |
