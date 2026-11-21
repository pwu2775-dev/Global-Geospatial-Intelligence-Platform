/**
 * 由校准结果生成 src/utils/layerOwnership.generated.json。
 * 校准：node output/perf/calib-ownership.mjs（真实页面逐个打开图层，记录新增的样式图层）→ layer-ownership-raw.json。
 * 用法：node scripts/buildLayerOwnership.mjs [raw.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const rawPath = process.argv[2] ?? fileURLToPath(new URL("../../output/perf/layer-ownership-raw.json", import.meta.url));
const outPath = fileURLToPath(new URL("../src/utils/layerOwnership.generated.json", import.meta.url));
const { base, owners } = JSON.parse(readFileSync(rawPath, "utf8"));
const baseSet = new Set(base);
// 校准时因数据加载晚/页面重载没能观测到的图层：样式图层 id 直接取自源码常量（重新生成时保留）
const SUPPLEMENT = {
  "osint-ooni": ["ggip-ooni-countries-fill", "ggip-ooni-countries-line", "ggip-ooni-countries-selected"],
  "osint-firms": ["ggip-firms-lyr"],
  "osint-eonet": ["ggip-eonet-lyr"],
  "osint-recon": ["osint-recon-label"],
  "broadcast-hfsdr": ["broadcast-hfsdr-flyr", "broadcast-hfsdr-label"],
  "broadcast-radio": ["broadcast-radio-flyr", "broadcast-radio-label"],
  "space-satellites": ["ggip-sat3d", "ggip-sat-orbit-line"],
  "space-hf-absorption": ["ggip-hfabs-fill", "ggip-hfabs-rx"],
  "space-aurora-kp": ["ggip-aurorakp-line", "ggip-aurorakp-lpp", "ggip-aurorakp-pca"],
  "weather-lightning": ["ggip-lightning-aged", "ggip-lightning-halo", "ggip-lightning-recent"],
};
const out = {};
for (const id of Object.keys(owners).sort()) {
  const ids = [...new Set(owners[id].layers.filter((l) => !baseSet.has(l)))].sort();
  if (ids.length) out[id] = ids;
}
for (const [k, ids] of Object.entries(SUPPLEMENT)) if (!out[k]) out[k] = ids;
writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
console.log(`${Object.keys(out).length} 个图层共 ${Object.values(out).flat().length} 个样式图层 → ${outPath}`);
