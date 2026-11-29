/**
 * 首次进入地图页的使用声明（FirstRunNotice.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(FIRST_RUN_NOTICE_TEXT, "firstRunNotice")。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FIRST_RUN_NOTICE_TEXT: Record<string, Trio> = {
  title: r("使用声明", "Before you start", "ご利用にあたって"),
  intro: r(
    "欢迎使用 GGIP。开始之前，请了解以下几点：",
    "Welcome to GGIP. Please note the following before you start:",
    "GGIP へようこそ。ご利用の前に、以下の点をご確認ください。",
  ),
  dataTitle: r("数据来源", "Data sources", "データソース"),
  dataBody: r(
    "地图与图层数据来自数十个公开的第三方数据源和 API，版权与使用条款归各提供方所有；部分数据源需要你自行注册并遵守其协议（例如 ACLED）。数据可能延迟、不完整或有误，本项目不保证其准确性与实时性。",
    "Map and layer data come from dozens of public third-party data sources and APIs. Copyright and terms of use belong to each provider, and some sources require you to register and accept their own terms (for example ACLED). Data may be delayed, incomplete or wrong; this project does not guarantee its accuracy or timeliness.",
    "地図とレイヤーのデータは数十の公開された第三者データソースと API によるもので、著作権と利用条件は各提供元に帰属します。一部のソースはご自身での登録と規約への同意が必要です（例：ACLED）。データには遅延・欠落・誤りが含まれる場合があり、本プロジェクトは正確性と即時性を保証しません。",
  ),
  useTitle: r("使用范围", "Intended use", "利用範囲"),
  useBody: r(
    "本项目仅供学习、研究与一般参考，不得用于导航、航空或航海安全、应急救援决策等关系人身与财产安全的场景。",
    "This project is for learning, research and general reference only. Do not use it for navigation, aviation or maritime safety, emergency response decisions, or any other situation where life or property depends on it.",
    "本プロジェクトは学習・研究・一般的な参考のためのものです。航法、航空・海上の安全、緊急対応の判断など、人命や財産の安全に関わる用途には使用しないでください。",
  ),
  layersTitle: r("图层与标注", "Layers and labels", "レイヤーと注記"),
  layersBody: r(
    "边界、地名、争议线、冲突与军事相关图层等内容来自第三方，仅供参考，不代表本项目或项目作者的立场。灾害与疏散推演基于简化模型估算，不是官方预测或预警。",
    "Boundaries, place names, claim lines, and conflict- or military-related layers come from third parties and are for reference only. They do not represent the position of this project or its author. Disaster and evacuation simulations are simplified model estimates, not official forecasts or warnings.",
    "境界、地名、主張線、紛争・軍事関連のレイヤーなどは第三者によるもので参考用です。本プロジェクトおよび作者の立場を示すものではありません。災害・避難シミュレーションは簡略化したモデルによる推定であり、公式の予測や警報ではありません。",
  ),
  privacyTitle: r("隐私", "Privacy", "プライバシー"),
  privacyBody: r(
    "你在「密钥」面板填写的 API 密钥只保存在本机。本项目没有自己的服务器，不收集你的个人信息；使用时你的设备会直接或经本机后端访问各第三方数据源。",
    "API keys you enter in the Keys panel are stored only on this computer. This project has no server of its own and does not collect your personal information; your device contacts each third-party source directly or through the local backend.",
    "「キー」パネルで入力した API キーはこのコンピューターにのみ保存されます。本プロジェクトは独自のサーバーを持たず、個人情報を収集しません。各第三者データソースへは、お使いの端末から直接、またはローカルのバックエンド経由でアクセスします。",
  ),
  accept: r("我已了解", "I understand", "了解しました"),
};
