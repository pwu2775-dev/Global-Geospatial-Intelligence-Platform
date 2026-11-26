import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P6D_APP_TEXT: Record<string, Trio> = {
  desktopRequiredTitle: r("请使用 PC 浏览器访问", "Please use a desktop browser", "PC ブラウザでご利用ください"),
  desktopRequiredDesc: r("态势地图包含 WebGL、三维地球和大量实时图层，最低支持宽度为 1024 px。当前设备仍可浏览首页。", "The situational map uses WebGL, a 3D globe and many real-time layers; the minimum supported width is 1024 px. You can still browse the landing page on this device.", "状況地図は WebGL、3D 地球、多数のリアルタイムレイヤーを使用します。最小対応幅は 1024 px です。このデバイスでもトップページは閲覧できます。"),
  desktopBackHome: r("返回首页", "Back to home", "トップへ戻る"),
  boundaryHome: r("首页", "Home", "トップ"),
  boundarySources: r("数据源与覆盖", "Data Sources & Coverage", "データソースとカバレッジ"),
  boundarySolar: r("太阳系工作区", "Solar System workspace", "太陽系ワークスペース"),
  boundaryCesium: r("Cesium 三维工作区", "Cesium 3D workspace", "Cesium 3D ワークスペース"),
  loadingSolar: r("正在加载太阳系工作区…", "Loading Solar System workspace…", "太陽系ワークスペースを読み込み中…"),
  loadingCesium: r("正在加载 Cesium 三维工作区…", "Loading Cesium 3D workspace…", "Cesium 3D ワークスペースを読み込み中…"),
  loadingMap: r("正在加载态势地图…", "Loading situational map…", "状況地図を読み込み中…"),
};
