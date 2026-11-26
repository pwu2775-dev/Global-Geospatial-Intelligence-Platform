/** 人员疏散推演面板的耗时展示格式化。 */

import { fill, textOf } from "../i18n/catalog";
import { P6D_SIM_FORMAT_TEXT } from "../i18n/catalogs/p6dSimFormat";
import type { Language } from "../i18n/types";

const tr = (lang: Language, id: string, values?: Record<string, string | number>): string => {
  const s = textOf(lang, P6D_SIM_FORMAT_TEXT[id], "p6dSimFormat", id);
  return values ? fill(s, values) : s;
};

export function formatDuration(seconds: number, lang: Language = "zh-CN"): string {
  if (seconds < 60) return tr(lang, "durationLtMinute");
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return tr(lang, "durationMinutes", { n: totalMinutes });
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return tr(lang, "durationHours", { h: hours, m: minutes });
}
