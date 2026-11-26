/**
 * 状态页「服务列表 / 拓扑」的界面文案。
 * 探针 name、error 来自 /status/services，不在这里翻译。
 * 分类 id、状态码、共享依赖 id 与 utils 里的登记一致。
 */

import type { Trio } from "../catalog";

const row = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const STATUS_UI: Record<string, Trio> = {
  "st.up": row("正常", "Up", "正常"),
  "st.slow": row("缓慢", "Slow", "遅延"),
  "st.down": row("中断", "Down", "中断"),
  "st.unknown": row("未检测", "Not checked", "未検出"),

  "cat.weather": row("气象", "Weather", "気象"),
  "cat.hazard": row("灾害", "Hazards", "災害"),
  "cat.geo": row("地质", "Geology", "地質"),
  "cat.military": row("军事", "Military", "軍事"),
  "cat.aircraft": row("航空", "Aviation", "航空"),
  "cat.infra": row("基础设施", "Infrastructure", "インフラ"),
  "cat.imagery": row("影像", "Imagery", "画像"),
  "cat.search": row("搜索", "Search", "検索"),
  "cat.basemap": row("底图", "Basemap", "ベースマップ"),
  "cat.internal": row("内部", "Internal", "内部"),
  "cat.broadcast": row("广播电视", "Broadcast", "放送"),
  "cat.humanitarian": row("人道/冲突", "Humanitarian / conflict", "人道 / 紛争"),
  "cat.transport": row("交通", "Transport", "交通"),
  "cat.economy": row("经济", "Economy", "経済"),
  "cat.space": row("航天", "Space", "宇宙"),
  "cat.receiver": row("本地接收机", "Local receiver", "ローカル受信機"),
  "cat.news": row("新闻", "News", "ニュース"),
  "cat.nature": row("自然", "Nature", "自然"),

  external: row("外部服务", "External services", "外部サービス"),
  checking: row("检测中…", "Checking…", "検出中…"),
  refresh: row("刷新", "Refresh", "更新"),
  loading: row("正在加载…（已 {{n}} 项）", "Loading… ({{n}} so far)", "読み込み中…（{{n}} 件）"),
  loaded: row("加载完成", "Load complete", "読み込み完了"),
  notYet: row("尚未检测", "Not checked yet", "まだ検出していません"),
  updated: row("更新于 {{time}} · 每 15s 刷新", "Updated {{time}} · refreshes every 15s", "{{time}} に更新 · 15秒ごとに更新"),

  nodeFront: row("前端", "Frontend", "フロントエンド"),
  nodeFrontSub: row("当前浏览器会话", "This browser session", "このブラウザのセッション"),
  nodeApi: row("后端 API", "Backend API", "バックエンド API"),
  apiUp: row("FastAPI · 可达", "FastAPI · reachable", "FastAPI · 到達可能"),
  apiDown: row("无法连接", "Cannot connect", "接続できません"),
  apiChecking: row("检测中…", "Checking…", "検出中…"),
  failBody: row(
    "无法连接后端，拓扑图无法展开——检查后端进程是否在运行",
    "Cannot reach the backend, so the topology cannot expand. Check that the backend process is running.",
    "バックエンドに接続できないため、トポロジを展開できません。バックエンドのプロセスが動いているか確認してください。",
  ),
  openFull: row(
    "展开完整拓扑（逐个信源 → 具体消费方）",
    "Open the full topology (each source → its consumers)",
    "完全なトポロジを開く（各ソース → 利用側）",
  ),
  countItems: row("{{n}} 项", "{{n}} items", "{{n}} 件"),
  shared: row("共享资源依赖", "Shared dependencies", "共有リソースの依存"),
  affected: row("{{n}} 项受影响", "{{n}} affected", "影響 {{n}} 件"),
  footer: row(
    "{{cats}} 个分类 · {{n}} 项信源 · 更新于 {{time}}",
    "{{cats}} categories · {{n}} sources · updated {{time}}",
    "{{cats}} 分類 · ソース {{n}} 件 · {{time}} に更新",
  ),
  noteNoKey: row("未配置密钥", "No key configured", "鍵が未設定"),
  noteKeysDead: row(
    "已配置，但当前密钥已全部失效",
    "Configured, but every current key has failed",
    "設定済みですが、現在の鍵はすべて失効しています",
  ),
  noteOk: row("当前可用", "Available now", "現在利用可能"),
  noteNotProbed: row("尚未探测", "Not probed yet", "まだ調べていません"),

  "dep.maptiler.label": row("MapTiler 密钥", "MapTiler key", "MapTiler 鍵"),
  "dep.maptiler.f0": row("暗色/亮色/巡游矢量底图", "Dark / light / Voyager vector basemaps", "ダーク / ライト / Voyager ベクトルベースマップ"),
  "dep.maptiler.e0": row(
    "降级为免费 CARTO 瓦片(路网/地名更新滞后)",
    "Falls back to free CARTO tiles (roads and names lag)",
    "無料の CARTO タイルに低下（道路・地名の更新が遅れる）",
  ),
  "dep.maptiler.f1": row("卫星影像 HD / 地形晕渲 HD 底图", "Satellite HD / hillshade HD basemaps", "衛星画像 HD / 陰影起伏 HD ベースマップ"),
  "dep.maptiler.e1": row("自动切换为 Esri 免费栅格底图", "Switches to Esri's free raster basemap", "Esri の無料ラスターベースマップへ自動切替"),
  "dep.maptiler.f2": row("三维地形", "3D terrain", "3D 地形"),
  "dep.maptiler.e2": row("降级为 AWS Terrarium(免费，精度略低)", "Falls back to AWS Terrarium (free, slightly coarser)", "AWS Terrarium に低下（無料、精度はやや低い）"),
  "dep.maptiler.f3": row("等高线", "Contours", "等高線"),
  "dep.maptiler.e3": row("不可用，无免费替代数据源", "Unavailable; no free substitute", "利用不可。無料の代替ソースはありません"),
  "dep.maptiler.f4": row("机场跑道/滑行道细节", "Airport runway / taxiway detail", "空港の滑走路・誘導路の詳細"),
  "dep.maptiler.e4": row(
    "不可用（装饰性图层，不影响机场点位主图层）",
    "Unavailable (decorative; airport points stay)",
    "利用不可（装飾レイヤー。空港ポイントの主レイヤーには影響しません）",
  ),

  "dep.overpass.label": row("Overpass API (OSM)", "Overpass API (OSM)", "Overpass API (OSM)"),
  "dep.overpass.f0": row("空间查询工具（矩形/圆形/多边形统计）", "Spatial query (rectangle / circle / polygon counts)", "空間検索（矩形 / 円 / ポリゴン集計）"),
  "dep.overpass.e0": row("查询范围内要素统计返回空结果", "Feature counts in the query come back empty", "検索範囲の地物集計が空になります"),
  "dep.overpass.f1": row("立体路网", "3D road network", "立体道路網"),
  "dep.overpass.e1": row("无法取得桥梁/隧道高度数据，图层不显示", "Cannot fetch bridge/tunnel heights; layer stays hidden", "橋・トンネルの高さを取得できず、レイヤーは出ません"),
  "dep.overpass.f2": row("建筑物（三维）", "Buildings (3D)", "建物（3D）"),
  "dep.overpass.e2": row("图层不显示", "Layer stays hidden", "レイヤーは出ません"),
  "dep.overpass.f3": row(
    "灾害推演（核打击/地震/洪水/海啸/野火/风暴）",
    "Disaster simulation (nuclear strike / earthquake / flood / tsunami / wildfire / storm)",
    "災害推演（核攻撃 / 地震 / 洪水 / 津波 / 山火事 / 嵐）",
  ),
  "dep.overpass.e3": row(
    "人口/设施暴露分析降级，效应环本身计算不受影响",
    "Population and facility exposure is degraded; effect rings still compute",
    "人口・施設の曝露分析は低下しますが、影響環の計算自体はそのままです",
  ),

  "dep.open-meteo.label": row("Open-Meteo 气象", "Open-Meteo weather", "Open-Meteo 気象"),
  "dep.open-meteo.f0": row("风场/温度/降水/云量/气压图层", "Wind / temperature / precipitation / cloud / pressure layers", "風場 / 気温 / 降水 / 雲量 / 気圧レイヤー"),
  "dep.open-meteo.e0": row("图层不显示或返回空数据", "Layer hidden or empty", "レイヤーが出ないか、空データになります"),
  "dep.open-meteo.f1": row("灾害推演气象增强", "Disaster-simulation weather boost", "災害推演の気象補正"),
  "dep.open-meteo.e1": row(
    "降级为纯地形/物理计算，不含实时气象修正",
    "Falls back to terrain and physics only, without live weather",
    "地形と物理計算だけになり、リアルタイム気象の補正は入りません",
  ),
};
