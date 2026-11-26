import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const FACTOR_BREAKDOWN_TEXT: Record<string, Trio> = {
  factorContributionDecomposition: r("因子贡献分解", "Factor Contribution Decomposition", "因子貢献分解"),
  factorContributionExplanation: r("在地图上点击一个格子，这里会说明「这一格为什么比区域均值热/凉」。", "Click a cell on the map here to explain why this cell is hotter/cooler than the regional average.", "地図上のセルをクリックすると、このセルが区域平均より熱い/冷たい理由を説明します。"),
  factorContributionDecompositionCell: r("因子贡献分解 · 格 #{{v1}} · {{v2}}", "Factor Contribution Decomposition · Cell #{{v1}} · {{v2}}", "因子貢献分解 · セル #{{v1}} · {{v2}}"),
  factorContributionToTemperatureAnomaly: r("选中格各因子对温度异常的贡献", "Contributions of Factors to Temperature Anomaly", "因子による温度異常への貢献"),
};
