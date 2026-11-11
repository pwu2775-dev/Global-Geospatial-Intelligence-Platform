/** 本地导览：跳转时间 + 可选回放速率与聚焦目标。位置仍由所选时刻的 DE440/Horizons
 * 计算，不伪造数据；target 只接受数字 DE440/Horizons id，无实时星历时静默跳过。 */
export interface SolarStory {
  title: string;
  note: string;
  date: string;
  /** 回放速率（模拟秒/现实秒），对应 solarClock 的倍率档位；缺省保持当前速率。 */
  rate?: number;
  /** 事件主角的 DE440/Horizons 数字 id；无可用星历时前端不聚焦。 */
  target?: number;
}

export const SOLAR_STORIES: SolarStory[] = [
  { title: "旅行者 1 号发射", note: "1977 · 大巡游起点", date: "1977-09-05T12:56", target: -31, rate: 86400 },
  { title: "新视野号飞掠冥王星", note: "2015 · 柯伊伯带之前", date: "2015-07-14T11:49", target: -98, rate: 3600 },
  { title: "卡西尼号抵达土星", note: "2004 · 入轨 SOI", date: "2004-07-01T03:00", target: 699, rate: 86400 },
  { title: "回到现在", note: "恢复实时时刻", date: "" },
];
