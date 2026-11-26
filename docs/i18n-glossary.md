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

## 21. 高分辨率影像拼接与区域数据导出（satelliteMosaicUi / regionExportUi 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 高分辨率影像拼接导出 | High-resolution imagery mosaic export | 高解像度画像モザイクの書き出し | 面板标题 |
| 影像镶嵌 / 拼接 | Imagery mosaic / Stitching | 画像モザイク / 結合 | 统一用 Mosaic，不用 collage；「拼接」作动词时英文用 stitch |
| 无云合成 / 年度合成 | Cloudless composite / Annual composite | クラウドレス合成 / 年間合成 | Sentinel-2 全球兜底信源 |
| 云量 | Cloud cover | 雲量 | 与气象章节同一译名 |
| 波段 | Spectral band | バンド | 多光谱信源术语 |
| 分辨率 | Resolution | 解像度 | 不写「解析度」 |
| 瓦片 / 瓦片数 | Tile / Tile count | タイル / タイル数 | |
| 单次导出上限（瓦片数） | Per-export tile cap | 1 回の書き出し上限（タイル数） | MAX_TILE_COUNT |
| 分块（超尺寸拆分） | Chunk / Split | 分割 | 超过单文件安全尺寸时按瓦片网格切块 |
| 单文件安全尺寸上限 | Single-file safety limit | 単一ファイルの安全上限 | CHUNK_DIM = 8192px |
| 缩略总览图 | Overview thumbnail | 縮小プレビュー画像 | ZIP 内 preview.jpg |
| HTML 查看器 | HTML viewer | HTML ビューア | ZIP 内 mosaic-viewer.html |
| 发布批次（历史影像） | Release batch | リリースバッチ | 三语都必须点明「不等于拍摄日期」 |
| 亚米级 | Sub-metre | サブメートル級 | |
| 信源（影像源） | Source | ソース | 不译作「数据源」以免与 data source 混 |
| 外接矩形 | Bounding rectangle | 外接矩形 | 多边形选区仍按外接矩形抓瓦片 |
| 多边形圈选 / 矩形选区 | Polygon selection / Rectangle selection | ポリゴン選択 / 矩形選択 | 与第 19 节 spatialQueryUi 一致 |
| 按形状裁切 | Clip to shape | 形状で切り抜き | |
| 降级导出（缩放级别） | Zoom fallback | ズームを下げて書き出し | 明确「不作放大」：输出为实际级别像素 |
| 高程数据 | Elevation data | 標高データ | |
| 高程网格 / 网格点 | Elevation grid / Grid point | 標高グリッド / グリッド点 | |
| 路网 | Road network | 道路網 | 与第 20 节陆路运输章节一致 |
| 行政区划 / 行政边界关系 | Administrative boundaries / Boundary relations | 行政界 / 行政境界リレーション | 导出为线段集合而非闭合面 |
| 跨度（选区） | Span | スパン | 与后端 3° 上限同一口径 |
| NODATA | NODATA | NODATA | 形状外无数据，三语一致不译 |
| 免密钥 | No API key required | キー不要 | |
| 全球（覆盖口径） | Global | 全世界 | 信源说明的前缀 |

## 22. 太阳与空间天气工作台（solarWorkspaceUi 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 日冕物质抛射（CME） | Coronal mass ejection (CME) | コロナ質量放出（CME） | 事件类型枚举 |
| 太阳耀斑 | Solar flare | 太陽フレア | 事件类型枚举 |
| 高速太阳风流 | High-speed solar-wind stream | 高速太陽風ストリーム | HSS |
| 地磁暴 | Geomagnetic storm | 地磁気嵐 | GST |
| 行星际激波 | Interplanetary shock | 惑星間衝撃波 | IPS |
| 太阳高能粒子 | Solar energetic particles | 太陽高エネルギー粒子 | SEP |
| 活动区 | Active region | 活動域 | NOAA 编号活动区 |
| 太阳活动周期 | Solar cycle | 太陽活動周期 | |
| 月黑子数 | Monthly sunspot number | 月別黒点数 | SSN |
| F10.7 射电通量 | F10.7 radio flux | F10.7 電波フラックス | 单位 sfu 保留 |
| 半角 | Half angle | 半角 | CME 太阳坐标方向角 |
| 最准确分析标记 | Most-accurate-analysis flag | 最精度解析フラグ | DONKI analysis_most_accurate |
| 高速持续区间 | High-speed episodes | 高速持続区間 | 自定阈值口径 |
| 磁场 Bt / 南北分量 Bz GSM | Magnetic field Bt / Bz GSM (north-south) | 磁場 Bt / 南北成分 Bz GSM | GSM 坐标系缩写不译 |
| 质子密度 | Proton density | 陽子密度 | 单位 cm⁻³ 保留 |
| 日照与辐照 | Daylight & irradiance | 日照と日射量 | |
| 天文日长 | Astronomical day length | 天文昼長 | 与气象实测日照时数区分 |

## 23. 历史台风检索（historicalTyphoonUi 三语化新增）

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 历史台风 | Historical typhoon | 履歴台風 | IBTrACS 本地库 |
| 最佳路径 | Best track | ベストトラック | 事后分析数据 |
| 事后分析 | Post-event analysis | 事後解析 | 非实时预报口径 |
| 登陆 | Landfall | 上陸 | |
| 海盆 | Basin | 海盆 | WP/EP/CP/NA/NI/SI/SP/SA，沿用 detailPanelUi 译名 |
| 强台风 / 大型飓风 | Severe typhoon / Major hurricane | 強い台風 / 大型ハリケーン | 最小风速档 ≥96 kt |
| 超强 | Super | 猛烈 | ≥130 kt 档；日文用気象庁「猛烈」 |
| 路径 / 生命期 | Track / Lifetime | 経路 / 寿命 | |
| 强度曲线 | Intensity chart | 強度曲線 | 风速 + 气压双曲线 |
| 未命名 | Unnamed | 名前なし | IBTrACS 无名风暴 |
| 库内风暴数 | Storms in the database | データベース内の台風数 | |
| 起点标记「起」/ 终点标记「终」 | Start / End tag | 始 / 終 | 地图图层起终点标注 |

## 24. 人员疏散 / 野火蔓延 / 地震烈度推演面板（evacuationPanelUi / wildfirePanelUi / earthquakePanelUi 三语化新增）

三个面板的后端原始字符串（候选点与聚落名、`safety_reason`、`deadline_note`、`advisory`、`site_note`、情景 `note`/`source`、`meta.disclaimer`）保留为数据，不做中文字符串匹配；已知枚举一律 id→译名映射。

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 灾害情景 | Hazard scenario | 災害シナリオ | 可挂接的灾害来源选择 |
| 疏散起点 | Evacuation origin | 避難起点 | 与「疏散目的地」区分 |
| 待疏散区域半径 | Evacuation area radius | 避難対象区域の半径 | |
| 目的地搜索半径 | Destination search radius | 目的地の検索半径 | |
| 疏散时间窗 | Evacuation time window | 避難の時間ウィンドウ | 危险已作用于起点时不存在时间窗 |
| 富余时间 | Time margin | 余裕 | 时间窗减所需耗时，可为负（来不及） |
| 危险等级：致命 / 严重 / 中等 / 轻微 | Lethal / Severe / Moderate / Light | 致命的 / 重大 / 中程度 / 軽微 | 后端枚举 id→译名（`HAZARD_SEVERITY_KEY`） |
| 候选安全分组：安全 / 边缘 / 不安全 | Safe / Marginal / Unsafe candidate | 安全な候補 / 境界的な候補 / 危険な候補 | `CANDIDATE_SAFETY_KEY` |
| 路线穿越危险区 | Route crosses hazard zones | 経路が危険区域を通過 | `null`=未知（无真实路由几何）、空数组=未穿越，两者不可混同 |
| 目的地类别：人防/掩蔽设施、广场/开阔地、火车站/铁路站、机场、对外高速/快速路 | Civil-defense shelters / Plazas & open space / Railway stations / Airports / Highways & expressways | 防空・シェルター施設 / 広場・オープンスペース / 駅・鉄道駅 / 空港 / 対外高速道路・都市高速 | 后端 `CATEGORY_ZH` 的 id→译名（`EVACUATION_CATEGORY_KEY`） |
| 步行 / 驾车 | Walking / Driving | 徒歩 / 車 | 路由 profile 枚举 id |
| 直线估计（路网不可达） | Straight-line estimate (road network unavailable) | 直線推定（道路網に接続できない） | 与真实路由结果必须可区分 |
| 水位抬升 | Water level rise | 水位上昇 | 洪水情景标签（疏散面板挂接） |
| 空爆 / 地爆 / 触地 | Air burst / Surface burst / Ground impact | 空中爆発 / 地表爆発 / 地表衝突 | 核与撞击推演的情景标签 |
| 起火点 | Ignition point | 出火点の位置 | 野火 |
| 可燃物含水率 | Fuel moisture content | 可燃物含水率 | 中日同形，不算漏译 |
| 火线：头火 / 侧翼火 / 尾火 | Fire front: head / flank / backing fire | 火線：頭火 / 側翼火 / 尾火 | 顺风 / 侧风 / 逆风 |
| 长宽比 | Length-to-breadth ratio | 長短比 | 风驱动椭圆火场参数 |
| 过火面积 | Burned area | 延焼面積 | 日文用「延焼面積」 |
| 火场范围 | Fire perimeter | 火災範囲 | 沿途聚落/设施的筛选口径 |
| 树冠火 | Crown fire | 樹冠火 | 针叶林情景说明 |
| 野火情景：干燥草原 / 枯黄草地 / 干燥灌木 / 针叶林 / 混交林 / 湿润灌木 / 潮湿林地 | Dry grassland / Cured grassland / Dry shrub / Conifer forest / Mixed forest / Wet shrub / Moist forest | 乾燥した草原 / 枯れた草地 / 乾燥した低木 / 針葉樹林 / 混交林 / 湿った低木 / 湿潤な林地 | 后端 `WILDFIRE_SCENARIOS` 的 id→译名（`WILDFIRE_SCENARIO_NAME` / `_NOTE`） |
| 震中 | Epicenter | 震央 | 日文用「震央」 |
| 震级 | Magnitude (Mw) | マグニチュード | 缩写 M / Mw 三语保留 |
| 震源深度 | Focal depth | 震源深さ | 日文用「震源深さ」 |
| 烈度 | Seismic intensity | 震度 | 中国 GB/T 17742 标度；日文按惯例写作「震度」 |
| 震中烈度 | Epicentral intensity | 震央の震度 | |
| 等震圈 | Isoseismal ring | 等震線リング | 由内向外阅读顺序 |
| 场地条件 | Site conditions | 地盤条件 | 未纳入 Vs30 场地分类，仅文字提示 |
| PGA（峰值地面加速度） | PGA (peak ground acceleration) | PGA（最大加速度） | 缩写保留；本期这三个面板未展示 |
| 历史地震参考库 | Historical earthquake catalog | 歴史地震カタログ | 后端 `EARTHQUAKE_CATALOG` 的 id→译名 |
| 东日本大地震 | 2011 Tōhoku earthquake | 東日本大震災 | 日文用固有震灾名 |
| 阪神（神户）大地震 | Great Hanshin (Kobe) earthquake | 阪神・淡路大震災 | 日文用固有震灾名 |
| 烈度档位描述（VI～XI 度） | Intensity VI–XI descriptions | 震度 VI～XI の記述 | GB/T 17742 简化转述，按 level 数字 id→译名 |
| 人数分级（万 / 億） | 12.3K / 1.2M（Intl compact） | 1.2万人 / 1.2億人 | 中文/日文四位分级，英文走 compact |
| 距离单位 m / km | m / km | m / km | 三语一致，不翻译 |

## 25. 城市热环境分析 / 分析面板残留 / 外观面板标点（urbanThermalSectionUi / analysisPanelUi / appearancePanelUi 三语化新增）

> 目录文件：`frontend/src/i18n/catalogs/urbanThermalSectionUi.ts`（84 键）、`analysisPanelUi.ts`。
> 外观面板不另建目录：其 65 个文案键已在 `locales/{zh-CN,en,ja}.ts` 的 `appearance.*` 命名空间里三语齐全，
> 本次只补标点键 `appearance.sentenceSeparator` 与列表连接符。

| 中文 | English | 日本語 | 备注 |
| --- | --- | --- | --- |
| 城市热环境分析 | Urban Heat Island Analysis | 都市熱環境分析 | 区块标题 |
| 地表温度（LST） | Land surface temperature (LST) | 地表面温度（LST） | 标准术语；不用「地表温」缩写 |
| 热岛强度 | UHI intensity | ヒートアイランド強度 | 无对照时写「（无对照）/ (no control) / （対照なし）」 |
| 热岛峰值 | Heat island peak | ヒートアイランドピーク | 带时刻 `{{v1}}` |
| 不透水面 | Impervious surface | 不浸透面 | 原「硬化地表」统一改此标准译名 |
| 反照率 | Albedo | アルベド | 保留音译，不用「反射率」（reflectance 另有所指） |
| 不透水面反照率 | Impervious surface albedo | 不浸透面のアルベド | 情景滑块 |
| 人为热 | Anthropogenic heat | 人工排熱 | 气温模型输入项 |
| 日较差 / 区域均值日较差 | Diurnal range / Area average diurnal range | 日較差 / 区域平均の日較差 | 日文用「較」，不写「较」 |
| 诊断降尺度估算 | Diagnostic downscaling estimation | 診断的ダウンスケーリング推定 | 常驻性质声明；日文用片假名「ダウンスケーリング」 |
| 再分析（历史）/ 预报 | Reanalysis (historical) / Forecast | 再解析（過去）/ 予報 | 数据模式枚举 |
| 环流峰值时刻 | Circulation peak time | 環流ピーク時刻 | |
| 海温（SST） | Sea surface temperature (SST) | 海面水温（SST） | 「海温偏移」= SST offset |
| 剖面线 | Profile line | プロファイルライン | 地图上画线取剖面 |
| 分析看板 | Analysis board | 分析ボード | 打开展板的按钮 |
| 范围尺寸计算失败 | Could not compute the range size | 範囲サイズの計算に失敗しました | 与「范围过大 / 过小」同源提示 |
| 格网 / 选区 | Grid / Selection | グリッド / 選択範囲 | 「清除格网」= clear grid |
| 饱和度/明度（色盘） | Saturation / Value | 彩度 / 明度 | 界面内置色盘，不调系统取色器 |
| 界面风格名：经典 | Classic | クラシック | id→译名：`classic` |
| 界面风格名：战术终端 | Tactical terminal | タクティカル端末 | id→译名：`tactical` |
| 界面风格名：HUD 浮层 | HUD overlay | HUD オーバーレイ | id→译名：`hud`，HUD 缩写三语保留 |
| 主题名：暗色 / 亮色 | Dark / Light | ダーク / ライト | id→译名：`dark` / `light` |
| 主题名：跟随系统 | Follow system | システムに追従 | id→译名：`system` |
| 命中 N 景 | {{n}} scenes matched | {{n}} シーンが該当 | 卫星场景计数；整句式，不再拼「命中」+数字+「景」 |
| 该事件共 N 次采集 | {{n}} acquisitions in this event | このイベントの収集は {{n}} 件です | 卫星采集计数 |
| 信源名 + 网络状态 | {{name}}: {{status}} | {{name}}：{{status}} | 用模板键替代硬编码全角冒号「：」 |
| 句末停顿（sentenceSeparator） | zh-CN「。」/ en「. 」/ ja「。」 | 同左 | 拼接两句提示时用，禁止在 JSX 里写死「。」 |
| 枚举连接符 | zh-CN/ja「、」，en「, 」 | 同左 | `LIST_SEPARATOR` 常量；不用 `Intl.ListFormat`（tsconfig lib 仅 ES2020） |
| 单位与数值格式 | `formatNumber` / `formatDecimal` | 同左 | ℃、W/m²、km、m、%、km² 的**数字**随语言走 Intl，单位符号三语一致 |

