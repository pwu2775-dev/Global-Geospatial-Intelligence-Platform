/**
 * 边界类图层免责提示（BoundaryDisclaimer.tsx）的三语目录。
 * Trio：r(zh-CN, en, ja)；渲染期用 useCatalog(BOUNDARY_DISCLAIMER_TEXT, "boundaryDisclaimer")。
 */

import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const BOUNDARY_DISCLAIMER_TEXT: Record<string, Trio> = {
  title: r("边界图层仅供参考", "Boundary layers are for reference only", "境界レイヤーは参考用です"),
  body: r(
    "你开启了「{{layers}}」。该图层的线条与注记来自第三方数据源，仅供参考，不代表本项目或项目作者的立场，也不构成对任何领土、边界或主权主张的认可。",
    "You turned on \"{{layers}}\". Its lines and labels come from third-party data sources and are for reference only. They do not represent the position of this project or its author, and do not endorse any territorial, boundary or sovereignty claim.",
    "「{{layers}}」を表示しました。線と注記は第三者のデータソースによるもので参考用です。本プロジェクトおよび作者の立場を示すものではなく、いかなる領土・境界・主権の主張を認めるものでもありません。",
  ),
  separator: r("」「", "\", \"", "」「"),
  dontShowAgain: r("不再提示", "Don't show again", "今後表示しない"),
  ok: r("知道了", "OK", "了解"),
};
