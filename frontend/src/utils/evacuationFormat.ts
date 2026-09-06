/** 人员疏散推演面板的耗时展示格式化。 */

export function formatDuration(seconds: number): string {
  if (seconds < 60) return "<1 分钟";
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} 小时 ${minutes} 分钟`;
}
