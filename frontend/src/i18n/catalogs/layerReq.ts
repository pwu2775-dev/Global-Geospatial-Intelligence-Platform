/** 图层面板里的前置条件提示。中文措辞与原先 layerRequirements 一致。 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const LAYER_REQ: Record<string, Trio> = {
  noEnv: r(
    "未配置 {{key}}，该图层无数据",
    "No {{key}} configured, so this layer has no data",
    "{{key}} が未設定のため、このレイヤーにデータはありません",
  ),
  openweather: r(
    "未配置 OpenWeather 密钥，当前为后端插值场而非实测栅格",
    "No OpenWeather key configured; this is a server interpolation field, not an observed raster",
    "OpenWeather キー未設定。観測ラスターではなく、サーバー側の補間場です",
  ),
  server: r(
    "需服务端配置 {{name}}，未配置时为空",
    "The server must have {{name}} configured; otherwise this stays empty",
    "サーバー側で {{name}} の設定が必要です。未設定のときは空です",
  ),
  flat: r(
    "当前为平面投影，显示 2D 位置，无真实高度",
    "Flat projection: 2D positions only, no true altitude",
    "平面図法です。2D の位置のみで、実際の高度はありません",
  ),
  maptilerClient: r(
    "使用 MapTiler 客户端密钥（在「密钥」面板管理）",
    "Uses the client MapTiler key (managed in the Keys panel)",
    "クライアント用 MapTiler キーを使用（「キー」パネルで管理）",
  ),
  zoom: r(
    "需放大到 {{min}} 级以上才加载（当前 {{zoom}}）",
    "Zoom in past level {{min}} to load (now {{zoom}})",
    "ズーム {{min}} 以上で読み込みます（現在 {{zoom}}）",
  ),
};

/** 服务端凭据在提示句里的叫法。键是登记表里的原文。 */
export const LAYER_REQ_CRED: Record<string, Trio> = {
  "ACLED 凭据": r("ACLED 凭据", "ACLED credentials", "ACLED 認証情報"),
  "ReliefWeb appname": r("ReliefWeb appname", "ReliefWeb appname", "ReliefWeb appname"),
  TIANDITU_API_KEY: r("TIANDITU_API_KEY", "TIANDITU_API_KEY", "TIANDITU_API_KEY"),
  BING_MAPS_API_KEY: r("BING_MAPS_API_KEY", "BING_MAPS_API_KEY", "BING_MAPS_API_KEY"),
  TOMTOM_API_KEY: r("TOMTOM_API_KEY", "TOMTOM_API_KEY", "TOMTOM_API_KEY"),
  TRANSITLAND_API_KEY: r("TRANSITLAND_API_KEY", "TRANSITLAND_API_KEY", "TRANSITLAND_API_KEY"),
};
