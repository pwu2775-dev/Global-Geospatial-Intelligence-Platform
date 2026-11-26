/**
 * 本地接收机面板（LocalReceiversPanel）三语目录：zh-CN 基准 + en + ja。
 * 模块顶层只定义数据，渲染期用 useCatalog(LOCAL_RECEIVERS_TEXT, "localReceivers") 取词。
 *
 * 约定：
 *  - 覆盖全部可见文案：标题、字段标签、按钮、空态、加载/进行中、错误与 aria-label；
 *  - ADS-B / AIS 术语统一为 接收机 ↔ 受信機、目标 ↔ 目標、航空器 ↔ 航空機、
 *    船舶 ↔ 船舶；ICAO / MMSI / m/s / kn / dBFS 是协议编码与单位，保留原样；
 *  - 接收机名称、URL 与后端返回的 error 原文属于数据，不翻译，原样展示；
 *  - 数字 / 秒数 / 速度 / 检查时刻由组件走 Intl（formatNumber / formatDecimal /
 *    formatTime）随语言格式化后再填进 {{n}} / {{m}} / {{time}}。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const LOCAL_RECEIVERS_TEXT: Record<string, Trio> = {
  // —— 新配置的默认接收机名（按类型）——
  nameAdsb: r("本地 ADS-B", "Local ADS-B", "ローカル ADS-B"),
  nameAis: r("本地 AIS", "Local AIS", "ローカル AIS"),

  // —— 接收机状态（ReceiverStatus.state 枚举映射，不按中文匹配）——
  stateConnected: r("在线", "Online", "オンライン"),
  stateDisabled: r("已停用", "Disabled", "停止中"),
  stateError: r("连接失败", "Connection failed", "接続失敗"),
  stateStale: r("数据过期", "Data stale", "データ期限切れ"),

  // —— 表单校验（错误码由 readForm 返回，渲染期翻译）——
  errUrl: r(
    "地址必须是有效的 HTTP / HTTPS JSON 地址",
    "The address must be a valid HTTP / HTTPS JSON URL",
    "アドレスは有効な HTTP / HTTPS の JSON URL である必要があります",
  ),
  errUrlAuth: r(
    "地址必须是有效的 HTTP / HTTPS JSON 地址，不能包含账号密码",
    "The address must be a valid HTTP / HTTPS JSON URL and must not embed credentials",
    "アドレスは有効な HTTP / HTTPS の JSON URL である必要があり、資格情報を含められません",
  ),
  errName: r("请填写接收机名称", "Enter a receiver name", "受信機の名称を入力してください"),
  errPoll: r(
    "刷新间隔需为 2–60 秒的整数",
    "The refresh interval must be a whole number of seconds from 2 to 60",
    "更新間隔は 2〜60 秒の整数で指定してください",
  ),
  errLatLonPair: r(
    "纬度和经度需要成对填写，或同时留空",
    "Fill in both latitude and longitude, or leave both empty",
    "緯度と経度は両方入力するか、両方空欄にしてください",
  ),
  errCoords: r("请填写有效的接收机坐标", "Enter valid receiver coordinates", "有効な受信機の座標を入力してください"),

  // —— 状态摘要（StatusSummary）——
  demoBadge: r("DEMO · 非真实接收数据", "DEMO · not real receiver data", "DEMO · 実データではありません"),
  statusConnected: r(
    "连接成功，当前 {{n}} 个目标 · 可定位 {{m}}",
    "Connected · {{n}} targets now · {{m}} plottable",
    "接続済み · 現在 {{n}} 件の目標 · 位置特定可能 {{m}} 件",
  ),
  statusNoPosition: r("无位置 {{n}}（不绘制）", "{{n}} without position (not drawn)", "位置なし {{n}} 件（描画しません）"),
  statusExpired: r("过期 {{n}}（已移除）", "{{n}} expired (removed)", "期限切れ {{n}} 件（削除済み）"),
  statusReadFailed: r(
    "无法读取解码器 JSON，请检查地址和解码服务",
    "Could not read the decoder JSON. Check the address and the decoder service.",
    "デコーダーの JSON を読み取れません。アドレスとデコーダーサービスを確認してください。",
  ),
  statusCheckedAt: r("检查 {{time}}", "Checked {{time}}", "確認 {{time}}"),
  statusMessages: r("消息 {{n}}", "{{n}} messages", "メッセージ {{n}}"),
  statusStale: r(
    "源数据已过期，旧目标不显示在地图上",
    "The source data is stale; old targets stay off the map",
    "取得元データが期限切れです。古い目標は地図に表示しません。",
  ),

  // —— 加载 / 操作 / 保存提示 ——
  loadFailed: r(
    "无法加载接收机列表，请检查后端服务",
    "Could not load the receiver list. Check the backend service.",
    "受信機一覧を読み込めません。バックエンドサービスを確認してください。",
  ),
  actionFailed: r(
    "操作失败，请检查后端服务或解码器连接后重试",
    "The action failed. Check the backend service or the decoder connection and try again.",
    "操作に失敗しました。バックエンドサービスまたはデコーダーの接続を確認して再試行してください。",
  ),
  refreshFailed: r(
    "无法刷新本地目标，请检查后端服务",
    "Could not refresh local targets. Check the backend service.",
    "ローカル目標を更新できません。バックエンドサービスを確認してください。",
  ),
  savedNotice: r(
    "配置已保存；地图显示由图层按钮控制",
    "Configuration saved; the layer button controls map display",
    "設定を保存しました。地図への表示はレイヤーボタンで切り替えます。",
  ),

  // —— 面板外壳 ——
  sectionAria: r("本地 {{kind}} 接收机", "Local {{kind}} receiver", "ローカル {{kind}} 受信機"),
  help: r(
    "接入 Windows / 局域网解码器的 HTTP JSON 输出。USB SDR 由解码器主机读取，无需浏览器 USB 或 SSH 凭据。",
    "Reads the HTTP JSON output of a Windows or LAN decoder. The USB SDR is read by the decoder host, so the browser needs no USB access or SSH credentials.",
    "Windows / LAN のデコーダーが出力する HTTP JSON に接続します。USB SDR はデコーダー側のホストが読み取るため、ブラウザーに USB や SSH の資格情報は不要です。",
  ),
  layerShow: r("显示", "Show", "表示"),
  layerHide: r("隐藏", "Hide", "非表示"),
  layerToggle: r("{{action}}本地 {{kind}} 图层", "{{action}} the local {{kind}} layer", "ローカル {{kind}} レイヤーを{{action}}"),
  replayNote: r(
    "历史回放期间暂停本地实时目标绘制，退出回放后恢复。",
    "Local live targets pause while replaying history and resume once replay ends.",
    "履歴リプレイ中はローカルリアルタイム目標の描画を停止し、終了後に再開します。",
  ),

  // —— 表单 ——
  formAdd: r("添加接收机", "Add receiver", "受信機を追加"),
  formEdit: r("编辑接收机", "Edit receiver", "受信機を編集"),
  labelKind: r("类型", "Type", "種類"),
  optionAdsb: r("ADS-B 航空器", "ADS-B aircraft", "ADS-B 航空機"),
  optionAis: r("AIS 船舶", "AIS ships", "AIS 船舶"),
  labelName: r("接收机名称", "Receiver name", "受信機の名称"),
  labelUrl: r("HTTP JSON 地址", "HTTP JSON URL", "HTTP JSON アドレス"),
  labelPoll: r("刷新间隔（秒）", "Refresh interval (s)", "更新間隔（秒）"),
  labelLat: r("接收机纬度", "Receiver latitude", "受信機の緯度"),
  labelLon: r("接收机经度", "Receiver longitude", "受信機の経度"),
  optional: r("可选", "Optional", "任意"),
  labelEnabled: r("启用采集", "Enable polling", "取得を有効化"),
  btnTest: r("测试连接", "Test connection", "接続テスト"),
  btnSave: r("保存接收机", "Save receiver", "受信機を保存"),
  btnReset: r("新建 / 清空", "New / clear", "新規 / クリア"),
  busy: r("正在处理…", "Working…", "処理中…"),
  probeUnsaved: r("未保存的连接测试", "Unsaved connection test", "未保存の接続テスト"),

  // —— 已保存接收机列表 ——
  savedHeading: r("已保存接收机 · {{n}}", "Saved receivers · {{n}}", "保存済み受信機 · {{n}}"),
  emptyReceivers: r(
    "尚未添加接收机；没有硬件时可先保存停用配置。",
    "No receivers yet; without hardware you can still save a disabled configuration.",
    "受信機はまだありません。ハードウェアがない場合は無効のまま保存できます。",
  ),
  waitingStatus: r("等待状态检查", "Waiting for a status check", "状態確認を待機中"),
  btnEdit: r("编辑", "Edit", "編集"),
  btnDisable: r("停用", "Disable", "停止"),
  btnEnable: r("启用", "Enable", "有効化"),
  btnDelete: r("删除", "Delete", "削除"),
  btnFlyTo: r("定位接收机", "Zoom to receiver", "受信機へ移動"),

  // —— 当前目标 ——
  targetsHeading: r("当前可定位目标 · {{n}}", "Plottable targets now · {{n}}", "現在位置特定できる目標 · {{n}}"),
  emptyTargets: r(
    "暂无新鲜位置目标；在线但零目标与连接失败会在接收机状态中分别显示。",
    "No fresh positioned targets. An online receiver with zero targets and a failed connection show up separately in the receiver status.",
    "新しい位置目標はありません。オンラインで目標ゼロの場合と接続失敗は、受信機の状態に別々に表示されます。",
  ),
  targetAge: r("{{n}} 秒前", "{{n}} s ago", "{{n}} 秒前"),
  targetSource: r("来源 {{name}}", "Source {{name}}", "取得元 {{name}}"),
  defaultReceiverName: r("本地接收机", "Local receiver", "ローカル受信機"),
  demoTargetSuffix: r(" · DEMO 非真实", " · DEMO, not real", " · DEMO（実データではありません）"),
  speedUnknown: r("速度未知", "Speed unknown", "速度不明"),
};
