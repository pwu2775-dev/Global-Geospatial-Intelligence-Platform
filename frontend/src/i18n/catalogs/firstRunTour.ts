/**
 * 首次启动指引（FirstRunTour.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(FIRST_RUN_TOUR_TEXT, "firstRunTour")。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FIRST_RUN_TOUR_TEXT: Record<string, Trio> = {
  tourTitle: r("入门指引", "Quick tour", "初回ガイド"),
  skip: r("跳过", "Skip", "スキップ"),
  back: r("上一步", "Back", "戻る"),
  next: r("下一步", "Next", "次へ"),
  done: r("完成", "Done", "完了"),
  goKeys: r("去密钥面板配模型", "Set up a model in Keys", "キーパネルでモデルを設定"),
  targetMissing: r("（该入口当前未显示）", "(This entry is not visible right now)", "（この入口は現在表示されていません）"),
  stepOf: r("{{n}} / {{total}}", "{{n}} / {{total}}", "{{n}} / {{total}}"),
  replay: r("重看入门指引", "Replay quick tour", "初回ガイドをもう一度見る"),
  welcomeTitle: r("欢迎使用 GGIP", "Welcome to GGIP", "GGIP へようこそ"),
  welcomeBody: r(
    "约 1 分钟带你认识界面：三个工作区、左侧面板、顶栏预设与警铃、新闻与 AI 助手。可随时按 Esc 跳过，之后能从「关于」重看。",
    "About one minute to learn the interface: three workspaces, the side panels, presets and the alert bell, news and the AI assistant. Press Esc anytime to skip; you can replay it later from About.",
    "約 1 分で画面構成をご紹介します：3 つのワークスペース、左側のパネル、上部のプリセットと警報ベル、ニュースと AI アシスタント。Esc でいつでもスキップでき、後で「このプロジェクトについて」から再生できます。",
  ),
  workspaceTitle: r("三个工作区", "Three workspaces", "3 つのワークスペース"),
  workspaceBody: r(
    "「图层」面板里的「视图模式」可切换平面 / 球面地图；虚线框的两个按钮分别进入三维地球（地形、3D 建筑、实时航空器与船舶）和太阳系工作区（行星轨道、航天器）。视角会在工作区之间互相交接。",
    "The View mode block in the Layers panel switches between flat and globe maps; the two dashed buttons open the 3D Earth workspace (terrain, 3D buildings, live aircraft and ships) and the solar-system workspace (planetary orbits, spacecraft). The camera is handed over between workspaces.",
    "「レイヤー」パネルの「表示モード」で平面地図と球面地図を切り替えられます。破線の 2 つのボタンは、それぞれ 3D 地球ワークスペース（地形・3D 建物・リアルタイムの航空機と船舶）と太陽系ワークスペース（惑星軌道・宇宙機）を開きます。視点はワークスペース間で引き継がれます。",
  ),
  sidebarTitle: r("左侧面板", "Side panels", "左側のパネル"),
  sidebarBody: r(
    "图标条的每个按钮对应一个面板：图层、搜索、航空、海事、气候、宏观、经济、新闻、智能体、外观等。点击切换，再点一次收起。",
    "Each button on the rail opens a panel: Layers, Search, Aviation, Maritime, Climate, Macro, Economy, News, Agent, Appearance and more. Click to switch, click again to collapse.",
    "アイコン列の各ボタンがパネルに対応します：レイヤー、検索、航空、海事情報、気候、マクロ、経済、ニュース、エージェント、外観など。クリックで切り替え、もう一度クリックで折りたたみます。",
  ),
  presetsTitle: r("顶栏预设", "Presets", "プリセット"),
  presetsBody: r(
    "顶栏的预设按钮一键开关一整组图层：航空、海事、气象、航天、基础设施、能源等。悬停可看该组包含哪些图层。",
    "The preset buttons in the header toggle a whole group of layers at once: aviation, maritime, weather, space, infrastructure, energy and more. Hover to see which layers a group contains.",
    "上部バーのプリセットボタンで、レイヤーのグループをまとめて切り替えられます：航空、海事、気象、宇宙、インフラ、エネルギーなど。ホバーで含まれるレイヤーを確認できます。",
  ),
  alertsTitle: r("警铃", "Alert bell", "警報ベル"),
  alertsBody: r(
    "警铃汇总高权重事件（灾害、冲突、断网等），新出现的紧急事件会响铃并弹出通知。悬停展开列表，点击条目定位到地图。",
    "The bell collects high-priority events (disasters, conflict, outages). New urgent items ring and push a notice. Hover to open the list; click an item to locate it on the map.",
    "ベルは重要度の高いイベント（災害、紛争、通信遮断など）をまとめます。新しい緊急項目には音と通知が出ます。ホバーで一覧を展開し、項目をクリックすると地図上で位置を表示します。",
  ),
  newsTitle: r("新闻", "News", "ニュース"),
  newsBody: r(
    "「新闻」面板聚合约 108 家出版方的官方 RSS，跨源聚类并按同时报道的家数排序。AI 简报需要先配置模型连接。",
    "The News panel aggregates official RSS feeds from about 108 publishers, clusters them across sources and ranks by how many report the same story. AI briefings need a model connection first.",
    "「ニュース」パネルは約 108 社の公式 RSS を集約し、複数ソースでクラスタリングして、報道社数の多い順に並べます。AI ブリーフィングにはモデル接続の設定が必要です。",
  ),
  agentTitle: r("AI 助手", "AI assistant", "AI アシスタント"),
  agentBody: r(
    "「智能体」面板可直接对话，模型会调用平台自己的数据工具（新闻、地图、气象、灾害等）并把结论推回地图。使用前需要在密钥面板配置模型连接；支持 Anthropic、任意 OpenAI 兼容服务与本地 Ollama。",
    "Chat directly in the Agent panel; the model calls the platform's own data tools (news, map, weather, disasters) and pushes results back to the map. You must first set up a model connection in the Keys panel; Anthropic, any OpenAI-compatible service and local Ollama are supported.",
    "「エージェント」パネルで直接対話でき、モデルはプラットフォーム独自のデータツール（ニュース、地図、気象、災害など）を呼び出し、結果を地図に反映します。利用前にキーパネルでモデル接続を設定してください。Anthropic、任意の OpenAI 互換サービス、ローカルの Ollama に対応しています。",
  ),
  keysTitle: r("密钥（可选）", "Keys (optional)", "キー（任意）"),
  keysBody: r(
    "「密钥」面板管理免费 API 密钥。不配置也能使用大部分功能；部分图层需要密钥才会显示。密钥只保存在本机。",
    "The Keys panel manages free API keys. Most features work without any; some layers need a key to appear. Keys are stored only on this computer.",
    "「キー」パネルで無料 API キーを管理します。設定しなくてもほとんどの機能は使え、一部のレイヤーはキーが必要です。キーはこのコンピューターにのみ保存されます。",
  ),
  doneTitle: r("开始探索", "Start exploring", "探索を始めましょう"),
  doneBody: r(
    "指引结束。在搜索面板输入地名，或从顶栏预设开始组合图层。随时可从「关于」重看本指引。",
    "That's the tour. Type a place name in Search, or start combining layers from the presets. Replay this tour anytime from About.",
    "ガイドは以上です。検索パネルに地名を入力するか、プリセットからレイヤーを組み合わせてみてください。このガイドは「このプロジェクトについて」からいつでも再生できます。",
  ),
};
