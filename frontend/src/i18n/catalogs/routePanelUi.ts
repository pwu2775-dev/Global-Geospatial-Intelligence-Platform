/**
 * 路线规划面板（RoutePanel）三语目录：zh-CN 基准 + en + ja。
 * 模块顶层只定义数据，渲染期用 useCatalog(ROUTE_PANEL_TEXT, "routePanel") 取词；
 * 组件里绝不在模块顶层调用翻译函数。
 *
 * 转向指引按 OSRM 的 step.type / step.modifier 枚举建模板（id → 三语句子），
 * 不按中文粘字符串：修饰词（左/右/稍向左…）单独一套 MOD_* 键，模板里用
 * {{mod}} 插值，日文「曲がって」「分岐を…へ」等语序才自然。
 * 距离/时间读数一律走 Intl（数字分组、小数位随语言）。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const ROUTE_PANEL_TEXT: Record<string, Trio> = {
  // ── 面板骨架 ──
  panelTitle: r("路线规划", "Route planning", "経路計画"),
  clear: r("清除", "Clear", "消去"),

  // ── 全程概要 ──
  distanceLabel: r("距离", "Distance", "距離"),
  durationLabel: r("时间", "Time", "所要時間"),
  distanceKm: r("{{v}} 公里", "{{v}} km", "{{v}} km"),

  // ── 曲线 ──
  elevTitle: r("全程海拔", "Route elevation", "経路全体の標高"),
  headingTitle: r("全程航向", "Route heading", "経路全体の方位"),
  loadingSample: r("采样中…", "Sampling…", "サンプリング中…"),
  chartStart: r("起点 0", "Start 0", "起点 0"),
  hoverReadout: r(
    "{{value}} {{unit}}（{{done}} / {{total}} m）",
    "{{value}} {{unit}} ({{done}} / {{total}} m)",
    "{{value}} {{unit}}（{{done}} / {{total}} m）",
  ),

  // ── 转向指引 ──
  stepsHeading: r("路线指引", "Turn-by-turn directions", "経路案内"),
  unnamedRoad: r("未命名道路", "Unnamed road", "名称のない道路"),
  stepMeters: r("{{v}} 米", "{{v}} m", "{{v}} m"),
  stepKilometers: r("{{v}} 公里", "{{v}} km", "{{v}} km"),

  depart: r("在{{name}}出发", "Depart from {{name}}", "{{name}} から出発"),
  arrive: r("到达目的地", "Arrive at destination", "目的地に到着"),
  turn: r("{{mod}}转至{{name}}", "Turn {{mod}} onto {{name}}", "{{mod}}へ曲がって{{name}}へ"),
  newName: r("继续沿{{name}}", "Continue on {{name}}", "{{name}} を直進"),
  continueOn: r("继续沿{{name}}", "Continue on {{name}}", "{{name}} を直進"),
  continueUturn: r("沿着{{name}}掉头", "Make a U-turn on {{name}}", "{{name}} で U ターン"),
  merge: r("并入{{name}}", "Merge onto {{name}}", "{{name}} に合流"),
  onRamp: r("驶入匝道 {{name}}", "Take the ramp onto {{name}}", "{{name}} へのランプに入る"),
  offRamp: r("驶出匝道 {{name}}", "Take the exit onto {{name}}", "{{name}} へのランプを出る"),
  fork: r("{{mod}}岔路至{{name}}", "Keep {{mod}} at the fork onto {{name}}", "分岐を{{mod}}へ進み{{name}}へ"),
  endOfRoad: r("在道路尽头{{mod}}转至{{name}}", "At the end of the road, turn {{mod}} onto {{name}}", "突き当たりで{{mod}}へ曲がって{{name}}へ"),
  roundabout: r("进入环岛，前往{{name}}", "Enter the roundabout toward {{name}}", "ロータリーに入って{{name}}方面へ"),
  roundaboutTurn: r("环岛{{mod}}转至{{name}}", "Take the roundabout exit {{mod}} onto {{name}}", "ロータリーで{{mod}}へ出て{{name}}へ"),
  instructionFallback: r("{{mod}}前往{{name}}", "Head {{mod}} toward {{name}}", "{{mod}}へ{{name}}方面に進む"),

  // ── 底栏 ──
  downloadGeoJson: r("以 GeoJSON 下载路线", "Download route as GeoJSON", "経路を GeoJSON でダウンロード"),
  attribution: r("方向经由 OSRM (FOSSGIS)", "Directions by OSRM (FOSSGIS)", "経路案内に OSRM (FOSSGIS) を使用"),
};

/** OSRM step.modifier id → 方向修饰词（模板里以 {{mod}} 插值）。 */
export const ROUTE_MODIFIER_TEXT: Record<string, Trio> = {
  left: r("左", "left", "左"),
  right: r("右", "right", "右"),
  "slight left": r("稍向左", "slightly left", "やや左"),
  "slight right": r("稍向右", "slightly right", "やや右"),
  "sharp left": r("急左", "sharp left", "鋭く左"),
  "sharp right": r("急右", "sharp right", "鋭く右"),
  straight: r("直行", "straight", "直進"),
  uturn: r("掉头", "U-turn", "U ターン"),
};
