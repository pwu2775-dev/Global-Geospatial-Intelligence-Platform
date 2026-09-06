/**
 * 通用推演结果导出（JSON）——地震/洪水/海啸/野火/风暴/人员疏散六个新推演
 * 面板共用同一套导出格式，跟核打击推演（NuclearPanel.tsx 自己的本地实现，
 * 因当量/爆炸方式这类专属字段而保留独立版本）保持一致的文件名规则。
 */

export function buildSimExportFilename(
  simNameZh: string, lat: number, lon: number, isoTimestamp: string,
): string {
  const latPart = `${Math.abs(lat).toFixed(4)}${lat >= 0 ? "N" : "S"}`;
  const lonPart = `${Math.abs(lon).toFixed(4)}${lon >= 0 ? "E" : "W"}`;
  const stamp = isoTimestamp.replace(/[-:]/g, "").replace(/\.\d+Z?$/, "").replace("T", "-");
  return `${simNameZh}_${latPart}_${lonPart}_${stamp}.json`;
}
